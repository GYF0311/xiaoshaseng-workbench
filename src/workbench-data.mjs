// Sample data for the Xiao Sha Seng workbench and the Codex prompt.
const names = {
  douyin: '抖音', netease: '网易云音乐', channels: '视频号',
  xhs: '小红书', bilibili: 'B站', qqmusic: 'QQ音乐', weibo: '微博',
};
const platforms = ['douyin', 'netease', 'channels', 'xhs', 'bilibili', 'qqmusic'];
const fanPlatforms = [...platforms, 'weibo'];
const diagnostics = [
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
const metricKeys = ['views', 'likes', 'comments', 'favorites', 'shares'];
const conversionKeys = ['views', 'follows', 'interactions', 'comments', 'inquiries', 'orders', 'revenue'];
const opportunityKinds = [
  { key: 'commercial', label: '商业询单', unitPrice: 0 },
  { key: 'livehouse', label: 'Livehouse', unitPrice: 1200 },
  { key: 'albums', label: '实体专辑', unitPrice: 69 },
  { key: 'fanCommunity', label: '粉丝社群', unitPrice: 19 },
];
const DAY = 86_400_000;
const localISO = (time) => new Date(new Date(time).getTime() + 8 * 3_600_000).toISOString();
const dayKey = (time) => localISO(time).slice(0, 10);
const daysEndingAt = (now, count) => Array.from({ length: count }, (_, i) => dayKey(Date.parse(now) - (count - 1 - i) * DAY));
const sumBy = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
const totals = (rows, keys) => Object.fromEntries(keys.map(key => [key, sumBy(rows, key)]));
const extractMetrics = (row, factor = 1) => Object.fromEntries(metricKeys.map(key => [key, Math.round((row[key] ?? 0) * factor)]));
const qqFactor = .36;
const qqViews = (views) => Math.round(views * qqFactor);
const interactions = (row) => row.likes + row.comments + row.favorites + row.shares;

function episodeStatus(tasks) {
  const states = tasks.map(task => task.state);
  if (!states.length || states.some(state => ['awaiting_user', 'filled'].includes(state))) return '等待发布';
  if (states.some(state => ['failed', 'not_logged_in'].includes(state))) return '异常';
  if (states.every(state => ['published', 'skipped'].includes(state))) return '已发布';
  if (states.includes('published')) return '已发 · 部分待发';
  return states.includes('planned') ? '计划中' : '已定时';
}

function archives(episodes) {
  return episodes.map(episode => {
    const tasks = episode.tasks.map(task => ({
      platform: task.platform, label: names[task.platform] || task.name,
      state: task.stateCn, publishedAt: task.publishedAt || null, metrics: task.m && extractMetrics(task.m),
    }));
    return {
      id: episode.id, episode: episode.episode, title: episode.short, name: episode.name, nick: episode.nick,
      category: episode.category, schedule: episode.schedule, publishedAt: episode.publishAt || null,
      status: episodeStatus(episode.tasks), views: episode.views, interactions: episode.inter,
      comments: sumBy(tasks.map(task => task.metrics || {}), 'comments'),
      publishedPlatforms: episode.tasks.filter(task => task.state === 'published').length,
      totalPlatforms: episode.tasks.filter(task => task.state !== 'skipped').length, platforms: tasks,
    };
  });
}

function board(overview, archive) {
  const days = daysEndingAt(overview.now, 31);
  const today = days.at(-1);
  const series = new Map(fanPlatforms.map(id => [id, new Map()]));
  for (const row of overview.followers) series.get(row.platform)?.set(row.day, row.total);
  const fanRows = fanPlatforms.map(id => {
    const counts = series.get(id);
    const latestDay = [...counts.keys()].sort().at(-1);
    const gain = (ago) => counts.has(today) && counts.has(days.at(-1 - ago))
      ? counts.get(today) - counts.get(days.at(-1 - ago)) : null;
    return {
      id, name: names[id], fans: counts.get(latestDay) ?? null, day: latestDay ?? null,
      gainToday: gain(1), gain7d: gain(7), gain30d: gain(30),
      shownOnPlatformCard: id !== 'weibo',
    };
  });
  return {
    totalFans: sumBy(fanRows, 'fans'), platformCards: platforms, platforms: fanRows,
    neteaseComments: 139884, diagnostics, platformPlans,
    contentMixTarget: { music: 60, talk: 30, life: 10 }, weeklyProgress: { ready: 3, target: 4 },
    carousel: archive.filter(row => [6, 7, 8].includes(row.episode)).sort((a, b) => a.episode - b.episode),
    followerTrend: { platforms: fanPlatforms, days: days.slice(1).map(day => [day, ...fanPlatforms.map(id => series.get(id).get(day) ?? null)]) },
  };
}

function trafficData(overview, archive) {
  const accounts = platforms.map(id => ({ id, platform: id, name: names[id] }));
  const videos = archive.flatMap(episode => episode.platforms.flatMap(task => {
    if (!task.metrics) return [];
    const row = {
      id: episode.id + ':' + task.platform, episodeId: episode.id,
      platform: task.platform, title: episode.title,
      publishedAt: task.publishedAt || episode.publishedAt || episode.schedule,
      ...task.metrics,
    };
    if (task.platform !== 'netease') return [row];
    const qqRow = { ...row, id: episode.id + ':qqmusic', platform: 'qqmusic', ...extractMetrics(task.metrics, qqFactor) };
    return [row, qqRow];
  })).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || platforms.indexOf(a.platform) - platforms.indexOf(b.platform));
  const statuses = accounts.map(({ id }) => ({
    id, syncedAt: overview.now, count: videos.filter(row => row.platform === id).length, error: '',
  }));

  // The daily rows are cumulative per episode. Keep the most recent value for each episode/platform.
  const daily = new Map();
  for (const row of overview.metrics) {
    if (!daily.has(row.day)) daily.set(row.day, []);
    daily.get(row.day).push(row);
  }
  const days = daysEndingAt(overview.now, 30);
  const current = new Map(overview.metrics.filter(row => row.day < days[0])
    .map(row => [row.episode_id + ':' + row.platform, row]));
  const history = days.flatMap(day => {
    for (const row of daily.get(day) || []) current.set(row.episode_id + ':' + row.platform, row);
    const records = [...current.values()];
    return platforms.map(platform => ({
      day, platform, views: platform === 'qqmusic'
        ? records.filter(row => row.platform === 'netease').reduce((total, row) => total + qqViews(row.views), 0)
        : sumBy(records.filter(row => row.platform === platform), 'views'),
    }));
  });
  const samples = overview.samples.filter(row => row.platform === 'netease')
    .map(row => ({ ...row, platform: 'qqmusic', views: qqViews(row.views) }));
  const playbackCurves = {};
  for (const { episode_id, platform, ts, views } of [...overview.samples, ...samples]) {
    const episode = playbackCurves[episode_id] ||= {};
    (episode[platform] ||= []).push([ts, views]);
  }
  const byEpisode = archive.map(episode => {
    const rows = videos.filter(row => row.episodeId === episode.id);
    return {
      episodeId: episode.id, episode: episode.episode, title: episode.title, category: episode.category,
      ...totals(rows, metricKeys), interactions: rows.reduce((total, row) => total + interactions(row), 0),
    };
  });
  return {
    accounts, videos, statuses, history, direct: false, samples, playbackCurves, byEpisode,
    dataScope: '六个平台的模拟播放，QQ音乐用于流量和转化统计。',
    totals: { ...totals(videos, metricKeys), interactions: videos.reduce((total, row) => total + interactions(row), 0) },
  };
}

function conversionData(overview, videos, archive) {
  const rows = videos.map(video => {
    const inquiries = Math.round(video.comments * .09);
    const counts = [
      inquiries,
      Math.floor(inquiries / 5),
      Math.floor(video.comments * .15),
      Math.floor(video.comments * .12),
    ];
    const outcomes = opportunityKinds.map((kind, i) => ({
      key: kind.key, label: kind.label, count: counts[i], revenue: counts[i] * kind.unitPrice,
    }));
    return {
      episodeId: video.episodeId, platform: video.platform, day: dayKey(video.publishedAt),
      views: video.views, follows: Math.round(video.views * .022), interactions: interactions(video),
      comments: video.comments, inquiries, orders: sumBy(outcomes.slice(1), 'count'),
      revenue: sumBy(outcomes, 'revenue'), outcomes,
    };
  });
  const opportunitiesFor = (selected) => opportunityKinds.map(({ key, label }) => {
    const outcomes = selected.flatMap(row => row.outcomes.filter(outcome => outcome.key === key));
    return { key, label, count: sumBy(outcomes, 'count'), revenue: sumBy(outcomes, 'revenue') };
  });
  const days = daysEndingAt(overview.now, 30).map(day => ({ day, ...totals(rows.filter(row => row.day === day), conversionKeys) }));
  const channels = platforms.map(source => {
    const selected = rows.filter(row => row.platform === source);
    return { source, label: names[source], ...totals(selected, conversionKeys), opportunities: opportunitiesFor(selected) };
  });
  const campaigns = archive.filter(episode => episode.views > 0).map(episode => ({
    episodeId: episode.id, ...totals(rows.filter(row => row.episodeId === episode.id), conversionKeys),
  }));
  return {
    days, channels, campaigns, opportunities: opportunitiesFor(rows), totals: totals(rows, conversionKeys),
    attribution: '按作品发布日记账，涨粉指这批作品带来的模拟新增关注。',
  };
}

function cleanDrafts(raw) {
  if (!Array.isArray(raw)) return [];
  const kinds = ['音乐主线', '口播与音乐点评', 'Vlog 与挑战'];
  const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max) : '';
  const drafts = [];
  for (const record of raw.slice(0, 50)) {
    if (!record || typeof record !== 'object') continue;
    const { day, kind } = record;
    const title = clean(record.title, 160);
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !title || !kinds.includes(kind)) continue;
    const timestamp = Date.parse(day + 'T00:00:00Z');
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day) continue;
    drafts.push({ day, title, kind, body: clean(record.body, 450), status: '计划中', source: '浏览器本地排期' });
  }
  return drafts.sort((a, b) => a.day.localeCompare(b.day));
}

export function buildWorkbench(overview, calendarDrafts = []) {
  const archive = archives(overview.episodes);
  const traffic = trafficData(overview, archive);
  const today = dayKey(overview.now);
  const entries = archive.map(({ id, episode, title, category, status, publishedAt, schedule, views }) => {
    const at = publishedAt || schedule;
    const local = localISO(at);
    return { episodeId: id, episode, title, category, status, views, day: local.slice(0, 10), time: local.slice(11, 16), at, publishedAt, schedule };
  }).sort((a, b) => a.at.localeCompare(b.at));
  return {
    generatedAt: overview.now, timezone: 'Asia/Taipei', dataScope: '本地演示数据，播放及收益为模拟；平台存量粉丝为白亮提供的底数。',
    board: board(overview, archive),
    traffic,
    conversion: conversionData(overview, traffic.videos, archive),
    calendar: { today, entries, drafts: cleanDrafts(calendarDrafts) },
    archive,
    system: {
      platforms: platforms.map(id => ({
        id, name: names[id], state: id === 'qqmusic' ? '' : 'ok', day: today,
        reason: id === 'qqmusic' ? '备用账号 · 演示' : '已登录 · 演示',
      })),
      schedules: [
        { title: '巡检与取链接', text: '每 60 分钟检查已排期内容（演示）' },
        { title: '流量与粉丝', text: '每天 10:00 更新六个平台数据（演示）' },
        { title: '询单与收益', text: '每 60 分钟更新商业询单、演出、专辑、社群（演示）' },
      ],
      browserConnected: false,
      browserLabel: '账号连接为演示数据',
    },
  };
}
