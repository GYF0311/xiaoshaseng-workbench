const xiaoshashengAgent = (() => {
  const defaultPhoto = '/static/xiaoshasheng-bar.jpg';
  const photoKey = 'xiaoshasheng.agent.photo';
  const skillKey = 'xiaoshasheng.agent.skills';
  const defaults = { ratio: true, tone: true, quote: false };
  const lanes = ['音乐主线', '口播与音乐点评', 'Vlog 与挑战'];
  const ratioTarget = [60, 30, 10];
  const scriptSteps = ['一个问题', '一个真实场景', '当时怎么想', '哪件事改了主意', '现在怎么选'];
  const prompts = [
    '按 6:3:1 生成下周 4 条拍摄选题',
    '写一条大吧台口播采访脚本（200 块去兰州）',
    '挑一首老歌给出白亮声线 AI 改编方案',
    '体检我这段文案，看有没有偏离亮哥人设',
  ];
  const switches = [
    ['ratio', '严格锁定 6:3:1'],
    ['tone', '禁止卖惨校验'],
    ['quote', '自动带入热评金句'],
  ];
  const stories = [
    {
      title: '童年柴房金箍棒与《孙大剩》', keys: /柴房|金箍棒|孙大剩|童年/,
      lines: ['你小时候拿过什么东西，当自己是孙悟空？', '在柴房里，我拿根棍子当过金箍棒。场地不大，戏还挺足。', '当时觉得有根棍子就够了，哪儿都能闯。', '后来写《孙大剩》，发现记得最清楚的还是柴房里的那个自己。', '现在我把那根棍子写进歌里。来，先听一段副歌。'],
    },
    {
      title: '兜里 200 块去兰州', keys: /兰州|敦煌|两百|200|二百/,
      lines: ['兜里只剩两百块，你敢去一个没去过的地方吗？', '我带着两百块去了兰州，闹了个笑话，一度以为到了敦煌。', '那会儿先惦记把路走通。兜里钱少，脑子里的地图倒敢画挺大。', '发现地方认岔了，我才想起应该先问问当地人。', '现在遇到没走过的路，我先问路，再出发。到了就找个地方唱首歌。'],
    },
    {
      title: '10 年搬家 24 次与 500 张吃灰专辑', keys: /搬家|24\s*次|500\s*张|吃灰|灵魂不死/,
      lines: ['你搬家的时候，有什么舍不得扔？', '十年搬了二十四次，五百张吃灰的专辑还是跟着我走。', '打包的时候也嫌它们占地方。真要扔，又会挨张翻回去。', '箱子来回装，我渐渐明白自己舍不得的是那些做歌的日子。', '我现在把喜欢的歌接着唱。墙上的话还是那句，灵魂不死，音乐不断。'],
    },
    {
      title: '写给爷爷的《安定》', keys: /安定|爷爷/,
      lines: ['你会想把哪首歌唱给家里人？', '我给爷爷写过一首《安定》。今天就在这儿，一把木吉他唱给你听。', '想说的话一多，当面倒容易卡壳。我想先唱一句试试。', '给爷爷写歌这件事，让我开始琢磨哪一句值得留下来。', '现在我愿意把声音放轻一点。听到副歌，你要是想起谁，也可以唱给他听。'],
    },
    {
      title: '病房一人演唱会', keys: /病房|一人演唱会/,
      lines: ['台下只有一个人，你还唱吗？', '我在病房里唱过一场一人演唱会。讲到这儿只留一个现场细节。', '当时脑子里想的是下一句怎么唱，声音该放多轻。', '唱出去第一句以后，我才把心思放回歌里。', '现在还是一样，有人愿意听，我就坐下来好好唱完。'],
    },
    {
      title: '40 岁清零来西安', keys: /清零|西安|四十|40\s*岁/,
      lines: ['四十岁，你还会换座城市从头来吗？', '四十岁那年，我清零来了西安。今天坐在大吧台这儿讲那时候的事。', '心里没底，就先把当天的事顾好。吉他得跟着我走。', '真在西安重新开始之后，我才发现一件事可以从唱完一首歌做起。', '现在我还在西安唱。你路过，愿意的话就来坐会儿。'],
    },
  ];
  const banned = ['赋能', '抓手', '闭环', '矩阵', '沉淀', '心智', '破圈', '打法', '赛道', '私域', '流量密码'];
  const pity = /我太惨|求.{0,8}可怜|博.{0,3}同情|谁都不帮|好惨|最惨|看哭|人生多难|命苦|只求大家|哭着/;
  const conversationTone = /我|你|咱|坐|聊|唱|听|先|还|挺|就/;
  const symbols = ['大吧台', '木吉他', '老磁带', '西安', '兰州'];
  const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
  const icon = (path) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const icons = {
    plus: icon('M12 5v14M5 12h14'),
    prompt: icon('M7 17l10-10M7 7h10v10'),
    image: icon('M4 7h16v13H4zM8 7l2-3h4l2 3M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'),
    send: icon('M12 19V5M6 11l6-6 6 6'),
  };

  function readStorage(key) {
    try { return localStorage.getItem(key); }
    catch { return null; }
  }

  function readSkills() {
    try { return { ...defaults, ...JSON.parse(readStorage(skillKey) || '{}') }; }
    catch { return { ...defaults }; }
  }

  const storedPhoto = readStorage(photoKey);
  const state = {
    skills: readSkills(),
    photo: storedPhoto?.startsWith('data:image/jpeg;base64,') ? storedPhoto : defaultPhoto,
    messages: [],
    draft: '',
    audit: null,
    active: null,
    last: null,
    upload: 0,
  };
  let mounted = null;

  function formatRatio(ratio) {
    return ratio.map(n => numberFormat.format(n) + '%').join(' / ');
  }

  function auditDraft(raw, skills) {
    const draft = raw.trim();
    const languageMiss = banned.some(word => draft.includes(word));
    const toneMiss = skills.tone && pity.test(draft);
    const chatty = conversationTone.test(draft);
    const visible = symbols.filter(word => draft.includes(word));
    const explicit = draft.match(/(\d{1,3})\s*[:：/]\s*(\d{1,3})\s*[:：/]\s*(\d{1,3})(?!\d)/);
    const values = explicit?.slice(1).map(Number) ?? [];
    const count = values.reduce((total, value) => total + value, 0);
    const ratio = count ? values.map(value => value * 100 / count) : ratioTarget;
    const ratioMiss = skills.ratio && count > 0 && ratio.some((value, i) => Math.abs(value - ratioTarget[i]) > .01);
    const score = Math.max(0, 94 - (toneMiss ? 19 : 0) - (languageMiss ? 16 : 0) - (!chatty ? 4 : 0) - (ratioMiss ? 10 : 0) + (visible.length ? 2 : 0));
    return { score, toneMiss, languageMiss, chatty, visible, ratio, measuredRatio: count > 0, ratioMiss };
  }

  function assessment() {
    const entries = xiaoshasheng.plans();
    const counts = lanes.map(lane => entries.filter(entry => entry.kind === lane).length);
    const count = counts.reduce((total, value) => total + value, 0);
    const ratio = count ? counts.map(value => value * 100 / count) : ratioTarget;
    const ratioNote = count ? `本机已加排期 ${count} 条 · 目标 60 / 30 / 10` : '下一轮 10 条计划 · 目标 60 / 30 / 10';
    if (!state.audit) return {
      score: 94,
      mood: state.skills.tone ? '苦中作乐，允许拿自己开玩笑' : '卖惨校验已暂停',
      language: '大白话聊天感，已屏蔽咨询黑话',
      ratio,
      ratioNote,
      place: '大吧台、木吉他、老磁带 · 西安 / 兰州',
    };
    const a = auditDraft(state.audit, state.skills);
    return {
      score: a.score,
      mood: !state.skills.tone ? '卖惨校验已暂停' : a.toneMiss ? '有求同情的句子，改成一个现场细节' : '没有求同情的话，可以留一句自嘲',
      language: a.languageMiss ? '有套话，换成嘴上真会说的词' : a.chatty ? '像坐下来聊天，保持这个语气' : '句子读着偏硬，试着说给眼前一个人听',
      ratio: a.measuredRatio ? a.ratio : ratio,
      ratioNote: a.measuredRatio ? (a.ratioMiss ? '本次输入比例 · 和目标有偏差' : '本次输入比例 · 目标 60 / 30 / 10') : ratioNote,
      place: a.visible.length ? '这次提到：' + a.visible.join('、') : '这里可以补一个具体地点或手边的东西',
    };
  }

  function monitoringHTML() {
    const a = assessment();
    const scoreStatus = a.score >= 90 ? '状态稳健' : a.score >= 78 ? '顺一遍更好' : '先改两句';
    const scoreClass = a.score >= 90 ? 'ok' : 'warn';
    return `<div class="ph agent-monitor-head">
      <h3>人设监测</h3><span class="note">${state.audit ? '本次文案体检' : '演示基准'}</span>
    </div>
    <div class="agent-score"><div class="val">${a.score}<small> / 100</small></div><span class="light ${scoreClass}">${scoreStatus}</span></div>
    <div class="agent-metrics">
      <div><b>情绪底色</b><span>${esc(a.mood)}<small>网易云评论基准 60.6% 积极</small></span></div>
      <div><b>语言风格</b><span>${esc(a.language)}</span></div>
      <div class="agent-ratio-row"><b>内容配比</b><div>
        <div class="comp-bar agent-ratio" role="img" aria-label="${formatRatio(a.ratio)}">${a.ratio.map((value, i) => `<i class="agent-lane-${i}" style="flex:${value};min-width:0"></i>`).join('')}</div>
        <div class="agent-ratio-labels">${a.ratio.map((value, i) => `<span><i class="agent-lane-${i}"></i>${numberFormat.format(value)}% ${lanes[i]}</span>`).join('')}</div>
        <small>${esc(a.ratioNote)}</small>
      </div></div>
      <div><b>视觉与地域符号</b><span>${esc(a.place)}</span></div>
    </div>`;
  }

  function skillsHTML() {
    return `<span class="gpill">白亮人设锁</span>
      <span class="gpill${state.skills.ratio ? '' : ' agent-skill-off'}">6:3:1 策展${state.skills.ratio ? '' : ' · 已关'}</span>
      <span class="gpill">口播5步法</span>
      <span class="gpill${state.skills.tone ? '' : ' agent-skill-off'}">防卖惨校验${state.skills.tone ? '' : ' · 已关'}</span>
      ${state.skills.quote ? '<span class="gpill">热评金句</span>' : ''}`;
  }

  function view() {
    return `<h1 class="h1">小沙僧 Agent</h1>
    <p class="lead">给亮哥排选题、写口播，顺手看看文案像不像他。</p>
    <div class="grid agent-grid" id="xiaoshasheng-agent">
      <section class="panel agent-chat" aria-label="对话">
        <div class="ph agent-chat-head"><h3 data-agent-title></h3><button class="btn agent-icon-btn" type="button" data-agent-new>${icons.plus}新建对话</button></div>
        <div class="agent-skills" data-agent-skills aria-label="已挂载的 Skill"></div>
        <div class="agent-prompts" aria-label="快捷演示指令">
          ${prompts.map((text, i) => `<button class="btn" type="button" data-agent-prompt="${i}"><span>${esc(text)}</span>${icons.prompt}</button>`).join('')}
        </div>
        <div class="agent-scroll" data-agent-transcript></div>
        <form class="agent-composer" data-agent-form>
          <label class="sr-only" for="agent-input">给小沙僧发消息</label>
          <textarea id="agent-input" rows="2" maxlength="1200" placeholder="说说你想拍什么，或者贴一段文案来体检…" data-agent-input></textarea>
          <button type="submit" class="btn pri agent-icon-btn" data-agent-send>${icons.send}发送</button>
        </form>
        <div class="sr-only" aria-live="polite" data-agent-status></div>
      </section>
      <aside class="panel agent-profile" aria-label="白亮人设档案">
        <div class="ph"><h3>白亮人设档案</h3><span class="note" data-agent-photo-note>${state.photo === defaultPhoto ? '形象示意' : '本机照片'}</span></div>
        <button type="button" class="agent-photo" aria-label="替换人设图" data-agent-photo>
          <img src="${esc(state.photo)}" alt="${state.photo === defaultPhoto ? '木吉他靠在暖灯下的大吧台' : '本机替换的白亮人设图'}">
          <span>${icons.image}替换人设图</span>
        </button>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="选择本地人设照片" data-agent-file hidden>
        <div class="agent-profile-desc">
          <h2>白亮 <small>亮哥</small></h2>
          <p>替不再相信自己是大圣的普通人唱歌</p>
          <div class="agent-skills"><span class="gpill">苦中作乐</span><span class="gpill">核心受众 · 30–50 岁男性</span></div>
        </div>
        <section class="agent-monitor" data-agent-monitor aria-label="人设监测"></section>
        <div class="agent-reference">
          <details><summary>6:3:1 栏目规范</summary><div class="agent-reference-body">
            <p><b>60% 音乐主线</b>　在固定大吧台唱歌。逢节日翻一首大家熟的歌。放一小段 AI 改编小样，再自己唱。田野或街巷切回大吧台做卡点。AI MV 先试 20–30 秒副歌，画面保留《雄狮少年》的街坊烟火气和《黑神话》沉实的质感。</p>
            <p><b>30% 口播与音乐点评</b>　吧台侧位提问，五步讲完一件事，方便剪成短段。点评热歌先找一个记忆点，白亮现场唱两遍给大家听。</p>
            <p><b>10% Vlog 与挑战</b>　和街头粉丝聊怎么听到这首歌，聊完一起唱。跟拍演出日常，逛旧物市场找一盘老磁带。</p>
          </div></details>
          <details><summary>真实人生故事库</summary><div class="agent-stories">
            ${stories.map((story, i) => `<button type="button" class="btn" data-agent-story="${i}">${esc(story.title)}</button>`).join('')}
          </div></details>
          <details><summary>Skill 开关</summary><div class="agent-reference-body">
            ${switches.map(([key, text]) => `<label class="swrow"><input type="checkbox" class="switch" data-agent-skill="${key}" ${state.skills[key] ? 'checked' : ''}><span>${text}</span></label>`).join('')}
          </div></details>
        </div>
      </aside>
    </div>`;
  }

  function scriptReply(prompt, previous) {
    const fromPrompt = stories.find(story => story.keys.test(prompt));
    const story = fromPrompt || previous?.story || stories[1];
    const shorter = /短一点|精简|压到|压缩|控制在.{0,6}秒/.test(prompt);
    const firstLine = shorter ? '吧台侧位近景，五句讲完，留最后一拍给笑和吉他。'
      : '吧台侧位一问一答。讲到想不起的现场细节时，留给亮哥按记得的来补。';
    const lines = story.lines.map((line, i) => {
      const text = shorter ? line.split(/。(?=.)/)[0] : line;
      return `${i + 1}. ${scriptSteps[i]}\n${text}`;
    });
    const body = [firstLine, ...lines].join('\n\n');
    return { title: story.title, kind: 'script', story, body, plans: [{ title: story.title, kind: lanes[1], body }] };
  }

  function planReply(skills) {
    const now = new Date();
    const nextMonday = (8 - now.getDay()) % 7 || 7;
    const picks = [
      { title: '大吧台唱《孙大剩》今昔两版', kind: lanes[0], body: '用旧现场开头，同一句回到现在的大吧台。两版各留 12 秒，让熟悉的人一听就认出来。', offset: nextMonday },
      { title: '热歌点评：这一句为什么好记', kind: lanes[1], body: '只讲一个用得上的办法，原唱常听到的唱法先演一遍，再换亮哥的唱法唱给大家听。', offset: nextMonday + 2 },
      { title: '《安定》一把木吉他版', kind: lanes[0], body: '开头用一句话交代写给爷爷，再唱 25 秒副歌。末尾留一个空弦，不垫配乐。', offset: nextMonday + 4 },
      skills.ratio
        ? { title: '西安旧物市场找一台磁带机', kind: lanes[2], body: '现场选两台，试一试能不能出声。把最想留下的一盘磁带带回吧台。', offset: nextMonday + 6 }
        : { title: '街巷唱一句，卡点切回大吧台', kind: lanes[0], body: '第一句在西安街巷，第二句切到暖灯下。工装换夹克，琴和动作接上同一拍。', offset: nextMonday + 6 },
    ];
    const days = ['周一', '周三', '周五', '周日'];
    const lines = picks.map((pick, i) => `${days[i]}｜${pick.title} · ${pick.kind}\n${pick.body}`);
    const intro = skills.ratio
      ? '下周先拍 2 条音乐、1 条点评、1 条日常。6:3:1 按 10 条算，这周拍完，后 6 条再补 4 条音乐、2 条口播或点评。'
      : '这周大吧台连拍三条音乐，穿插一条现场点评。比例开关已暂停，这次按能一口气拍完来排。';
    return { title: '下周 4 条拍摄选题', kind: 'plan', body: [intro, ...lines].join('\n\n'), plans: picks };
  }

  function arrangementReply(prompt, previous) {
    const named = prompt.match(/《([^》]{1,24})》/)?.[1];
    const song = named || (prompt.includes('孙大剩') ? '孙大剩' : prompt.includes('安定') ? '安定' : previous?.song || '值得');
    const body = [
      `先试《${song}》的副歌，做一个 25 秒小样。`,
      '编曲｜先用木吉他和一个轻底鼓。副歌前给一个空拍，让亮哥的换气听得见。试听时按实际音域试两把调，挑开口舒服的那一把。',
      '声线｜亮哥自己录两遍，一遍贴近讲话，一遍把副歌尾字唱开。AI 帮试节奏、和声和乐器，成片留真人主唱。',
      '怎么拍｜前半段先放 AI 编曲小样，后半段亮哥在大吧台唱同一句。字幕只写“同一句，两种唱法”。正式发之前把词曲改编和发布许可问清楚。',
    ].join('\n\n');
    const title = `《${song}》AI 编曲与真人对唱`;
    return { title, kind: 'arrangement', song, body, plans: [{ title, kind: lanes[0], body }] };
  }

  function reviewReply(prompt, skills) {
    const raw = prompt.replace(/^(?:请|帮我|请帮我)?\s*(?:人设)?(?:体检|检查|审一下|看看|看一下|校验)[^：:\n]{0,24}[：:\n]\s*/u, '');
    const example = prompts[3] === prompt || /^(?:帮我|请)?\s*(?:人设)?(?:体检|检查|校验)(?:一下|文案|我的文案|人设|亮哥人设|看看)?[。！？!？?\s]*$/u.test(raw);
    const draft = example ? '我太惨了，谁都不帮我。这回在大吧台唱《孙大剩》，只求大家看完。' : raw;
    const a = auditDraft(draft, skills);
    const messages = [
      example ? '先用一段演示文案试一下。再把你的稿子贴进来，也能按这四项看。' : '这段按右侧四项过了一遍。',
      skills.tone ? (a.toneMiss ? '情绪｜别替观众下结论。留一件发生过的事，加一句亮哥会说的自嘲。' : '情绪｜没有求同情的句子。读的时候停半拍，别急着把苦处说满。') : '情绪｜这回关了防卖惨校验。',
      a.languageMiss ? '语言｜有几个词像会上写的。把大词换成“我做了什么，听起来哪里不一样”。' : '语言｜用聊天句子，赶上长句就拆成两句。',
      a.measuredRatio ? `配比｜这次写的是 ${formatRatio(a.ratio)}。${a.ratioMiss ? '按 10 条排，可改为 6 条音乐、3 条口播或点评、1 条日常。' : '右侧已按这次输入更新。'}` : '配比｜单条稿子先选所属栏目，凑齐十条再看 6:3:1。',
      a.visible.length ? `画面｜留住${a.visible.join('、')}，让观众先看到真东西。` : '画面｜普通一句话也能拍，手边有木吉他就让它入镜。',
    ];
    if (example) messages.push('可以这样说\n今儿坐回大吧台，唱首《孙大剩》。有些坎过去了还想挠头，唱起来倒顺了。来，听句副歌。');
    const title = '把体检过的文案改成口播';
    const body = messages.join('\n\n');
    return { title, kind: 'audit', audit: draft, body, plans: [{ title, kind: lanes[1], body }] };
  }

  function otherReply(prompt) {
    if (/热歌|点评|记住/.test(prompt)) {
      const title = '热歌点评：为什么听一遍就容易记住';
      const body = '先把副歌第一句唱出来。问一句“你刚听完，脑子里还剩哪两个字？”\n\n只讲一个记忆点。拿木吉他先弹原来的节奏，再少弹一个重拍。两遍都唱，让差别听得出来。';
      return { title, kind: 'other', body, plans: [{ title, kind: lanes[1], body }] };
    }
    if (/mv|短片|分镜/i.test(prompt)) {
      const title = '大吧台副歌短片试拍';
      const body = '先拍一版 25 秒。前 5 秒留西安街巷里一个实景声，中间切回固定大吧台，木吉他起第一拍。副歌只用一段真人唱，最后一秒用老磁带停下的声音收住。';
      return { title, kind: 'other', body, plans: [{ title, kind: lanes[0], body }] };
    }
    if (/《[^》]+》|副歌|怎么唱|开头|木吉他|大吧台/.test(prompt)) {
      const song = prompt.match(/《([^》]{1,24})》/)?.[1] || (prompt.includes('安定') ? '安定' : '孙大剩');
      const title = `大吧台试唱《${song}》`;
      const opening = song === '安定' ? '这首歌写给我爷爷，今儿就拿一把吉他唱给你听。' : `今天在大吧台唱《${song}》。先听一句，看你听到哪儿跟着进来。`;
      const body = `亮哥开场｜“${opening}”\n\n镜头先看手和木吉他，再回到脸。前 5 秒把话说完，接 20 秒副歌，最后留一拍琴声。`;
      return { title, kind: 'other', body, plans: [{ title, kind: lanes[0], body }] };
    }
    if (/旧物|逛|vlog|挑战|日常|粉丝|直播|市场|商演/i.test(prompt)) {
      const title = '西安街头跟拍一段';
      const body = '把镜头跟到西安旧物市场，从找一盘磁带拍起。让亮哥自己挑、自己听。回大吧台顺手唱一句当天想唱的歌，留一点市场里的声音。';
      return { title, kind: 'other', body, plans: [{ title, kind: lanes[2], body }] };
    }
    const title = '说说这一条想拍什么';
    const body = '你可以给我一首歌、一个现场，或贴一段写好的稿子。比如“给《安定》想个 25 秒开头”或“把柴房金箍棒写成一条吧台口播”。';
    return { title, kind: 'other', body, plans: [] };
  }

  function replyFor(prompt, previous, skills) {
    if (/体检|人设.{0,5}(?:偏|跑|歪)|卖惨|校验|(?:检查|看看|审一下).{0,10}文案/.test(prompt)) return reviewReply(prompt, skills);
    if (/选题|下周|排期|拍摄计划|6\s*[:：]\s*3\s*[:：]\s*1/.test(prompt)) return planReply(skills);
    if (/改编|声线|翻唱|找.{0,4}老歌|挑.{0,4}老歌|编曲/.test(prompt)) return arrangementReply(prompt, previous);
    if (/脚本|口播|采访|一段故事/.test(prompt)) return scriptReply(prompt, previous);
    if (/短一点|精简|换个说法|压缩/.test(prompt) && previous?.kind === 'script') return scriptReply(prompt, previous);
    if (previous?.kind === 'audit' && prompt.length > 16 && !/[?？]$/.test(prompt)) return reviewReply(prompt, skills);
    if (stories.some(story => story.keys.test(prompt)) && !/mv|短片|分镜|副歌|怎么唱|开头/i.test(prompt)) return scriptReply(prompt, previous);
    return otherReply(prompt);
  }

  function skillSteps(reply, skills) {
    const checked = {
      plan: skills.ratio ? '核对 6:3:1 和 30–50 岁男性听众' : '记下本次配比开关已关，按拍摄顺序排',
      script: '按五步排问题、现场、念头、转折和收尾',
      arrangement: '选一段副歌，排出编曲小样和真人试唱',
      audit: '逐项核对情绪、语言、内容配比和地方符号',
      other: '看这条适合在哪儿拍，怎么开口',
    };
    return [
      '读取白亮人设档案',
      checked[reply.kind],
      skills.tone ? '检查是不是大白话、有无卖惨' : '检查大白话，卖惨校验已暂停',
      ...(skills.quote && reply.kind !== 'audit' ? ['带入一条演示热评，供拍摄时选用'] : []),
    ];
  }

  function replyHTML(message, index) {
    const reply = message.reply;
    return `<article class="agent-exchange">
      <div class="agent-user"><div>${esc(message.prompt)}</div></div>
      <div class="agent-reply">
        <div class="agent-byline">小沙僧${!message.done ? '<small>正在写</small>' : ''}</div>
        <details class="agent-steps">
          <summary>Skill 执行步骤 <span>${reply.steps.length} 步</span></summary>
          <ol>${reply.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>
        </details>
        <div class="agent-reply-text" data-agent-reply="${index}">${esc(reply.body.slice(0, message.progress))}</div>
        <div class="btns agent-reply-actions" data-agent-actions="${index}" ${message.done ? '' : 'hidden'}>
          <button type="button" class="btn" data-agent-copy="${index}">复制内容</button>
          <button type="button" class="btn" data-agent-add="${index}" ${reply.plans.length ? '' : 'disabled title="有拍摄选题或脚本时可以加入排期"'}>加入排期</button>
        </div>
      </div>
    </article>`;
  }

  function refreshControls() {
    if (!mounted?.isConnected) return;
    mounted.querySelector('[data-agent-title]').textContent = state.messages[0]?.reply.title || '聊聊下一条拍什么';
    mounted.querySelector('[data-agent-skills]').innerHTML = skillsHTML();
    mounted.querySelector('[data-agent-monitor]').innerHTML = monitoringHTML();
    mounted.querySelector('[data-agent-send]').disabled = Boolean(state.active);
    for (const button of mounted.querySelectorAll('[data-agent-prompt]')) button.disabled = Boolean(state.active);
  }

  function showMessages() {
    const transcript = mounted.querySelector('[data-agent-transcript]');
    transcript.innerHTML = state.messages.length ? state.messages.map(replyHTML).join('') : `<div class="agent-empty">
      <span class="agent-empty-icon">${icon('M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-4A7.5 7.5 0 1 1 20 11.5zM9 11.5h1m2 0h1m2 0h1')}</span>
      <b>亮哥，下一条拍什么？</b>
      <span>从上面的指令挑一句，或把手头的稿子发过来。</span>
    </div>`;
    transcript.scrollTop = transcript.scrollHeight;
  }

  function announce(text) {
    if (mounted?.isConnected) mounted.querySelector('[data-agent-status]').textContent = text;
  }

  function stream(message) {
    if (state.active !== message) return;
    message.progress = Math.min(message.progress + Math.max(8, Math.ceil(message.reply.body.length / 29)), message.reply.body.length);
    if (mounted?.isConnected) {
      const index = state.messages.indexOf(message);
      const transcript = mounted.querySelector('[data-agent-transcript]');
      const text = transcript.querySelector(`[data-agent-reply="${index}"]`);
      if (text) text.textContent = message.reply.body.slice(0, message.progress);
      transcript.scrollTop = transcript.scrollHeight;
    }
    if (message.progress < message.reply.body.length) {
      setTimeout(() => stream(message), 25);
      return;
    }
    message.done = true;
    state.active = null;
    const index = state.messages.indexOf(message);
    if (message.reply.audit) state.audit = message.reply.audit;
    if (mounted?.isConnected) {
      const actions = mounted.querySelector(`[data-agent-actions="${index}"]`);
      if (actions) actions.hidden = false;
      actions?.closest('.agent-reply')?.querySelector('.agent-byline small')?.remove();
      const transcript = mounted.querySelector('[data-agent-transcript]');
      transcript.scrollTop = transcript.scrollHeight;
    }
    refreshControls();
    announce(message.reply.audit ? `回复写好了。人设贴合分 ${assessment().score} / 100。` : '回复写好了。');
  }

  function send(text) {
    const prompt = text.trim();
    if (!prompt || state.active || !mounted?.isConnected) return;
    const reply = replyFor(prompt, state.last, state.skills);
    reply.steps = skillSteps(reply, state.skills);
    if (state.skills.quote && reply.kind !== 'audit') {
      reply.body += '\n\n模拟热评备选｜“有些歌头一遍没听懂，过几年再听，忽然听懂了。”';
    }
    const message = { prompt, reply, progress: 0, done: false };
    state.messages.push(message);
    state.last = reply;
    state.active = message;
    state.draft = '';
    mounted.querySelector('[data-agent-input]').value = '';
    const transcript = mounted.querySelector('[data-agent-transcript]');
    if (state.messages.length === 1) transcript.replaceChildren();
    transcript.insertAdjacentHTML('beforeend', replyHTML(message, state.messages.length - 1));
    transcript.scrollTop = transcript.scrollHeight;
    refreshControls();
    announce('小沙僧正在写。');
    setTimeout(() => stream(message), 100);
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
    if (!root || mounted === root) return;
    mounted = root;
    const input = root.querySelector('[data-agent-input]');
    const file = root.querySelector('[data-agent-file]');
    input.value = state.draft;
    showMessages();
    refreshControls();
    root.addEventListener('submit', event => {
      if (!event.target.matches('[data-agent-form]')) return;
      event.preventDefault();
      send(input.value);
    });
    input.addEventListener('input', () => { state.draft = input.value; });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      send(input.value);
    });
    root.addEventListener('change', event => {
      const target = event.target;
      if (target === file) {
        choosePhoto(file);
        return;
      }
      if (!target.matches('[data-agent-skill]')) return;
      state.skills[target.dataset.agentSkill] = target.checked;
      try { localStorage.setItem(skillKey, JSON.stringify(state.skills)); }
      catch { /* 当前对话仍可使用开关。 */ }
      refreshControls();
    });
    root.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.matches('[data-agent-new]')) {
        state.messages = [];
        state.active = null;
        state.last = null;
        state.audit = null;
        state.draft = input.value = '';
        showMessages();
        refreshControls();
        input.focus();
      } else if (button.matches('[data-agent-photo]')) {
        file.click();
      } else if (button.dataset.agentStory != null) {
        input.value = state.draft = `用大吧台口播五步法，写「${stories[button.dataset.agentStory].title}」的采访脚本。`;
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      } else if (button.dataset.agentPrompt != null) {
        send(prompts[button.dataset.agentPrompt]);
      } else if (button.dataset.agentCopy != null) {
        const message = state.messages[button.dataset.agentCopy];
        if (!message?.done) return;
        try {
          await navigator.clipboard.writeText(message.reply.body);
          toast('已复制内容');
        } catch {
          toast('复制失败，可以选中回复手动复制');
        }
      } else if (button.dataset.agentAdd != null) {
        const message = state.messages[button.dataset.agentAdd];
        if (!message?.done) return;
        try {
          const count = xiaoshasheng.addPlans(message.reply.plans);
          refreshControls();
          toast(count ? `已加入日历，${count} 条排期` : '已经在日历里了');
        } catch {
          toast('没能保存排期，请再试一次');
        }
      }
    });
  }

  return { view, mount };
})();
