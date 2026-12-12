# PlayDeck 本地迁移、SEO 推广与商业化盈利总计划

> 本计划专为「**先零成本跑通流量与搜索收录 → 再买域名接广告与商业变现 → 迁移本地后由你 + 本地 Antigravity + 本地发视频插件协同推进**」设计。  
> 所有平台分成、广告网络门槛与增长路径均基于 2025–2026 年公开行业实测与官方规则整理，方便本地 Agent 接手后直接按 Checklist 逐项执行。

---

## 一、从云端一键迁移到本地电脑（含本地 Agent 接力手册）

### 1.1 本地环境准备与代码拉取
1. 在你本地电脑安装 **Node.js 22+**（PlayDeck 使用 Node 22 内置 `node:sqlite`，无需额外装数据库软件）和 **Git**。
2. 打开本地终端，拉取最新代码并启动验证：
   ```bash
   git clone https://github.com/Resova137/playdeck.git
   cd playdeck
   npm install
   npm test
   npm start
   ```
   本地服务默认运行在 `http://localhost:3456`。
3. **准备现成中英文宣传片到本地**（可放在项目上级目录或 `marketing/`，方便本地发视频插件直接读取）：
   - **竖屏首选（已更新为 `playdeck-neon.vercel.app`，适配抖音 / 小红书 / 视频号 / TikTok / Reels / YouTube Shorts）**：
     - 中文 9:16 原生竖屏：`PlayDeck_Promo_9x16_v2.mp4`（30.8s · 1080×1920 · 60fps）
     - 英文 9:16 原生竖屏：`PlayDeck_Promo_9x16_EN.mp4`（30.8s · 1080×1920 · 60fps）
   - **横屏备用（适配 YouTube / B站横屏）**：`PlayDeck_Promo_16x9_v2.mp4` / `PlayDeck_Promo_16x9_EN.mp4`（30.8s · 1920×1080 · 60fps；注意旧版 16:9 成片画面仍为旧域名，横屏发布前需用已更新的 `scripts/reel/compose_16x9*.html` 重新渲染）。
   - 建议在 `.gitignore` 中保持不把几十 MB 的 `.mp4` 推回 Git，避免仓库膨胀。
4. **生产/本地环境变量（仅本地调试或云端后台配置，勿提交到 Git）**：
   | 变量名 | 说明 | Vercel / Render 生产环境是否需要 |
   | :--- | :--- | :--- |
   | `PORT` | 本地默认 `3456` | Vercel 自动托管 / Render 自动注入 |
   | `ADMIN_PASSWORD` | 站长后台 `/#admin`（或 `Ctrl+Shift+A`）登录密码 | **必填** |
   | `SITE_URL` | 线上正式网址（当前 `https://playdeck-neon.vercel.app`，买域名后改新域名） | **建议必填** |
   | `GA4_MEASUREMENT_ID` | Google Analytics 4 衡量 ID（如 `G-ZEZWFKPHYL`） | **统计必填** |
   | `GOOGLE_SITE_VERIFICATION` | Google Search Console 的 HTML 验证 `content` 字符串 | **做收录时必填** |
   | `CRAWL_INTERVAL_HOURS` | 本地/常驻容器自动采集间隔小时数（默认 `6`；Vercel 端由 GitHub Actions 定时采集） | 可选 |
5. **（可选）如要在本地电脑重新录制 / 渲染新视频**：
   ```bash
   python3 -m pip install playwright
   python3 -m playwright install chromium
   # 同时确保本机已安装 ffmpeg（macOS: brew install ffmpeg / Windows: winget install Gyan.FFmpeg）
   ```

### 1.2 本地迁移后给本地 Antigravity 的「无缝接力提示词」
迁移到本地并用本地 Antigravity 打开 `playdeck` 文件夹后，直接把下面这段发给本地 Agent，它就能立刻接管：
> 「请先阅读项目里的 `docs/LOCAL_MIGRATION_AND_GROWTH_PLAN.md`。这是我的网页游戏发现站 PlayDeck（线上地址 `https://playdeck-neon.vercel.app`，GitHub 仓库 `Resova137/playdeck`），中英文宣传视频已下载到 `marketing/` 目录。现在请从 **阶段一（Google/Bing 收录 + 统计接入）** 开始，调用本地浏览器和我的视频发布插件，一步步和我协作执行。」

---

## 二、头部盈利网站实战对标（它们怎么做到百万流量并赚钱的？）

| 对标标杆 | 公开体量 / 核心特征 | 怎么火起来的（获客引擎） | 怎么赚钱的（变现引擎） | PlayDeck 最值得模仿的点 |
| :--- | :--- | :--- | :--- | :--- |
| **CrazyGames / Poki** | CrazyGames 公开月活 **5,000 万+**；网页小游戏顶级门户 | **程序化 SEO 霸屏**（每个游戏 + 每个品类词都有独立高权重落地页）+ 极高站内停留时长 + 开发者自带流量双向导流 | 站内贴片/激励视频广告分成（Poki 对平台带来的流量 50/50 分成、开发者自引流 100% 归开发者；CrazyGames 2026 GameMaker Jam 条款为广告 60% / 内购 70% 分成，€100 起付） | 每个游戏独立 `/play/<slug>` 详页 + 品类聚合页 + 后续为支持嵌入的游戏增加「站内直接玩」模式拉高停留时长 |
| **Neal.fun** | 2026 年 10 月 Semrush 估算月访问 **2,274 万**，平均单次停留 **11 分 15 秒** | **单点爆款短视频/推文病毒传播**：每个脑洞小网页只需在 X / TikTok / Reddit 爆一条 15 秒演示，全网自来水转发并沉淀海量高权重外链，反哺整站 Google 排名 | 品牌口碑、周边与流量沉淀（单人极低服务器成本） | 用「32KB 战斗机 / 1 in 8 Billion / WenWare」这类**一眼看懂、强反差**的爆款实机画面做每周短视频钩子 |
| **There's An AI For That (TAAFT) / 垂直导航站** | AI 工具目录头部，极高搜索长尾词覆盖 | **首波社区发布（Product Hunt / HN / Reddit）拿高权重反链** + 每日自动上新保鲜 + 给被收录创作者发「Featured 徽章」滚雪球换免费反链 | **付费推荐位 / 置顶（\$25–\$199/月）** + **付费加急收录（\$49–\$199/次）** + **周报邮件赞助**（2026 Sponsy 统计 9,865 次投放中位数：千次发送 \$10.89 / 单次赞助中位数 \$800） | **最契合 PlayDeck 早期！** 零流量门槛即可靠 Featured 推荐位和加急审核赚到第一笔美金，同时用 `/badge.svg` 换取免费外链 |
| **GameDistribution / GameMonetize / Playgama（嵌入分发联盟）** | B2B HTML5/WebGL 游戏内容库，免费提供给门户网站嵌入 | 网站主无需自己写游戏，几行 iframe 代码直接嵌入高留存精品网页游戏 | **站长零开发抽广告分成**：GameMonetize 给发布站长 **45% 分成（Net-30）**，Playgama 给 iframe 嵌入站长 **固定 50% 分成** | 解决「纯外链导航站用户点走就流失」的痛点：让 PlayDeck 既能导航爆款外站，也能站内直接开玩并按局赚广告费 |

> [!IMPORTANT]
> **关键行业数据（NitroPay 2026 网页游戏广告报告）**：**欧美澳加（Tier-1）流量的单次会话广告收益是普通地区的 3–5 倍**。因此**用英文版视频主攻 TikTok / YouTube Shorts / Instagram Reels / X / Reddit 欧美流量**，比只做中文流量的变现天花板高得多！

---

## 三、PlayDeck 四阶段落地执行路线图（你 + 本地 Agent 协作表）

### 阶段一：零成本搜索基建与数据闭环（第 1 周，花费 \$0）
> **目标**：让 Google、Bing 和 AI 搜索引擎（ChatGPT Search / Perplexity）正式收录 PlayDeck，并能看见每天真实访问量。

1. **Google Search Console 免费收录（本地浏览器 5 分钟完成）**
   - 用你的 Google 账号打开 `https://search.google.com/search-console`。
   - 添加资源选右侧 **「网址前缀 (URL prefix)」** → 填入 `https://playdeck-neon.vercel.app/`（当前阶段无需买域名即可收录）。
   - 验证选 **「HTML 标记 (HTML tag)」** → 复制 `content="..."` 里的验证码。
   - 在 Vercel 控制台 → `playdeck` 项目 → **Settings → Environment Variables** 新增 `GOOGLE_SITE_VERIFICATION=<验证码>`、`SITE_URL=https://playdeck-neon.vercel.app` 和 `GA4_MEASUREMENT_ID=G-ZEZWFKPHYL`，保存并 Redeploy 生效后，回 GSC 点验证。
   - 左侧 **「站点地图 (Sitemaps)」** 提交 `sitemap.xml`，并用顶部 **「网址检查」** 手动对首页和 10 个核心 `/play/<slug>` 页面点「请求编入索引」。
2. **Bing Webmaster Tools 一键同步（2 分钟，同步覆盖 Bing + DuckDuckGo + ChatGPT 联网搜索）**
   - 打开 `https://www.bing.com/webmasters`，直接选择 **「从 Google Search Console 导入」**，免重复验证。
3. **确认 SEO 与 AdSense 过审必备页面与统计（已上线于 `https://playdeck-neon.vercel.app`）**
   - `/llms.txt`（已上线，让 AI 搜索引擎清晰读取 PlayDeck 的定位与精选游戏列表，抢占 AI 推荐流量）。
   - 独立静态页：`/about`、`/privacy`（隐私政策）、`/contact`（商务/投稿联系）均已上线——这是后续申请 Google AdSense 和欧美广告联盟的**硬性审核条件**。
   - 零成本统计：已接入 **Google Analytics 4（GA4，`G-ZEZWFKPHYL`）**（亦可按需叠加 Cloudflare Web Analytics），看清每天 UV、来源平台、点击率最高的游戏和国家占比。

### 阶段二：双语短视频引爆 + 高权重社区首发（第 1–4 周，花费 \$0）
> **目标**：打通「短视频曝光 → 进站刷游戏 → 社区反链拉高 Google 权重」冷启动飞轮。

1. **国际平台首发（短视频优先使用 9:16 英文版 `PlayDeck_Promo_9x16_EN.mp4`，已展示 `playdeck-neon.vercel.app`，瞄准高单价 Tier-1 流量）**
   - **短视频渠道**（配合你的本地发视频插件）：YouTube Shorts、TikTok、Instagram Reels、X（Twitter）（如需发 YouTube 横屏版，先用已更新的 `scripts/reel/compose_16x9_en.html` 重新渲染 16:9 成片）。
   - **高权重反链与种子用户首发（本地浏览器逐个提交，直接拉升 Google 域名权重）**：
     - **Product Hunt**（准备 1 条英文视频 + 3 张实机截图，美西时间周二–周四 00:01 发布）
     - **Hacker News (`Show HN`)**：标题克制技术向，如 `Show HN: PlayDeck – Swipe through curated, zero-download WebGL & AI browser games`
     - **Reddit**（严禁硬广刷屏，按社区口味分享）：`r/WebGames`、`r/threejs`、`r/SideProject`、`r/InternetIsBeautiful`
     - **垂直收录目录换反链**：`AlternativeTo`、`SaaSHub`、`BetaList`、`Toolify`、`There's An AI For That`
2. **国内平台同步首发（短视频优先使用 9:16 中文版 `PlayDeck_Promo_9x16_v2.mp4`，已展示 `playdeck-neon.vercel.app`）**
   - 渠道：抖音、小红书、微信视频号、B站竖屏（利用本地发视频插件协同发布；B站横屏投稿请先用已更新的 `scripts/reel/compose_16x9.html` 重渲 16:9 成片）。
   - **防限流技巧**：抖音/小红书正文不要直接放生硬外链，把 `playdeck-neon.vercel.app` 放视频结尾画面 + 置顶评论或主页简介，正文引导「搜 PlayDeck 或看置顶评论」。
3. **建立「每周 2 条爆款单游实机短视频」长效机制**
   - 直接复用本地工作区的 9:16 竖屏流水线（`scripts/reel/capture_clips_9x16.py` + `scripts/reel/render_9x16.py`）或仓库内的 16:9 横屏流水线（`scripts/capture-reel-clips.py` + `scripts/render-promo-16x9.py`）：每周从 PlayDeck 自动采集的新热榜里挑 1–2 个最有视觉冲击力的网页游戏，录 20–30 秒中英双语实机演示，结尾统一导流回 PlayDeck。
4. **「收录徽章」免费换外链飞轮（零成本提升 Google 排名核心大招）**
   - 每周给新收录的 5–10 位独立游戏作者发简短英文 DM / 邮件（X 或 GitHub）：告诉他们作品入选了 PlayDeck 热榜并附上专属落地页 `/play/<slug>` 和现成的 `/badge.svg` 徽章代码。只要有 20% 开发者把徽章挂回自己网站或 GitHub README，你的 Google 搜索排名就会持续爬升。

### 阶段三：搜索排名放大 + 独立域名 + 留存升级（第 2–3 个月，视数据投入约 \$10–\$15/年）
> **触发条件**：当阶段二跑出真实稳定流量（例如日均访问稳定超过 100–200 人，或至少跑出一条破万播放视频），再花第一笔小钱升级，绝不提前空烧钱。

1. **购买独立根域名并绑定 Vercel（\$10–\$15/年）**
   - **为什么此时必须买域名？** 因为 **Google AdSense 明确拒绝 `*.vercel.app` / `*.onrender.com` 这类公共二级域名**，且独立短域名（如 `playdeck.fun`、`playdeck.gg`、`playdeck.games`）在抖音/TikTok 观众眼里更好记、更可信，搜索权重也完全归你自己。
   - **避坑**：优先在 **Cloudflare Registrar** 或 Porkbun 按批发原价注册（续费不涨价），在 Vercel 项目 **Settings → Domains** 绑定（按 Vercel 提示配置 A 记录 / CNAME，免费自动签发 HTTPS 证书；`render.yaml` 保留作为备用部署配置），更新 `SITE_URL` 并在 Google Search Console 做地址变更。
2. **冲击 Google 首页排名的 3 个 SEO 动作**
   - **全站英文 / 双语 SEO 详页升级**：给每个 `/play/<slug>` 详页补充 250–400 词原创玩法攻略、键位操作、创作者背景与同类游戏推荐，瞄准高搜索量英文长尾词：
     - `best free 3D browser games no download`
     - `games like neal.fun` / `weird fun websites when bored`
     - `play [游戏名] online free browser`
   - **专题合集页（Programmatic SEO）**：自动生成 `/best/no-download-3d-games`、`/best/ai-built-games`、`/best/time-waster-websites` 等高意图集合页。
   - **开启「站内直接试玩」模式**：对允许 iframe 嵌入的游戏（及 GameDistribution / Playgama 联盟游戏）提供 PlayDeck 站内全屏游框，把用户停留时间从 20 秒拉长到 3–10 分钟，同时大幅拉升 Google 排名与广告展示次数。
3. **沉淀私域回流（每周 1 封邮件周报）**
   - 在网站底部加一个极简邮箱订阅框（免费额度用 Beehiiv / Buttondown / Resend）：*「Get the 5 wildest browser games every Friday」*，把一次性刷视频来的路人变成每周固定回访的老玩家。

### 阶段四：四轨商业化盈利阶梯（第 2–6 个月+，从第一笔收入到规模化）

> 不要等到月活百万才开始变现！按下面「低门槛先行 → 程序化广告逐级升级」的阶梯推进：

| 变现轨道 | 流量门槛（2026 实测标准） | 结算方式与收益特点 | 什么时候启动 |
| :--- | :--- | :--- | :--- |
| **轨道 1：开发者付费推荐位 + 加急收录** | **0 门槛**（哪怕日活只有 200 就能卖） | 直接用站内已建好的 `#admin` 广告位管理：首页 Featured 置顶位 **\$29–\$99/月**，或 **\$19–\$49/次**（24 小时极速审核 + 官方中英文短视频展示 1 条）。通过 Stripe / Lemon Squeezy / Paddle 收款。 | **第 2 个月起即可上架「Promote Your Game」入口** |
| **轨道 2：HTML5 嵌入游戏分发分成（GameMonetize / Playgama / GameDistribution）** | **极低门槛**（需自有独立域名） | 在 PlayDeck 站内嵌入联盟游戏库，用户每玩一局自动播放贴片/激励广告：GameMonetize 站长分成 **45%（Net-30）**，Playgama iframe 嵌入站长固定 **50% 分成**。 | **绑定独立域名后立即申请** |
| **轨道 3：程序化展示/视频广告网络阶梯** | • **Google AdSense**：无流量下限（**必须自有独立域名 + 隐私政策/关于页 + 充实原创内容**）<br>• **Monumetric**：1 万月 PV<br>• **optAd360**：5 万月 PV<br>• **NitroPay (Nitro)**：**10 万月浏览**（游戏站 header bidding 强项，**Net-7 周结**）<br>• **Playwire**：**50 万月 PV**（Net-60）<br>• **Venatus**：**150 万月 PV** + ≥20% Tier-1 流量（Net-90） | 欧美 Tier-1 游戏流量 RPM 显著高于普通地区；达到 10 万月浏览后从 AdSense 切换到 NitroPay 通常能大幅提升单价与回款速度。 | **绑定域名先接 AdSense → 破 10 万 PV 升级 NitroPay → 破 50 万升级 Playwire** |
| **轨道 4：邮件周报赞助 + AI/开发工具联盟佣金** | 订阅量 2,000+ 起步 | 2026 年行业中位数约 \$10–\$24 CPM（每千次发送/打开）；同时可向来找 AI 网页游戏的极客人群推荐托管/建站/AI 编程工具拿返佣。 | **第 3–6 个月起叠加变现** |

### 服务器何时升级（把钱花在刀刃上）
- **当前（日活 < 300）**：使用免费的 **Vercel Hobby（\$0/月，无休眠加载屏，已部署于 `https://playdeck-neon.vercel.app`）** + GitHub Actions 每 6 小时自动采集提交数据库（`render.yaml` 保留作为传统常驻容器备用方案）。
- **日活 300–500 或需要跨实例持久化用户互动/评论时**：可将 SQLite 迁移到免费额度 Turso / Supabase 等外部托管数据库，或视带宽增长升级 Vercel Pro / 常驻节点，确保高并发抓取与广告审核稳定通过。

---

## 四、现成中英文多平台发布文案包（本地发视频插件直接复制使用）

### 英文国际版（竖屏首选 `PlayDeck_Promo_9x16_EN.mp4`）
- **YouTube / TikTok / Reels 标题备选**：
  1. `Zero downloads. You can play THIS right in your browser 🤯`
  2. `Stop downloading 50GB games — try these insane browser games instead`
  3. `I built a Tinder-style feed for the wildest free browser games (No download)`
- **正文文案**：
  > A 32KB 3D fighter jet, a random birth life simulator, and a 360° time-travel geography game — all running straight in your browser with ZERO downloads and ZERO sign-up.  
  > I gathered the internet's wildest playable web games into one swipeable feed updated every 6 hours.  
  > Try them free: `playdeck-neon.vercel.app` (link in bio / pinned comment)  
  > `#browsergames #webgames #indiegames #threejs #webgl #gaming #freegames #aigames #playdeck`

### 中文国内版（竖屏首选 `PlayDeck_Promo_9x16_v2.mp4`）
- **抖音 / B站 / 小红书标题备选**：
  1. `不用下载，打开浏览器就能玩到这种 3D 游戏？我把全网宝藏网页整理成了刷卡神器`
  2. `摸鱼天花板！零下载秒开：32KB 战斗机 + 随机投胎 + 360° 穿越历史猜年代`
- **正文文案**：
  > 只有 32KB 却能在浏览器直接起飞的 3D 战斗机、一键随机投胎看出生证明的人生模拟器、还有 360° 穿越回中世纪猜年代和地点的宝藏网页……  
  > 全部**无需下载、无需注册、点开就玩**！我做了一个像刷短视频一样刷好玩网页游戏的合集站 **PlayDeck**，每 6 小时自动收录全网爆款。  
  > 入口在片尾和置顶评论 👇 你刷到的第一个好玩网站是什么？  
  > `#宝藏网站 #摸鱼神器 #网页游戏 #无需下载 #独立游戏 #AI游戏 #PlayDeck`
