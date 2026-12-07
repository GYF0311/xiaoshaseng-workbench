import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { contextFile, desktopDir, fail, readStore, requiredText, writeStore } from './agent-store.mjs';

const file = contextFile('projects.json');

function folders(relative = '') {
  if (typeof relative !== 'string' || relative.includes('\0') || path.isAbsolute(relative) ||
      relative.split('/').some(part => part.startsWith('.'))) fail(400, '请选择桌面里的文件夹。');
  try {
    const desktop = fs.realpathSync(desktopDir || path.join(os.homedir(), 'Desktop'));
    const cwd = fs.realpathSync(path.resolve(desktop, relative));
    if (!(cwd === desktop || cwd.startsWith(desktop + path.sep)) || !fs.statSync(cwd).isDirectory()) {
      fail(400, '请选择桌面里的文件夹。');
    }
    return { desktop, cwd, relative: path.relative(desktop, cwd) };
  } catch (error) {
    if (error.status) throw error;
    if (['EACCES', 'EPERM'].includes(error.code)) fail(403, '系统未允许小沙僧访问桌面。');
    fail(404, '找不到桌面文件夹，请重新选择。');
  }
}

export function browseAgentFolders(relative) {
  const folder = folders(relative);
  try {
    const collator = new Intl.Collator('zh-Hans', { numeric: true });
    const entries = fs.readdirSync(folder.cwd, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.endsWith('.app'))
      .map(entry => ({ name: entry.name, path: path.join(folder.relative, entry.name) }))
      .sort((a, b) => collator.compare(a.name, b.name));
    return { path: folder.relative, entries };
  } catch (error) {
    if (['EACCES', 'EPERM'].includes(error.code)) fail(403, '系统未允许小沙僧读取这个文件夹。');
    throw error;
  }
}

export function listAgentProjects() {
  return readStore(file, []);
}

export function changeAgentProject(method, id, body, detachSessions) {
  const projects = listAgentProjects();
  const project = projects.find(row => row.id === id);
  if (!project) fail(404, '找不到这个工作台项目。');
  if (method === 'PATCH') {
    project.name = requiredText(body.name, '项目名称', 100);
    writeStore(file, projects);
    return project;
  }
  const undo = detachSessions(id);
  try { writeStore(file, projects.filter(row => row.id !== id)); }
  catch (error) { undo?.(); throw error; }
  return project;
}

export function agentProjectDirectory(projectId) {
  const project = listAgentProjects().find(row => row.id === projectId);
  if (!project) fail(404, '找不到这个项目，请重新选择桌面文件夹。');
  return folders(project.path).cwd;
}

export function addAgentProject({ path: relative, name } = {}) {
  const folder = folders(relative);
  const projects = listAgentProjects();
  let created;
  let selected = folder;
  try {
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 100 || /[\/\\:\x00-\x1f]/.test(name) || name.trim().startsWith('.')) {
        fail(400, '请输入一个可用的文件夹名称。');
      }
      const target = path.join(folder.cwd, name.trim());
      fs.mkdirSync(target);
      created = target;
      selected = folders(path.relative(folder.desktop, target));
    } else if (!folder.relative) {
      fail(400, '请选择桌面下的一个文件夹作为项目。');
    }
    const existing = projects.find(project => project.path === selected.relative);
    if (existing) return existing;
    const project = { id: randomUUID(), name: path.basename(selected.cwd), path: selected.relative };
    writeStore(file, [...projects, project]);
    return project;
  } catch (error) {
    if (created) {
      try { fs.rmdirSync(created); } catch {}
    }
    if (error.code === 'EEXIST') fail(409, '这里已有同名文件或文件夹，可以直接添加已有文件夹。');
    if (['EACCES', 'EPERM'].includes(error.code)) fail(403, '系统未允许小沙僧在这里创建文件夹。');
    throw error;
  }
}
