// 小沙僧演示入口。node src/demo.mjs --reset 只重建小沙僧的假数据。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'demo', 'xiaoshasheng');
const projects = path.join(dir, 'projects');
if (process.argv.includes('--reset')) fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(projects, { recursive: true });
const config = { name: '小沙僧', web: { port: 8788, key: 'demo', demo: 'xiaoshasheng' }, rootPath: projects, learnLinks: false };
process.env.MAITIAN_CONFIG = path.join(dir, 'config.json');
process.env.MAITIAN_DB = path.join(dir, 'hub.db');
fs.writeFileSync(process.env.MAITIAN_CONFIG, JSON.stringify(config, null, 2));

const { db, upsertEpisode, setTask, saveSnapshot, log, getMeta, setMeta } = await import('./db.mjs');
await import('./followers.mjs');

const DAY = 864e5;
const now = Date.now();
const date = time => new Date(time + 8 * 3600e3).toISOString().slice(0, 10);
const today = date(now);
const seedVersion = `3:${today}`;
const platforms = ['douyin', 'channels', 'xhs', 'bilibili', 'netease'];
const music = '60% 音乐主线';
const interview = '30% 口播采访';
const review = '30% 音乐点评';
const vlog = '10% Vlog 挑战';
const episodes = [
  ['逛旧物市场：找一台还能响的磁带机', '跟拍挑选、试用和最后带走哪台 · 西北旧货市场', '会响的磁带机', vlog, -15, 'published'],
  ['田野切大吧台：男生卡点变装', '同一首歌、同一个动作接转场 · 工装切利落夹克', '田野到大吧台', music, -13, 'published'],
  ['街头粉丝结缘：哪首歌让你认识我', '听完认识这首歌的故事，现场合唱《孙大剩》', '街头合唱', vlog, -10, 'published'],
  ['AI 改编《值得》：AI 与真人对比试听', '先听 AI 编曲小样，再听白亮实唱一处改动', '《值得》两版试听', music, -6, 'published'],
  ['这首热歌，为什么听一遍就记住？', '拆一个记忆点，亮哥用两种唱法当面唱给你听', '热歌点评', review, -3, 'published'],
  ['大吧台演唱：《孙大剩》今昔对唱', '固定暖色大吧台接旧现场 · 先认歌再认人', '《孙大剩》今昔对唱', music, -1, 'published'],
  ['200 块去兰州，我以为到了敦煌', '吧台侧位面对面采访 · 切一段真实经历', '200 块去兰州', interview, 0, 'awaiting_user'],
  ['《孙大剩》AI MV 试水版', '20 秒副歌故事短片 · 雄狮少年烟火气 + 黑神话质感', '《孙大剩》试水 MV', music, 3, 'planned'],
  ['熟歌翻唱：《我不难过》白亮现场', '大吧台配木吉他，副歌留一句给现场的人唱', '《我不难过》', music, -8, 'published'],
  ['写给爷爷的《安定》：搬家 24 次与墙上八个字', '先唱给爷爷的一段，再聊搬家时一直带着的东西', '写给爷爷的《安定》', music, -4, 'published'],
];
const colors = ['#d4ff3a', '#ffcf3d', '#7ee0ff', '#ffb3c7', '#b9f5c9', '#d9c8ff', '#ffd6a5', '#c7d2fe'];
const weights = [.42, .17, .11, .12, .18];
const sampleHours = [0.5, 1, 2, 3, 4, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72];

function cover(title, number, portrait) {
  const width = 768;
  const height = portrait ? 1024 : 576;
  const color = colors[(number - 1) % colors.length];
  const lines = title.match(/.{1,6}/gu);
  const lineY = (height - lines.length * 100) / 2 + 65;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#141414" stroke-opacity=".06"/></pattern></defs>
    <rect width="100%" height="100%" fill="#f1eee6"/><rect width="100%" height="100%" fill="url(#grid)"/>
    <rect x="48" y="48" width="210" height="52" rx="6" fill="${color}" stroke="#141414" stroke-width="3"/>
    <g font-family="PingFang SC,sans-serif" fill="#141414" font-weight="800"><text x="64" y="83" font-size="27">白亮 · 第 ${number} 期</text>
    ${lines.map((line, i) => `<text x="48" y="${lineY + i * 100}" font-size="88">${line}</text>`).join('')}
    <text x="48" y="${height - 54}" font-size="32">亮哥的大吧台</text></g>
    <rect x="48" y="${height - 123}" width="240" height="10" fill="${color}"/>
  </svg>`;
}

if (getMeta('xiaoshashengSeed') !== seedVersion) {
  const history = db.prepare('INSERT INTO metrics (day, episode_id, platform, views, likes, comments, favorites, shares, extra, collected_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const sample = db.prepare('INSERT INTO samples (ts, episode_id, platform, views, likes, comments, favorites, shares) VALUES (?,?,?,?,?,?,?,?)');
  const follower = db.prepare('INSERT INTO followers (day, platform, total, gain, loss, source, collected_at) VALUES (?,?,?,?,?,?,?)');
  const stamp = new Date(now).toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM logs; DELETE FROM tasks; DELETE FROM metrics; DELETE FROM samples; DELETE FROM snapshots; DELETE FROM episodes; DELETE FROM followers;');
    episodes.forEach(([title, sub, nick, category, offset, state], index) => {
      const number = index + 1;
      const id = `bailiang-${number}`;
      const folder = path.join(projects, id);
      const at = Date.parse(date(now + offset * DAY) + 'T19:30:00+08:00');
      const schedule = new Date(at).toISOString();
      const name = `${title}｜${sub}`;
      const covers = { '3x4': 'cover-3x4.svg', '4x3': 'cover-4x3.svg' };
      const project = { version: 1, id, episode: number, name, nick, category, schedule, covers, durationSec: number === 8 ? 20 : 25 + index * 3,
        platforms: Object.fromEntries(platforms.map(p => [p, { title, desc: `${sub}。`, tags: ['白亮', category.slice(4)] }])) };
      fs.mkdirSync(folder, { recursive: true });
      for (const [ratio, file] of Object.entries(covers)) fs.writeFileSync(path.join(folder, file), cover(nick, number, ratio === '3x4'));
      fs.writeFileSync(path.join(folder, 'publish.json'), JSON.stringify(project, null, 2));
      upsertEpisode({ id, episode: number, name, dir: folder, schedule });
      saveSnapshot(id, project, true);
      log(id, '', 'plan', '演示排期');
      platforms.forEach((p, i) => {
        const platformState = state === 'awaiting_user' && p !== 'douyin' ? 'scheduled' : state;
        setTask(id, p, platformState, '演示数据', state === 'published' ? { publishedAt: schedule, publishedTitle: title } : {});
        if (state !== 'published') return;
        const total = (9400 + index * 1130) * weights[i];
        const views = hours => Math.round(total * (1 - Math.exp(-hours / 42)));
        for (let d = 0; d <= -offset; d++) {
          const sampleDate = date(at + d * DAY);
          const endOfDay = Date.parse(`${sampleDate}T23:59:59+08:00`);
          // 今日补一个模拟快照，刚过零点也能演示跨日增长。
          const atMs = d === -offset ? Math.max(now, endOfDay - 23 * 3600e3) : endOfDay;
          const v = views((atMs - at) / 3600e3);
          history.run(sampleDate, id, p, v, Math.round(v * .038), Math.round(v * .009), Math.round(v * .008), Math.round(v * .005), '{}', stamp);
        }
        for (const h of sampleHours.filter(h => at + h * 3600e3 <= now)) {
          const t = new Date(at + h * 3600e3).toISOString().slice(0, 16);
          const v = views(h);
          sample.run(t, id, p, v, Math.round(v * .038), Math.round(v * .009), Math.round(v * .008), Math.round(v * .005));
        }
      });
    });

    // 三个存量账号用提案里的底盘，其他账号及历史涨幅只作演示。
    const baselines = { netease: 66067, weibo: 19605, qqmusic: 4361, douyin: 8420, channels: 2190, xhs: 1680, bilibili: 3120 };
    const changes = { douyin: 165, channels: 17, xhs: 21, bilibili: 13 };
    for (const [p, total] of Object.entries(baselines)) {
      let value = total;
      for (let d = 0; d <= 40; d++) {
        const gain = Math.round((changes[p] || 0) * (.65 + ((d * 17 + 3) % 11) / 14));
        follower.run(date(now - d * DAY), p, value, gain, 0, changes[p] ? 'mock' : 'baseline', stamp);
        value -= gain;
      }
    }
    setMeta('xiaoshashengSeed', seedVersion);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const { resolveAgentCodex } = await import('./agent-codex.mjs');
const { startWeb } = await import('./web.mjs');
startWeb().once('listening', () => {
  const codex = resolveAgentCodex();
  console.log('打开 http://localhost:8788/?key=demo （Ctrl+C 退出）');
  if (codex.installed) {
    const authTip = codex.authenticated ? '已检测到本机登录态，可直接对话' : '未检测到 ~/.codex/auth.json，如需对话请先运行 codex login';
    console.log(`[小沙僧] 已自动连接本机 Codex：${codex.version}（${codex.executable}）· ${authTip}`);
  } else {
    console.log('[小沙僧] 未检测到本机 Codex CLI，看板模拟数据仍可正常演示；安装并登录 Codex 后重启即可直接对话。');
  }
});
