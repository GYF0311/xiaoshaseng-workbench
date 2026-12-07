import { agentChat, agentModels, modelEffort, testAgentConnection } from './agent-chat.mjs';
import { codexVersion, resolveAgentCodex } from './agent-codex.mjs';
import { addAgentProject, browseAgentFolders, changeAgentProject, listAgentProjects } from './agent-projects.mjs';
import { changeAgentGroup, listAgentGroups } from './agent-groups.mjs';
import { changeAgentSkill, listAgentSkills } from './agent-skills.mjs';
import { patchAgentSettings, readAgentPersona, readAgentSettings } from './agent-settings.mjs';
import { agentSessions, migrateAgentSessions } from './agent-sessions.mjs';
import { automationRunToChat, changeAgentAutomation, listAgentAutomationRuns, listAgentAutomations, runAgentAutomation } from './agent-automations.mjs';
import { fail, readAgentBody } from './agent-store.mjs';

const crud = ['GET', 'POST', 'PATCH', 'DELETE'];
const routeMethods = {
  models: ['GET'], skills: crud, chat: ['POST'], sessions: crud, projects: crud, folders: ['GET'], groups: crud,
  automations: crud, 'automations/run': ['POST'], 'automations/runs': ['GET', 'POST'],
  settings: ['GET', 'PATCH'], 'settings/test': ['POST'],
};
export const agentRoutes = Object.keys(routeMethods).map(route => '/api/agent/' + route);

function settingsPayload() {
  const settings = readAgentSettings();
  return { settings: { ...settings, personaText: readAgentPersona() }, engine: resolveAgentCodex(settings.cliPath) };
}

export async function serveAgentRoute(req, res, url, { send, workbench }) {
  const route = url.pathname.slice('/api/agent/'.length);
  const method = req.method;
  const methods = routeMethods[route];
  if (!methods.includes(method)) return send(res, 405, { error: '请求方法不支持。' }, undefined, { allow: methods.join(', ') });
  try {
    const id = url.searchParams.get('id');
    if (route === 'chat') return agentChat(req, res, { workbench });
    if (route === 'sessions') return agentSessions(req, res, url);
    if (route === 'models') return send(res, 200, await agentModels({ refresh: url.searchParams.has('refresh') }));
    if (route === 'folders') return send(res, 200, browseAgentFolders(url.searchParams.get('path') ?? ''));
    if (route === 'settings/test') return send(res, 200, await testAgentConnection());
    if (route === 'automations/run') return send(res, 202, { run: runAgentAutomation(id, { workbench }).run });
    if (route === 'automations/runs') {
      return send(res, method === 'GET' ? 200 : 201, method === 'GET' ? { runs: listAgentAutomationRuns(id) } : { session: automationRunToChat(id) });
    }
    if (method === 'GET') {
      const response = {
        skills: () => ({ skills: listAgentSkills() }),
        projects: () => ({ projects: listAgentProjects() }),
        groups: () => ({ groups: listAgentGroups() }),
        automations: listAgentAutomations,
        settings: settingsPayload,
      };
      return send(res, 200, response[route]());
    }

    const body = method === 'DELETE' ? {} : await readAgentBody(req, ['skills', 'settings'].includes(route) ? 2 * 1024 * 1024 : 32 * 1024);
    const status = method === 'POST' ? 201 : 200;
    if (route === 'skills') return send(res, status, { skill: changeAgentSkill(method, id, body) });
    if (route === 'projects') {
      const project = method === 'POST' ? addAgentProject(body) :
        changeAgentProject(method, id, body, previous => migrateAgentSessions('projectId', previous, null));
      return send(res, status, { project });
    }
    if (route === 'groups') {
      const group = changeAgentGroup(method, id, body, (previous, next) => migrateAgentSessions('group', previous, next));
      return send(res, status, { group });
    }
    if (route === 'automations') return send(res, status, { task: await changeAgentAutomation(method, id, body) });
    if (route === 'settings') {
      const models = body.defaultModel !== undefined || body.defaultEffort !== undefined ? await agentModels() : null;
      patchAgentSettings(body, {
        validateCli: file => { if (!codexVersion(file)) fail(400, '该路径无法运行 Codex CLI。'); },
        validateChoice: models?.models.length ? (model, effort) => modelEffort(models, model, effort) : undefined,
      });
      return send(res, 200, settingsPayload());
    }
  } catch (error) {
    if (!error.status) console.error('[小沙僧] 路由失败', url.pathname, error.message);
    return send(res, error.status || 500, { error: error.status ? error.message : '小沙僧暂时无法完成操作。',
      ...(error.code && error.status && { code: error.code }) });
  }
}
