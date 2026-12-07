const xiaoshasheng = (() => {
  const tabs = [
    ['/', '大屏', 'board'],
    ['/p#/agent', '小沙僧', 'agent'],
    ['/p#/traffic', '流量', 'traffic'],
    ['/p#/calendar', '日历', 'calendar'],
    ['/p#/convert', '转化', 'convert'],
    ['/p#/archive', '档案', 'archive'],
    ['/p#/system', '系统', 'system'],
  ];

  const platformNames = { netease: '网易云音乐', qqmusic: 'QQ音乐', weibo: '微博' };
  const platformLogos = {
    netease: { bg: '#ed2434', stroke: 'M14 3c3 1 5 4 5 7 0 5-4 9-9 9-4 0-6-2-6-5 0-3 3-5 6-5 2 0 4 1 4 3s-2 4-4 4c-1 0-2-1-2-2' },
    qqmusic: { bg: '#159861', stroke: 'M10 17V5l10-2v12M10 17c0 2-2 3-4 3s-3-1-3-2 1-3 4-3c2 0 3 1 3 2Zm10-2c0 2-2 3-4 3s-3-1-3-2 1-3 4-3c2 0 3 1 3 2Z' },
    weibo: { bg: '#e35d3d', stroke: 'M5 13c2-3 4-4 7-4 2 0 3 1 3 2 2 0 3 1 3 3 0 3-4 5-8 5s-7-1-7-3c0-1 1-2 2-3Zm11-8c3 0 5 2 5 5M9 15h2' },
  };
  const publishPlatforms = ['douyin', 'channels', 'xhs', 'bilibili', 'netease'];
  const cardPlatforms = ['douyin', 'netease', 'channels', 'xhs', 'bilibili', 'qqmusic'];
  const fanPlatforms = [...cardPlatforms, 'weibo'];

  const logo = '/static/xiaoshaseng-logo.png';
  const navHistoryKey = 'xiaoshasheng:nav-origin';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  const slide = { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
  let agentWorking = false;
  let activeHeader;

  function topbar(withClock) {
    return `<header class="top xss-topbar"><a class="logo" href="/"><img class="xss-brand-logo" src="${logo}" width="27" height="27" alt="">小沙僧</a>
      <div class="tag">白亮 AI 运营工作台</div>
      <nav class="nav" aria-label="工作台导航"><span class="xss-nav-pill" aria-hidden="true"></span>
        ${tabs.map(([url, name, key]) => key === 'agent'
          ? `<a class="xss-agent-tab" href="${url}" data-xss-tab="${key}" aria-label="${name}">
            <span class="xss-nav-face"><img src="${logo}" width="25" height="25" alt=""></span>
            <span class="xss-nav-tooltip" aria-hidden="true">${name}</span></a>`
          : `<a href="${url}" data-xss-tab="${key}">${name}</a>`).join('')}</nav>
      <div class="lights"><span class="light ok">人设守卫 运行中</span><span class="light ok">6:3:1 按 10 条排</span><span class="light ok">周更进度 3/4</span></div>
      ${withClock ? '<div class="clock" id="clock"></div>' : ''}</header>`;
  }

  function setAgentWorking(working) {
    agentWorking = working;
    activeHeader?.querySelector('.xss-nav-face')?.toggleAttribute('data-working', working);
  }

  function nod(image) {
    if (motion.matches || !image.animate) return;
    for (const current of image.getAnimations()) current.cancel();
    image.animate([
      { transform: 'translateY(0) rotate(0deg) scale(1)' },
      { transform: 'translateY(1px) rotate(-5deg) scale(1.06,.96)', offset: .33 },
      { transform: 'translateY(-1px) rotate(2deg) scale(.99,1.03)', offset: .66 },
      { transform: 'translateY(0) rotate(0deg) scale(1)' },
    ], slide);
  }

  function navigationState(header, initialKey) {
    const nav = header.querySelector('.nav');
    const pill = nav.querySelector('.xss-nav-pill');
    const agent = nav.querySelector('.xss-agent-tab img');
    const links = new Map([...nav.querySelectorAll('[data-xss-tab]')].map(link => [link.dataset.xssTab, link]));
    let currentKey;
    let geometry;
    let animation;
    let previous;
    try {
      previous = JSON.parse(sessionStorage.getItem(navHistoryKey) || 'null');
      sessionStorage.removeItem(navHistoryKey);
    } catch {}

    function place(key, move, start) {
      const target = links.get(key)?.getBoundingClientRect();
      if (!target?.width || !target.height) return;
      const bounds = nav.getBoundingClientRect();
      const next = { left: target.left - bounds.left, top: target.top - bounds.top, width: target.width, height: target.height };
      if (geometry && Object.keys(next).every(name => Math.abs(next[name] - geometry[name]) < .1)) return;
      if (!start && move && geometry) start = pill.getBoundingClientRect();
      animation?.cancel();
      geometry = next;
      for (const [name, value] of Object.entries(next)) pill.style[name] = value + 'px';
      nav.dataset.pillReady = '';
      if (start?.width && move && !motion.matches && pill.animate) {
        const dx = start.left - target.left;
        const dy = start.top - target.top;
        animation = pill.animate([
          { transform: `translate(${dx}px,${dy}px) scale(${start.width / next.width},${start.height / next.height})` },
          { transform: 'none' },
        ], slide);
      }
    }

    function activate(key, from) {
      if (!links.has(key) || key === currentKey) return;
      const move = currentKey !== undefined || !!from;
      currentKey = key;
      for (const [name, link] of links) {
        link.classList.toggle('on', name === key);
        if (name === key) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      place(key, move, links.get(from)?.getBoundingClientRect());
      if (key === 'agent' && move) nod(agent);
    }

    header.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const key = link.dataset.xssTab || (link.classList.contains('logo') ? 'board' : '');
      if (!key || link.pathname === location.pathname) return;
      try { sessionStorage.setItem(navHistoryKey, JSON.stringify({ from: currentKey, to: key, at: Date.now() })); } catch {}
    });
    for (const image of [agent, header.querySelector('.xss-brand-logo')]) {
      image.closest('a').addEventListener('pointerenter', () => { if (hover.matches) nod(image); });
    }
    if (typeof ResizeObserver === 'function') {
      const resize = new ResizeObserver(() => place(currentKey, false));
      resize.observe(nav);
      for (const link of links.values()) resize.observe(link);
    } else {
      addEventListener('resize', () => place(currentKey, false));
    }
    activate(initialKey, previous?.to === initialKey && Date.now() - previous.at < 10000 ? previous.from : undefined);
    return { activate };
  }

  let navigation;
  function renderShell(container, key, body, withClock = false) {
    if (activeHeader?.parentNode !== container) {
      container.insertAdjacentHTML('afterbegin', topbar(withClock));
      activeHeader = container.firstElementChild;
      navigation = navigationState(activeHeader, key);
      setAgentWorking(agentWorking);
    } else {
      navigation.activate(key);
    }
    if (body === undefined) return;
    while (activeHeader.nextSibling) activeHeader.nextSibling.remove();
    activeHeader.insertAdjacentHTML('afterend', body);
  }

  function pageTab(hash = location.hash) {
    if (hash.startsWith('#/ep/')) return 'archive';
    const key = hash.slice(2).split('/')[0];
    return tabs.slice(1).some(tab => tab[2] === key) ? key : 'calendar';
  }

  const storageKey = 'xiaoshasheng:calendar:v1';
  function plans() {
    try {
      const entries = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(entries)) return entries.filter(row => row && ['id', 'day', 'title', 'kind', 'body'].every(key => typeof row[key] === 'string'));
    } catch {
      // A blocked browser storage or an older one-off draft should not break the calendar.
    }
    return [];
  }

  function validDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day + 'T00:00:00Z');
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
  }

  function addPlans(entries) {
    const saved = plans();
    const count = saved.length;
    for (const { title, kind, body, offset, day: scheduledDay } of entries) {
      const day = new Date();
      day.setDate(day.getDate() + (Number.isInteger(offset) && offset >= 0 ? offset : 1));
      const defaultDay = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
      const dateKey = validDay(scheduledDay) ? scheduledDay : defaultDay;
      if (saved.some(row => row.day === dateKey && row.title === title)) continue;
      saved.push({ id: crypto.randomUUID(), day: dateKey, title, kind, body });
    }
    if (saved.length > count) localStorage.setItem(storageKey, JSON.stringify(saved));
    return saved.length - count;
  }

  return { platformNames, platformLogos, publishPlatforms, cardPlatforms, fanPlatforms, renderShell, pageTab, setAgentWorking, plans, addPlans };
})();
