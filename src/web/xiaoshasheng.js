const xiaoshasheng = (() => {
  const tabs = [
    ['/', '大屏', 'board'],
    ['/p#/agent', '小沙僧', 'agent'],
    ['/p#/calendar', '日历', 'calendar'],
    ['/p#/archive', '档案', 'archive'],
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

  const boardDiagnostics = [
    ['评论', '近 10 条视频里，63.2% 的评论是正向的。网易云历史基准为 60.6%，继续保留亮哥的自嘲和松弛感。'],
    ['选题', '演示的下一轮排 10 条：6 条唱歌，3 条口播或点评，1 条日常。'],
    ['完播', '大吧台《孙大剩》的副歌切片最容易让人听完。下一条用旧现场接今天的同一句。'],
    ['观众', '模拟观众里陕西、甘肃占比排在最前，继续在西安拍，把兰州故事接上。'],
  ];

  const platformPlans = {
    douyin: ['重启新号', '先到 1 万，再冲 10 万'],
    netease: ['已有评论', '139,884 条'],
    channels: ['下条', '吧台口播完整版'],
    xhs: ['下条', '旧现场和今天的副歌'],
    bilibili: ['下条', '今昔对唱幕后'],
    qqmusic: ['备选入库', '《值得》木吉他小样'],
  };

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

  function addPlans(entries) {
    const saved = plans();
    const count = saved.length;
    for (const { title, kind, body, offset } of entries) {
      const day = new Date();
      day.setDate(day.getDate() + (Number.isInteger(offset) && offset >= 0 ? offset : 1));
      const dateKey = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
      if (saved.some(row => row.day === dateKey && row.title === title)) continue;
      saved.push({ id: crypto.randomUUID(), day: dateKey, title, kind, body });
    }
    if (saved.length > count) localStorage.setItem(storageKey, JSON.stringify(saved));
    return saved.length - count;
  }

  return { platformNames, platformLogos, publishPlatforms, cardPlatforms, fanPlatforms, boardDiagnostics, platformPlans, topbar, plans, addPlans };
})();
