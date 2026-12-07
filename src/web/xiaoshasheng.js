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

  function topbar(active, clock = '') {
    return `<header class="top xss-topbar"><a class="logo" href="/">小沙僧</a><div class="tag">白亮 AI 运营工作台</div>
      <nav class="nav" aria-label="工作台导航">${tabs.map(([url, name, key]) => `<a href="${url}"${active === key ? ' class="on" aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
      <div class="lights"><span class="light ok">人设守卫 运行中</span><span class="light ok">6:3:1 按 10 条排</span><span class="light ok">周更进度 3/4</span></div>
      ${clock}</header>`;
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

  return { platformNames, platformLogos, publishPlatforms, cardPlatforms, fanPlatforms, topbar, plans, addPlans };
})();
