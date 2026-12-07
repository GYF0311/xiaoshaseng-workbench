const xiaoshashengAgent = (() => {
  const defaultPhoto = '/static/xiaoshasheng-bar.jpg';
  const photoKey = 'xiaoshasheng.agent.photo';
  const modelKey = 'xiaoshasheng.agent.model';
  const effortKey = 'xiaoshasheng.agent.effort';
  const sessionKey = 'xiaoshasheng.agent.session';
  const groups = {
    review: '日常运营与复盘', plan: '6:3:1 选题与排期',
    script: '吧台口播与脚本', music: '音乐改编与 AI MV',
  };
  const effortNames = { none: '无', minimal: '最低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高', ultra: '超高' };
  const lanes = ['音乐主线', '口播与音乐点评', 'Vlog 与挑战'];
  const prompts = [
    '介绍一下你自己，以及你能帮亮哥做哪些事',
    '结合现在大屏、流量和档案里的数据，帮我做一次复盘和止损建议',
    '看一眼日历当前排期，按 6:3:1 给我补下周 4 条拍摄选题',
    '用兜里 200 块去兰州的故事，按 5 步法写一条大吧台口播脚本',
  ];
  const icon = (path) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const icons = {
    plus: icon('M12 5v14M5 12h14'),
    prompt: icon('M7 17l10-10M7 7h10v10'),
    image: icon('M4 7h16v13H4zM8 7l2-3h4l2 3M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'),
    send: icon('M12 19V5M6 11l6-6 6 6'),
    search: icon('M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5'),
    folder: icon('M3 6h7l2 2h9v11H3z'),
    chat: icon('M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-4A7.5 7.5 0 1 1 20 11.5z'),
    pin: icon('m15 3 6 6-4 1-3 5-3 .5L6 11l.5-3 5-3 1-2ZM10 14l-6 6'),
    edit: icon('m4 16 11-11 4 4L8 20H4zm9-9 4 4M4 20h16'),
    upload: icon('M12 16V4M7 9l5-5 5 5M4 14v6h16v-6'),
    trash: icon('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5'),
    left: icon('M3 5h18v14H3zM9 5v14'),
    right: icon('M3 5h18v14H3zM15 5v14'),
    clock: icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2'),
    tools: icon('M4 7h16v13H4zM8 7V5h8v2M4 12h16'),
    settings: icon('M4 7h16m-16 5h16m-16 5h16M8 5v4m8 1v4m-6 1v4'),
    down: icon('m6 9 6 6 6-6'),
    check: icon('m5 12 4 4L19 6'),
  };

  function readStorage(key) {
    try { return localStorage.getItem(key); }
    catch { return null; }
  }

  const photo = readStorage(photoKey);
  const state = {
    photo: /^data:image\/jpeg;base64,/.test(photo || '') ? photo : defaultPhoto,
    upload: 0,
    catalog: null,
    skills: null,
    model: readStorage(modelKey) || '',
    effort: readStorage(effortKey) || '',
    sessions: null,
    sessionError: '',
    sessionId: null,
    projects: [],
    groups: [],
    group: null,
    projectId: null,
    search: '',
    leftClosed: false,
    rightClosed: false,
    picker: '',
    sandbox: 'read-only',
    selectedSkill: '',
    threadId: null,
    messages: [],
    draft: '',
    active: null,
  };
  let mounted;
  let catalogRequest;
  let sessionRequest;
  let folderRequest = 0;
  let folderMode;
  let folderPath = '';
  let renderPending;
  let loadedDefaults = false;

  function profileRatio() {
    const entries = xiaoshasheng.plans();
    const counts = lanes.map(lane => entries.filter(entry => entry.kind === lane).length);
    const total = counts.reduce((sum, count) => sum + count, 0);
    const ratio = total ? counts.map(count => Number((count / total * 100).toFixed(1))) : [60, 30, 10];
    return `<div class="ph agent-monitor-head"><h3>内容配比</h3><span class="note">${total ? `本机排期 ${total} 条` : '下一轮 10 条计划'}</span></div>
      <div class="comp-bar agent-ratio" role="img" aria-label="${ratio.join(' / ')}">${ratio.map((value, i) => `<i class="agent-lane-${i}" style="flex:${value};min-width:0"></i>`).join('')}</div>
      <div class="agent-ratio-labels">${ratio.map((value, i) => `<span><i class="agent-lane-${i}"></i>${value}% ${lanes[i]}</span>`).join('')}</div>
      ${total ? '<small>目标 60% 音乐、30% 口播和点评、10% 日常</small>' : ''}`;
  }

  const skillLabel = skill => skill.displayTitle || skill.title.replace(/^Skill\s*\d+\s*[:：]\s*/i, '');
  const currentSession = () => state.sessions?.find(session => session.id === state.sessionId);
  const sessionEndpoint = (id) => '/api/agent/sessions' + (id ? '?id=' + encodeURIComponent(id) : '');

  function relativeTime(value) {
    const days = (Date.now() - Date.parse(value)) / 864e5;
    if (!Number.isFinite(days)) return '';
    if (days >= 2) return Math.floor(days) + 'd';
    if (days >= 1) return '昨天';
    if (days >= 1 / 24) return Math.floor(days * 24) + 'h';
    return days >= 1 / 1440 ? Math.floor(days * 1440) + 'm' : 'now';
  }

  function sessionGroup(prompt, skill) {
    if (/^01|选题|排期|6[：:]3[：:]1/.test(skill || prompt)) return groups.plan;
    if (/^02|口播|脚本|采访|兰州/.test(skill || prompt)) return groups.script;
    if (/^05|改编|\bMV\b|老歌|编曲/i.test(skill || prompt)) return groups.music;
    return groups.review;
  }

  function sessionTitle(prompt) {
    const title = prompt.trim().split(/\r?\n/)[0].replace(/^(?:请|麻烦|帮我|看一眼)+/, '').replace(/\s+/g, ' ');
    const letters = [...(title || '新对话')];
    return letters.slice(0, 28).join('') + (letters.length > 28 ? '…' : '');
  }

  async function sessionChange(method, id, values) {
    const response = await fetch(sessionEndpoint(id), {
      method, ...(values && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '会话操作失败');
    return result;
  }

  function saveSession(session) {
    state.sessions = [session, ...(state.sessions || []).filter(row => row.id !== session.id)];
    drawHistory();
  }

  async function loadGroups() {
    state.groups = (await api('/api/agent/groups')).groups;
    drawHistory();
  }

  async function refreshSkills() {
    state.skills = (await api('/api/agent/skills')).skills;
    if (!state.skills.some(skill => skill.id === state.selectedSkill)) state.selectedSkill = '';
    drawSkills();
    updateControls();
  }

  function selectSkill(skill) {
    state.selectedSkill = skill.id;
    const input = mounted.querySelector('[data-agent-input]');
    input.value = state.draft || '用「' + skillLabel(skill) + '」帮我';
    state.draft = input.value;
    updateControls();
    requestAnimationFrame(() => input.focus());
  }

  async function applySavedSettings(settings) {
    try { localStorage.removeItem(modelKey); localStorage.removeItem(effortKey); } catch {}
    await loadCatalog(true);
    state.sandbox = settings.defaultSandbox;
    state.model = modelsForUI().find(model => model.slug === settings.defaultModel)?.slug || state.model;
    state.effort = settings.defaultEffort;
    updateControls();
  }

  async function loadProjects() {
    try {
      state.projects = (await api('/api/agent/projects')).projects;
      if (mounted?.isConnected) mounted.querySelector('[data-agent-project-error]').textContent = '';
      drawHistory();
      updateControls();
    } catch (error) {
      if (mounted?.isConnected) mounted.querySelector('[data-agent-project-error]').textContent = error.message;
    }
  }

  function folderDialog() {
    return mounted.querySelector('[data-agent-folder-dialog]');
  }

  async function browseFolders(relative = '') {
    const generation = ++folderRequest;
    const dialog = folderDialog();
    const items = dialog.querySelector('[data-agent-folder-list]');
    const error = dialog.querySelector('[data-agent-folder-error]');
    const confirm = dialog.querySelector('[data-agent-folder-confirm]');
    confirm.disabled = true;
    items.textContent = '正在读取桌面…';
    error.textContent = '';
    try {
      const result = await api('/api/agent/folders?path=' + encodeURIComponent(relative));
      if (generation !== folderRequest || !dialog.open) return;
      folderPath = result.path;
      const parent = folderPath.split('/').slice(0, -1).join('/');
      dialog.querySelector('[data-agent-folder-path]').textContent = folderPath ? '桌面 / ' + folderPath : '桌面';
      items.innerHTML = (folderPath ? `<button type="button" data-agent-browse="${esc(parent)}">↑ 上一级</button>` : '') +
        (result.entries.map(entry => `<button type="button" data-agent-browse="${esc(entry.path)}">${icons.folder}<span>${esc(entry.name)}</span></button>`).join('') ||
          '<p>这里没有子文件夹。</p>');
      confirm.disabled = folderMode !== 'create' && !folderPath;
    } catch (e) {
      if (generation !== folderRequest || !dialog.open) return;
      items.textContent = '';
      error.textContent = e.message;
    }
  }

  function openFolders(mode) {
    const dialog = folderDialog();
    folderMode = mode;
    folderPath = '';
    dialog.querySelector('[data-agent-folder-title]').textContent = mode === 'create' ? '新建文件夹' : '添加桌面文件夹';
    const name = dialog.querySelector('[data-agent-folder-name]');
    name.value = '';
    name.required = mode === 'create';
    name.disabled = mode !== 'create';
    name.closest('label').hidden = mode !== 'create';
    const confirm = dialog.querySelector('[data-agent-folder-confirm]');
    confirm.textContent = mode === 'create' ? '创建并使用' : '使用这个文件夹';
    dialog.showModal();
    browseFolders();
  }

  async function finishProject(dialog) {
    const confirm = dialog.querySelector('[data-agent-folder-confirm]');
    const name = dialog.querySelector('[data-agent-folder-name]');
    confirm.disabled = true;
    try {
      const response = await fetch('/api/agent/projects', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: folderPath, ...(folderMode === 'create' && { name: name.value }) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '暂时无法添加文件夹。');
      const project = data.project;
      state.projects = [...state.projects.filter(row => row.id !== project.id), project];
      dialog.close();
      selectSession(null, project.id);
      mounted.querySelector('[data-agent-input]').focus();
    } catch (error) {
      dialog.querySelector('[data-agent-folder-error]').textContent = error.message;
      confirm.disabled = false;
    }
  }

  function loadSessions() {
    if (sessionRequest) return sessionRequest;
    state.sessionError = '';
    drawHistory();
    sessionRequest = api(sessionEndpoint()).then(data => {
      state.sessions = data.sessions;
      const current = currentSession();
      if (current) {
        state.projectId = current.projectId || null;
        state.group = current.group || null;
      }
      const previous = readStorage(sessionKey);
      if (previous && !state.sessionId && !state.draft && mounted?.isConnected) selectSession(previous);
    }).catch(error => {
      state.sessionError = error.message;
    }).finally(() => {
      sessionRequest = null;
      drawHistory();
      updateControls();
    });
    return sessionRequest;
  }

  function hydrate(turn) {
    return { ...turn, items: new Map((turn.items || []).map(item => [item.itemId, item.text])),
      activity: new Map((turn.activity || []).map(activity => [activity.id, activity])) };
  }

  function selectSession(id, projectId = null, group = null) {
    const session = state.sessions?.find(row => row.id === id);
    state.sessionId = session?.id || null;
    state.projectId = session?.projectId || projectId;
    state.group = session?.group || group;
    try {
      if (session) localStorage.setItem(sessionKey, session.id);
      else localStorage.removeItem(sessionKey);
    } catch {}
    state.threadId = session?.threadId || null;
    state.messages = (session?.messages || []).map(hydrate);
    if (session && state.active?.sessionId === session.id && !state.active.saved) state.messages.push(state.active);
    const preferred = session?.model || readStorage(modelKey);
    if (modelsForUI().some(model => model.slug === preferred)) state.model = preferred;
    state.effort = session?.reasoningEffort || readStorage(effortKey) || state.catalog?.defaultEffort || '';
    state.draft = '';
    state.selectedSkill = '';
    mounted.querySelector('[data-agent-input]').value = '';
    drawHistory();
    drawMessages(true);
    updateControls();
  }

  function drawHistory() {
    if (!mounted?.isConnected) return;
    const list = mounted.querySelector('[data-agent-history-list]');
    if (state.sessionError) {
      list.innerHTML = `<p class="agent-history-note">${esc(state.sessionError)}</p><button type="button" class="btn" data-agent-retry-sessions>重试</button>`;
      return;
    }
    if (!state.sessions) {
      list.innerHTML = '<p class="agent-history-note">正在读取会话…</p>';
      return;
    }
    const query = state.search.trim().toLowerCase();
    const filtered = state.sessions.filter(session => session.title.toLowerCase().includes(query))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const row = session => `<div class="agent-history-row${session.id === state.sessionId ? ' current' : ''}">
      <button type="button" class="agent-history-open" data-agent-open="${esc(session.id)}" title="${esc(session.title)} · ${esc(relativeTime(session.updatedAt))}" ${session.id === state.sessionId ? 'aria-current="true"' : ''}>
        <span>${esc(session.title)}</span>${session.example ? '<small>示例</small>' : ''}
      </button>
      <div class="agent-history-actions">
        <button type="button" class="agent-icon" data-agent-pin="${esc(session.id)}" title="${session.pinned ? '取消置顶' : '置顶'}" aria-label="${session.pinned ? '取消置顶' : '置顶'} ${esc(session.title)}">${icons.pin}</button>
        <button type="button" class="agent-icon" data-agent-session-edit="${esc(session.id)}" title="管理会话" aria-label="管理会话 ${esc(session.title)}">${icons.edit}</button>
        <button type="button" class="agent-icon" data-agent-delete="${esc(session.id)}" title="删除" aria-label="删除 ${esc(session.title)}">${icons.trash}</button>
      </div>
    </div>`;
    const section = (name, icon, rows) => rows.length ? `<section class="agent-history-group"><h3>${icon}${name}</h3>${rows.map(row).join('')}</section>` : '';
    const regular = filtered.filter(session => !session.projectId && !session.pinned);
    const projects = state.projects.filter(project => !query || project.name.toLowerCase().includes(query) ||
      filtered.some(session => session.projectId === project.id));
    const topics = state.groups.filter(group => !query || group.name.toLowerCase().includes(query) || regular.some(session => session.group === group.name));
    const grouping = (kind, item, rows, active) => `<section class="agent-history-group agent-project">
      <div class="agent-group-row">
        <button type="button" class="agent-project-open${active ? ' current' : ''}" data-agent-${kind}="${esc(item.id)}"
          title="${esc(item.path ? '桌面 / ' + item.path : item.name)}">${icons.folder}<span>${esc(item.name)}</span></button>
        <button type="button" class="agent-icon" data-agent-${kind}-edit="${esc(item.id)}" title="管理" aria-label="管理${kind === 'project' ? '项目' : '专题'} ${esc(item.name)}">${icons.edit}</button>
      </div>${rows.map(row).join('')}</section>`;
    list.innerHTML = section('置顶', icons.pin, filtered.filter(session => session.pinned)) +
      projects.map(project => grouping('project', project, filtered.filter(session => session.projectId === project.id && !session.pinned), project.id === state.projectId)).join('') +
      topics.map(group => grouping('group', group, regular.filter(session => session.group === group.name), !state.projectId && state.group === group.name)).join('') +
      section('未归类', icons.chat, regular.filter(session => !state.groups.some(group => group.name === session.group))) +
      (!filtered.length && !projects.length && !topics.length ? `<p class="agent-history-note">${query ? '没有找到匹配的会话或项目' : '还没有对话'}</p>` : '');
  }


  function view() {
    return `<div class="grid agent-grid" id="xiaoshasheng-agent">
      <aside class="panel agent-history" id="agent-history" aria-label="对话历史">
        <div class="ph agent-history-head"><h3>聊天</h3><button type="button" class="agent-icon" data-agent-history-toggle aria-controls="agent-history" aria-label="收起历史栏" title="收起历史栏">${icons.left}</button></div>
        <button class="btn agent-new agent-icon-btn" type="button" data-agent-new>${icons.plus}新聊天</button>
        <label class="agent-search">${icons.search}<input type="search" placeholder="搜索会话" aria-label="搜索会话" data-agent-search></label>
        <button class="agent-sidebar-entry" type="button" data-agent-skills-jump>${icons.tools}技能</button>
        <div class="agent-project-heading">
          <span>项目 / 专题</span>
          <button type="button" class="agent-icon" data-agent-add-folder aria-label="添加桌面文件夹" title="添加桌面文件夹">${icons.folder}</button>
          <button type="button" class="agent-icon" data-agent-create-folder aria-label="新建文件夹" title="新建文件夹">${icons.plus}</button>
          <button type="button" class="agent-icon" data-agent-create-group aria-label="新建专题" title="新建专题">${icons.edit}</button>
        </div>
        <p class="agent-error agent-project-error" data-agent-project-error></p>
        <div class="agent-history-list" data-agent-history-list></div>
        <button class="agent-sidebar-entry agent-settings-button" type="button" data-agent-automations>${icons.clock}自动化</button>
        <button class="agent-sidebar-entry agent-settings-button" type="button" data-agent-settings>${icons.settings}设置</button>
      </aside>
      <section class="panel agent-chat" aria-label="对话">
        <header class="ph agent-chat-head">
          <button type="button" class="agent-icon agent-reopen-history" data-agent-history-toggle aria-controls="agent-history" aria-label="展开历史栏" title="展开历史栏">${icons.left}</button>
          <div class="agent-conversation-title"><h3 data-agent-title>新对话</h3><span class="agent-working-folder" data-agent-workspace hidden></span></div>
          <div class="agent-chat-tools">
            <button type="button" class="agent-icon" data-agent-current-pin hidden aria-label="置顶当前对话" title="置顶当前对话">${icons.pin}</button>
            <button type="button" class="agent-icon" data-agent-profile-toggle aria-controls="agent-profile" aria-label="收起人设栏" title="收起人设栏">${icons.right}</button>
          </div>
        </header>
        <div class="agent-scroll" data-agent-transcript></div>
        <div class="agent-skills" data-agent-selected></div>
        <form class="agent-composer" data-agent-form>
          <label class="sr-only" for="agent-input">给小沙僧发消息</label>
          <textarea id="agent-input" rows="2" maxlength="4000" placeholder="跟小沙僧一起工作..." data-agent-input></textarea>
          <div class="agent-composer-footer">
            <div class="agent-run-options" data-agent-run-options></div>
            <div class="agent-send-actions">
              <button type="button" class="agent-send agent-send-stop" data-agent-stop title="停止" aria-label="停止" hidden>${icon('M8 8h8v8H8z')}</button>
              <button type="submit" class="agent-send" data-agent-send title="发送" aria-label="发送" disabled>${icons.send}</button>
            </div>
          </div>
        </form>
        <div class="sr-only" aria-live="polite" data-agent-status></div>
      </section>
      <aside class="panel agent-profile" id="agent-profile" aria-label="白亮人设档案">
        <div class="ph"><h3>白亮人设档案</h3><span class="note" data-agent-photo-note>${state.photo === defaultPhoto ? '吧台占位图' : '本机照片'}</span></div>
        <button type="button" class="agent-photo" aria-label="替换人设图" data-agent-photo>
          <img src="${esc(state.photo)}" alt="白亮人设配图">
          <span>${icons.image}替换人设图</span>
        </button>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="选择本地人设照片" data-agent-file hidden>
        <div class="agent-profile-desc">
          <h2>白亮 <small>亮哥</small></h2>
          <p>替不再相信自己是大圣的普通人唱歌</p>
          <div class="agent-skills"><span class="gpill">平凡英雄的二次出道</span><span class="gpill">苦中作乐</span><span class="gpill">核心受众 · 30–50 岁男性</span></div>
        </div>
        <section class="agent-monitor" data-agent-ratio aria-label="内容配比">${profileRatio()}</section>
        <section class="agent-reference agent-catalog" id="agent-toolbox" tabindex="-1" aria-label="专属能力">
          <div class="ph"><h3>专属能力</h3><span class="note" data-agent-skill-count></span>
            <button class="agent-icon" type="button" data-agent-skill-new aria-label="新建技能" title="新建技能">${icons.plus}</button>
            <button class="agent-icon" type="button" data-agent-skill-import aria-label="导入 .md" title="导入 .md">${icons.upload}</button>
          </div>
          <div data-agent-catalog></div>
        </section>
      </aside>
      <dialog class="panel agent-settings agent-folder-dialog" data-agent-folder-dialog aria-labelledby="agent-folder-title">
        <div class="ph"><h3 id="agent-folder-title" data-agent-folder-title></h3><button class="btn" type="button" data-agent-folder-cancel>取消</button></div>
        <p class="agent-folder-path" data-agent-folder-path>桌面</p>
        <div class="agent-folder-list" data-agent-folder-list></div>
        <form data-agent-folder-form>
          <label>文件夹名称 <input type="text" data-agent-folder-name maxlength="100" autocomplete="off"></label>
          <p class="agent-error" aria-live="polite" data-agent-folder-error></p>
          <button class="btn pri" type="submit" data-agent-folder-confirm disabled></button>
        </form>
      </dialog>
      <input type="file" hidden data-manage-skill-file accept=".md,text/markdown">
      <dialog class="panel agent-settings agent-manage-dialog" data-manage-dialog aria-labelledby="agent-manage-title">
        <div class="ph"><h3 id="agent-manage-title"></h3><button class="btn" type="button" data-manage-action="close">关闭</button></div>
        <div data-manage-content></div><p class="agent-error" data-manage-error aria-live="polite"></p>
      </dialog>
    </div>`;
  }

  async function loadCatalog(refresh = false) {
    if (catalogRequest) return catalogRequest;
    state.loading = true;
    updateControls();
    catalogRequest = Promise.allSettled([api('/api/agent/models' + (refresh ? '?refresh=1' : '')), api('/api/agent/skills')]).then(([models, skills]) => {
      state.catalog = models.status === 'fulfilled' ? models.value : null;
      state.catalogError = models.status === 'rejected' ? models.reason.message : models.value.catalogError || '';
      if (!loadedDefaults && state.catalog) {
        loadedDefaults = true;
        state.sandbox = state.catalog.defaultSandbox || state.sandbox;
        state.effort ||= state.catalog.defaultEffort;
      }
      state.skills = skills.status === 'fulfilled' ? skills.value.skills : null;
      state.skillError = skills.status === 'rejected' ? skills.reason.message : '';
      const modelsForChoice = modelsForUI();
      const remembered = currentSession()?.model || state.model;
      state.model = [remembered, state.catalog?.defaultModel, state.catalog?.serviceDefault, modelsForChoice.find(model => model.availability === 'verified')?.slug, modelsForChoice[0]?.slug]
        .find(slug => modelsForChoice.some(model => model.slug === slug)) || '';
      if (!state.skills?.some(skill => skill.id === state.selectedSkill)) state.selectedSkill = '';
    }).finally(() => {
      catalogRequest = null;
      state.loading = false;
      updateControls();
      drawSkills();
    });
    return catalogRequest;
  }

  function modelsForUI() {
    return state.catalog?.models?.filter(model => model.selectable !== false) || [];
  }

  function activeEffort(model) {
    if (model?.reasoningEfforts?.includes(state.effort)) return state.effort;
    return model?.defaultReasoningEffort || model?.reasoningEfforts?.[0] || '';
  }

  function effortLabel(effort, model) {
    return effort === 'xhigh' && !model?.reasoningEfforts?.includes('ultra') ? '超高' : (effortNames[effort] || effort);
  }

  function closePicker(which) {
    state.picker = '';
    drawRunOptions();
    mounted.querySelector(`[data-agent-picker="${which}"]`)?.focus();
  }

  const modelDescriptions = {
    'gpt-6.2-sol': '通用推理与创作，适合日常分析和长稿。',
    'gpt-6.2-astra': '适合多步骤推演和复杂任务。',
    'gpt-6.1-terra': '擅长读图，也能整理文档和数据。',
    'gpt-6.1-sol': '兼顾推理与速度，适合写稿和复盘。',
    'gpt-6-astra': '适合深度分析和篇幅较长的任务。',
    'gpt-6-sol': '通用模型，适合日常写作和分析。',
    'gpt-6-luna': '响应轻快，适合问答和简短写作。',
    'gpt-5.6-luna': '适合短问答和快速处理文字。',
  };

  function drawRunOptions() {
    if (!mounted?.isConnected) return;
    const options = mounted.querySelector('[data-agent-run-options]');
    const cached = state.catalog?.models || [];
    const model = modelsForUI().find(entry => entry.slug === state.model);
    const defaultModel = state.catalog?.defaultModel;
    const missing = defaultModel && !cached.some(entry => entry.slug === defaultModel);
    const list = missing ? [{ slug: defaultModel, title: defaultModel, selectable: false, availability: 'missing' }, ...cached] : cached;
    const disabled = state.active ? ' disabled' : '';
    const effort = activeEffort(model);
    const effortTitle = effortLabel(effort, model);
    const last = [...state.messages].reverse().find(turn => turn.usage && turn.model === model?.slug);
    const used = Number(last?.usage?.input_tokens);
    const limit = Number(last?.usage?.context_window || model?.contextWindow);
    const known = Number.isFinite(used) && used >= 0 && limit > 0;
    const percent = known ? Math.min(100, used / limit * 100) : 0;
    const active = state.picker;
    const chip = (id, text, icon = '', title = text) => `<button type="button" class="agent-option-chip${active === id ? ' active' : ''}" data-agent-picker="${id}" aria-expanded="${active === id}" aria-label="${esc(title)}"${text ? ` aria-description="${esc(text)}"` : ''} title="${esc(title)}"${id === 'model' || id === 'effort' || id === 'sandbox' ? disabled : ''}>${icon}${text ? `<span>${esc(text)}</span>` : ''}</button>`;
    const titles = { insert: '快捷插入', model: '选择模型', effort: '思考强度', sandbox: '访问权限', context: '对话上下文' };
    let body = '';
    if (active === 'insert') {
      const labels = ['认识小沙僧', '结合看板做复盘', '从日历排下周四条', '写兰州五步口播'];
      body = labels.map((label, i) => `<button type="button" class="agent-option-row" data-agent-insert="${i}">${icons.prompt}<span><strong>${label}</strong></span></button>`).join('');
    } else if (active === 'model') {
      const modelRow = entry => {
        const description = modelDescriptions[entry.slug] || entry.description || '';
        const badge = entry.availability === 'hidden' ? '未开放' : entry.selectable === false ? '当前账号不可用'
          : entry.slug === defaultModel ? '配置默认' : '';
        return `<button type="button" class="agent-option-row" data-agent-model="${esc(entry.slug)}" aria-pressed="${entry.slug === model?.slug}"${entry.selectable === false ? ' disabled' : ''}>
          <span><strong>${esc(entry.title || entry.slug)}</strong><small>${esc(description)}</small></span>
          ${badge ? `<em>${esc(badge)}</em>` : ''}${entry.slug === model?.slug ? icons.check : ''}
        </button>`;
      };
      const hidden = list.filter(entry => entry.hidden);
      body = list.filter(entry => !entry.hidden).map(modelRow).join('') || `<p>${esc(state.catalogError || '正在读取模型…')}</p>`;
      if (hidden.length) body += `<details class="agent-hidden-models"><summary>其他已识别模型（${hidden.length}）</summary>${hidden.map(modelRow).join('')}</details>`;
      body += '<button class="btn agent-model-refresh" type="button" data-agent-refresh-models>刷新模型列表</button>';
    } else if (active === 'effort') {
      body = (model?.reasoningEfforts || []).map(level => {
        const label = effortLabel(level, model);
        return `<button type="button" class="agent-option-row" data-agent-effort="${esc(level)}" aria-pressed="${level === effort}"><span><strong>${esc(label)}</strong></span>${level === model.defaultReasoningEffort ? '<em>默认</em>' : ''}${level === effort ? icons.check : ''}</button>`;
      }).join('') || '<p>此模型沿用自己的思考设置。</p>';
    } else if (active === 'sandbox') {
      body = [['read-only', '只读分析', '可读取资料和分析数据。'], ['danger-full-access', '完全访问', '可读取、修改本机文件及运行命令。']]
        .map(([value,label,description]) => `<button type="button" class="agent-option-row" data-agent-sandbox="${value}" aria-pressed="${value === state.sandbox}"><span><strong>${label}</strong><small>${description}</small></span>${value === state.sandbox ? icons.check : ''}</button>`).join('');
    } else if (active === 'context') {
      body = `<div class="agent-context-detail">
        <dl class="kv"><dt>资料</dt><dd>白亮人设</dd><dt>数据</dt><dd>工作台实时快照</dd><dt>专属能力</dt><dd>${state.skills?.length ?? '–'} 项</dd><dt>对话</dt><dd>${state.messages.filter(turn => turn.done).length} 轮</dd></dl>
        <div class="agent-context-usage"><span>${known ? '上轮输入' : '上下文占用'}</span><b>${known ? `${used.toLocaleString()} / ${limit.toLocaleString()} token` : '等待首轮统计'}</b></div>
        ${known ? `<div class="comp-bar" role="progressbar" aria-label="上轮上下文输入占用" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent.toFixed(1)}"><i style="flex:0 0 ${percent}%;min-width:0;background:var(--accent)"></i></div>` : ''}
      </div>`;
    }
    const ring = `<span class="agent-context-ring" style="--agent-context-used:${percent}%" aria-hidden="true"></span>`;
    options.innerHTML = chip('insert', '', icons.plus, '快捷插入') +
      chip('model', model?.title || model?.slug || '模型', icons.down, '选择模型') +
      chip('effort', effortTitle || '思考强度', icons.down, '思考强度') +
      chip('sandbox', state.sandbox === 'read-only' ? '只读分析' : '完全访问', icons.down, '访问权限') +
      chip('context', '', ring, '对话上下文') +
      (active ? `<div class="agent-option-popover agent-option-${active}" data-agent-option-panel role="dialog" aria-label="${titles[active]}" tabindex="-1"><h4>${titles[active]}</h4>${body}</div>` : '');
  }

  function updateControls() {
    if (!mounted?.isConnected) return;
    const session = currentSession();
    const title = session?.title || '新对话';
    const heading = mounted.querySelector('[data-agent-title]');
    heading.textContent = heading.title = title;
    const project = state.projects.find(row => row.id === state.projectId);
    const workspace = mounted.querySelector('[data-agent-workspace]');
    workspace.hidden = !project;
    workspace.textContent = project ? '桌面 / ' + project.path : '';
    const pin = mounted.querySelector('[data-agent-current-pin]');
    pin.hidden = !session;
    pin.setAttribute('aria-pressed', String(!!session?.pinned));
    pin.title = session?.pinned ? '取消置顶当前对话' : '置顶当前对话';
    pin.setAttribute('aria-label', pin.title);
    mounted.classList.toggle('history-closed', state.leftClosed);
    mounted.classList.toggle('profile-closed', state.rightClosed);
    const profileButton = mounted.querySelector('[data-agent-profile-toggle]');
    profileButton.title = state.rightClosed ? '展开人设栏' : '收起人设栏';
    profileButton.setAttribute('aria-label', profileButton.title);
    profileButton.setAttribute('aria-expanded', String(!state.rightClosed));
    mounted.querySelectorAll('[data-agent-history-toggle]').forEach(button => button.setAttribute('aria-expanded', String(!state.leftClosed)));
    drawRunOptions();
    updateSendButton();
    const skill = state.skills?.find(skill => skill.id === state.selectedSkill);
    mounted.querySelector('[data-agent-selected]').innerHTML = skill ? `<span class="gpill">${esc(skillLabel(skill))}</span><button class="agent-icon" type="button" data-agent-clear aria-label="取消选用">${icon('m6 6 12 12M6 18 18 6')}</button>` : '';
    mounted.querySelector('[data-agent-ratio]').innerHTML = profileRatio();
  }

  function updateSendButton() {
    const runningHere = state.active && state.active.sessionId === state.sessionId;
    const sendButton = mounted.querySelector('[data-agent-send]');
    sendButton.hidden = Boolean(runningHere);
    sendButton.disabled = Boolean(state.active) || !state.model || !state.sessions || !state.draft.trim();
    mounted.querySelector('[data-agent-stop]').hidden = !runningHere;
  }

  function drawSkills() {
    if (!mounted?.isConnected) return;
    const el = mounted.querySelector('[data-agent-catalog]');
    mounted.querySelector('[data-agent-skill-count]').textContent = state.skills ? `${state.skills.length} 个` : '';
    el.innerHTML = state.skills ? state.skills.map(skill => `<button type="button" class="agent-skill agent-option-row" data-agent-skill="${esc(skill.id)}" title="${esc(skill.description)}">
      <span><strong>${esc(skillLabel(skill))}</strong></span>${icons.prompt}
    </button>`).join('') : state.skillError ? '<button class="btn" type="button" data-agent-retry>重新读取能力</button>' : '<p class="note">正在读取专属能力…</p>';
  }

  const plansFence = /\x60{3}xiaoshasheng-plans\s*([\s\S]*?)\x60{3}/i;
  const openFence = /\x60{3}xiaoshasheng-plans[\s\S]*$/i;
  function replyText(turn) {
    return [...turn.items.values()].join('\n\n').replace(plansFence, '').replace(openFence, '').trim();
  }

  function replyPlans(turn) {
    const match = [...turn.items.values()].join('\n').match(plansFence);
    if (!match) return [];
    try {
      const entries = JSON.parse(match[1]);
      return Array.isArray(entries) ? entries.slice(0, 12).filter(row => row && typeof row.title === 'string' &&
        typeof row.body === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.day) && lanes.includes(row.kind)) : [];
    } catch { return []; }
  }

  function replyInline(value) {
    return value.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map(part => {
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return `<code>${esc(part.slice(1, -1))}</code>`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return `<strong>${esc(part.slice(2, -2))}</strong>`;
      return esc(part);
    }).join('');
  }

  function replyMarkup(text) {
    const listLine = /^\s*(?:([-+*])|(\d+)[.)])\s+(.+)$/;
    const headings = /^\s*#{1,6}\s+(.+)$/;
    const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
    return text.split(/(```[^\n]*\n[\s\S]*?(?:```|$))/).map((section, index) => {
      if (index % 2) return `<pre>${esc(section.replace(/^```[^\n]*\n|```$/g, ''))}</pre>`;
      return section.trim().split(/\n\s*\n/).map(block => {
        const lines = block.split('\n');
        if (lines.length > 1 && lines[0].includes('|') && cells(lines[1]).every(cell => /^:?-{3,}:?$/.test(cell))) {
          const row = (line, cell) => `<tr>${cells(line).map(value => `<${cell}>${replyInline(value)}</${cell}>`).join('')}</tr>`;
          return `<div class="agent-table"><table><thead>${row(lines[0], 'th')}</thead><tbody>${lines.slice(2).map(line => row(line, 'td')).join('')}</tbody></table></div>`;
        }
        if (lines.every(line => /^\s*>/.test(line))) return `<blockquote>${replyInline(lines.map(line => line.replace(/^\s*>\s?/, '')).join('\n'))}</blockquote>`;
        const parsedList = lines.map(line => line.match(listLine));
        if (parsedList.every(item => item && Boolean(item[2]) === Boolean(parsedList[0]?.[2]))) {
          const tag = parsedList[0][2] ? 'ol' : 'ul';
          return `<${tag}>${parsedList.map(item => `<li>${replyInline(item[3])}</li>`).join('')}</${tag}>`;
        }
        const heading = lines[0].match(headings);
        if (heading) return `<h4>${replyInline(heading[1])}</h4>${lines.length > 1 ? replyMarkup(lines.slice(1).join('\n')) : ''}`;
        return block ? `<p>${replyInline(block)}</p>` : '';
      }).join('');
    }).join('');
  }

  const activityStates = { started: '开始', in_progress: '进行中', updated: '进行中', completed: '完成', failed: '未完成' };

  function drawMessages(forceEnd = false) {
    if (!mounted?.isConnected) return;
    const transcript = mounted.querySelector('[data-agent-transcript]');
    const toEnd = forceEnd || transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 90;
    const expanded = new Set([...transcript.querySelectorAll('details[open]')].map(el => el.dataset.activity));
    transcript.innerHTML = state.messages.length ? state.messages.map((turn, i) => {
      const activity = [...turn.activity.values()];
      const completed = turn.done && !turn.error;
      return `<article class="agent-exchange">
        <div class="agent-user"><div>${esc(turn.prompt)}</div></div>
        <div class="agent-byline">小沙僧 <small>${turn.example ? '示例' : esc(turn.model || 'Codex')}${turn.reasoningEffort ? ` · ${esc(effortNames[turn.reasoningEffort] || turn.reasoningEffort)}` : ''}${state.active === turn ? ` · ${turn.items.size ? '正在输出' : activity.length ? '正在生成' : '正在连接'}` : ''}</small></div>
        ${activity.length ? `<details class="agent-steps" data-activity="${i}" ${expanded.has(String(i)) ? 'open' : ''}>
          <summary>处理过程 <span>${activity.length} 项</span></summary>
          <ol>${activity.map(event => `<li><b>${esc(event.title || '处理请求')}</b>${activityStates[event.status] ? ` · ${activityStates[event.status]}` : ''}</li>`).join('')}</ol>
        </details>` : ''}
        <div class="agent-reply-text">${replyMarkup(replyText(turn))}</div>
        ${turn.error ? `<p class="agent-error">${esc(turn.error)}</p>
          ${turn.detail ? `<small class="agent-error-detail">${esc(turn.detail)}</small>` : ''}
          <button class="btn" type="button" data-agent-retry-turn="${i}" ${state.active ? 'disabled' : ''}>重试这条消息</button>` : ''}
        ${completed && replyText(turn) ? `<div class="btns agent-reply-actions">
          <button class="btn" type="button" data-agent-copy="${i}">复制内容</button>
          ${replyPlans(turn).length ? `<button class="btn" type="button" data-agent-add="${i}">加入排期</button>` : ''}
        </div>` : ''}
      </article>`;
    }).join('') : '';
    if (toEnd) transcript.scrollTop = transcript.scrollHeight;
  }

  function applyEvent(turn, type, data) {
    if (state.active !== turn) return;
    const itemId = data.itemId || 'reply';
    const showing = state.sessionId === turn.sessionId;
    if (type === 'thread' && data.threadId) {
      turn.threadId = data.threadId;
      if (showing) state.threadId = data.threadId;
    }
    if (type === 'session' && data.session) {
      turn.saved = true;
      saveSession(data.session);
      if (showing) state.threadId = data.session.threadId;
    }
    if (type === 'activity') turn.activity.set(data.id || data.type, data);
    if (type === 'delta' && typeof data.text === 'string') turn.items.set(itemId, (turn.items.get(itemId) || '') + data.text);
    if (type === 'message' && typeof data.text === 'string') turn.items.set(itemId, data.text);
    if (type === 'error') {
      throw Object.assign(new Error(data.message || '这次对话没能完成。'), { code: data.code, detail: data.detail });
    }
    if (type === 'done') {
      turn.done = true;
      turn.usage = data.usage;
      if (state.catalog?.engine) state.catalog.engine.connected = true;
      if (showing && data.threadId) state.threadId = data.threadId;
    }
    if (showing && !renderPending) {
      renderPending = requestAnimationFrame(() => {
        renderPending = null;
        drawMessages();
      });
    }
  }

  async function readEvents(response, turn) {
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw Object.assign(new Error(error.error || `请求失败（${response.status}）`), { code: error.code, detail: error.detail });
    }
    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('这次没有收到回复，可以再试一次。');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop();
        for (const event of events) {
          const lines = event.split(/\r?\n/);
          const type = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
          const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
          if (type && data) applyEvent(turn, type, JSON.parse(data));
        }
        if (done) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (!turn.done) throw new Error('回复中断，可以再发一次。');
  }

  function inputDrafts() {
    // 保留这个浏览器的日历草稿，正文供本轮对话参考。
    let remaining = 24000;
    const drafts = [];
    for (const { day, title, kind, body } of xiaoshasheng.plans().slice(-50)) {
      const row = { day, title: title.slice(0, 150), kind: kind.slice(0, 40), body: body.slice(0, 450) };
      remaining -= new TextEncoder().encode(JSON.stringify(row)).length;
      if (remaining < 0) break;
      drafts.push(row);
    }
    return drafts;
  }

  async function send(text) {
    const prompt = text.trim();
    if (!prompt || !state.model || state.active || !mounted?.isConnected) return;
    const choice = modelsForUI().find(model => model.slug === state.model);
    if (!choice || !state.sessions) return;
    const selectedSkill = state.selectedSkill;
    const turn = { prompt, model: choice.slug, reasoningEffort: activeEffort(choice), sandbox: state.sandbox,
      sessionId: state.sessionId, projectId: state.projectId, threadId: state.threadId, controller: new AbortController(), activity: new Map(), items: new Map() };
    state.messages.push(turn);
    state.active = turn;
    xiaoshasheng.setAgentWorking(true);
    state.draft = '';
    mounted.querySelector('[data-agent-input]').value = '';
    mounted.querySelector('[data-agent-status]').textContent = '小沙僧正在回复';
    drawMessages();
    const transcript = mounted.querySelector('[data-agent-transcript]');
    transcript.scrollTop = transcript.scrollHeight;
    state.picker = '';
    updateControls();
    try {
      if (!turn.sessionId) {
        const inferredGroup = sessionGroup(prompt, selectedSkill);
        const group = state.group || state.groups.find(row => row.name === inferredGroup)?.name || null;
        const { session } = await sessionChange('POST', '', { title: sessionTitle(prompt), group, model: turn.model, projectId: turn.projectId });
        turn.sessionId = session.id;
        if (state.active !== turn) return;
        saveSession(session);
        if (!state.sessionId && state.messages.includes(turn)) {
          state.sessionId = session.id;
          try { localStorage.setItem(sessionKey, session.id); } catch {}
          drawHistory();
          updateControls();
        }
      }
      const response = await fetch('/api/agent/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: turn.controller.signal,
        body: JSON.stringify({ message: prompt, model: turn.model, threadId: turn.threadId, sessionId: turn.sessionId,
          ...(turn.reasoningEffort && { reasoningEffort: turn.reasoningEffort }), sandbox: turn.sandbox,
          ...(selectedSkill && { selectedSkill }), calendarDrafts: inputDrafts() }),
      });
      await readEvents(response, turn);
    } catch (error) {
      turn.error = turn.controller.signal.aborted ? '已停止' : error.message;
      turn.detail = error.detail;
      if (error.code === 'model_unavailable') {
        if (mounted?.isConnected && state.sessionId === turn.sessionId && !state.draft) {
          state.draft = prompt;
          mounted.querySelector('[data-agent-input]').value = prompt;
        }
        loadCatalog(true);
      }
    } finally {
      if (state.active === turn) {
        state.active = null;
        xiaoshasheng.setAgentWorking(false);
        drawMessages();
        updateControls();
        if (mounted?.isConnected) mounted.querySelector('[data-agent-status]').textContent = turn.error || '回复已完成';
      }
    }
  }

  async function photoData(file) {
    const valid = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!valid.includes(file.type) || file.size > 15 * 1024 * 1024) {
      throw new Error('请选择 15 MB 以内的 JPG、PNG、WebP 或 AVIF。');
    }
    const source = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = source;
      await img.decode();
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#f5f5f7';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .83);
    } finally {
      URL.revokeObjectURL(source);
    }
  }

  async function choosePhoto(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    const attempt = ++state.upload;
    try {
      const image = await photoData(file);
      if (attempt !== state.upload) return;
      state.photo = image;
      if (mounted?.isConnected) {
        const preview = mounted.querySelector('[data-agent-photo] img');
        preview.src = image;
        preview.alt = '本机替换的白亮人设图';
        mounted.querySelector('[data-agent-photo-note]').textContent = '本机照片';
      }
      try {
        localStorage.setItem(photoKey, image);
        toast('人设图已换好');
      } catch {
        toast('人设图已换好，本次打开有效');
      }
    } catch (error) {
      if (attempt === state.upload) toast(error instanceof DOMException ? '这张图读不开，换一张试试。' : error.message);
    }
  }


  function mount(root) {
    if (!root || root === mounted) return;
    mounted = root;
    const input = root.querySelector('[data-agent-input]');
    const file = root.querySelector('[data-agent-file]');
    input.value = state.draft;
    drawMessages();
    updateControls();
    drawSkills();
    if (!state.catalog && !state.catalogError) loadCatalog();
    if (!state.sessions && !state.sessionError) loadSessions();
    loadProjects();
    loadGroups().catch(error => toast(error.message));
    xiaoshashengManagers.mount(root, {
      getGroups: () => state.groups, getProjects: () => state.projects, getSkills: () => state.skills || [],
      refreshSkills, chooseSkill: selectSkill, syncSettings: applySavedSettings,
      refreshHistory: () => Promise.all([loadProjects(), loadGroups(), loadSessions()]),
      updateSession: session => {
        saveSession(session);
        if (session.id === state.sessionId) {
          state.projectId = session.projectId;
          state.group = session.group;
          drawHistory();
          updateControls();
        }
      },
      openSession: session => { saveSession(session); selectSession(session.id); },
    });
    drawHistory();
    const search = root.querySelector('[data-agent-search]');
    search.value = state.search;
    search.addEventListener('input', () => { state.search = search.value; drawHistory(); });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.picker) {
        const picker = state.picker;
        state.picker = '';
        drawRunOptions();
        root.querySelector(`[data-agent-picker="${picker}"]`)?.focus();
      }
    });
    root.addEventListener('submit', event => {
      if (event.target.matches('[data-agent-form]')) {
        event.preventDefault();
        send(input.value);
      } else if (event.target.matches('[data-agent-folder-form]')) {
        event.preventDefault();
        if (!folderDialog().querySelector('[data-agent-folder-confirm]').disabled) finishProject(folderDialog());
      }
    });
    input.addEventListener('input', () => { state.draft = input.value; updateSendButton(); });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      send(input.value);
    });
    root.addEventListener('change', event => {
      if (event.target === file) choosePhoto(file);
    });
    root.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (state.picker && !event.target.closest('[data-agent-run-options]')) {
        state.picker = '';
        drawRunOptions();
      }
      if (!button || button.disabled) return;
      if (button.matches('[data-agent-new]')) {
        selectSession(null);
        input.focus();
      } else if (button.dataset.agentPicker != null) {
        state.picker = state.picker === button.dataset.agentPicker ? '' : button.dataset.agentPicker;
        const picker = button.dataset.agentPicker;
        drawRunOptions();
        const panel = root.querySelector('[data-agent-option-panel]');
        (panel?.querySelector('button:not([disabled])') || panel || root.querySelector(`[data-agent-picker="${picker}"]`))?.focus();
      } else if (button.dataset.agentModel != null) {
        const choice = modelsForUI().find(model => model.slug === button.dataset.agentModel);
        const previous = activeEffort(modelsForUI().find(model => model.slug === state.model));
        state.model = choice.slug;
        state.effort = choice.reasoningEfforts.includes(previous) ? previous : choice.defaultReasoningEffort;
        try { localStorage.setItem(modelKey, state.model); localStorage.setItem(effortKey, state.effort); } catch {}
        closePicker('model');
      } else if (button.dataset.agentEffort != null) {
        state.effort = button.dataset.agentEffort;
        try { localStorage.setItem(effortKey, state.effort); } catch {}
        closePicker('effort');
      } else if (button.dataset.agentSandbox != null) {
        state.sandbox = button.dataset.agentSandbox;
        closePicker('sandbox');
      } else if (button.matches('[data-agent-create-folder], [data-agent-add-folder]')) {
        openFolders(button.hasAttribute('data-agent-create-folder') ? 'create' : 'link');
      } else if (button.matches('[data-agent-folder-cancel]')) {
        folderDialog().close();
      } else if (button.dataset.agentBrowse != null) {
        browseFolders(button.dataset.agentBrowse);
      } else if (button.matches('[data-agent-create-group]')) {
        xiaoshashengManagers.openEntity('groups');
      } else if (button.dataset.agentProjectEdit != null || button.dataset.agentGroupEdit != null) {
        const project = button.dataset.agentProjectEdit != null;
        const id = button.dataset.agentProjectEdit || button.dataset.agentGroupEdit;
        const item = (project ? state.projects : state.groups).find(row => row.id === id);
        if (item) xiaoshashengManagers.openEntity(project ? 'projects' : 'groups', item);
      } else if (button.dataset.agentGroup != null) {
        const group = state.groups.find(row => row.id === button.dataset.agentGroup);
        if (group) { selectSession(null, null, group.name); input.focus(); }
      } else if (button.dataset.agentSessionEdit != null) {
        const session = state.sessions?.find(row => row.id === button.dataset.agentSessionEdit);
        if (session) xiaoshashengManagers.openSession(session);
      } else if (button.dataset.agentProject != null) {
        selectSession(null, button.dataset.agentProject);
        input.focus();
      } else if (button.dataset.agentOpen != null) {
        selectSession(button.dataset.agentOpen);
      } else if (button.dataset.agentPin != null || button.matches('[data-agent-current-pin]')) {
        const session = state.sessions?.find(row => row.id === (button.dataset.agentPin || state.sessionId));
        if (!session) return;
        try {
          saveSession((await sessionChange('PATCH', session.id, { pinned: !session.pinned })).session);
          updateControls();
        } catch (error) { toast(error.message); }
      } else if (button.dataset.agentDelete != null) {
        const session = state.sessions?.find(row => row.id === button.dataset.agentDelete);
        if (!session || !confirm(`删除「${session.title}」？`)) return;
        try {
          await sessionChange('DELETE', session.id);
          state.sessions = state.sessions.filter(row => row.id !== session.id);
          if (state.active?.sessionId === session.id) state.active.controller.abort();
          if (state.sessionId === session.id) selectSession(null);
          else drawHistory();
        } catch (error) { toast(error.message); }
      } else if (button.matches('[data-agent-history-toggle]')) {
        state.leftClosed = !state.leftClosed;
        updateControls();
        root.querySelector(state.leftClosed ? '.agent-reopen-history' : '.agent-history [data-agent-history-toggle]')?.focus();
      } else if (button.matches('[data-agent-profile-toggle]')) {
        state.rightClosed = !state.rightClosed;
        updateControls();
      } else if (button.matches('[data-agent-skills-jump]')) {
        xiaoshashengManagers.openSkills();
      } else if (button.matches('[data-agent-skill-new]')) {
        xiaoshashengManagers.openSkill();
      } else if (button.matches('[data-agent-skill-import]')) {
        xiaoshashengManagers.pickFile();
      } else if (button.matches('[data-agent-automations]')) {
        xiaoshashengManagers.openAutomations().catch(error => toast(error.message));
      } else if (button.matches('[data-agent-settings]')) {
        xiaoshashengManagers.openSettings().catch(error => toast(error.message));
      } else if (button.matches('[data-agent-retry-sessions]')) {
        loadSessions().then(updateControls);
      } else if (button.dataset.agentInsert != null) {
        const text = prompts[Number(button.dataset.agentInsert)];
        if (text) input.value = state.draft = state.draft ? state.draft.trimEnd() + '\n' + text : text;
        state.picker = '';
        drawRunOptions();
        updateSendButton();
        input.focus();
      } else if (button.matches('[data-agent-stop]')) {
        state.active?.controller.abort();
      } else if (button.dataset.agentRetryTurn != null) {
        const turn = state.messages[button.dataset.agentRetryTurn];
        if (turn) send(turn.prompt);
      } else if (button.matches('[data-agent-refresh-models]')) {
        await loadCatalog(true);
        root.querySelector('[data-agent-refresh-models]')?.focus();
      } else if (button.matches('[data-agent-retry]')) {
        loadCatalog();
      } else if (button.matches('[data-agent-photo]')) {
        file.click();
      } else if (button.matches('[data-agent-clear]')) {
        state.selectedSkill = '';
        updateControls();
      } else if (button.dataset.agentSkill != null) {
        const skill = state.skills?.find(row => row.id === button.dataset.agentSkill);
        if (skill) xiaoshashengManagers.openSkill(skill);
      } else if (button.dataset.agentCopy != null) {
        const turn = state.messages[button.dataset.agentCopy];
        try {
          await navigator.clipboard.writeText(replyText(turn));
          toast('已复制内容');
        } catch { toast('复制失败，可以选中回复手动复制'); }
      } else if (button.dataset.agentAdd != null) {
        const turn = state.messages[button.dataset.agentAdd];
        try {
          const count = xiaoshasheng.addPlans(replyPlans(turn));
          toast(count ? `已加入日历，${count} 条排期` : '已经在日历里了');
          updateControls();
        } catch { toast('没能保存排期，请再试一次'); }
      }
    });
  }

  return { view, mount };
})();
