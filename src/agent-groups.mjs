import { randomUUID } from 'node:crypto';
import { contextFile, fail, readStore, requiredText, writeStore } from './agent-store.mjs';

const file = contextFile('groups.json');
export const defaultAgentGroups = ['日常运营与复盘', '6:3:1 选题与排期', '吧台口播与脚本', '音乐改编与 AI MV'];

export function listAgentGroups() {
  return readStore(file, () => {
    const groups = defaultAgentGroups.map(name => ({ id: randomUUID(), name }));
    writeStore(file, groups);
    return groups;
  });
}

export function agentGroupName(value, { useDefault = false } = {}) {
  const groups = listAgentGroups();
  if (value == null || value === '') return useDefault ? groups[0]?.name || null : null;
  const group = groups.find(row => row.id === value || row.name === value);
  if (!group) fail(400, '请选择已有的专题。');
  return group.name;
}

export function changeAgentGroup(method, id, body, transferSessions) {
  const groups = listAgentGroups();
  const group = method === 'POST' ? { id: randomUUID() } : groups.find(row => row.id === id);
  if (!group) fail(404, '这个专题已找不到。');
  const oldName = group.name;
  if (method !== 'DELETE') {
    const name = requiredText(body.name, '专题名称', 80);
    if (groups.some(row => row.id !== group.id && row.name === name)) fail(409, '已有同名专题。');
    group.name = name;
  }
  const next = method === 'POST' ? [...groups, group] : method === 'DELETE' ? groups.filter(row => row.id !== id) : groups;
  const undo = oldName && (method === 'DELETE' || oldName !== group.name) && transferSessions(oldName, method === 'DELETE' ? null : group.name);
  try { writeStore(file, next); }
  catch (error) { undo?.(); throw error; }
  return group;
}
