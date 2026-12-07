# 小沙僧 · 白亮 AI 运营工作台

独立音乐人 **白亮（亮哥）** 的专属 AI 运营工作台演示版（基于开源项目 [麦田 mdldm-maitian](https://github.com/CzzzzzzJ/mdldm-maitian) 二次改造，纯 Node.js 零外部依赖）。

内置完整模拟运营数据（10 期 6:3:1 策划作品、7 平台粉丝与增长曲线、日历排期、内容档案、5 个业务 Skill 与 4 条每周自动化任务），并**自动检索并连接本机已登录的 Codex CLI**，实现开箱即用的多模型实时对话、人设监测、技能管理与自动化执行。

---

## 一、三步开箱演示（零配置自动连本机 Codex）

### 环境要求
- **Node.js ≥ 22.5**（项目零 `npm install`，直接运行）
- 如需体验「小沙僧」实时对话：本机安装并已登录 **Codex**（ChatGPT Desktop 内置 Codex CLI、Codex App 或 `codex` CLI 均可，运行过 `codex login` 即可，无需额外配置 API Key）

### 启动步骤
```bash
# 1. 克隆仓库
git clone https://github.com/GYF0311/xiaoshaseng-workbench.git
cd xiaoshaseng-workbench

# 2. 直接启动演示服务（自动生成最新日期的本地演示库，并自动检索本机 Codex）
npm start
# 或：node src/demo.mjs

# 3. 浏览器打开
# http://localhost:8788/?key=demo
```

> 如需重建/重置演示模拟数据，运行：`npm run demo:reset`（即 `node src/demo.mjs --reset`）。

---

## 二、自动检索本机已登录 Codex 机制

启动或聊天时，工作台会按以下优先级**自动搜索当前电脑上已安装的 Codex CLI** 并直接复用本机 `~/.codex/auth.json` 登录态与可用模型列表：

1. 环境变量 `CODEX_CLI_PATH`
2. 工作台左下角「设置」中手动覆盖的 CLI 路径
3. macOS `ChatGPT.app` / `Codex.app` 随附的最新版 Codex CLI（支持 `GPT-6.2 Sol` / `GPT-6.2 Astra` 等最新模型）
4. 常见包管理器路径（Homebrew `/opt/homebrew/bin/codex`、`/usr/local/bin/codex`、`~/.npm-global/bin/codex`、`~/.volta/bin/codex`、`~/.local/bin/codex`、Windows npm 全局路径）
5. 系统 `PATH` 中的 `codex`（含 Windows `codex.exe` / `codex.cmd`）

启动服务时，终端会自动提示检测到的 Codex 版本及登录状态；连接时会自动隔离全局无关 MCP/插件以保证低延迟响应，**不修改用户原有的 `~/.codex/config.toml`**。

---

## 三、核心功能与 7 大页面

顶部导航包含完整 7 个工作台视图：
- **`大屏`**：下期/近期发布期次切换大卡、全网 7 平台粉丝总览与近 30 天堆叠趋势图、白亮大白话运营诊断、各平台增长小卡。
- **`小沙僧`（AI 运营工作台）**：
  - **左栏（完整会话与管理）**：新建聊天、搜索会话、置顶、绑定/新建桌面文件夹与自定义专题分组、会话移动归类、技能管理入口、自动化任务中心、设置面板。
  - **中栏（实时流式真对话）**：支持动态切换本机可用官方模型（如 `GPT-6.2 Sol`、`GPT-6.2 Astra`、`GPT-6.1 Terra`、`GPT-6.1 Sol`、`GPT-6 Astra`、`GPT-6 Sol`、`GPT-6 Luna`、`GPT-5.6 Luna`）、思考强度、访问权限（只读分析 / 完全访问），并自动携带当前看板模拟数据上下文实时问答。
  - **右栏（白亮人设与能力）**：白亮大吧台视觉形象（支持本地替换预览）、人设核心定位与 6:3:1 配比、实时热加载的 Markdown 技能卡片（支持新建、在线编辑、拖拽/导入 `.md` 文件、删除）。
- **`流量`**：多平台播放趋势与作品表现对比。
- **`日历`**：月视图排期，直观呈现每周 3–4 更的 6:3:1 发布节奏。
- **`转化`**：播放 → 互动 → 粉丝与商业化转化漏斗模拟视图。
- **`档案`**：10 期白亮代表性策划内容卡片网格。
- **`系统`**：本地服务状态、平台列表、调度设置与 Codex 连接自检。

---

## 四、仓库已附带的模拟数据与人设/技能资产

克隆后无需任何额外下载，仓库内已完整包含全部演示底料：
- **`demo/xiaoshasheng/projects/bailiang-1` ~ `bailiang-10`**：10 期贴合白亮 6:3:1 策划的 `publish.json` 与 `3:4` / `4:3` 封面图（`src/demo.mjs` 启动时会自动据此生成贴合当天日期的本地模拟数据库与播放曲线）。
- **`agent-context/AGENTS.md`**：小沙僧总控指令与 5 条红线（大白话禁黑话、苦中作乐禁卖惨、不编造数据、弱化外部依赖）。
- **`agent-context/persona/bailiang-persona.md`**：白亮完整真实履历、网易云底盘数据、7 大人生故事、6 个月成长节奏与真实变现行情。
- **`agent-context/skills/`**：5 个即刻生效的业务 Skill（`6:3:1 选题策展`、`吧台口播脚本`、`人设体检与防跑偏`、`看板数据分析与止损建议`、`AI 改歌与 MV 创意`）。
- **`agent-context/groups.json` / `sessions.json` / `automations.json` / `settings.json`**：预置 4 个专题分组、5 条示范历史对话、4 条每周自动化任务与通用默认配置。

---

## 五、常用命令与测试

```bash
npm start         # 启动演示工作台（http://localhost:8788/?key=demo）
npm run demo:reset # 重置模拟数据库
npm test          # 运行全部自动化单元测试
```

---

## 六、开源致谢

本项目基于 [CzzzzzzJ/mdldm-maitian（麦田）](https://github.com/CzzzzzzJ/mdldm-maitian)（MIT License）改造与扩展，特此致谢原作者。
