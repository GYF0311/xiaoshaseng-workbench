import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const agentContextDir = process.env.XIAOSHASHENG_CONTEXT_DIR || fileURLToPath(new URL('../agent-context', import.meta.url));
export const contextFile = name => path.join(agentContextDir, name);
export const desktopDir = process.env.XIAOSHASHENG_DESKTOP_DIR;
export const idPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function fail(status, message, code, detail) {
  throw Object.assign(new Error(message), { status, code, detail });
}

export function readStore(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return typeof fallback === 'function' ? fallback() : fallback;
  }
}

export function writeText(file, content, { exclusive = false } = {}) {
  const tmp = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 });
    if (exclusive) fs.linkSync(tmp, file);
    else fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

export function writeStore(file, value) {
  writeText(file, JSON.stringify(value, null, 2) + '\n');
}

export function requiredText(value, field, limit) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    fail(400, field + '请填 1–' + limit + ' 个字。');
  }
  return value.trim();
}

export async function readAgentBody(req, limit = 8192) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) fail(415, '请发送 JSON。');
  const chunks = [];
  let size = 0;
  if (+req.headers['content-length'] > limit) fail(413, '提交的资料超出大小限制。');
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) fail(413, '提交的资料超出大小限制。');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  fail(400, '请求格式有误。');
}
