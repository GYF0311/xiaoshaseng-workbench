import { randomUUID } from 'node:crypto';
import { runAgentTurn, resolveAgentTurn, providerError } from './agent-chat.mjs';
import { agentProjectDirectory } from './agent-projects.mjs';
import { getAgentSkill } from './agent-skills.mjs';
import { sessionFromAutomation } from './agent-sessions.mjs';
import { contextFile, fail, readStore, requiredText, writeStore } from './agent-store.mjs';

const file = contextFile('automations.json');
const active = new Set();
const timezone = 'Asia/Taipei';
const timeFormat = new Intl.DateTimeFormat('en', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function initialTasks() {
  const now = new Date().toISOString();
  return [
    ['抓热歌定选题', 1, '10:00', '根据本周看板和白亮风格整理下一周热歌选题。标明哪些热点仍需人工核实，给出三个开头。'],
    ['拍摄前检查', 3, '11:00', '根据目前日历和档案，写一份今天在大吧台拍摄前的执行检查单。'],
    ['切片整理', 4, '14:00', '根据看板和档案，建议三条切片的钩子、出入点与标题。'],
    ['看板复盘与止损', 5, '17:00', '复盘最近一周的看板，列出值得继续的内容、应停止尝试的内容，以及下周一个验证指标。'],
  ].map(([name, weekday, time, prompt]) => ({
    id: randomUUID(), name, enabled: true, schedule: { type: 'weekly', weekday, time }, prompt,
    skillId: null, projectId: null, model: 'gpt-6.2-sol', reasoningEffort: 'low', sandbox: 'read-only',
    createdAt: now, enabledAt: now, lastRunAt: null, lastStatus: null,
  }));
}

function load() {
  return readStore(file, () => {
    const data = { tasks: initialTasks(), runs: [] };
    writeStore(file, data);
    return data;
  });
}

function save(data) {
  const recent = data.runs.slice(0, 30);
  data.runs = [...recent, ...data.runs.slice(30).filter(run => run.status === 'running')];
  writeStore(file, data);
}

export function normalizeAgentSchedule(value) {
  if (value === 'manual') value = { type: 'manual' };
  if (!value || typeof value !== 'object') fail(400, '请选择一个调度方式。');
  const { type, time, weekday, minutes } = value;
  if (type === 'manual') return { type };
  if (type === 'interval' && Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) return { type, minutes };
  if (typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    if (type === 'daily') return { type, time };
    if (type === 'weekly' && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) return { type, weekday, time };
  }
  fail(400, '调度时间无效，请检查星期、时间或间隔分钟数。');
}

function zonedMinute(ts) {
  const parts = Object.fromEntries(timeFormat.formatToParts(ts).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute, weekday: weekdays.indexOf(parts.weekday) };
}

export function agentScheduleDue(task, now = Date.now()) {
  if (!task.enabled || task.schedule.type === 'manual') return null;
  if (task.schedule.type === 'interval') {
    const start = Math.max(...[task.lastRunAt, task.enabledAt, task.createdAt].filter(Boolean).map(Date.parse));
    return Number.isFinite(start) && now - start >= task.schedule.minutes * 60000 ? String(start) : null;
  }
  for (const ts of [now, now - 30000]) {
    const local = zonedMinute(ts);
    const key = local.date + 'T' + local.time;
    if (local.time === task.schedule.time && (task.schedule.type !== 'weekly' || task.schedule.weekday === local.weekday) &&
        key !== task.lastScheduleKey && ts >= Date.parse(task.enabledAt || task.createdAt)) return key;
  }
  return null;
}

function taskById(data, id) {
  const task = data.tasks.find(row => row.id === id);
  if (!task) fail(404, '找不到这条自动化。');
  return task;
}

export function listAgentAutomations() {
  return { tasks: load().tasks, timezone };
}

export async function changeAgentAutomation(method, id, body = {}) {
  if (method === 'DELETE') {
    const data = load();
    const task = taskById(data, id);
    if (active.has(id)) fail(409, '等这轮自动化结束后再删除。');
    data.tasks = data.tasks.filter(row => row.id !== id);
    save(data);
    return task;
  }
  const before = method === 'POST' ? null : taskById(load(), id);
  const record = { ...before, ...Object.fromEntries(['name', 'prompt', 'enabled', 'schedule', 'skillId', 'projectId', 'model',
    'reasoningEffort', 'sandbox'].filter(key => Object.hasOwn(body, key)).map(key => [key, body[key]])) };
  record.name = requiredText(record.name, '自动化名称', 80);
  record.prompt = requiredText(record.prompt, '自动化指令', 6000);
  record.schedule = normalizeAgentSchedule(record.schedule ?? 'manual');
  record.enabled ??= true;
  if (typeof record.enabled !== 'boolean') fail(400, '请设置有效的启停状态。');
  record.projectId ||= null;
  record.skillId ||= null;
  if (record.skillId) getAgentSkill(record.skillId);
  if (record.projectId) agentProjectDirectory(record.projectId);
  // An existing task can always be paused, even when the selected provider has gone offline.
  if (!before || ['model', 'reasoningEffort', 'sandbox'].some(key => Object.hasOwn(body, key))) {
    Object.assign(record, await resolveAgentTurn(record));
  }
  const data = load();
  const now = new Date().toISOString();
  if (before) {
    const latest = taskById(data, id);
    if (latest.updatedAt !== before.updatedAt) fail(409, '这条自动化已更新，请刷新后再保存。');
    for (const key of ['lastRunAt', 'lastStatus', 'lastScheduleKey']) record[key] = latest[key];
    if (record.enabled && (!before.enabled || JSON.stringify(record.schedule) !== JSON.stringify(before.schedule))) {
      record.enabledAt = now;
      record.lastScheduleKey = null;
    }
    data.tasks[data.tasks.findIndex(row => row.id === id)] = record;
  } else {
    Object.assign(record, { id: randomUUID(), createdAt: now, enabledAt: now, lastRunAt: null, lastStatus: null });
    data.tasks.push(record);
  }
  record.updatedAt = now;
  save(data);
  return record;
}

export function listAgentAutomationRuns(taskId) {
  return load().runs.filter(run => !taskId || run.taskId === taskId || run.id === taskId).slice(0, 30);
}

export function automationRunToChat(id) {
  const run = load().runs.find(row => row.id === id);
  if (!run || run.status !== 'success') fail(400, '只有成功完成的执行才能转成对话。');
  return sessionFromAutomation(run);
}

export function runAgentAutomation(id, { workbench, trigger = 'manual', scheduleKey } = {}) {
  if (active.has(id)) fail(409, '这条自动化正在执行。');
  const data = load();
  const task = taskById(data, id);
  if (trigger === 'schedule' && (!task.enabled || task.lastScheduleKey === scheduleKey)) return;
  const date = new Date().toISOString();
  const run = { id: randomUUID(), taskId: id, name: task.name, model: task.model, reasoningEffort: task.reasoningEffort,
    projectId: task.projectId, prompt: task.prompt, trigger, startedAt: date, status: 'running' };
  data.runs.unshift(run);
  task.lastRunAt = date;
  task.lastStatus = 'running';
  if (scheduleKey) task.lastScheduleKey = scheduleKey;
  save(data);
  active.add(id);
  const completion = (async () => {
    let result;
    try {
      result = await runAgentTurn({ ...task, message: task.prompt, selectedSkill: task.skillId }, { workbench });
    } catch (error) {
      result = { error: providerError(error) };
    }
    try {
      const data = load();
      const row = data.runs.find(entry => entry.id === run.id);
      Object.assign(row, result, { status: result.error ? 'failed' : 'success', finishedAt: new Date().toISOString(),
        durationMs: Date.now() - Date.parse(date), output: (result.items || []).map(item => item.text).join('\n\n') });
      const latest = data.tasks.find(entry => entry.id === id);
      if (latest) latest.lastStatus = row.status;
      save(data);
      return row;
    } finally { active.delete(id); }
  })();
  completion.catch(error => console.error('[小沙僧自动化] 执行结果保存失败', error.message));
  return { run, completion };
}

export function startAgentAutomations(workbench) {
  const data = load();
  const interrupted = data.runs.filter(run => run.status === 'running' && !active.has(run.taskId));
  for (const run of interrupted) {
    run.status = 'failed';
    run.finishedAt = new Date().toISOString();
    run.durationMs = Date.now() - Date.parse(run.startedAt);
    run.error = { message: '服务重启造成执行中断。' };
    const task = data.tasks.find(row => row.id === run.taskId);
    if (task?.lastStatus === 'running') task.lastStatus = 'failed';
  }
  if (interrupted.length) save(data);
  function tick() {
    try {
      for (const task of load().tasks) {
        const scheduleKey = agentScheduleDue(task);
        if (scheduleKey && !active.has(task.id)) runAgentAutomation(task.id, { workbench, trigger: 'schedule', scheduleKey });
      }
    } catch (error) { console.error('[小沙僧自动化] 调度检查失败', error.message); }
  }
  tick();
  const interval = setInterval(tick, 30000);
  interval.unref();
  return () => clearInterval(interval);
}
