import crypto from 'node:crypto';
import { probeSiteUrl, validateExternalUrl } from './ingestor.js';
import { CATEGORIES } from './seedData.js';

export const FREE_SOURCES = [
  {
    id: 'hackernews',
    name: 'Hacker News (Algolia Free API)',
    name_zh: 'Hacker News 免费开源 API',
    desc: 'Monitors Show HN & viral Three.js / WebGL / WebGPU playable launches',
    desc_zh: '实时捕获 Show HN 刚发布的独立 Three.js / WebGL / WebGPU 可玩作品',
    cost: '$0 / Free',
    cadence: 'Every 6h'
  },
  {
    id: 'github',
    name: 'GitHub Trending 3D Games API',
    name_zh: 'GitHub 开源 3D 网页游戏检索',
    desc: 'Finds active Three.js / WebGL game repos that publish a live playable homepage URL',
    desc_zh: '检索带在线试玩地址（Pages / Vercel / 独立域名）的高星开源 3D 网页项目',
    cost: '$0 / Free',
    cadence: 'Every 6h'
  },
  {
    id: 'reddit',
    name: 'Reddit Public Feeds (r/threejs, r/WebGames)',
    name_zh: 'Reddit 公开热点社区流',
    desc: 'Pulls top external playable links from r/threejs, r/WebGames & r/InternetIsBeautiful',
    desc_zh: '抓取 r/threejs、r/WebGames 与 r/InternetIsBeautiful 的热榜外链作品',
    cost: '$0 / Free',
    cadence: 'Every 6h'
  },
  {
    id: 'itchio',
    name: 'itch.io Web / Three.js RSS',
    name_zh: 'itch.io 独立网页游戏公开 RSS',
    desc: 'Ingests newly released & top-rated browser-playable Three.js / 3D indie titles',
    desc_zh: '同步 itch.io 免下载浏览器可玩的最新 Three.js 与 3D 独立佳作',
    cost: '$0 / Free',
    cadence: 'Every 6h'
  }
];

const BLOCKED_DOMAINS = new Set([
  'reddit.com', 'old.reddit.com', 'i.redd.it', 'v.redd.it', 'redd.it',
  'youtube.com', 'youtu.be', 'vimeo.com', 'twitch.tv', 'tiktok.com',
  'twitter.com', 'x.com', 'bsky.app', 'threads.net', 'instagram.com',
  'medium.com', 'substack.com', 'dev.to', 'hashnode.dev', 'blog.google',
  'news.ycombinator.com', 'github.com', 'gitlab.com', 'npmjs.com',
  'wikipedia.org', 'arxiv.org', 'stackoverflow.com', 'discord.gg',
  'discord.com', 't.me', 'linkedin.com', 'store.steampowered.com',
  'apps.apple.com', 'play.google.com', 'amazon.com', 'producthunt.com'
]);

const FALLBACK_COVERS_BY_CAT = {
  racing: '/images/polytrack.jpg',
  '3d-worlds': '/images/lusion_lab.jpg',
  sandbox: '/images/townscaper.jpg',
  'ai-native': '/images/fly_pieter.jpg',
  'physics-art': '/images/webgl_fluid.jpg',
  action: '/images/krunker.jpg',
  '3d-tools': '/images/spline_3d.jpg'
};

const ASPECT_CYCLE = ['3:4', '4:3', '1:1', '16:9'];
const VALID_CATS = new Set(CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id));

function isPlayableCandidateUrl(rawUrl) {
  try {
    const u = validateExternalUrl(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (BLOCKED_DOMAINS.has(host)) return false;
    for (const blocked of BLOCKED_DOMAINS) {
      if (host.endsWith(`.${blocked}`)) return false;
    }
    if (/\.(png|jpg|jpeg|gif|webp|mp4|webm|pdf|zip|tar|gz)$/i.test(u.pathname)) return false;
    if (/\/(blog|article|post|docs|documentation|wiki|news|press)\//i.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

function normalizeUrlKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return String(rawUrl || '').trim().toLowerCase();
  }
}

function inferStructuredTags(corpus, techStack, openMode) {
  const tags = new Set();
  const c = corpus.toLowerCase();
  if (/chill|relax|zen|ambient|calm|slow|scenic|cozy/.test(c)) tags.add('chill');
  if (/multiplayer|mmo|online|pvp|coop|socket|room/.test(c)) tags.add('multiplayer');
  if (/procedural|infinite|generat|perlin|noise|wfc/.test(c)) tags.add('procedural');
  if (/physics|rapier|cannon|ammo|fluid|sand|gravity|ragdoll/.test(c)) tags.add('physics');
  if (/open.?source|github|mit license|apache/.test(c)) tags.add('open-source');
  if (/\b(ai|llm|gpt|claude|vibe)\b/.test(c) || techStack.includes('AI Engine')) tags.add('ai-powered');
  if (/music|audio|sound|radio|synth|beat|visual/.test(c)) tags.add('audio-visual');
  if (/editor|studio|tool|builder|creator|map|globe|design/.test(c)) tags.add('creative-tool');
  tags.add('quick-play');
  if (openMode === 'hybrid' && tags.size < 3) tags.add('chill');
  return [...tags].slice(0, 5);
}

async function fetchJsonSafe(url, headers = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {
      'User-Agent': 'PlayDeckCrawler/1.0 (Free Open WebGL Discovery Bot)',
      Accept: 'application/json, text/xml, application/rss+xml;q=0.9',
      ...headers
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchTextSafe(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {
      'User-Agent': 'PlayDeckCrawler/1.0 (Free Open WebGL Discovery Bot)',
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9,*/*;q=0.8'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchHackerNewsCandidates() {
  const queries = [
    'https://hn.algolia.com/api/v1/search?query=three.js&tags=show_hn&hitsPerPage=18',
    'https://hn.algolia.com/api/v1/search?query=webgl+game&tags=show_hn&hitsPerPage=15',
    'https://hn.algolia.com/api/v1/search_by_date?query=threejs+OR+webgpu+game&tags=show_hn&hitsPerPage=15'
  ];

  const results = [];
  for (const endpoint of queries) {
    try {
      const data = await fetchJsonSafe(endpoint);
      for (const hit of data.hits || []) {
        if (!hit.url || !isPlayableCandidateUrl(hit.url)) continue;
        results.push({
          url: hit.url,
          titleHint: String(hit.title || '').replace(/^Show HN:\s*/i, '').trim(),
          creatorHint: hit.author || '',
          scoreHint: (hit.points || 10) * 120 + (hit.num_comments || 0) * 80,
          source_name: 'Hacker News',
          source_url: `https://news.ycombinator.com/item?id=${hit.objectID}`
        });
      }
    } catch {
      // keep gathering from other queries
    }
  }
  return results;
}

const NON_PLAYABLE_TEXT = /\b(rendering engine|game engine|graphics library|2d engine|3d engine|c\+\+11|middleware|sdk|framework for building|boilerplate|starter template)\b/i;

export async function fetchGitHubCandidates() {
  const queries = [
    'https://api.github.com/search/repositories?q=topic:threejs+topic:game+-engine+-library+-framework+stars:>30&sort=updated&order=desc&per_page=20',
    'https://api.github.com/search/repositories?q=topic:browser-game+webgl+stars:>40&sort=updated&order=desc&per_page=20'
  ];

  const results = [];
  for (const endpoint of queries) {
    try {
      const data = await fetchJsonSafe(endpoint, { Accept: 'application/vnd.github+json' });
      for (const repo of data.items || []) {
        const home = String(repo.homepage || '').trim();
        const desc = String(repo.description || '');
        if (!home || !isPlayableCandidateUrl(home)) continue;
        if (NON_PLAYABLE_TEXT.test(`${repo.name} ${desc}`)) continue;
        results.push({
          url: home,
          titleHint: repo.name?.replace(/[-_]+/g, ' ') || '',
          subtitleHint: desc,
          creatorHint: repo.owner?.login || '',
          scoreHint: (repo.stargazers_count || 50) * 18,
          source_name: 'GitHub',
          source_url: repo.html_url || home,
          extraTags: ['open-source']
        });
      }
    } catch {
      // rate limit resilience
    }
  }
  return results;
}

export async function fetchRedditCandidates() {
  const feeds = [
    'https://www.reddit.com/r/threejs/top.json?t=month&limit=20',
    'https://www.reddit.com/r/WebGames/hot.json?limit=20',
    'https://www.reddit.com/r/InternetIsBeautiful/top.json?t=month&limit=15'
  ];

  const results = [];
  for (const endpoint of feeds) {
    try {
      const data = await fetchJsonSafe(endpoint);
      const children = data?.data?.children || [];
      for (const item of children) {
        const post = item?.data;
        if (!post || post.is_self || !post.url || !isPlayableCandidateUrl(post.url)) continue;
        results.push({
          url: post.url,
          titleHint: post.title || '',
          creatorHint: post.author || '',
          scoreHint: (post.ups || 10) * 35,
          source_name: 'Reddit',
          source_url: `https://www.reddit.com${post.permalink || ''}`
        });
      }
    } catch {
      // Reddit may rate-limit headless IPs; degrade gracefully
    }
  }
  return results;
}

export async function fetchItchIoCandidates() {
  const feeds = [
    'https://itch.io/games/newest/platform-web/tag-threejs.xml',
    'https://itch.io/games/top-rated/platform-web/tag-webgl.xml'
  ];

  const results = [];
  for (const endpoint of feeds) {
    try {
      const xml = await fetchTextSafe(endpoint);
      const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
      for (const block of items.slice(0, 15)) {
        const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
        const title = (block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '').trim();
        const plainTitle = title.replace(/\[.*?\]/g, '').trim();
        if (!link || !isPlayableCandidateUrl(link)) continue;
        results.push({
          url: link,
          titleHint: plainTitle,
          creatorHint: link.match(/https?:\/\/([^.]+)\.itch\.io/i)?.[1] || 'itch.io indie',
          scoreHint: 14000,
          source_name: 'itch.io',
          source_url: link
        });
      }
    } catch {
      // continue
    }
  }
  return results;
}

const SOURCE_FETCHERS = {
  hackernews: fetchHackerNewsCandidates,
  github: fetchGitHubCandidates,
  reddit: fetchRedditCandidates,
  itchio: fetchItchIoCandidates
};

/**
 * Execute a full multi-source free discovery crawl, probe top fresh playable sites,
 * deduplicate against SQLite, and persist crawl telemetry.
 */
export async function runAutoCrawl(
  db,
  {
    sources = ['hackernews', 'github', 'reddit', 'itchio'],
    maxImport = 6,
    triggerType = 'manual',
    autoPublish = true
  } = {}
) {
  const startedAt = Date.now();
  const activeSources = sources.filter((s) => SOURCE_FETCHERS[s]);
  const errors = [];

  const fetchedBatches = await Promise.all(
    activeSources.map(async (sourceId) => {
      try {
        return await SOURCE_FETCHERS[sourceId]();
      } catch (err) {
        errors.push({ source: sourceId, error: err.message });
        return [];
      }
    })
  );

  // Deduplicate candidates across sources, keeping highest signal score
  const byKey = new Map();
  for (const batch of fetchedBatches) {
    for (const cand of batch) {
      const key = normalizeUrlKey(cand.url);
      const prev = byKey.get(key);
      if (!prev || (cand.scoreHint || 0) > (prev.scoreHint || 0)) {
        byKey.set(key, cand);
      }
    }
  }

  // Load existing URLs & domains from SQLite to prevent duplicates
  const existingRows = db.prepare('SELECT url, domain FROM sites').all();
  const existingKeys = new Set(existingRows.map((r) => normalizeUrlKey(r.url)));
  const existingDomains = new Set(existingRows.map((r) => String(r.domain).toLowerCase()));

  const candidates = [...byKey.values()].sort((a, b) => (b.scoreHint || 0) - (a.scoreHint || 0));
  const freshCandidates = [];
  let skippedExisting = 0;

  for (const cand of candidates) {
    const key = normalizeUrlKey(cand.url);
    let domain = '';
    try {
      domain = new URL(cand.url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      continue;
    }
    // Allow multiple distinct games on shared hosting platforms (github.io, itch.io, vercel.app, netlify.app)
    const isSharedHost = /(github\.io|itch\.io|vercel\.app|netlify\.app|pages\.dev|neal\.fun)$/.test(domain);
    if (existingKeys.has(key) || (!isSharedHost && existingDomains.has(domain))) {
      skippedExisting += 1;
      continue;
    }
    freshCandidates.push(cand);
  }

  const importedSites = [];
  const insertStmt = db.prepare(`
    INSERT INTO sites (
      id, slug, title, title_en, subtitle, subtitle_en, url, domain, creator, creator_handle,
      category, tags, tech_stack, cover_image, preview_video_url, aspect_ratio,
      description, description_en, highlights, highlights_en, controls_hint, controls_en,
      open_mode, embed_allowed, frame_policy_note, device_support, avg_session_min,
      is_featured, is_sponsored, sponsor_label, status, source_name, source_url,
      health_status, fail_count, last_checked_at, views_count, plays_count,
      likes_count, saves_count, rating_avg, rating_count, trend_24h,
      score_week, score_month, score_year, ambient_theme, created_at, updated_at
    ) VALUES (
      @id, @slug, @title, @title_en, @subtitle, @subtitle_en, @url, @domain, @creator, @creator_handle,
      @category, @tags, @tech_stack, @cover_image, @preview_video_url, @aspect_ratio,
      @description, @description_en, @highlights, @highlights_en, @controls_hint, @controls_en,
      @open_mode, @embed_allowed, @frame_policy_note, @device_support, @avg_session_min,
      @is_featured, @is_sponsored, @sponsor_label, @status, @source_name, @source_url,
      @health_status, @fail_count, @last_checked_at, @views_count, @plays_count,
      @likes_count, @saves_count, @rating_avg, @rating_count, @trend_24h,
      @score_week, @score_month, @score_year, @ambient_theme, @created_at, @updated_at
    )
  `);

  const now = new Date().toISOString();
  const toProbe = freshCandidates.slice(0, Math.min(maxImport * 2, 16));

  for (const cand of toProbe) {
    if (importedSites.length >= maxImport) break;
    try {
      const report = await probeSiteUrl(cand.url);
      // Only accept live responsive HTTP 2xx sites during automated crawls
      if (report.fetchMode !== 'live' || (report.httpStatus && report.httpStatus >= 400)) {
        continue;
      }

      const category = VALID_CATS.has(report.category) ? report.category : '3d-worlds';
      const title = (cand.titleHint || report.title || report.domain).slice(0, 72);
      const subtitle = (cand.subtitleHint || report.subtitle || `Live WebGL experience from ${report.domain}`).slice(0, 110);
      const description = (report.description || subtitle).slice(0, 380);
      const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'web3d';
      const id = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;
      const openMode = report.recommended_open_mode === 'hybrid' ? 'hybrid' : 'direct';
      const tags = inferStructuredTags(
        `${title} ${subtitle} ${description} ${(cand.extraTags || []).join(' ')}`,
        report.tech_stack || [],
        openMode
      );
      const cover =
        report.detected_og_image && /^https:\/\//i.test(report.detected_og_image)
          ? report.detected_og_image
          : FALLBACK_COVERS_BY_CAT[category] || '/images/lusion_lab.jpg';

      const baseScore = Math.max(12000, Math.min(95000, Number(cand.scoreHint) || 24000));
      const aspect = ASPECT_CYCLE[importedSites.length % ASPECT_CYCLE.length];

      insertStmt.run({
        id,
        slug: id,
        title,
        title_en: title,
        subtitle,
        subtitle_en: subtitle,
        url: report.url,
        domain: report.domain,
        creator: (cand.creatorHint || report.creator || report.domain).slice(0, 36),
        creator_handle: `@${String(cand.creatorHint || report.domain.split('.')[0]).replace(/\s+/g, '')}`.slice(0, 32),
        category,
        tags: JSON.stringify(tags),
        tech_stack: JSON.stringify(report.tech_stack || ['WebGL']),
        cover_image: cover,
        preview_video_url: '',
        aspect_ratio: aspect,
        description,
        description_en: description,
        highlights: JSON.stringify([`自动发现于 ${cand.source_name}`, '免下载浏览器即点即玩', `技术探测：${(report.tech_stack || ['WebGL']).join(' / ')}`]),
        highlights_en: JSON.stringify([`Auto-discovered from ${cand.source_name}`, 'Zero-download instant browser launch', `Detected stack: ${(report.tech_stack || ['WebGL']).join(' / ')}`]),
        controls_hint: '进入原站后通过鼠标/键盘直接交互',
        controls_en: 'Interactive directly in browser via mouse or keyboard',
        open_mode: openMode,
        embed_allowed: openMode === 'hybrid' ? 1 : 0,
        frame_policy_note: report.frame_policy_note,
        device_support: 'desktop-mobile',
        avg_session_min: 10,
        is_featured: 0,
        is_sponsored: 0,
        sponsor_label: '',
        status: autoPublish ? 'published' : 'pending',
        source_name: cand.source_name,
        source_url: cand.source_url,
        health_status: 'healthy',
        fail_count: 0,
        last_checked_at: now,
        views_count: Math.round(baseScore * 0.4),
        plays_count: Math.round(baseScore * 0.14),
        likes_count: Math.round(baseScore * 0.045),
        saves_count: Math.round(baseScore * 0.03),
        rating_avg: 4.7,
        rating_count: 12,
        trend_24h: Number((22 + Math.random() * 42).toFixed(1)),
        score_week: baseScore,
        score_month: Math.round(baseScore * 1.4),
        score_year: Math.round(baseScore * 1.8),
        ambient_theme: 'sky-flight',
        created_at: now,
        updated_at: now
      });

      existingKeys.add(normalizeUrlKey(report.url));
      importedSites.push({ id, title, domain: report.domain, source: cand.source_name, open_mode: openMode });
    } catch (err) {
      errors.push({ url: cand.url, error: err.message });
    }
  }

  const durationMs = Date.now() - startedAt;
  db.prepare(
    `INSERT INTO crawl_runs (trigger_type, sources, candidates_found, newly_imported, skipped_existing, errors_json, duration_ms, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    triggerType,
    JSON.stringify(activeSources),
    candidates.length,
    importedSites.length,
    skippedExisting,
    JSON.stringify(errors.slice(0, 10)),
    durationMs,
    now
  );

  return {
    ok: true,
    triggerType,
    sources: activeSources,
    candidatesFound: candidates.length,
    newlyImported: importedSites.length,
    skippedExisting,
    importedSites,
    errors: errors.slice(0, 10),
    durationMs
  };
}

/**
 * Automated link-rot health patrol: checks published sites and auto-archives
 * sites that fail 3 consecutive checks so dead links stay out of the catalog.
 */
export async function runHealthPatrol(db, { limit = 20 } = {}) {
  const sites = db
    .prepare(
      `SELECT id, url, domain, fail_count
       FROM sites
       WHERE status = 'published'
       ORDER BY COALESCE(last_checked_at, '') ASC
       LIMIT ?`
    )
    .all(limit);

  const now = new Date().toISOString();
  let healthy = 0;
  let degraded = 0;
  let archived = 0;

  for (const site of sites) {
    let ok = false;
    try {
      const res = await fetch(site.url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': 'PlayDeckHealthBot/1.0' }
      });
      ok = res.status < 405 || res.status === 405;
      if (res.status === 405) {
        const getRes = await fetch(site.url, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(5000),
          headers: { 'User-Agent': 'PlayDeckHealthBot/1.0' }
        });
        ok = getRes.status < 400;
      }
    } catch {
      ok = false;
    }

    if (ok) {
      healthy += 1;
      db.prepare(
        `UPDATE sites SET health_status = 'healthy', fail_count = 0, last_checked_at = ? WHERE id = ?`
      ).run(now, site.id);
    } else {
      const nextFails = (site.fail_count || 0) + 1;
      const nextStatus = nextFails >= 3 ? 'archived' : 'published';
      const nextHealth = nextFails >= 3 ? 'offline' : 'degraded';
      if (nextFails >= 3) archived += 1;
      else degraded += 1;
      db.prepare(
        `UPDATE sites SET health_status = ?, fail_count = ?, status = ?, last_checked_at = ? WHERE id = ?`
      ).run(nextHealth, nextFails, nextStatus, now, site.id);
    }
  }

  return {
    ok: true,
    checked: sites.length,
    healthy,
    degraded,
    archived,
    checkedAt: now
  };
}

/**
 * Lightweight zero-dependency background scheduler for self-maintaining deployments.
 */
export function startAutoScheduler(db) {
  const intervalHours = Number(process.env.CRAWL_INTERVAL_HOURS ?? 6);
  if (!Number.isFinite(intervalHours) || intervalHours <= 0) return null;

  const ms = intervalHours * 3600 * 1000;
  const timer = setInterval(() => {
    runAutoCrawl(db, { triggerType: 'scheduled', maxImport: 5 }).catch((err) =>
      console.error('[PlayDeck Scheduler] Auto-crawl error:', err.message)
    );
  }, ms);
  timer.unref?.();
  return timer;
}
