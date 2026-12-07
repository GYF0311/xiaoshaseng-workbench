import fs from 'node:fs';
import path from 'node:path';
import { contextFile, fail, readStore, writeStore, writeText } from './agent-store.mjs';

const file = contextFile('settings.json');
const persona = contextFile('persona/bailiang-persona.md');
export const supportedAgentModels = [
  'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-luna',
];
export const agentEfforts = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
export const agentSandboxes = ['read-only', 'danger-full-access'];
const defaults = {
  defaultModel: supportedAgentModels[0],
  defaultEffort: 'low',
  defaultSandbox: 'read-only',
  includeWorkbenchData: true,
  customInstructions: '',
  cliPath: '',
};

export function readAgentSettings() {
  return { ...defaults, ...readStore(file, {}) };
}

export function readAgentPersona() {
  try { return fs.readFileSync(persona, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

export function patchAgentSettings(body, { validateCli, validateChoice } = {}) {
  const current = readAgentSettings();
  const next = { ...current };
  for (const key of Object.keys(defaults)) {
    if (Object.hasOwn(body, key)) next[key] = body[key];
  }
  if (!supportedAgentModels.includes(next.defaultModel)) fail(400, '请选择官方聊天模型。');
  if (!agentEfforts.includes(next.defaultEffort)) fail(400, '请选择有效的思考强度。');
  if (!agentSandboxes.includes(next.defaultSandbox)) fail(400, '请选择有效的访问权限。');
  if (typeof next.includeWorkbenchData !== 'boolean') fail(400, '看板数据开关无效。');
  if (typeof next.customInstructions !== 'string' || Buffer.byteLength(next.customInstructions) > 24000) fail(400, '自定义指令不能超过 24 KB。');
  if (typeof next.cliPath !== 'string' || next.cliPath.length > 2048 || (next.cliPath.trim() && !path.isAbsolute(next.cliPath.trim()))) {
    fail(400, '请输入 Codex CLI 的绝对路径，或留空自动探测。');
  }
  next.cliPath = next.cliPath.trim();
  if (next.cliPath && next.cliPath !== current.cliPath) validateCli?.(next.cliPath);
  if (body.defaultModel !== undefined || body.defaultEffort !== undefined) {
    next.defaultEffort = validateChoice?.(next.defaultModel, next.defaultEffort) || next.defaultEffort;
  }
  let originalPersona;
  if (Object.hasOwn(body, 'personaText')) {
    if (typeof body.personaText !== 'string' || Buffer.byteLength(body.personaText) > 256 * 1024) fail(400, '人设正文不能超过 256 KB。');
    originalPersona = readAgentPersona();
    if (body.personaText !== originalPersona) {
      fs.mkdirSync(path.dirname(persona), { recursive: true });
      writeText(persona, body.personaText);
    }
  }
  try { writeStore(file, next); }
  catch (error) {
    if (originalPersona !== undefined && body.personaText !== originalPersona) writeText(persona, originalPersona);
    throw error;
  }
  return next;
}
