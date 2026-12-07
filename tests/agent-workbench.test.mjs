import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { after, test } from 'node:test';

function fakeProgram() {
  const fs = require('node:fs');
  const { randomUUID } = require('node:crypto');
  if (process.argv.includes('--version')) { console.log('codex-cli 99.0.0'); process.exit(0); }
  fs.appendFileSync(process.env.XIAOSHASHENG_TEST_LOG, 'started\n');
  const send = value => process.stdout.write(JSON.stringify(value) + '\n');
  const model = (name, levels) => ({ model: name, displayName: name, defaultReasoningEffort: 'low',
    supportedReasoningEfforts: levels.map(reasoningEffort => ({ reasoningEffort })) });
  require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
    const { id, method, params } = JSON.parse(line);
    const response = result => send({ id, result });
    if (method === 'initialize') response({});
    if (method === 'account/read') response({ account: { type: 'chatgpt' }, requiresOpenaiAuth: true });
    if (method === 'model/list') response({ data: [
      model('gpt-6.2-sol', ['low', 'ultra']), model('gpt-6-luna', ['low', 'high', 'ultra']), { ...model('gpt-reserve', ['low']), hidden: true },
    ] });
    if (method === 'thread/start' || method === 'thread/resume') response({ thread: { id: params.threadId || randomUUID() } });
    if (method === 'turn/start') {
      const { threadId } = params;
      const turnId = randomUUID();
      const text = params.input[0].text;
      if (text.includes('FORCE_FAKE_EXIT')) process.exit(17);
      const out = text.match(/marker=(\w+)/)?.[1] || text.match(/只回复「([^」]+)」/)?.[1] || 'ok';
      const notify = (name, data) => send({ method: name, params: { threadId, turnId, ...data } });
      response({ turn: { id: turnId } });
      setTimeout(() => {
        notify('turn/started', { turn: { id: turnId } });
        notify('item/agentMessage/delta', { itemId: 'text', delta: out });
        notify('item/completed', { item: { id: 'text', type: 'agentMessage', text: out } });
        notify('turn/completed', { turn: { id: turnId, status: 'completed', items: [] } });
      }, 12);
    }
  });
}

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoshasheng-test-'));
const desktop = path.join(fixture, 'Desktop');
const context = path.join(fixture, 'context');
const codexHome = path.join(fixture, 'codex');
const fakeCli = path.join(fixture, 'codex-test');
const probeLog = path.join(fixture, 'app-server.log');
for (const dir of [desktop, context, codexHome, path.join(context, 'persona')]) fs.mkdirSync(dir);
fs.writeFileSync(path.join(context, 'persona', 'bailiang-persona.md'), '原始人设');
fs.writeFileSync(path.join(codexHome, 'config.toml'), '[mcp_servers.fixture]\ncommand="unused"\n');
fs.writeFileSync(fakeCli, '#!/usr/bin/env node\n(' + fakeProgram.toString() + ')();\n', { mode: 0o700 });
process.env.CODEX_HOME = codexHome;
process.env.CODEX_CLI_PATH = fakeCli;
process.env.XIAOSHASHENG_CONTEXT_DIR = context;
process.env.XIAOSHASHENG_DESKTOP_DIR = desktop;
process.env.XIAOSHASHENG_TEST_LOG = probeLog;
const { disabledMcpArgs, closeAgentCodex } = await import('../src/agent-codex.mjs');
const { runAgentTurn, providerError } = await import('../src/agent-chat.mjs');
const { serveAgentRoute } = await import('../src/agent-routes.mjs');
const { agentScheduleDue, normalizeAgentSchedule } = await import('../src/agent-automations.mjs');

const send = (res, status, value, type, extras) => {
  res.writeHead(status, { 'content-type': type || 'application/json', ...extras });
  res.end(JSON.stringify(value));
};
const server = http.createServer((req, res) => serveAgentRoute(req, res, new URL(req.url, 'http://localhost'), {
  send, workbench: async () => ({ board: { fans: 123 } }),
}));
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const host = 'http://127.0.0.1:' + server.address().port + '/api/agent/';
async function api(route, method = 'GET', body, status = 200) {
  const response = await fetch(host + route, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}
const id = value => '?id=' + encodeURIComponent(value);
after(async () => {
  closeAgentCodex();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(fixture, { recursive: true, force: true });
});

test('Codex isolates MCP, filters official models, normalizes efforts and reuses its process across concurrent threads', async () => {
  assert.deepEqual(disabledMcpArgs('[mcp_servers.foo.env]\n[mcp_servers.foo]\n[mcp_servers."with.dot"]\n[unrelated]'),
    ['-c', 'mcp_servers.foo.enabled=false', '-c', 'mcp_servers."with.dot".enabled=false']);
  const denied = providerError(new Error('Websocket failed 403, token=abc'));
  assert.equal(denied.code, 'access_denied');
  assert.ok(!denied.detail.includes('abc'));
  const { models, defaultModel } = await api('models');
  assert.equal(defaultModel, 'gpt-6.2-sol');
  assert.deepEqual(models.map(row => row.slug), ['gpt-6.2-sol', 'gpt-6-luna']);
  assert.deepEqual(models[1].reasoningEfforts, ['low', 'high']);
  const first = await Promise.all(['一', '二'].map(word => runAgentTurn({ model: 'gpt-6-luna', reasoningEffort: 'ultra', message: '请只回复「' + word + '」' })));
  assert.notEqual(first[0].threadId, first[1].threadId);
  assert.deepEqual(first.map(turn => turn.items[0].text), ['一', '二']);
  assert.equal(first[0].reasoningEffort, 'low');
  const again = await runAgentTurn({ threadId: first[0].threadId, message: '请只回复「三」' });
  assert.equal(again.threadId, first[0].threadId);
  assert.equal(fs.readFileSync(probeLog, 'utf8'), 'started\n');
});

test('project and topic CRUD migrate session assignments and preserve the on-disk directory', async () => {
  const { project } = await api('projects', 'POST', { path: '', name: '项目一' }, 201);
  assert.ok(fs.existsSync(path.join(desktop, '项目一')));
  assert.equal((await api('projects', 'POST', { path: '项目一' }, 201)).project.id, project.id);
  const { group } = await api('groups', 'POST', { name: '测试专题' }, 201);
  const { session } = await api('sessions', 'POST', { title: '测试会话' }, 201);
  await api('sessions' + id(session.id), 'PATCH', { title: '修改后的标题', projectId: project.id, group: group.name });
  await api('projects' + id(project.id), 'PATCH', { name: '显示名称' });
  await api('groups' + id(group.id), 'PATCH', { name: '新专题名' });
  const history = async () => (await api('sessions')).sessions.find(s => s.id === session.id);
  assert.deepEqual([(await history()).title, (await history()).projectId, (await history()).group], ['修改后的标题', project.id, '新专题名']);
  await api('projects' + id(project.id), 'DELETE');
  await api('groups' + id(group.id), 'DELETE');
  assert.equal((await history()).projectId, null);
  assert.equal((await history()).group, null);
  assert.ok(fs.existsSync(path.join(desktop, '项目一')));
});

test('Markdown skills enforce paths and byte limits and inject the latest saved content', async () => {
  await api('skills', 'POST', { filename: '../secret.md', content: 'ignored' }, 400);
  await api('skills', 'POST', { filename: 'oversize.md', content: '大'.repeat(100000) }, 413);
  const { skill } = await api('skills', 'POST', { filename: '验收导入.md', content: '# 验收技能\nmarker=before' }, 201);
  await api('skills' + id(skill.id), 'PATCH', { content: '# 验收修改\nmarker=after' });
  assert.equal((await runAgentTurn({ message: '用这个技能', selectedSkill: skill.id })).items[0].text, 'after');
  await api('skills' + id(skill.id), 'DELETE');
  assert.equal((await api('skills')).skills.length, 0);
});

test('settings persist persona and supplemental instructions and test its configured CLI', async () => {
  const saved = await api('settings', 'PATCH', { personaText: '# 已更改人设', customInstructions: 'marker=settings_live',
    defaultModel: 'gpt-6-luna', defaultEffort: 'ultra', includeWorkbenchData: false });
  assert.equal(saved.settings.defaultEffort, 'low');
  assert.equal((await api('settings')).settings.personaText, '# 已更改人设');
  assert.equal((await api('settings/test', 'POST')).ok, true);
  const turn = await runAgentTurn({ message: '检查配置' }, { workbench: async () => { throw new Error('board must not be read'); } });
  assert.equal(turn.model, 'gpt-6-luna');
  assert.equal(turn.items[0].text, 'settings_live');
  await api('settings', 'PATCH', { customInstructions: '', includeWorkbenchData: true });
});

test('automation evaluates Taiwan time, saves output and converts a completed run to a continued chat', async () => {
  const time = Date.parse('2026-12-07T02:00:12Z');
  const weekly = { enabled: true, createdAt: '2026-11-01T00:00:00Z', schedule: normalizeAgentSchedule({ type: 'weekly', weekday: 1, time: '10:00' }) };
  const key = agentScheduleDue(weekly, time);
  assert.equal(key, '2026-12-07T10:00');
  assert.equal(agentScheduleDue({ ...weekly, lastScheduleKey: key }, time + 30000), null);
  const { task } = await api('automations', 'POST', { name: '运行测试', schedule: 'manual', prompt: '请只回复「任务成功」' }, 201);
  await api('automations' + id(task.id), 'PATCH', { enabled: false });
  await api('automations' + id(task.id), 'PATCH', { enabled: true });
  const { run } = await api('automations/run' + id(task.id), 'POST', null, 202);
  let row;
  for (let i = 0; i < 30; i++) {
    row = (await api('automations/runs' + id(task.id))).runs[0];
    if (row?.status !== 'running') break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(row.status, 'success');
  assert.equal(row.id, run.id);
  assert.equal(row.output, '任务成功');
  const { session } = await api('automations/runs' + id(row.id), 'POST', null, 201);
  assert.equal(session.threadId, row.threadId);
  assert.equal(session.messages[0].items[0].text, row.output);
  await api('automations' + id(task.id), 'DELETE');
  assert.equal((await api('automations/runs' + id(task.id))).runs[0].output, '任务成功');
});

test('a crashed transport fails the interrupted turn and reconnects for the next request', async () => {
  const failed = await runAgentTurn({ message: 'FORCE_FAKE_EXIT' });
  assert.equal(failed.error.code, 'codex_closed');
  const recovered = await runAgentTurn({ message: '请只回复「恢复」' });
  assert.equal(recovered.items[0].text, '恢复');
  assert.equal(fs.readFileSync(probeLog, 'utf8'), 'started\nstarted\n');
});
