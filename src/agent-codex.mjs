import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { agentContextDir, fail } from './agent-store.mjs';
import { readAgentSettings } from './agent-settings.mjs';

const bundledPaths = [
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
  path.join(os.homedir(), 'Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'),
  '/Applications/Codex.app/Contents/Resources/codex',
  path.join(os.homedir(), 'Applications/Codex.app/Contents/Resources/codex'),
];
const commonBinPaths = process.platform === 'win32'
  ? [path.join(process.env.APPDATA || '', 'npm', 'codex.cmd'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'codex', 'codex.exe')]
  : [
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex',
      path.join(os.homedir(), '.npm-global/bin/codex'),
      path.join(os.homedir(), '.volta/bin/codex'),
      path.join(os.homedir(), '.local/bin/codex'),
    ];
export const codexConfigDir = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const versionCache = new Map();

export function hasLocalCodexAuth() {
  try {
    const authFile = path.join(codexConfigDir, 'auth.json');
    return fs.existsSync(authFile) && fs.statSync(authFile).size > 2;
  } catch {
    return false;
  }
}

export function codexVersion(file) {
  try {
    const stat = fs.statSync(file);
    if (process.platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
    if (!stat.isFile()) return null;
    const cached = versionCache.get(file);
    if (cached?.mtime === stat.mtimeMs) return cached.version;
    const version = execFileSync(file, ['--version'], {
      encoding: 'utf8',
      timeout: 3500,
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(file),
    }).trim();
    if (!/^codex-cli\s+\d/i.test(version)) return null;
    versionCache.set(file, { mtime: stat.mtimeMs, version });
    return version;
  } catch {
    return null;
  }
}

export function resolveAgentCodex(override = readAgentSettings().cliPath) {
  const pathNames = process.platform === 'win32' ? ['codex.exe', 'codex.cmd', 'codex'] : ['codex'];
  const pathCandidates = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
    .flatMap(directory => pathNames.map(name => path.resolve(directory, name)));
  const seen = new Set();
  const candidates = [process.env.CODEX_CLI_PATH, override, ...bundledPaths, ...commonBinPaths, ...pathCandidates];
  for (const candidate of candidates.filter(Boolean)) {
    const file = path.resolve(candidate);
    if (seen.has(file)) continue;
    seen.add(file);
    const version = codexVersion(file);
    if (version) return { installed: true, executable: file, version, authenticated: hasLocalCodexAuth() };
  }
  return { installed: false, executable: null, version: null, authenticated: hasLocalCodexAuth() };
}

export function disabledMcpArgs(config) {
  const names = new Set();
  for (const match of config.matchAll(/^\s*\[\s*mcp_servers\s*\.\s*("(?:[^"\\]|\\.)+"|'[^']+'|[\w-]+)\s*(?=\.|\])/gm)) names.add(match[1]);
  return [...names].flatMap(name => ['-c', 'mcp_servers.' + name + '.enabled=false']);
}

export function shortCodexError(value) {
  return String(value ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 2).join(' / ')
    .replace(/Bearer\s+\S+/gi, 'Bearer [已隐藏]')
    .replace(/(token|secret|api[_-]?key|authorization|cookie)(["']?\s*[:=]\s*["']?)[^\s,}"']+/gi, '$1$2[已隐藏]')
    .replace(/\bsk-[\w-]{10,}\b/g, '[已隐藏]')
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]+/gi, '$1')
    .slice(0, 500);
}

function configOverrides() {
  try { return disabledMcpArgs(fs.readFileSync(path.join(codexConfigDir, 'config.toml'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

function openConnection(executable, overrides) {
  const child = spawn(executable, ['app-server', '--listen', 'stdio://', '--disable', 'hooks', '--disable', 'plugins',
    '--disable', 'memories', '--disable', 'apps', '--enable', 'skip_host_skill_discovery', ...overrides], {
    cwd: agentContextDir, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const stdout = createInterface({ input: child.stdout });
  const stderr = createInterface({ input: child.stderr });
  const recentErrors = [];
  const pending = new Map();
  const listeners = new Map();
  const exits = new Set();
  const loadedThreads = new Set();
  let sequence = 0;
  let failure;
  let stopping = false;

  function send(message, callback) {
    child.stdin.write(JSON.stringify(message) + '\n', callback);
  }

  function disconnect(error) {
    if (failure) return;
    failure = Object.assign(error, { diagnostics: recentErrors.slice(), disconnected: true });
    for (const task of pending.values()) task.reject(failure);
    pending.clear();
    for (const listener of exits) listener(failure);
    exits.clear();
    listeners.clear();
  }

  stderr.on('line', line => {
    recentErrors.push(shortCodexError(line));
    if (recentErrors.length > 20) recentErrors.shift();
  });
  child.on('error', disconnect);
  child.stdin.on('error', disconnect);
  child.stdout.on('error', disconnect);
  child.stderr.on('error', () => {});
  child.on('close', (code, signal) => {
    stdout.close();
    stderr.close();
    disconnect(new Error('Codex App Server 进程退出（' + (signal || code) + '）。'));
    if (!stopping && code !== 0) console.warn('[小沙僧] ' + (recentErrors.at(-1) || failure.message));
  });

  stdout.on('line', line => {
    let response;
    try { response = JSON.parse(line); } catch { return; }
    const { method, id, params } = response;
    if (method) {
      if (id !== undefined) {
        send({ id, error: { code: -32601, message: '此会话不提供交互式审批。' } });
      } else {
        const threadId = params?.threadId;
        if (method === 'thread/closed') loadedThreads.delete(threadId);
        for (const listener of listeners.get(threadId) || []) listener(method, params);
      }
      return;
    }
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    if (response.error) task.reject(Object.assign(new Error(response.error.message), {
      detail: response.error,
      diagnostics: recentErrors.slice(),
    }));
    else task.resolve(response.result);
  });

  function request(method, params, timeout = 20000) {
    if (failure) return Promise.reject(failure);
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Object.assign(new Error('Codex 请求超时：' + method), { code: 'timeout', diagnostics: recentErrors.slice() }));
      }, timeout);
      pending.set(id, {
        resolve(value) { clearTimeout(timer); resolve(value); },
        reject(error) { clearTimeout(timer); reject(error); },
      });
      send({ id, method, params }, error => { if (error) disconnect(error); });
    });
  }

  function close() {
    if (stopping) return;
    stopping = true;
    child.kill('SIGTERM');
    const kill = setTimeout(() => child.kill('SIGKILL'), 1500);
    kill.unref();
    child.once('close', () => clearTimeout(kill));
  }

  const ready = request('initialize', { clientInfo: { name: 'xiaoshasheng', title: '小沙僧', version: '1' } }, 8000)
    .then(() => send({ method: 'initialized' })).catch(error => { close(); throw error; });

  return {
    ready, request, close, loadedThreads,
    get alive() { return !failure && !stopping; },
    get diagnostics() { return recentErrors.slice(); },
    onExit(handler) { exits.add(handler); return () => exits.delete(handler); },
    subscribe(threadId, listener) {
      if (!listeners.has(threadId)) listeners.set(threadId, new Set());
      const group = listeners.get(threadId);
      group.add(listener);
      return () => {
        group.delete(listener);
        if (!group.size && listeners.get(threadId) === group) listeners.delete(threadId);
      };
    },
  };
}

let shared;

export async function acquireAgentCodex() {
  const engine = resolveAgentCodex();
  if (!engine.installed) fail(503, '找不到可用的 Codex CLI。', 'cli_missing');
  const overrides = configOverrides();
  const key = JSON.stringify([engine.executable, engine.version, overrides]);
  if (!shared?.connection.alive || shared.key !== key) {
    if (shared) {
      shared.retired = true;
      if (!shared.refCount) shared.connection.close();
    }
    shared = { key, connection: openConnection(engine.executable, overrides), refCount: 0, retired: false };
  }
  const entry = shared;
  entry.refCount++;
  const release = () => {
    entry.refCount--;
    if (entry.retired && !entry.refCount) entry.connection.close();
  };
  try {
    await entry.connection.ready;
    return { connection: entry.connection, engine, release };
  } catch (error) {
    release();
    throw error;
  }
}

export function closeAgentCodex() {
  shared?.connection.close();
  shared = undefined;
}
