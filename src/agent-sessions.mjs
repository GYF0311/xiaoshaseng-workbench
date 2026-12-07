import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { agentProjectDirectory } from './agent-projects.mjs';

const file = fileURLToPath(new URL('../agent-context/sessions.json', import.meta.url));
const idPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const inProgress = new Set();
const groups = ['日常运营与复盘', '6:3:1 选题与排期', '吧台口播与脚本', '音乐改编与 AI MV'];

const samples = [
  ['下周先拍哪四条', groups[1], '按 6:3:1 排一下下周四条。', '先排两条歌：大吧台唱《孙大剩》今昔两版，《安定》留给一把吉他。再拍一条热歌点评和一条淘老磁带。6:3:1 按十条算，剩下六条再补四条歌和两条口播。'],
  ['两百块去兰州', groups[2], '把两百块去兰州写成五步口播。', '先问观众兜里剩两百块还敢不敢去陌生地方。再讲去了兰州却一度以为是敦煌，说当时先想把路走通，发现认岔地方后才记得开口问路。末尾留一句：现在先问路，到了就唱首歌。'],
  ['吧台切片复盘', groups[0], '大吧台的副歌值得接着拍吗？', '先对照同样发布时长的几条数据，再做决定。下一条保留同一句副歌，做两种开头，听众能更快听见亮哥的声音。'],
  ['苦中作乐的口气', groups[2], '怎么写搬家不显得卖惨？', '别急着数难处。先说纸箱里装的那几盘磁带，带一句亮哥自己会笑的话，再给观众听一段真正舍不得扔的歌。'],
  ['给《值得》做个小样', groups[3], '给《值得》想一段木吉他小样。', '选副歌的一句，第一遍只用木吉他，第二遍同一句加一个低声部。吧台暖灯下用亮哥的真声试唱，先听句尾有没有更松。'],
];

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function save(sessions) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify({ sessions }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function read() {
  let source;
  try {
    source = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const now = Date.now();
    const sessions = samples.map(([title, group, prompt, text], i) => {
      const date = new Date(now - i * 3600e3).toISOString();
      return { id: randomUUID(), title, group, pinned: i === 0, threadId: null, model: null,
        createdAt: date, updatedAt: date, example: true,
        messages: [{ id: randomUUID(), prompt, model: null, items: [{ itemId: 'example', text }], activity: [], done: true, example: true }] };
    });
    save(sessions);
    return sessions;
  }
  const store = JSON.parse(source);
  if (!Array.isArray(store?.sessions)) throw new Error('Invalid session store');
  return store.sessions;
}

function find(sessions, id) {
  if (typeof id !== 'string' || !idPattern.test(id)) fail(400, '会话编号无效。');
  const session = sessions.find(entry => entry.id === id);
  if (!session) fail(404, '找不到这条会话。');
  return session;
}

export function getAgentSession(id) {
  return find(read(), id);
}

function label(value, name, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) fail(400, `${name}请填 1–${maxLength} 个字。`);
  return value.trim();
}

function modelSlug(model) {
  if (model == null || model === '') return null;
  if (typeof model !== 'string' || !/^[a-z\d][a-z\d._-]{0,95}$/i.test(model)) fail(400, '模型名称无效。');
  return model;
}

function groupName(group) {
  if (group === undefined || group === '') return groups[0];
  if (!groups.includes(group)) fail(400, '请选择已有的会话分组。');
  return group;
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) fail(415, '请发送 JSON。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) fail(413, '会话资料太长。');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {}
  fail(400, '会话请求格式有误。');
}

function json(res, status, data) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

export async function agentSessions(req, res, url) {
  try {
    if (req.method === 'GET') {
      const sessions = read();
      // A server restart may interrupt a saved turn before the last write.
      for (const session of sessions) {
        for (const message of session.messages) {
          if (!message.done && !inProgress.has(message.id)) {
            message.done = true;
            message.error = '上次回复中途结束，可以接着聊。';
          }
        }
      }
      json(res, 200, { sessions });
    } else if (req.method === 'POST') {
      const body = await readBody(req);
      if (body.projectId != null) agentProjectDirectory(body.projectId);
      const now = new Date().toISOString();
      const session = {
        id: randomUUID(), title: body.title === undefined ? '新对话' : label(body.title, '标题', 80),
        group: groupName(body.group),
        pinned: body.projectId == null, projectId: body.projectId ?? null, threadId: null,
        model: modelSlug(body.model), messages: [], example: false,
        createdAt: now, updatedAt: now,
      };
      save([session, ...read()]);
      json(res, 201, { session });
    } else if (req.method === 'PATCH') {
      const body = await readBody(req);
      const sessions = read();
      const session = find(sessions, url.searchParams.get('id'));
      if (body.title !== undefined) session.title = label(body.title, '标题', 80);
      if (body.group !== undefined) session.group = groupName(body.group);
      if (body.pinned !== undefined) {
        if (typeof body.pinned !== 'boolean') fail(400, '置顶值无效。');
        session.pinned = body.pinned;
      }
      if (body.model !== undefined) session.model = modelSlug(body.model);
      session.updatedAt = new Date().toISOString();
      save(sessions);
      json(res, 200, { session });
    } else if (req.method === 'DELETE') {
      const sessions = read();
      const { id } = find(sessions, url.searchParams.get('id'));
      save(sessions.filter(session => session.id !== id));
      json(res, 200, { id });
    } else {
      res.setHeader('allow', 'GET, POST, PATCH, DELETE');
      fail(405, '会话请求方法不支持。');
    }
  } catch (error) {
    json(res, error.status || 500, { error: error.status ? error.message : '暂时读写不了本机对话。' });
  }
}

export function beginAgentTurn(id, expectedThreadId, prompt, { model, reasoningEffort, sandbox }) {
  const sessions = read();
  const session = find(sessions, id);
  if (session.threadId !== expectedThreadId) fail(409, '这条会话刚更新，请刷新后接着聊。');
  const messageId = randomUUID();
  if (!session.messages.length && session.title === '新对话') session.title = [...prompt.replace(/\s+/g, ' ')].slice(0, 36).join('');
  session.model = model;
  session.reasoningEffort = reasoningEffort;
  session.updatedAt = new Date().toISOString();
  session.messages.push({ id: messageId, prompt, model, reasoningEffort, sandbox, items: [], activity: [], done: false });
  save(sessions);
  inProgress.add(messageId);
  return messageId;
}

export function patchAgentTurn(id, turnId, threadId, result) {
  try {
    const sessions = read();
    const session = sessions.find(entry => entry.id === id);
    const message = session?.messages.find(entry => entry.id === turnId);
    if (!message) return null;
    if (threadId !== undefined) session.threadId = threadId;
    if (result) {
      Object.assign(message, result, { done: true });
      session.updatedAt = new Date().toISOString();
    }
    save(sessions);
    return session;
  } finally {
    if (result) inProgress.delete(turnId);
  }
}
