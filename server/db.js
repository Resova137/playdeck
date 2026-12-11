import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_SITES, SEED_REVIEWS, SEED_AD_SLOTS } from './seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXTRA_SITE_COLUMNS = [
  ['title_en', "TEXT DEFAULT ''"],
  ['subtitle_en', "TEXT DEFAULT ''"],
  ['description_en', "TEXT DEFAULT ''"],
  ['controls_en', "TEXT DEFAULT ''"],
  ['highlights_en', "TEXT DEFAULT '[]'"],
  ['preview_video_url', "TEXT DEFAULT ''"],
  ['source_name', "TEXT DEFAULT 'Curated'"],
  ['source_url', "TEXT DEFAULT ''"],
  ['health_status', "TEXT DEFAULT 'healthy'"],
  ['fail_count', 'INTEGER NOT NULL DEFAULT 0'],
  ['last_checked_at', "TEXT DEFAULT ''"],
  ['score_week', 'INTEGER NOT NULL DEFAULT 1000'],
  ['score_month', 'INTEGER NOT NULL DEFAULT 3000'],
  ['score_year', 'INTEGER NOT NULL DEFAULT 8000'],
  ['safety_score', 'INTEGER NOT NULL DEFAULT 100'],
  ['safety_notes', "TEXT DEFAULT ''"]
];

function isInsideDir(filePath, dirPath) {
  const rel = path.relative(path.resolve(dirPath), path.resolve(filePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isPathWritable(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const st = fs.statSync(filePath);
      if ((st.mode & 0o222) === 0) return false;
      fs.accessSync(filePath, fs.constants.W_OK);
      fs.accessSync(path.dirname(filePath), fs.constants.W_OK);
      return true;
    }
    let dir = path.dirname(filePath);
    while (dir && !fs.existsSync(dir)) {
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function findDefaultDbPath() {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'playdeck.db'),
    path.resolve(__dirname, '..', 'data', 'playdeck.db')
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function computeTmpDbFilename(sourcePath, deploymentId) {
  const parts = [];
  if (deploymentId) {
    const safeId = String(deploymentId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (safeId) parts.push(safeId);
  }
  try {
    const st = fs.statSync(sourcePath);
    if (st.isFile() && st.size > 0) {
      const sig = crypto
        .createHash('sha1')
        .update(`${sourcePath}|${st.size}|${Math.trunc(st.mtimeMs)}`)
        .digest('hex')
        .slice(0, 10);
      parts.push(sig);
    }
  } catch {
    // Source DB absent; initDatabase will create and seed a fresh SQLite DB in tmpDir
  }
  return parts.length > 0 ? `playdeck-${parts.join('-')}.db` : 'playdeck.db';
}

function copyFileAtomically(sourcePath, destPath) {
  const stagingPath = `${destPath}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.copyFileSync(sourcePath, stagingPath);
    fs.chmodSync(stagingPath, 0o644);
    for (const suffix of ['-wal', '-shm']) {
      try {
        fs.unlinkSync(`${destPath}${suffix}`);
      } catch {
        // ignore missing sidecar files
      }
    }
    try {
      if (fs.existsSync(destPath)) {
        fs.chmodSync(destPath, 0o644);
      }
    } catch {
      // ignore chmod errors if destPath disappeared concurrently
    }
    fs.renameSync(stagingPath, destPath);
  } catch (err) {
    try {
      fs.unlinkSync(stagingPath);
    } catch {
      // ignore cleanup error
    }
    try {
      const existing = fs.statSync(destPath);
      if (existing.isFile() && existing.size > 0 && isPathWritable(destPath)) {
        return;
      }
    } catch {
      // destPath was not created by a concurrent worker
    }
    throw err;
  }
}

/**
 * Resolve a writable SQLite path across local dev, Render/Docker, and Vercel serverless.
 * On serverless or read-only filesystems, copies the bundled data/playdeck.db into a
 * writable /tmp file (with 0644 permissions) once per deployment/instance.
 */
export function resolveWritableDbPath(dbPath, options = {}) {
  const rawDbPath =
    dbPath !== undefined && dbPath !== null && String(dbPath).trim() !== ''
      ? String(dbPath).trim()
      : String(process.env.PLAYDECK_DB_PATH || '').trim();
  if (rawDbPath === ':memory:') return ':memory:';

  const sourcePath = rawDbPath ? path.resolve(rawDbPath) : findDefaultDbPath();

  const tmpDir = path.resolve(options.tmpDir || os.tmpdir());
  const isServerless = Boolean(
    options.forceTmp || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const writable = isPathWritable(sourcePath);
  const needsTmp = Boolean(options.forceTmp) || !writable || (isServerless && !isInsideDir(sourcePath, tmpDir));

  if (!needsTmp) {
    return sourcePath;
  }

  const deploymentId = options.deploymentId ?? process.env.VERCEL_DEPLOYMENT_ID ?? '';
  const tmpTarget = path.join(tmpDir, computeTmpDbFilename(sourcePath, deploymentId));

  try {
    const existing = fs.statSync(tmpTarget);
    if (existing.isFile() && existing.size > 0 && isPathWritable(tmpTarget)) {
      return tmpTarget;
    }
  } catch {
    // tmpTarget does not exist yet
  }

  fs.mkdirSync(tmpDir, { recursive: true });
  let srcStat = null;
  try {
    srcStat = fs.statSync(sourcePath);
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
    // Source DB missing; SQLite will initialize and seed a new file at tmpTarget
  }
  if (srcStat && srcStat.isFile() && srcStat.size > 0) {
    copyFileAtomically(sourcePath, tmpTarget);
  }

  return tmpTarget;
}

export function initDatabase(dbPath, options = {}) {
  const target = resolveWritableDbPath(dbPath, options);
  if (target !== ':memory:') {
    fs.mkdirSync(path.dirname(target), { recursive: true });
  }

  const db = new DatabaseSync(target);
  db.exec('PRAGMA busy_timeout = 5000;');
  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch {
    db.exec('PRAGMA journal_mode = DELETE;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      subtitle TEXT NOT NULL,
      subtitle_en TEXT DEFAULT '',
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      creator TEXT NOT NULL,
      creator_handle TEXT DEFAULT '',
      category TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      tech_stack TEXT NOT NULL DEFAULT '[]',
      cover_image TEXT NOT NULL,
      preview_video_url TEXT DEFAULT '',
      aspect_ratio TEXT NOT NULL DEFAULT '3:4',
      description TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      highlights TEXT NOT NULL DEFAULT '[]',
      highlights_en TEXT NOT NULL DEFAULT '[]',
      controls_hint TEXT DEFAULT '',
      controls_en TEXT DEFAULT '',
      open_mode TEXT NOT NULL DEFAULT 'direct',
      embed_allowed INTEGER NOT NULL DEFAULT 0,
      frame_policy_note TEXT DEFAULT '',
      device_support TEXT NOT NULL DEFAULT 'desktop-mobile',
      avg_session_min INTEGER NOT NULL DEFAULT 10,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_sponsored INTEGER NOT NULL DEFAULT 0,
      sponsor_label TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      source_name TEXT DEFAULT 'Curated',
      source_url TEXT DEFAULT '',
      health_status TEXT DEFAULT 'healthy',
      fail_count INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT DEFAULT '',
      views_count INTEGER NOT NULL DEFAULT 0,
      plays_count INTEGER NOT NULL DEFAULT 0,
      likes_count INTEGER NOT NULL DEFAULT 0,
      saves_count INTEGER NOT NULL DEFAULT 0,
      rating_avg REAL NOT NULL DEFAULT 4.8,
      rating_count INTEGER NOT NULL DEFAULT 1,
      trend_24h REAL NOT NULL DEFAULT 10.0,
      score_week INTEGER NOT NULL DEFAULT 1000,
      score_month INTEGER NOT NULL DEFAULT 3000,
      score_year INTEGER NOT NULL DEFAULT 8000,
      ambient_theme TEXT DEFAULT 'sunset-road',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      site_id TEXT NOT NULL,
      author TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      site_id TEXT NOT NULL,
      action TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ad_slots (
      id TEXT PRIMARY KEY,
      placement TEXT NOT NULL,
      name TEXT NOT NULL,
      site_id TEXT NOT NULL,
      headline TEXT NOT NULL,
      badge_text TEXT NOT NULL DEFAULT 'Featured',
      pricing_hint TEXT DEFAULT '',
      impressions INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS crawl_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL DEFAULT 'manual',
      sources TEXT NOT NULL DEFAULT '[]',
      candidates_found INTEGER NOT NULL DEFAULT 0,
      newly_imported INTEGER NOT NULL DEFAULT 0,
      skipped_existing INTEGER NOT NULL DEFAULT 0,
      errors_json TEXT NOT NULL DEFAULT '[]',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sponsor_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      site_url TEXT DEFAULT '',
      package_id TEXT NOT NULL DEFAULT 'featured_week',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS page_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      path TEXT DEFAULT '/',
      utm_source TEXT DEFAULT '',
      referrer_host TEXT DEFAULT '',
      site_id TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sites_category ON sites(category);
    CREATE INDEX IF NOT EXISTS idx_sites_status ON sites(status);
    CREATE INDEX IF NOT EXISTS idx_sites_domain ON sites(domain);
    CREATE INDEX IF NOT EXISTS idx_interactions_session ON interactions(session_id);
    CREATE INDEX IF NOT EXISTS idx_interactions_site ON interactions(site_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_site ON reviews(site_id);
    CREATE INDEX IF NOT EXISTS idx_page_events_created ON page_events(created_at);
  `);

  migrateExistingColumns(db);

  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM sites').get();
  if (countRow.cnt === 0) {
    seedInitialData(db);
  } else {
    syncSeedBilingualFields(db);
  }

  return db;
}

function migrateExistingColumns(db) {
  const existingCols = new Set(
    db.prepare('PRAGMA table_info(sites)').all().map((c) => c.name)
  );
  for (const [col, def] of EXTRA_SITE_COLUMNS) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE sites ADD COLUMN ${col} ${def}`);
    }
  }
}

function syncSeedBilingualFields(db) {
  db.exec('BEGIN');
  try {
    insertMissingSeedSites(db);
    const update = db.prepare(`
      UPDATE sites
      SET title_en = ?, subtitle_en = ?, description_en = ?, controls_en = ?,
          highlights_en = ?, tags = ?, source_name = ?, source_url = ?,
          score_week = ?, score_month = ?, score_year = ?, aspect_ratio = ?,
          cover_image = CASE WHEN cover_image LIKE '/images/real/%' THEN cover_image ELSE ? END,
          health_status = COALESCE(NULLIF(health_status, ''), 'healthy')
      WHERE id = ?
    `);
    for (const s of SEED_SITES) {
      update.run(
        s.title_en,
        s.subtitle_en,
        s.description_en,
        s.controls_en,
        JSON.stringify(s.highlights_en || []),
        JSON.stringify(s.tags || []),
        s.source_name || 'Curated',
        s.source_url || s.url,
        s.score_week || 50000,
        s.score_month || 180000,
        s.score_year || 800000,
        s.aspect_ratio || '4:3',
        s.cover_image,
        s.id
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const SITE_INSERT_COLUMNS = `
      id, slug, title, title_en, subtitle, subtitle_en, url, domain, creator, creator_handle,
      category, tags, tech_stack, cover_image, preview_video_url, aspect_ratio,
      description, description_en, highlights, highlights_en, controls_hint, controls_en,
      open_mode, embed_allowed, frame_policy_note, device_support, avg_session_min,
      is_featured, is_sponsored, sponsor_label, status, source_name, source_url,
      health_status, fail_count, last_checked_at, views_count, plays_count,
      likes_count, saves_count, rating_avg, rating_count, trend_24h,
      score_week, score_month, score_year, ambient_theme, created_at, updated_at`;

function prepareSiteInsert(db, verb = 'INSERT') {
  const cols = SITE_INSERT_COLUMNS.split(',').map((c) => c.trim());
  return db.prepare(`${verb} INTO sites (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`);
}

function seedSiteParams(s, now) {
  return {
    ...s,
    tags: JSON.stringify(s.tags || []),
    tech_stack: JSON.stringify(s.tech_stack || []),
    highlights: JSON.stringify(s.highlights || []),
    highlights_en: JSON.stringify(s.highlights_en || []),
    fail_count: 0,
    last_checked_at: now,
    updated_at: s.created_at
  };
}

// Adds curated seed sites that were introduced after the database was created.
// Only rows whose id, slug and url are all absent are inserted; existing rows
// (including ones a moderator unpublished) are never touched here.
function insertMissingSeedSites(db) {
  const exists = db.prepare('SELECT 1 FROM sites WHERE id = ? OR slug = ? OR url = ?');
  const insert = prepareSiteInsert(db, 'INSERT OR IGNORE');
  const now = new Date().toISOString();
  for (const s of SEED_SITES) {
    if (!exists.get(s.id, s.slug, s.url)) insert.run(seedSiteParams(s, now));
  }
}

function seedInitialData(db) {
  const insertSite = prepareSiteInsert(db);

  const insertReview = db.prepare(`
    INSERT INTO reviews (site_id, author, rating, content, created_at)
    VALUES (@site_id, @author, @rating, @content, @created_at)
  `);

  const insertSlot = db.prepare(`
    INSERT INTO ad_slots (id, placement, name, site_id, headline, badge_text, pricing_hint, impressions, clicks, active)
    VALUES (@id, @placement, @name, @site_id, @headline, @badge_text, @pricing_hint, @impressions, @clicks, @active)
  `);

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const s of SEED_SITES) {
      insertSite.run(seedSiteParams(s, now));
    }
    for (const r of SEED_REVIEWS) {
      insertReview.run(r);
    }
    for (const slot of SEED_AD_SLOTS) {
      insertSlot.run(slot);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function hydrateSiteRow(row) {
  if (!row) return null;
  return {
    ...row,
    title_en: row.title_en || row.title,
    subtitle_en: row.subtitle_en || row.subtitle,
    description_en: row.description_en || row.description,
    controls_en: row.controls_en || row.controls_hint,
    tags: safeJsonParse(row.tags, []),
    tech_stack: safeJsonParse(row.tech_stack, []),
    highlights: safeJsonParse(row.highlights, []),
    highlights_en: safeJsonParse(row.highlights_en, []),
    embed_allowed: Boolean(row.embed_allowed),
    is_featured: Boolean(row.is_featured),
    is_sponsored: Boolean(row.is_sponsored)
  };
}

function safeJsonParse(raw, fallback) {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw ?? fallback;
  } catch {
    return fallback;
  }
}
