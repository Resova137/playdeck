const LANG_KEY = 'playdeck_lang';

const DICT = {
  en: {
    brandSub: 'Playable 3D Web',
    navExplore: 'Explore',
    navSwipe: 'Reels',
    navRankings: 'Charts',
    navStudio: 'Admin',
    searchPlaceholder: 'Search Three.js, driving, AI, physics…',
    savedLabel: 'Saved',
    submitBtn: '+ Submit game',
    publicSubmitTitle: 'Submit a playable 3D website',
    publicSubmitDesc: 'Built or found an awesome Three.js, WebGL, or AI browser world? Share it — our team reviews every submission before publishing.',
    publicSubmitBtn: 'Send for review',
    publicSubmitSuccess: 'Submitted! It will appear live once approved.',
    adminLoginTitle: 'PlayDeck Owner Console',
    adminLoginDesc: 'Enter your server ADMIN_PASSWORD to access auto-crawler, moderation queue & featured slots.',
    adminLoginBtn: 'Sign in',
    adminLogoutBtn: 'Sign out',
    trendingTitle: 'Trending',
    trendingSub: 'Community web buzz across week, month & year',
    browseAllLabel: 'Browse all playable sites',
    buzzUnit: 'buzz',
    winWeek: 'This week',
    winMonth: 'This month',
    winYear: 'This year',
    badgeHot: 'Hot',
    badgeRising: 'Rising',
    badgeNew: 'New',
    filtersBtn: 'Filters & tags',
    sortRecommended: 'For you',
    sortHot: 'Most popular',
    sortRising: '24h rising',
    sortSaved: 'Most saved',
    sortNewest: 'Newest',
    filterTagsLabel: 'Tags (multi-select)',
    tagModeAll: 'Match all',
    tagModeAny: 'Match any',
    filterTechLabel: 'Engine',
    filterModeLabel: 'Launch mode',
    modeAll: 'Any mode',
    modeHybrid: 'In-app preview',
    modeDirect: 'Direct fullscreen',
    filterSourceLabel: 'Source',
    sourceAll: 'All sources',
    clearFilters: 'Reset filters',
    tasteActive: 'Personalized for you',
    tasteSignals: 'signals',
    cardHybrid: 'Preview ▶',
    cardDirect: 'Direct ↗',
    playNow: 'Play now ↗',
    previewOrPlay: 'Play ▶',
    emptyTitle: 'No playable sites match this combination',
    emptyDesc: 'Try loosening a tag filter, or recommend a new 3D website to our catalog.',
    emptyReset: 'Reset filters',
    emptySubmit: 'Submit a site',
    swipeHint: 'Use ↑ / ↓ or scroll · Enter to play',
    swipeVideoReady: 'Video-clip ready · live preview',
    swipeMatch: 'match',
    swipeControls: 'Controls',
    swipeDirectCta: 'Launch fullscreen ↗',
    swipeSandboxCta: 'Preview in-app ▶',
    swipeComments: 'Reviews',
    swipeShare: 'Copy link',
    swipeDetails: 'Details',
    swipeNoItems: 'No items in this category yet',
    rankTitle: 'Top playable charts',
    rankDesc: 'Ranked by web buzz index, live PlayDeck launches, saves, and 24h momentum',
    boardHot: 'Overall hot',
    boardRising: '24h rising',
    boardIndie: 'Top rated',
    boardAi: 'AI native',
    playsUnit: 'plays',
    studioTitle: 'Owner Admin & Auto-Radar',
    studioDesc: 'Private operator console: free hot-site discovery (HN · GitHub · Reddit · itch.io), review queue & featured slots',
    tabRadar: 'Free auto-radar',
    tabIngest: 'Smart URL import',
    tabCatalog: 'Catalog & queue',
    tabSlots: 'Featured slots',
    radarTitle: 'Zero-cost open discovery sources',
    radarDesc: 'Pulls newly launched Three.js, WebGL & AI web games automatically every 6 hours using free public APIs and RSS feeds — zero paid APIs required.',
    syncNowBtn: 'Sync hot sites now',
    syncingBtn: 'Scanning web…',
    patrolBtn: 'Check dead links',
    patrollingBtn: 'Checking links…',
    recentRunsTitle: 'Recent automated crawl logs',
    noRunsYet: 'No crawl runs recorded yet. Click "Sync hot sites now" to fetch fresh playable worlds from live free sources.',
    healthTitle: 'Catalog link health',
    healthyLbl: 'Healthy',
    degradedLbl: 'Degraded',
    offlineLbl: 'Archived',
    probeTitle: '1. Paste any URL · Inspect metadata & embed policy',
    probeDesc: 'Fetches OpenGraph tags, detects Three.js/WebGL stack, and checks X-Frame-Options / CSP headers.',
    probeBtn: 'Inspect URL',
    probingBtn: 'Inspecting…',
    probeSamples: 'Quick samples:',
    formTitle: '2. Confirm & publish to catalog',
    publishBtn: 'Save to catalog',
    detailLaunch: 'Launch original site ↗',
    detailSandbox: 'Preview in-app ▶',
    detailLike: 'Like',
    detailLiked: 'Liked',
    detailSave: 'Save',
    detailSaved: 'Saved',
    detailSimilar: 'Similar worlds',
    detailReviews: 'Player reviews',
    reviewPlaceholder: 'Share what makes this site fun…',
    reviewAuthor: 'Your name',
    postReview: 'Post',
    savedDrawerTitle: 'Saved collection & taste',
    savedDrawerSub: 'Every like, save, and play refines your personal feed',
    savedEmpty: 'No saved sites yet. Bookmark favorites to launch them anytime.',
    toastCopied: 'Link copied:',
    toastLaunched: 'Opened in new tab ↗',
    toastLiked: 'Liked · boosted similar picks in your feed',
    toastSaved: 'Saved to your collection ★',
    toastUnsaved: 'Removed from saved'
  },
  zh: {
    brandSub: '独立 3D 网页发现',
    navExplore: '发现',
    navSwipe: '沉浸刷',
    navRankings: '榜单',
    navStudio: '站长后台',
    searchPlaceholder: '搜 Three.js、开车、AI、物理沙盒…',
    savedLabel: '收藏',
    submitBtn: '+ 投稿好站',
    publicSubmitTitle: '向 PlayDeck 推荐好玩的 3D 网站',
    publicSubmitDesc: '发现了超赞的 Three.js / WebGL / AI 网页游戏，或你是独立开发者想上架作品？填链接提交，站长审核通过即上线！',
    publicSubmitBtn: '提交给站长审核',
    publicSubmitSuccess: '投稿成功！进入审核队列，通过后将上线展示。',
    adminLoginTitle: 'PlayDeck 站长后台登录',
    adminLoginDesc: '仅限网站管理员访问：输入服务器环境变量中的 ADMIN_PASSWORD 即可管理自动采集、审核投稿与推荐位。',
    adminLoginBtn: '验证进入后台',
    adminLogoutBtn: '退出后台',
    trendingTitle: '全网热榜',
    trendingSub: '基于全网社区热度指数，支持本周、本月、年度切换',
    browseAllLabel: '浏览全部精选可玩站点',
    buzzUnit: '热度',
    winWeek: '本周热点',
    winMonth: '本月热点',
    winYear: '年度热榜',
    badgeHot: '爆',
    badgeRising: '飙',
    badgeNew: '新',
    filtersBtn: '多维标签筛选',
    sortRecommended: '为你推荐',
    sortHot: '综合最热',
    sortRising: '24h 飙升',
    sortSaved: '最多收藏',
    sortNewest: '最新收录',
    filterTagsLabel: '自定义标签（支持多选）',
    tagModeAll: '同时满足',
    tagModeAny: '满足任一',
    filterTechLabel: '渲染引擎',
    filterModeLabel: '打开方式',
    modeAll: '全部方式',
    modeHybrid: '可站内试玩',
    modeDirect: '直链全屏',
    filterSourceLabel: '发现来源',
    sourceAll: '全部来源',
    clearFilters: '重置筛选',
    tasteActive: '已按你的兴趣个性化重排',
    tasteSignals: '次信号',
    cardHybrid: '可试玩 ▶',
    cardDirect: '直链 ↗',
    playNow: '立即打开 ↗',
    previewOrPlay: '试玩 ▶',
    emptyTitle: '没有完全符合当前标签组合的网站',
    emptyDesc: '可以减少一个筛选标签，或者直接点击「投稿好站」推荐新作品。',
    emptyReset: '重置全部筛选',
    emptySubmit: '投稿好站',
    swipeHint: '按 ↑ / ↓ 或滚轮连刷 · Enter 直链开玩',
    swipeVideoReady: '短视频预览槽就绪 · 实时动态背景',
    swipeMatch: '契合',
    swipeControls: '操作提示',
    swipeDirectCta: '直链全屏开玩 ↗',
    swipeSandboxCta: '站内试玩 ▶',
    swipeComments: '热评',
    swipeShare: '分享',
    swipeDetails: '详情',
    swipeNoItems: '当前分类暂无内容',
    rankTitle: '热游风云榜',
    rankDesc: '结合全网社区热度指数与站内真实点击、收藏实时排行',
    boardHot: '综合总榜',
    boardRising: '24h 飙升',
    boardIndie: '口碑严选',
    boardAi: 'AI 原生',
    playsUnit: '次游玩',
    studioTitle: '站长管理后台 & 自动采集雷达',
    studioDesc: '仅站长可见：零成本抓取全网热点（HN · GitHub · Reddit · itch.io）、审核用户投稿与管理商业推荐位',
    tabRadar: '免费自动雷达',
    tabIngest: '单链智能收录',
    tabCatalog: '站点库与审核',
    tabSlots: '商业推荐位',
    radarTitle: '四大零成本开源热点抓取源',
    radarDesc: '全部使用公开免费 API 与 RSS（无需任何付费接口），后台每 6 小时或通过 GitHub Actions 自动同步最新 Three.js / WebGL / AI 可玩网站。',
    syncNowBtn: '立即抓取全网热点',
    syncingBtn: '正在抓取全网热点…',
    patrolBtn: '巡检死链',
    patrollingBtn: '正在检测链接健康…',
    recentRunsTitle: '自动抓取执行记录',
    noRunsYet: '尚未执行过手动抓取。点击上方「立即抓取全网热点」即可从免费公开源实时拉取最新 3D 网站。',
    healthTitle: '全库链接健康度（防 404 自动维护）',
    healthyLbl: '正常可玩',
    degradedLbl: '波动预警',
    offlineLbl: '已自动下架',
    probeTitle: '1. 贴入任意链接 · 自动抓取信息与打开策略',
    probeDesc: '自动抓取 OpenGraph 封面简介、识别 Three.js/WebGL 技术栈，并检测 X-Frame-Options / CSP 响应头。',
    probeBtn: '智能抓取',
    probingBtn: '抓取中…',
    probeSamples: '一键测试样本：',
    formTitle: '2. 确认信息并写入站点库',
    publishBtn: '收录并入库',
    detailLaunch: '直链前往原站游玩 ↗',
    detailSandbox: '站内沙盒试玩 ▶',
    detailLike: '点赞',
    detailLiked: '已赞',
    detailSave: '收藏',
    detailSaved: '已收藏',
    detailSimilar: '相似独立好站',
    detailReviews: '玩家评价',
    reviewPlaceholder: '写下你的试玩体验或亮点…',
    reviewAuthor: '你的昵称',
    postReview: '发布',
    savedDrawerTitle: '我的收藏夹 & 口味画像',
    savedDrawerSub: '每次点赞、收藏与开玩都会实时优化你的推荐结果',
    savedEmpty: '还没有收藏站点，逛到喜欢的点一下 ★ 即可随时畅玩。',
    toastCopied: '已复制直链：',
    toastLaunched: '已为你新标签页直链开启 ↗',
    toastLiked: '已点赞 · 已提升同类作品推荐权重',
    toastSaved: '已加入收藏夹 ★',
    toastUnsaved: '已从收藏夹移除'
  }
};

function detectBrowserLang() {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'en' || saved === 'zh') return saved;
  const raw = (navigator.languages && navigator.languages[0]) || navigator.language || '';
  return /^zh\b/i.test(raw) ? 'zh' : 'en';
}

let currentLang = detectBrowserLang();

export function getLang() {
  return currentLang;
}

export function setLang(next) {
  currentLang = next === 'zh' ? 'zh' : 'en';
  localStorage.setItem(LANG_KEY, currentLang);
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
}

export function toggleLang() {
  setLang(currentLang === 'zh' ? 'en' : 'zh');
  return currentLang;
}

export function t(key) {
  return DICT[currentLang]?.[key] ?? DICT.en[key] ?? key;
}

export function siteTitle(site) {
  return currentLang === 'zh' ? (site.title || site.title_en) : (site.title_en || site.title);
}

export function siteSubtitle(site) {
  return currentLang === 'zh' ? (site.subtitle || site.subtitle_en) : (site.subtitle_en || site.subtitle);
}

export function siteDesc(site) {
  return currentLang === 'zh' ? (site.description || site.description_en) : (site.description_en || site.description);
}

export function siteControls(site) {
  return currentLang === 'zh' ? (site.controls_hint || site.controls_en) : (site.controls_en || site.controls_hint);
}

export function siteHighlights(site) {
  if (currentLang === 'en' && Array.isArray(site.highlights_en) && site.highlights_en.length) {
    return site.highlights_en;
  }
  return site.highlights || [];
}

export function catLabel(cat) {
  if (!cat) return '';
  return currentLang === 'zh' ? cat.name : (cat.name_en || cat.name);
}

export function tagLabel(tagId, tagFacets = []) {
  const found = tagFacets.find((x) => x.id === tagId);
  if (found) return currentLang === 'zh' ? found.zh : found.en;
  return tagId;
}

document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
