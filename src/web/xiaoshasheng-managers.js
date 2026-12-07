const xiaoshashengManagers = (() => {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const statuses = { running: '运行中', success: '成功', failed: '失败' };
  const efforts = { low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高', ultra: '超高' };
  const modes = { manual: '手动', daily: '每天', weekly: '每周', interval: '固定间隔' };
  const permissions = { 'read-only': '只读分析', 'danger-full-access': '完全访问' };
  let mounted;
  let hooks;
  let dialog;
  let screen;
  let poll;

  async function request(route, method = 'GET', id, body) {
    const url = '/api/agent/' + route + (id ? '?id=' + encodeURIComponent(id) : '');
    const response = await fetch(url, { method, ...(body !== undefined && {
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '操作失败。');
    return data;
  }

  function error(message) {
    const note = dialog?.querySelector('[data-manage-error]');
    if (dialog?.open && note) note.textContent = message;
    else toast(message);
  }

  function show(title, html, options = {}) {
    clearTimeout(poll);
    screen = options;
    dialog.querySelector('h3').textContent = title;
    dialog.querySelector('[data-manage-content]').innerHTML = html;
    dialog.querySelector('[data-manage-error]').textContent = '';
    if (!dialog.open) dialog.showModal();
    options.ready?.(dialog);
  }

  function actions(...buttons) {
    return '<div class="agent-manage-actions">' + buttons.join('') + '</div>';
  }

  function button(label, action, id = '', primary = false) {
    return '<button type="button" class="btn' + (primary ? ' pri' : '') + '" data-manage-action="' + action +
      '"' + (id ? ' data-manage-id="' + esc(id) + '"' : '') + '>' + esc(label) + '</button>';
  }

  function submit(label = '保存') {
    return '<button type="submit" class="btn pri">' + label + '</button>';
  }

  function field(label, markup) {
    return '<label>' + label + markup + '</label>';
  }

  const input = (name, value = '', extra = '') => '<input name="' + name + '" value="' + esc(value) + '" ' + extra + '>';
  const textarea = (name, value = '', rows = 6, extra = '') =>
    '<textarea name="' + name + '" rows="' + rows + '" ' + extra + '>' + esc(value) + '</textarea>';
  const option = (value, title, current) => '<option value="' + esc(value) + '"' + (String(value) === String(current ?? '') ? ' selected' : '') + '>' + esc(title) + '</option>';
  const select = (name, rows, value) => '<select name="' + name + '">' + rows.map(([key, label]) => option(key, label, value)).join('') + '</select>';
  const checkbox = (name, label, on) => '<label class="agent-manage-check"><input type="checkbox" name="' + name + '"' +
    (on ? ' checked' : '') + '>' + label + '</label>';
  const form = (markup, extra = '') => '<form class="agent-manage-form" ' + extra + '>' + markup + '</form>';
  const projects = () => [['', '不指定项目'], ...hooks.getProjects().map(project => [project.id, project.name])];
  const groups = () => [['', '未归类'], ...hooks.getGroups().map(group => [group.name, group.name])];
  const skills = () => [['', '不指定技能'], ...hooks.getSkills().map(skill => [skill.id, skill.displayTitle])];
  const modelChoices = data => data.models.filter(model => model.selectable).map(model => [model.slug, model.title]);
  const fieldValue = (data, key) => String(data.get(key) ?? '');

  function modelDefaults(editor, catalog, current) {
    const model = editor.elements.model || editor.elements.defaultModel;
    const effort = editor.elements.reasoningEffort || editor.elements.defaultEffort;
    if (!model || !effort) return;
    const update = value => {
      const choice = catalog.models.find(item => item.slug === model.value);
      effort.innerHTML = (choice?.reasoningEfforts || []).map(level => option(level, efforts[level] || level,
        choice.reasoningEfforts.includes(value) ? value : choice.defaultReasoningEffort)).join('');
    };
    update(current);
    model.addEventListener('change', () => update(effort.value));
  }

  function openEntity(kind, item) {
    const group = kind === 'groups';
    const label = group ? '专题' : '项目';
    let heading = item ? '管理' + label : '新建' + label;
    const name = item?.name || '';
    const remove = item ? button(group ? '删除专题' : '移除文件夹绑定', 'remove') : '';
    show(heading, form(
      field(label + '名称', input('name', name, 'required maxlength="80"')) +
      (item && !group ? '<p class="note">桌面 / ' + esc(item.path) + '</p>' : '') +
      actions(remove, submit())), {
      submit: async data => {
        await request(kind, item ? 'PATCH' : 'POST', item?.id, { name: fieldValue(data, 'name') });
        await hooks.refreshHistory();
        dialog.close();
      },
      remove: async () => {
        if (!confirm(group ? '删除这个专题？其中的会话会变为未归类。' : '移除这个项目的工作台绑定？磁盘中的文件夹和会话都会保留。')) return;
        await request(kind, 'DELETE', item.id);
        await hooks.refreshHistory();
        dialog.close();
      },
    });
  }

  function openSession(item) {
    show('管理会话', form(
      field('会话标题', input('title', item.title, 'required maxlength="80"')) +
      field('项目文件夹', select('projectId', projects(), item.projectId)) +
      field('专题', select('group', groups(), item.group)) +
      actions(submit('保存会话'))), {
      submit: async data => {
        const { session } = await request('sessions', 'PATCH', item.id, {
          title: fieldValue(data, 'title'), projectId: fieldValue(data, 'projectId') || null, group: fieldValue(data, 'group') || null,
        });
        hooks.updateSession(session);
        dialog.close();
      },
    });
  }

  function openSkills() {
    const rows = hooks.getSkills();
    show('技能管理', actions(button('新建技能', 'new'), button('导入 .md', 'import')) +
      '<div class="agent-skill-drop" data-manage-drop>拖入 .md 文件</div><div class="agent-manage-list">' + rows.map(skill =>
        button(skill.displayTitle, 'edit', skill.id)).join('') + '</div>', {
      new: () => openSkill(),
      import: () => fileInput().click(),
      edit: id => openSkill(rows.find(skill => skill.id === id)),
    });
  }

  function fileInput() {
    return mounted.querySelector('[data-manage-skill-file]');
  }

  function openSkill(skill, imported) {
    const editing = !!skill;
    const name = skill?.filename || imported?.name || '';
    show(editing ? '编辑技能' : imported ? '导入技能' : '新建技能', form(
      field(editing || imported ? '文件名' : '技能名称', input('filename', name,
        (editing || imported ? 'readonly ' : 'required ') + 'maxlength="104"')) +
      field('技能正文', textarea('content', skill?.content ?? imported?.content ?? '', 13, 'required placeholder="# 技能名称"')) +
      actions(editing ? button('删除技能', 'remove') : '', editing ? button('用于此聊天', 'select') : '', submit())), {
      submit: async data => {
        const content = fieldValue(data, 'content');
        const body = editing ? { content } : { content, [imported ? 'filename' : 'name']: fieldValue(data, 'filename') };
        const response = await request('skills', editing ? 'PATCH' : 'POST', skill?.id, body);
        await hooks.refreshSkills();
        toast('技能已保存，下轮对话即时生效');
        openSkill(response.skill);
      },
      select: () => {
        hooks.chooseSkill(skill);
        dialog.close();
      },
      remove: async () => {
        if (!confirm('删除这个技能文件？')) return;
        if (skill.builtin && !confirm('这是预装技能，确认删除「' + skill.displayTitle + '」？')) return;
        await request('skills', 'DELETE', skill.id);
        await hooks.refreshSkills();
        openSkills();
      },
    });
  }

  async function importSkill(file) {
    if (!file || !/\.md$/i.test(file.name)) throw new Error('请选择或拖入一个 .md 文件。');
    if (file.size > 256 * 1024) throw new Error('单个技能不能超过 256 KB。');
    openSkill(null, { name: file.name, content: await file.text() });
  }

  async function openSettings() {
    const [current, catalog] = await Promise.all([request('settings'), request('models')]);
    const { settings, engine } = current;
    show('小沙僧设置', form(
      '<div class="agent-manage-columns">' +
      field('默认模型', select('defaultModel', modelChoices(catalog), settings.defaultModel)) +
      field('默认思考强度', select('defaultEffort', [], settings.defaultEffort)) +
      field('默认访问权限', select('defaultSandbox', Object.entries(permissions), settings.defaultSandbox)) +
      checkbox('includeWorkbenchData', '附带最新看板数据', settings.includeWorkbenchData) +
      '</div>' +
      field('补充指令', textarea('customInstructions', settings.customInstructions, 3)) +
      field('白亮人设 · Markdown', textarea('personaText', settings.personaText, 8)) +
      field('Codex CLI 路径覆盖', input('cliPath', settings.cliPath, 'placeholder="留空自动探测"')) +
      '<div class="agent-manage-connection"><span>' + esc(engine.version || '尚未找到 Codex CLI') + '</span><code>' +
        esc(engine.executable || '') + '</code><p role="status" data-manage-connection></p></div>' +
      actions(button('测试连接', 'test'), submit('保存设置'))), {
      ready: el => modelDefaults(el.querySelector('form'), catalog, settings.defaultEffort),
      submit: async data => {
        const body = Object.fromEntries(data);
        body.includeWorkbenchData = data.has('includeWorkbenchData');
        if (!body.defaultModel) {
          delete body.defaultModel;
          delete body.defaultEffort;
        }
        const result = await request('settings', 'PATCH', null, body);
        await hooks.syncSettings(result.settings);
        dialog.close();
        toast('设置已保存，下轮对话生效');
      },
      test: async () => {
        const node = dialog.querySelector('[data-manage-connection]');
        node.textContent = '正在测试当前已保存的连接…';
        const result = await request('settings/test', 'POST');
        node.textContent = result.message + (result.models ? ' 已识别 ' + result.models + ' 个聊天模型。' : '') +
          (result.detail ? ' ' + result.detail : '');
      },
    });
  }

  function dateText(value) {
    return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
  }

  function scheduleLabel(schedule) {
    if (schedule.type === 'manual') return '手动';
    if (schedule.type === 'interval') return '每 ' + schedule.minutes + ' 分钟';
    return (schedule.type === 'weekly' ? days[schedule.weekday] : '每天') + ' ' + schedule.time;
  }

  let refreshAutomation = 0;
  async function openAutomations(taskId) {
    const generation = ++refreshAutomation;
    const [list, logs] = await Promise.all([request('automations'), request('automations/runs', 'GET', taskId)]);
    if (generation !== refreshAutomation) return;
    const { tasks } = list;
    const { runs } = logs;
    show('自动化', actions(button('新建自动化', 'new', '', true)) +
      '<p class="note">调度时区 Asia/Taipei</p><div class="agent-manage-list">' + tasks.map(task =>
        '<div class="agent-automation-row"><div><strong>' + esc(task.name) + '</strong><small>' +
          esc(scheduleLabel(task.schedule)) + ' · ' + (statuses[task.lastStatus] || '尚未执行') + '</small></div>' +
        actions(button(task.enabled ? '停用' : '启用', 'toggle', task.id), button('编辑', 'edit', task.id),
          button('立即运行', 'run', task.id), button('日志', 'history', task.id)) + '</div>').join('') +
      '</div><div class="agent-manage-log"><h4>' + (taskId ? '任务执行记录' : '最近执行记录') + '</h4>' +
      (taskId ? actions(button('查看全部', 'all')) : '') +
      (runs.length ? runs.map(run => '<details><summary>' + esc(run.name) + ' · ' + esc(dateText(run.startedAt)) + ' · ' +
        esc(statuses[run.status] || run.status) + '</summary><p class="note">' +
        esc(run.durationMs != null ? '耗时 ' + (run.durationMs / 1000).toFixed(1) + ' 秒' : '执行进行中') + '</p>' +
        '<pre>' + esc(run.output || run.error?.message || '') + '</pre>' +
        (run.error?.detail ? '<small>' + esc(run.error.detail) + '</small>' : '') +
        (run.status === 'success' ? actions(button('转成对话继续聊', 'chat', run.id)) : '') + '</details>').join('') : '<p class="note">还没有执行记录。</p>') +
      '</div>', {
      new: () => editAutomation(),
      edit: id => editAutomation(tasks.find(task => task.id === id)),
      history: openAutomations,
      all: () => openAutomations(),
      toggle: async id => {
        const task = tasks.find(row => row.id === id);
        await request('automations', 'PATCH', id, { enabled: !task.enabled });
        await openAutomations(taskId);
      },
      run: async id => {
        await request('automations/run', 'POST', id);
        await openAutomations(id);
      },
      chat: async id => {
        const { session } = await request('automations/runs', 'POST', id);
        dialog.close();
        hooks.openSession(session);
      },
    });
    dialog.dataset.automations = 'true';
    if (tasks.some(task => task.lastStatus === 'running')) {
      poll = setTimeout(() => {
        if (!dialog.open || dialog.dataset.automations !== 'true') return;
        const expanded = [...dialog.querySelectorAll('.agent-manage-log details')].map(node => node.open);
        openAutomations(taskId).then(() => [...dialog.querySelectorAll('.agent-manage-log details')].forEach((node, i) => { node.open = expanded[i] || false; })).catch(e => error(e.message));
      }, 2200);
    }
  }

  async function editAutomation(task) {
    refreshAutomation++;
    const catalog = await request('models');
    const schedule = task?.schedule || { type: 'manual' };
    show(task ? '编辑自动化' : '新建自动化', form(
      field('名称', input('name', task?.name, 'required maxlength="80"')) +
      field('任务指令', textarea('prompt', task?.prompt, 5, 'required maxlength="6000"')) +
      '<div class="agent-manage-columns">' +
      field('调度方式', select('type', Object.entries(modes), schedule.type)) +
      field('时间', input('time', schedule.time || '10:00', 'type="time"')) +
      field('星期', select('weekday', days.map((day, i) => [i, day]), schedule.weekday ?? 1)) +
      field('间隔分钟', input('minutes', schedule.minutes || 60, 'type="number" min="1" max="1440"')) +
      field('技能', select('skillId', skills(), task?.skillId)) +
      field('项目', select('projectId', projects(), task?.projectId)) +
      field('模型', select('model', modelChoices(catalog), task?.model || catalog.defaultModel)) +
      field('思考强度', select('reasoningEffort', [], task?.reasoningEffort)) +
      field('访问权限', select('sandbox', Object.entries(permissions), task?.sandbox ?? 'read-only')) +
      checkbox('enabled', '启用定时调度', task?.enabled ?? true) +
      '</div>' + actions(button('返回', 'back'), task ? button('删除自动化', 'remove') : '', submit())), {
      ready: el => {
        const editor = el.querySelector('form');
        modelDefaults(editor, catalog, task?.reasoningEffort ?? catalog.defaultEffort);
        const update = () => {
          const type = editor.elements.type.value;
          editor.elements.time.closest('label').hidden = !['weekly', 'daily'].includes(type);
          editor.elements.weekday.closest('label').hidden = type !== 'weekly';
          editor.elements.minutes.closest('label').hidden = type !== 'interval';
        };
        editor.elements.type.addEventListener('change', update);
        update();
      },
      submit: async data => {
        const { type, time, weekday, minutes, ...body } = Object.fromEntries(data);
        body.schedule = { type, time, weekday: Number(weekday), minutes: Number(minutes) };
        body.enabled = data.has('enabled');
        await request('automations', task ? 'PATCH' : 'POST', task?.id, body);
        await openAutomations();
      },
      back: () => openAutomations(),
      remove: async () => {
        if (!confirm('删除这条自动化？已生成的运行记录会保留。')) return;
        await request('automations', 'DELETE', task.id);
        await openAutomations();
      },
    });
    delete dialog.dataset.automations;
  }

  function mount(root, config) {
    mounted = root;
    hooks = config;
    dialog = root.querySelector('[data-manage-dialog]');
    dialog.addEventListener('close', () => { clearTimeout(poll); refreshAutomation++; delete dialog.dataset.automations; });
    dialog.addEventListener('click', async event => {
      const action = event.target.closest('[data-manage-action]');
      if (!action) return;
      if (action.dataset.manageAction === 'close') return dialog.close();
      const handler = screen?.[action.dataset.manageAction];
      if (!handler) return;
      action.disabled = true;
      try { await handler(action.dataset.manageId); }
      catch (e) { error(e.message); }
      finally { if (action.isConnected) action.disabled = false; }
    });
    dialog.addEventListener('submit', async event => {
      event.preventDefault();
      if (!screen?.submit) return;
      const submitter = event.submitter;
      if (submitter) submitter.disabled = true;
      try { await screen.submit(new FormData(event.target)); }
      catch (e) { error(e.message); }
      finally { if (submitter?.isConnected) submitter.disabled = false; }
    });
    fileInput().addEventListener('change', event => {
      const [file] = event.target.files;
      event.target.value = '';
      if (file) importSkill(file).catch(e => error(e.message));
    });
    root.addEventListener('dragover', event => {
      if (event.target.closest('[data-manage-drop], #agent-toolbox') && Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault();
    });
    root.addEventListener('drop', event => {
      if (!event.target.closest('[data-manage-drop], #agent-toolbox')) return;
      event.preventDefault();
      importSkill(event.dataTransfer.files[0]).catch(e => error(e.message));
    });
  }

  return { mount, openEntity, openSession, openSkills, openSkill, openSettings, openAutomations, pickFile: () => fileInput().click() };
})();
