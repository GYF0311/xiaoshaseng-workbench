import fs from 'node:fs';
import path from 'node:path';
import { contextFile, fail, writeText } from './agent-store.mjs';

const directory = contextFile('skills');
const maxBytes = 256 * 1024;
const builtinNames = {
  '01-选题策展-631': '下周拍什么',
  '02-吧台口播脚本': '吧台说故事',
  '03-人设体检与防跑偏': '校准亮哥的口气',
  '04-看板数据分析与止损建议': '收工看数据',
  '05-AI改歌与MV创意': '老歌新唱',
};

function validId(id) {
  if (typeof id !== 'string' || !/^[\p{L}\p{N}_-][\p{L}\p{N}_ .-]{0,99}$/u.test(id) || id.includes('..') || /[. ]$/.test(id)) {
    fail(400, '技能文件名只能使用文字、数字、空格、连字符、下划线和单个点。');
  }
  return id;
}

function storedSkill(id) {
  const filename = id + '.md';
  const file = path.join(directory, filename);
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stats = fs.fstatSync(fd);
    if (!stats.isFile() || stats.size > maxBytes) return null;
    const content = fs.readFileSync(fd, 'utf8');
    const title = content.match(/^#\s+(.+)$/m)?.[1]?.trim() || id;
    const description = content.match(/^##\s+适用场景[^\S\n]*\r?\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m)?.[1]?.trim().replace(/\s+/g, ' ') || '';
    const builtin = Object.hasOwn(builtinNames, id);
    return { id, filename, title, description, content, builtin, displayTitle: builtin ? builtinNames[id] : title.replace(/^Skill\s*\d+\s*[:：]\s*/i, '') };
  } catch (error) {
    if (['ENOENT', 'ELOOP'].includes(error.code)) return null;
    throw error;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function listAgentSkills() {
  fs.mkdirSync(directory, { recursive: true });
  return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map(entry => entry.name.slice(0, -3)).sort()
    .map(id => {
      try { return storedSkill(validId(id)); }
      catch (error) { if (!error.status) throw error; return null; }
    }).filter(Boolean);
}

export function getAgentSkill(id) {
  const skill = storedSkill(validId(id));
  if (!skill) fail(404, '找不到这个技能。');
  return skill;
}

export function changeAgentSkill(method, id, body = {}) {
  if (method === 'POST') {
    const source = body.filename ?? body.name;
    if (typeof source !== 'string') fail(400, '请填写技能名称或导入 .md 文件。');
    if (body.filename && !/\.md$/i.test(source)) fail(400, '请选择 .md 文件。');
    id = validId(source.normalize('NFC').trim().replace(/\.md$/i, ''));
  } else getAgentSkill(id);
  const file = path.join(directory, id + '.md');
  if (method === 'DELETE') {
    fs.unlinkSync(file);
    return { id };
  }
  if (typeof body.content !== 'string' || !body.content.trim()) fail(400, '请填写技能正文。');
  if (Buffer.byteLength(body.content) > maxBytes) fail(413, '单个技能不能超过 256 KB。');
  fs.mkdirSync(directory, { recursive: true });
  try { writeText(file, body.content, { exclusive: method === 'POST' }); }
  catch (error) {
    if (error.code === 'EEXIST') fail(409, '已经有同名技能，请另起一个名称。');
    throw error;
  }
  return getAgentSkill(id);
}
