import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { initDatabase, hydrateSiteRow } from './db.js';
import { CATEGORIES, TAG_FACETS } from './seedData.js';
import {
  computeHotScore,
  getActionWeight,
  getUserTasteProfile,
  scoreForUser,
  buildSwipeFeed,
  buildTasteSummary,
  findSimilarSites,
  buildRankings
} from './recommender.js';
import { probeSiteUrl, validateExternalUrl } from './ingestor.js';
import { FREE_SOURCES, runAutoCrawl, runHealthPatrol } from './crawler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function slugify(str) {
  const ascii = String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const rand = crypto.randomBytes(3).toString('hex');
  return ascii ? `${ascii}-${rand}` : `site-${rand}`;
}

function normalizeStringArray(val, fallback = []) {
  if (Array.isArray(val)) {
    return val.map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
  }
  if (typeof val === 'string') {
    return val
      .split(/[,，、\n]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  return fallback;
}

export function createApp({ dbPath } = {}) {
  const db = initDatabase(dbPath);
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  const publicDir = path.resolve(__dirname, '..', 'public');
  app.use(
    express.static(publicDir, {
      setHeaders(res, filePath) {
        if (/\.(html|js|css)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'no-store');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        }
      }
    })
  );

  // 0. Fast single-shot bootstrap payload for 0ms instant view/filter/language transitions
  app.get('/api/bootstrap', (req, res) => {
    const sessionId = String(req.query.sessionId || '');
    const profile = getUserTasteProfile(db, sessionId);

    const allPublished = db
      .prepare(`SELECT * FROM sites WHERE status = 'published'`)
      .all()
      .map(hydrateSiteRow)
      .map((s) => scoreForUser(s, profile));

    const categoryCounts = { all: allPublished.length };
    const tagCounts = {};
    const techCounts = {};
    let totalPlays = 0;
    let hybridCount = 0;

    for (const r of allPublished) {
      categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
      totalPlays += r.plays_count || 0;
      if (r.open_mode === 'hybrid') hybridCount += 1;
      for (const t of r.tags || []) tagCounts[t] = (tagCounts[t] || 0) + 1;
      for (const tech of r.tech_stack || []) techCounts[tech] = (techCounts[tech] || 0) + 1;
    }

    const categories = CATEGORIES.map((c) => ({ ...c, count: categoryCounts[c.id] || 0 }));
    const tagFacets = TAG_FACETS.map((t) => ({ ...t, count: tagCounts[t.id] || 0 }));
    const techFacets = ['Three.js', 'WebGL2', 'WebGL', 'WebGPU', 'WASM', 'AI Engine'].map((name) => ({
      name,
      count: techCounts[name] || 0
    }));

    const buildWindow = (col) =>
      [...allPublished]
        .sort((a, b) => (b[col] || 0) - (a[col] || 0) || b.plays_count - a.plays_count)
        .slice(0, 8)
        .map((site, idx) => ({
          ...site,
          rank: idx + 1,
          window_score: site[col] || site.plays_count,
          heat_badge:
            idx === 0 || site.trend_24h >= 48
              ? 'hot'
              : site.trend_24h >= 34
                ? 'rising'
                : Date.now() - new Date(site.created_at).getTime() < 24 * 3600 * 1000
                  ? 'new'
                  : ''
        }));

    const runs = db
      .prepare('SELECT * FROM crawl_runs ORDER BY id DESC LIMIT 12')
      .all()
      .map((r) => ({
        ...r,
        sources: JSON.parse(r.sources || '[]'),
        errors: JSON.parse(r.errors_json || '[]')
      }));

    const healthSummary = db
      .prepare(
        `SELECT
          SUM(CASE WHEN health_status = 'healthy' THEN 1 ELSE 0 END) AS healthy,
          SUM(CASE WHEN health_status = 'degraded' THEN 1 ELSE 0 END) AS degraded,
          SUM(CASE WHEN health_status = 'offline' THEN 1 ELSE 0 END) AS offline,
          COUNT(*) AS total
         FROM sites`
      )
      .get();

    const slots = db
      .prepare(
        `SELECT a.*, s.title AS site_title, s.title_en AS site_title_en, s.domain, s.cover_image
         FROM ad_slots a JOIN sites s ON s.id = a.site_id`
      )
      .all()
      .map((slot) => ({
        ...slot,
        active: Boolean(slot.active),
        ctr: slot.impressions > 0 ? Number(((slot.clicks / slot.impressions) * 100).toFixed(2)) : 0
      }));

    res.json({
      meta: {
        categories,
        tagFacets,
        techFacets,
        freeSources: FREE_SOURCES,
        kpis: {
          totalSites: allPublished.length,
          totalPlays,
          hybridCount,
          directCount: allPublished.length - hybridCount
        },
        taste: buildTasteSummary(profile),
        savedIds: [...profile.savedIds],
        likedIds: [...profile.likedIds]
      },
      sites: allPublished,
      trending: {
        week: buildWindow('score_week'),
        month: buildWindow('score_month'),
        year: buildWindow('score_year')
      },
      crawlerStatus: {
        sources: FREE_SOURCES,
        scheduleHours: Number(process.env.CRAWL_INTERVAL_HOURS ?? 6),
        healthSummary,
        recentRuns: runs
      },
      slots
    });
  });

  // 1. Health & Platform Meta
  app.get('/api/health', (req, res) => {
    const counts = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          COALESCE(SUM(plays_count), 0) AS total_plays,
          COALESCE(SUM(saves_count), 0) AS total_saves
         FROM sites`
      )
      .get();
    res.json({ ok: true, service: 'PlayDeck', stats: counts });
  });

  app.get('/api/meta', (req, res) => {
    const sessionId = String(req.query.sessionId || '');
    const rows = db
      .prepare(
        `SELECT category, tags, tech_stack, open_mode, plays_count, saves_count, likes_count, source_name
         FROM sites WHERE status = 'published'`
      )
      .all();

    const categoryCounts = { all: rows.length };
    const tagCounts = {};
    const techCounts = {};
    let totalPlays = 0;
    let hybridCount = 0;

    for (const r of rows) {
      categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
      totalPlays += r.plays_count || 0;
      if (r.open_mode === 'hybrid') hybridCount += 1;
      try {
        for (const t of JSON.parse(r.tags || '[]')) {
          tagCounts[t] = (tagCounts[t] || 0) + 1;
        }
        for (const tech of JSON.parse(r.tech_stack || '[]')) {
          techCounts[tech] = (techCounts[tech] || 0) + 1;
        }
      } catch {
        // ignore malformed json
      }
    }

    const categories = CATEGORIES.map((c) => ({
      ...c,
      count: categoryCounts[c.id] || 0
    }));

    const tagFacets = TAG_FACETS.map((t) => ({
      ...t,
      count: tagCounts[t.id] || 0
    }));

    const techFacets = ['Three.js', 'WebGL2', 'WebGL', 'WebGPU', 'WASM', 'AI Engine'].map((name) => ({
      name,
      count: techCounts[name] || 0
    }));

    const profile = getUserTasteProfile(db, sessionId);
    const activeSlots = db
      .prepare(
        `SELECT a.*, s.title AS site_title, s.title_en AS site_title_en, s.subtitle AS site_subtitle,
                s.subtitle_en AS site_subtitle_en, s.cover_image, s.url, s.domain, s.category, s.open_mode
         FROM ad_slots a
         JOIN sites s ON s.id = a.site_id
         WHERE a.active = 1`
      )
      .all();

    res.json({
      categories,
      tagFacets,
      techFacets,
      freeSources: FREE_SOURCES,
      kpis: {
        totalSites: rows.length,
        totalPlays,
        hybridCount,
        directCount: rows.length - hybridCount
      },
      taste: buildTasteSummary(profile),
      savedIds: [...profile.savedIds],
      likedIds: [...profile.likedIds],
      activeSlots
    });
  });

  // 2. Weibo-Style Trending Hot Panel (Week / Month / Year)
  app.get('/api/trending', (req, res) => {
    const win = ['week', 'month', 'year'].includes(req.query.window) ? req.query.window : 'week';
    const limit = Math.min(12, Math.max(4, parseInt(req.query.limit, 10) || 8));
    const col = win === 'year' ? 'score_year' : win === 'month' ? 'score_month' : 'score_week';

    const rows = db
      .prepare(`SELECT * FROM sites WHERE status = 'published' ORDER BY ${col} DESC, plays_count DESC LIMIT ?`)
      .all(limit)
      .map(hydrateSiteRow);

    const items = rows.map((site, idx) => {
      let badge = '';
      if (idx === 0 || site.trend_24h >= 48) badge = 'hot';
      else if (site.trend_24h >= 34) badge = 'rising';
      else if (Date.now() - new Date(site.created_at).getTime() < 24 * 3600 * 1000) badge = 'new';

      return {
        ...site,
        rank: idx + 1,
        window_score: site[col] || site.plays_count,
        heat_badge: badge
      };
    });

    res.json({ window: win, items });
  });

  // 3. Xiaohongshu Masonry Discovery Feed (Multi-Tag Custom Filter + Search + Personalization)
  app.get('/api/sites', (req, res) => {
    const {
      q = '',
      category = 'all',
      tags = '',
      tagMode = 'all',
      tech = '',
      openMode = 'all',
      device = 'all',
      source = 'all',
      sort = 'recommended',
      savedOnly = 'false',
      sessionId = '',
      status = 'published'
    } = req.query;

    const profile = getUserTasteProfile(db, String(sessionId));

    let sql = 'SELECT * FROM sites WHERE 1=1';
    const params = [];

    if (status && status !== 'all') {
      sql += ' AND status = ?';
      params.push(String(status));
    }
    if (category && category !== 'all') {
      sql += ' AND category = ?';
      params.push(String(category));
    }
    if (openMode && openMode !== 'all') {
      sql += ' AND open_mode = ?';
      params.push(String(openMode));
    }
    if (device && device !== 'all') {
      sql += ' AND device_support = ?';
      params.push(String(device));
    }
    if (source && source !== 'all') {
      sql += ' AND LOWER(source_name) = ?';
      params.push(String(source).toLowerCase());
    }

    let items = db.prepare(sql).all(...params).map(hydrateSiteRow);

    if (savedOnly === 'true') {
      items = items.filter((s) => profile.savedIds.has(s.id));
    }

    // Custom multi-tag filtering (AND or OR matching)
    const selectedTags = String(tags || '')
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (selectedTags.length > 0) {
      items = items.filter((s) => {
        const siteTags = new Set(s.tags.map((x) => x.toLowerCase()));
        return tagMode === 'any'
          ? selectedTags.some((t) => siteTags.has(t))
          : selectedTags.every((t) => siteTags.has(t));
      });
    }

    const techQuery = String(tech || '').trim().toLowerCase();
    if (techQuery) {
      items = items.filter((s) =>
        s.tech_stack.some((t) => t.toLowerCase().includes(techQuery))
      );
    }

    const search = String(q || '').trim().toLowerCase();
    if (search) {
      const terms = search.split(/\s+/).filter(Boolean);
      items = items.filter((s) => {
        const haystack = [
          s.title,
          s.title_en,
          s.subtitle,
          s.subtitle_en,
          s.description,
          s.description_en,
          s.creator,
          s.domain,
          s.category,
          s.source_name,
          ...s.tags,
          ...s.tech_stack
        ]
          .join(' ')
          .toLowerCase();
        return terms.every((t) => haystack.includes(t));
      });
    }

    const scored = items.map((s) => scoreForUser(s, profile));

    switch (sort) {
      case 'hot':
        scored.sort((a, b) => b.hot_score - a.hot_score);
        break;
      case 'rising':
        scored.sort((a, b) => b.trend_24h - a.trend_24h || b.hot_score - a.hot_score);
        break;
      case 'newest':
        scored.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        break;
      case 'most_saved':
        scored.sort((a, b) => b.saves_count - a.saves_count);
        break;
      case 'recommended':
      default:
        scored.sort((a, b) => b.personal_score - a.personal_score);
        break;
    }

    res.json({
      total: scored.length,
      taste: buildTasteSummary(profile),
      items: scored
    });
  });

  // 4. Reels / Douyin Vertical Feed
  app.get('/api/feed/swipe', (req, res) => {
    const sessionId = String(req.query.sessionId || '');
    const category = String(req.query.category || 'all');
    const excludeRaw = String(req.query.exclude || '');
    const excludeIds = excludeRaw ? excludeRaw.split(',').filter(Boolean) : [];
    res.json(buildSwipeFeed(db, { sessionId, category, excludeIds }));
  });

  // 5. Multi-Board Rankings
  app.get('/api/rankings', (req, res) => {
    const board = String(req.query.board || 'hot');
    const sessionId = String(req.query.sessionId || '');
    const items = buildRankings(db, board, sessionId);
    res.json({ board, total: items.length, items });
  });

  // 6. Site Detail + Reviews + Similar Works
  app.get('/api/sites/:id', (req, res) => {
    const sessionId = String(req.query.sessionId || '');
    const row = db
      .prepare('SELECT * FROM sites WHERE id = ? OR slug = ?')
      .get(req.params.id, req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Site not found' });
    }
    const profile = getUserTasteProfile(db, sessionId);
    const site = scoreForUser(hydrateSiteRow(row), profile);
    const reviews = db
      .prepare('SELECT * FROM reviews WHERE site_id = ? ORDER BY id DESC LIMIT 30')
      .all(site.id);
    const similar = findSimilarSites(db, site, 4);

    res.json({ site, reviews, similar });
  });

  // 7. Real-Time Interaction Tracking
  app.post('/api/sites/:id/interact', (req, res) => {
    const { action, sessionId = 'anon', slotId = '' } = req.body || {};
    const allowed = new Set(['like', 'unlike', 'save', 'unsave', 'play_click', 'view', 'swipe_dwell', 'swipe_skip']);
    if (!allowed.has(action)) {
      return res.status(400).json({ error: 'Unsupported interaction action' });
    }

    const row = db.prepare('SELECT * FROM sites WHERE id = ?').get(req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Site not found' });
    }

    const now = new Date().toISOString();
    const weight = action === 'unlike' || action === 'unsave' ? -1.5 : getActionWeight(action);

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO interactions (session_id, site_id, action, weight, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(String(sessionId), row.id, action, weight, now);

      if (action === 'like') {
        db.prepare('UPDATE sites SET likes_count = likes_count + 1, score_week = score_week + 120, trend_24h = trend_24h + 0.15 WHERE id = ?').run(row.id);
      } else if (action === 'unlike') {
        db.prepare('UPDATE sites SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(row.id);
      } else if (action === 'save') {
        db.prepare('UPDATE sites SET saves_count = saves_count + 1, score_week = score_week + 180, trend_24h = trend_24h + 0.25 WHERE id = ?').run(row.id);
      } else if (action === 'unsave') {
        db.prepare('UPDATE sites SET saves_count = MAX(0, saves_count - 1) WHERE id = ?').run(row.id);
      } else if (action === 'play_click') {
        db.prepare('UPDATE sites SET plays_count = plays_count + 1, score_week = score_week + 250, score_month = score_month + 250, score_year = score_year + 250, trend_24h = trend_24h + 0.35 WHERE id = ?').run(row.id);
      } else if (action === 'view') {
        db.prepare('UPDATE sites SET views_count = views_count + 1 WHERE id = ?').run(row.id);
      }

      if (slotId) {
        db.prepare('UPDATE ad_slots SET clicks = clicks + 1 WHERE id = ?').run(String(slotId));
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = hydrateSiteRow(db.prepare('SELECT * FROM sites WHERE id = ?').get(row.id));
    const profile = getUserTasteProfile(db, String(sessionId));

    res.json({
      ok: true,
      site: scoreForUser(updated, profile),
      taste: buildTasteSummary(profile),
      likedIds: [...profile.likedIds],
      savedIds: [...profile.savedIds]
    });
  });

  // 8. Submit Review & Rating
  app.post('/api/sites/:id/reviews', (req, res) => {
    const row = db.prepare('SELECT * FROM sites WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Site not found' });

    const author = String(req.body?.author || 'Player').trim().slice(0, 30) || 'Player';
    const content = String(req.body?.content || '').trim().slice(0, 300);
    const rating = Math.min(5, Math.max(1, parseInt(req.body?.rating, 10) || 5));

    if (content.length < 2) {
      return res.status(400).json({ error: 'Review must be at least 2 characters' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO reviews (site_id, author, rating, content, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(row.id, author, rating, content, now);

      const newCount = row.rating_count + 1;
      const newAvg = Number(((row.rating_avg * row.rating_count + rating) / newCount).toFixed(1));
      db.prepare('UPDATE sites SET rating_avg = ?, rating_count = ? WHERE id = ?').run(newAvg, newCount, row.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const reviews = db.prepare('SELECT * FROM reviews WHERE site_id = ? ORDER BY id DESC LIMIT 30').all(row.id);
    const updated = hydrateSiteRow(db.prepare('SELECT * FROM sites WHERE id = ?').get(row.id));
    res.status(201).json({ ok: true, site: updated, reviews });
  });

  // 9. Free Automated Multi-Source Crawler & Link-Rot Patrol Endpoints
  app.get('/api/crawler/status', (req, res) => {
    const runs = db
      .prepare('SELECT * FROM crawl_runs ORDER BY id DESC LIMIT 12')
      .all()
      .map((r) => ({
        ...r,
        sources: JSON.parse(r.sources || '[]'),
        errors: JSON.parse(r.errors_json || '[]')
      }));

    const healthSummary = db
      .prepare(
        `SELECT
          SUM(CASE WHEN health_status = 'healthy' THEN 1 ELSE 0 END) AS healthy,
          SUM(CASE WHEN health_status = 'degraded' THEN 1 ELSE 0 END) AS degraded,
          SUM(CASE WHEN health_status = 'offline' THEN 1 ELSE 0 END) AS offline,
          COUNT(*) AS total
         FROM sites`
      )
      .get();

    const bySource = db
      .prepare(`SELECT COALESCE(NULLIF(source_name,''), 'Curated') AS source, COUNT(*) AS count FROM sites GROUP BY source`)
      .all();

    res.json({
      sources: FREE_SOURCES,
      scheduleHours: Number(process.env.CRAWL_INTERVAL_HOURS ?? 6),
      healthSummary,
      bySource,
      recentRuns: runs
    });
  });

  app.post('/api/crawler/run', async (req, res) => {
    const {
      sources = ['hackernews', 'github', 'reddit', 'itchio'],
      maxImport = 5,
      autoPublish = true
    } = req.body || {};
    try {
      const report = await runAutoCrawl(db, {
        sources: Array.isArray(sources) ? sources : ['hackernews', 'github', 'reddit', 'itchio'],
        maxImport: Math.min(12, Math.max(1, parseInt(maxImport, 10) || 5)),
        triggerType: 'manual',
        autoPublish: Boolean(autoPublish)
      });
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Crawler execution failed' });
    }
  });

  app.post('/api/crawler/health-check', async (req, res) => {
    try {
      const limit = Math.min(40, Math.max(1, parseInt(req.body?.limit, 10) || 16));
      const report = await runHealthPatrol(db, { limit });
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err.message || 'Health patrol failed' });
    }
  });

  // 10. Smart Backend URL Probe & Header Analyzer
  app.post('/api/ingest/probe', async (req, res) => {
    const rawUrl = req.body?.url;
    try {
      const report = await probeSiteUrl(rawUrl);
      res.json(report);
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to inspect URL' });
    }
  });

  // 11. Create / Ingest a New Site
  app.post('/api/sites', (req, res) => {
    const body = req.body || {};
    let parsedUrl;
    try {
      parsedUrl = validateExternalUrl(body.url);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const title = String(body.title || '').trim().slice(0, 80);
    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const id = slugify(title);
    const domain = parsedUrl.hostname.replace(/^www\./, '');
    const subtitle = String(body.subtitle || `${domain} interactive 3D web experience`).trim().slice(0, 110);
    const description = String(body.description || subtitle).trim().slice(0, 500) || subtitle;
    const creator = String(body.creator || domain.split('.')[0]).trim().slice(0, 40);
    const creatorHandle = String(body.creator_handle || `@${creator.toLowerCase().replace(/\s+/g, '')}`).slice(0, 40);

    const validCategories = new Set(CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id));
    const category = validCategories.has(body.category) ? body.category : '3d-worlds';
    const tags = normalizeStringArray(body.tags, ['quick-play']);
    const techStack = normalizeStringArray(body.tech_stack, ['Three.js', 'WebGL']);
    const highlights = normalizeStringArray(body.highlights, ['Zero-download browser experience']);

    const openMode = body.open_mode === 'hybrid' ? 'hybrid' : 'direct';
    const embedAllowed = openMode === 'hybrid' || body.embed_allowed ? 1 : 0;
    const aspectRatio = ['3:4', '4:3', '1:1', '16:9'].includes(body.aspect_ratio) ? body.aspect_ratio : '4:3';
    const deviceSupport = body.device_support === 'desktop-first' ? 'desktop-first' : 'desktop-mobile';
    const status = body.status === 'pending' ? 'pending' : 'published';
    const coverImage = String(body.cover_image || '').trim() || '/images/real/lusion-lab.jpg';
    const previewVideo = String(body.preview_video_url || '').trim();
    const now = new Date().toISOString();

    db.prepare(`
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
    `).run({
      id,
      slug: id,
      title,
      title_en: String(body.title_en || title).slice(0, 80),
      subtitle,
      subtitle_en: String(body.subtitle_en || subtitle).slice(0, 110),
      url: parsedUrl.toString(),
      domain,
      creator,
      creator_handle: creatorHandle,
      category,
      tags: JSON.stringify(tags),
      tech_stack: JSON.stringify(techStack),
      cover_image: coverImage,
      preview_video_url: previewVideo,
      aspect_ratio: aspectRatio,
      description,
      description_en: String(body.description_en || description).slice(0, 500),
      highlights: JSON.stringify(highlights),
      highlights_en: JSON.stringify(highlights),
      controls_hint: String(body.controls_hint || 'Interactive directly via mouse & keyboard').slice(0, 100),
      controls_en: String(body.controls_en || body.controls_hint || 'Interactive directly via mouse & keyboard').slice(0, 100),
      open_mode: openMode,
      embed_allowed: embedAllowed,
      frame_policy_note: String(
        body.frame_policy_note ||
          (openMode === 'hybrid'
            ? 'Supports both in-app sandbox preview and direct fullscreen launch.'
            : 'Direct fullscreen launch for full WebGL/WebGPU performance.')
      ).slice(0, 200),
      device_support: deviceSupport,
      avg_session_min: Math.max(2, Math.min(90, parseInt(body.avg_session_min, 10) || 10)),
      is_featured: body.is_featured ? 1 : 0,
      is_sponsored: body.is_sponsored ? 1 : 0,
      sponsor_label: String(body.sponsor_label || '').slice(0, 20),
      status,
      source_name: String(body.source_name || 'Submitted').slice(0, 30),
      source_url: parsedUrl.toString(),
      health_status: 'healthy',
      fail_count: 0,
      last_checked_at: now,
      views_count: 120,
      plays_count: 42,
      likes_count: 18,
      saves_count: 11,
      rating_avg: 4.8,
      rating_count: 1,
      trend_24h: 28.0,
      score_week: 32000,
      score_month: 48000,
      score_year: 64000,
      ambient_theme: 'sunset-road',
      created_at: now,
      updated_at: now
    });

    const created = hydrateSiteRow(db.prepare('SELECT * FROM sites WHERE id = ?').get(id));
    res.status(201).json({ ok: true, site: created });
  });

  // 12. Batch JSON Import
  app.post('/api/sites/batch', (req, res) => {
    const list = req.body?.items;
    if (!Array.isArray(list) || list.length === 0) {
      return res.status(400).json({ error: 'Provide a non-empty items array' });
    }
    if (list.length > 50) {
      return res.status(400).json({ error: 'Max 50 items per batch' });
    }

    const validCategories = new Set(CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id));
    const inserted = [];
    const errors = [];
    const now = new Date().toISOString();

    const stmt = db.prepare(`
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

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      try {
        const parsedUrl = validateExternalUrl(item.url);
        const title = String(item.title || '').trim().slice(0, 80);
        if (!title) throw new Error('Missing title');
        const id = slugify(title);
        const domain = parsedUrl.hostname.replace(/^www\./, '');
        const openMode = item.open_mode === 'hybrid' ? 'hybrid' : 'direct';
        const subtitle = String(item.subtitle || `${domain} 3D experience`).slice(0, 110);

        stmt.run({
          id,
          slug: id,
          title,
          title_en: String(item.title_en || title).slice(0, 80),
          subtitle,
          subtitle_en: String(item.subtitle_en || subtitle).slice(0, 110),
          url: parsedUrl.toString(),
          domain,
          creator: String(item.creator || domain.split('.')[0]).slice(0, 40),
          creator_handle: `@${domain.split('.')[0]}`,
          category: validCategories.has(item.category) ? item.category : '3d-worlds',
          tags: JSON.stringify(normalizeStringArray(item.tags, ['quick-play'])),
          tech_stack: JSON.stringify(normalizeStringArray(item.tech_stack, ['Three.js', 'WebGL'])),
          cover_image: String(item.cover_image || '/images/real/spline-3d.jpg'),
          preview_video_url: String(item.preview_video_url || ''),
          aspect_ratio: ['3:4', '4:3', '1:1', '16:9'].includes(item.aspect_ratio) ? item.aspect_ratio : '4:3',
          description: String(item.description || subtitle).slice(0, 400),
          description_en: String(item.description_en || item.description || subtitle).slice(0, 400),
          highlights: JSON.stringify(normalizeStringArray(item.highlights, ['Batch imported playable web site'])),
          highlights_en: JSON.stringify(normalizeStringArray(item.highlights_en || item.highlights, ['Batch imported playable web site'])),
          controls_hint: String(item.controls_hint || 'Interactive in browser'),
          controls_en: String(item.controls_en || item.controls_hint || 'Interactive in browser'),
          open_mode: openMode,
          embed_allowed: openMode === 'hybrid' ? 1 : 0,
          frame_policy_note: openMode === 'hybrid' ? 'Hybrid sandbox + direct' : 'Direct fullscreen',
          device_support: 'desktop-mobile',
          avg_session_min: 10,
          is_featured: 0,
          is_sponsored: 0,
          sponsor_label: '',
          status: item.status === 'pending' ? 'pending' : 'published',
          source_name: 'Batch Import',
          source_url: parsedUrl.toString(),
          health_status: 'healthy',
          fail_count: 0,
          last_checked_at: now,
          views_count: 80,
          plays_count: 24,
          likes_count: 9,
          saves_count: 6,
          rating_avg: 4.7,
          rating_count: 1,
          trend_24h: 18.0,
          score_week: 22000,
          score_month: 32000,
          score_year: 45000,
          ambient_theme: 'studio-clay',
          created_at: now,
          updated_at: now
        });
        inserted.push(id);
      } catch (err) {
        errors.push({ index: i, error: err.message });
      }
    }

    res.status(201).json({ ok: true, importedCount: inserted.length, insertedIds: inserted, errors });
  });

  // 13. Admin Moderation & Slot Management
  app.patch('/api/sites/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM sites WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Site not found' });

    const body = req.body || {};
    const status = ['published', 'pending', 'archived'].includes(body.status) ? body.status : existing.status;
    const openMode = ['direct', 'hybrid'].includes(body.open_mode) ? body.open_mode : existing.open_mode;
    const isFeatured = body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : existing.is_featured;
    const isSponsored = body.is_sponsored !== undefined ? (body.is_sponsored ? 1 : 0) : existing.is_sponsored;
    const sponsorLabel = body.sponsor_label !== undefined ? String(body.sponsor_label).slice(0, 20) : existing.sponsor_label;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE sites
      SET status = ?, open_mode = ?, embed_allowed = ?, is_featured = ?, is_sponsored = ?, sponsor_label = ?, updated_at = ?
      WHERE id = ?
    `).run(
      status,
      openMode,
      openMode === 'hybrid' ? 1 : 0,
      isFeatured,
      isSponsored,
      sponsorLabel,
      now,
      existing.id
    );

    const updated = hydrateSiteRow(db.prepare('SELECT * FROM sites WHERE id = ?').get(existing.id));
    res.json({ ok: true, site: updated });
  });

  app.delete('/api/sites/:id', (req, res) => {
    const info = db.prepare('DELETE FROM sites WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Site not found' });
    res.json({ ok: true, deletedId: req.params.id });
  });

  app.get('/api/admin/overview', (req, res) => {
    const allSites = db
      .prepare('SELECT * FROM sites ORDER BY created_at DESC')
      .all()
      .map((r) => {
        const h = hydrateSiteRow(r);
        return { ...h, hot_score: computeHotScore(h) };
      });

    const slots = db
      .prepare(
        `SELECT a.*, s.title AS site_title, s.title_en AS site_title_en, s.domain, s.cover_image
         FROM ad_slots a
         JOIN sites s ON s.id = a.site_id`
      )
      .all()
      .map((slot) => ({
        ...slot,
        active: Boolean(slot.active),
        ctr: slot.impressions > 0 ? Number(((slot.clicks / slot.impressions) * 100).toFixed(2)) : 0
      }));

    const totals = allSites.reduce(
      (acc, s) => {
        acc.views += s.views_count;
        acc.plays += s.plays_count;
        acc.likes += s.likes_count;
        acc.saves += s.saves_count;
        if (s.status === 'published') acc.published += 1;
        if (s.status === 'pending') acc.pending += 1;
        if (s.open_mode === 'direct') acc.direct += 1;
        else acc.hybrid += 1;
        return acc;
      },
      { views: 0, plays: 0, likes: 0, saves: 0, published: 0, pending: 0, direct: 0, hybrid: 0 }
    );

    res.json({ totals, sites: allSites, slots });
  });

  app.patch('/api/admin/slots/:id', (req, res) => {
    const slot = db.prepare('SELECT * FROM ad_slots WHERE id = ?').get(req.params.id);
    if (!slot) return res.status(404).json({ error: 'Slot not found' });

    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : slot.active;
    const siteId = req.body?.site_id || slot.site_id;
    const headline = req.body?.headline ? String(req.body.headline).slice(0, 100) : slot.headline;
    const badgeText = req.body?.badge_text ? String(req.body.badge_text).slice(0, 20) : slot.badge_text;

    const targetSite = db.prepare('SELECT id FROM sites WHERE id = ?').get(siteId);
    if (!targetSite) return res.status(400).json({ error: 'Target site not found' });

    db.prepare(
      'UPDATE ad_slots SET active = ?, site_id = ?, headline = ?, badge_text = ? WHERE id = ?'
    ).run(active, siteId, headline, badgeText, slot.id);

    const updated = db
      .prepare(
        `SELECT a.*, s.title AS site_title, s.title_en AS site_title_en, s.domain, s.cover_image
         FROM ad_slots a JOIN sites s ON s.id = a.site_id WHERE a.id = ?`
      )
      .get(slot.id);

    res.json({ ok: true, slot: { ...updated, active: Boolean(updated.active) } });
  });

  // SPA fallback
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.locals.db = db;
  return app;
}
