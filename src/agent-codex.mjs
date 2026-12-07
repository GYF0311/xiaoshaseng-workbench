import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export const codexCli = '/opt/homebrew/bin/codex';

export function launchAgentCodex(cwd, onNotification = () => {}) {
  const child = spawn(codexCli, ['app-server', '--disable', 'hooks', '--listen', 'stdio://'],
    { cwd, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let sequence = 0;
  let closed = false;

  function send(value, callback) {
    child.stdin.write(JSON.stringify(value) + '\n', callback);
  }

  function fail(error) {
    closed = true;
    for (const call of pending.values()) call.reject(error);
    pending.clear();
  }

  const exited = new Promise(resolve => {
    child.on('error', fail);
    child.on('close', () => {
      lines.close();
      fail(new Error('Codex App Server 已退出。'));
      resolve();
    });
  });
  child.stdin.on('error', fail);

  lines.on('line', line => {
    let response;
    try { response = JSON.parse(line); } catch { return; }
    if (response.method && response.id !== undefined) {
      send({ id: response.id, error: { code: -32601, message: '此会话不提供交互式审批。' } });
    } else if (response.method) {
      onNotification(response.method, response.params || {});
    } else {
      const task = pending.get(response.id);
      if (!task) return;
      pending.delete(response.id);
      if (response.error) task.reject(Object.assign(new Error(response.error.message), { detail: response.error }));
      else task.resolve(response.result);
    }
  });

  function request(method, params) {
    if (closed) return Promise.reject(new Error('Codex App Server 已退出。'));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      send({ id, method, params }, error => {
        if (error) fail(error);
      });
    });
  }

  async function initialize() {
    await request('initialize', { clientInfo: { name: 'xiaoshasheng', title: '小沙僧', version: '1' } });
    send({ method: 'initialized' });
  }

  function close() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGTERM');
    const kill = setTimeout(() => child.kill('SIGKILL'), 1500);
    kill.unref();
    exited.then(() => clearTimeout(kill));
  }

  return { initialize, request, close, exited };
}
