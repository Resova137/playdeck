import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { initDatabase, resolveWritableDbPath } from '../server/db.js';
import { SEED_SITES } from '../server/seedData.js';
import handler, { getVercelApp, resetVercelApp } from '../api/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function getBundledPublishedCount() {
  const db = new DatabaseSync(path.join(REPO_ROOT, 'data', 'playdeck.db'), { readOnly: true });
  try {
    return db.prepare("SELECT COUNT(*) AS cnt FROM sites WHERE status = 'published'").get().cnt;
  } finally {
    db.close();
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDirSafe(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore Windows file lock races during cleanup
  }
}

describe('Vercel Serverless Adaptation & Local/Render Compatibility', () => {
  const savedEnv = {};
  const envKeys = [
    'VERCEL',
    'VERCEL_DEPLOYMENT_ID',
    'AWS_LAMBDA_FUNCTION_NAME',
    'PLAYDECK_DB_PATH',
    'SITE_URL',
    'ADMIN_PASSWORD',
    'GA4_MEASUREMENT_ID',
    'GOOGLE_SITE_VERIFICATION'
  ];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    resetVercelApp();
  });

  afterEach(() => {
    resetVercelApp();
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('ships valid vercel.json and keeps index.html out of public/ so dynamic / head injection runs on Vercel', () => {
    const cfgPath = path.join(REPO_ROOT, 'vercel.json');
    assert.ok(fs.existsSync(cfgPath), 'vercel.json must exist');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

    assert.equal(cfg.framework, null);
    assert.equal(cfg.outputDirectory, 'public');
    assert.ok(cfg.functions?.['api/index.js']?.includeFiles?.includes('data/playdeck.db'));
    assert.ok(cfg.functions?.['api/index.js']?.includeFiles?.includes('server/templates/**'));
    assert.ok(
      cfg.rewrites?.some((r) => r.source === '/(.*)' && r.destination === '/api/index'),
      'rewrites must route /(.*) directly to /api/index'
    );

    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.engines?.node, '22.x', 'engines.node should pin 22.x for Vercel Node 22 parity');

    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, 'public', 'index.html')),
      false,
      'public/index.html must not exist or Vercel static CDN will bypass Express dynamic head injection on /'
    );
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, 'server', 'templates', 'index.html')),
      true,
      'server/templates/index.html must exist'
    );
  });

  it('keeps :memory: databases untouched via arg or PLAYDECK_DB_PATH even under VERCEL=1', () => {
    process.env.VERCEL = '1';
    assert.equal(resolveWritableDbPath(':memory:'), ':memory:');
    process.env.PLAYDECK_DB_PATH = ':memory:';
    assert.equal(resolveWritableDbPath(), ':memory:');
    const db = initDatabase();
    try {
      const row = db.prepare("SELECT COUNT(*) AS cnt FROM sites WHERE status = 'published'").get();
      assert.equal(row.cnt, SEED_SITES.length);
    } finally {
      db.close();
    }
  });

  it('copies bundled data/playdeck.db into writable /tmp on VERCEL=1 without modifying the source DB', () => {
    const tmpDir = makeTempDir('pd-vercel-copy-');
    const bundledDb = path.join(REPO_ROOT, 'data', 'playdeck.db');
    const bundledPublished = getBundledPublishedCount();
    assert.ok(
      bundledPublished > SEED_SITES.length,
      `expected bundled DB to contain crawled sites beyond SEED_SITES (${SEED_SITES.length}), got ${bundledPublished}`
    );
    const beforeStat = fs.statSync(bundledDb);
    try {
      process.env.VERCEL = '1';
      process.env.VERCEL_DEPLOYMENT_ID = 'dpl_test_cold_001';

      const target = resolveWritableDbPath(undefined, { tmpDir });
      assert.ok(target.startsWith(tmpDir), `expected path inside ${tmpDir}, got ${target}`);
      assert.notEqual(path.resolve(target), path.resolve(bundledDb));
      assert.ok(fs.existsSync(target), 'copied DB file must exist');

      const db = initDatabase(target);
      try {
        const count = db.prepare("SELECT COUNT(*) AS cnt FROM sites WHERE status = 'published'").get();
        assert.equal(count.cnt, bundledPublished, 'copied /tmp DB must preserve all bundled published sites');

        const fighter = db.prepare('SELECT id, slug FROM sites WHERE slug = ?').get('fighter-32kb');
        assert.equal(fighter?.id, 'fighter-32kb');

        // Verify SQLite write succeeds on the /tmp copy
        db.prepare(
          `INSERT INTO page_events (event_type, path, utm_source, referrer_host, site_id, created_at)
           VALUES ('pageview', '/vercel-test', 'test', '', '', ?)`
        ).run(new Date().toISOString());
        const ev = db.prepare("SELECT COUNT(*) AS cnt FROM page_events WHERE path = '/vercel-test'").get();
        assert.equal(ev.cnt, 1);

        // Warm reuse: second resolve for same deployment returns exact same file & preserves writes
        const warmTarget = resolveWritableDbPath(undefined, { tmpDir });
        assert.equal(warmTarget, target);
      } finally {
        db.close();
      }

      // New deployment ID gets a fresh copy without earlier test write
      process.env.VERCEL_DEPLOYMENT_ID = 'dpl_test_cold_002';
      const nextTarget = resolveWritableDbPath(undefined, { tmpDir });
      assert.notEqual(nextTarget, target);
      const nextDb = initDatabase(nextTarget);
      try {
        const ev = nextDb.prepare("SELECT COUNT(*) AS cnt FROM page_events WHERE path = '/vercel-test'").get();
        assert.equal(ev.cnt, 0);
      } finally {
        nextDb.close();
      }

      // Bundled source DB must remain unmodified
      const afterStat = fs.statSync(bundledDb);
      assert.equal(afterStat.size, beforeStat.size);
      assert.equal(afterStat.mtimeMs, beforeStat.mtimeMs);
    } finally {
      removeDirSafe(tmpDir);
    }
  });

  it('automatically copies a read-only (0444) source DB to writable tmpDir even when VERCEL is unset', () => {
    const srcDir = makeTempDir('pd-ro-src-');
    const tmpDir = makeTempDir('pd-ro-tmp-');
    const roDb = path.join(srcDir, 'playdeck.db');
    try {
      fs.copyFileSync(path.join(REPO_ROOT, 'data', 'playdeck.db'), roDb);
      fs.chmodSync(roDb, 0o444);

      const resolved = resolveWritableDbPath(roDb, { tmpDir });
      assert.ok(resolved.startsWith(tmpDir), `expected read-only DB to copy into ${tmpDir}, got ${resolved}`);

      const db = initDatabase(resolved);
      try {
        db.prepare(
          `INSERT INTO page_events (event_type, path, utm_source, referrer_host, site_id, created_at)
           VALUES ('pageview', '/ro-write-ok', '', '', '', ?)`
        ).run(new Date().toISOString());
        const row = db.prepare("SELECT COUNT(*) AS cnt FROM page_events WHERE path = '/ro-write-ok'").get();
        assert.equal(row.cnt, 1);
      } finally {
        db.close();
      }
    } finally {
      try {
        fs.chmodSync(roDb, 0o644);
      } catch {
        // ignore
      }
      removeDirSafe(srcDir);
      removeDirSafe(tmpDir);
    }
  });

  it('replaces a stale read-only (0444) tmpTarget and propagates real copy errors instead of silently seeding', () => {
    const tmpDir = makeTempDir('pd-ro-target-');
    const bundledDb = path.join(REPO_ROOT, 'data', 'playdeck.db');
    const bundledPublished = getBundledPublishedCount();
    try {
      process.env.VERCEL = '1';
      process.env.VERCEL_DEPLOYMENT_ID = 'dpl_ro_target_001';

      // Create a stale read-only target file at the exact destination path
      const firstTarget = resolveWritableDbPath(bundledDb, { tmpDir });
      fs.chmodSync(firstTarget, 0o444);

      const recovered = resolveWritableDbPath(bundledDb, { tmpDir });
      assert.equal(recovered, firstTarget);
      const db = initDatabase(recovered);
      try {
        const cnt = db.prepare("SELECT COUNT(*) AS cnt FROM sites WHERE status = 'published'").get().cnt;
        assert.equal(cnt, bundledPublished);
        db.prepare(
          `INSERT INTO page_events (event_type, path, utm_source, referrer_host, site_id, created_at)
           VALUES ('pageview', '/recovered-ro', '', '', '', ?)`
        ).run(new Date().toISOString());
      } finally {
        db.close();
      }

      // If destination path is blocked by an existing directory inside a valid tmpDir, copyFileAtomically must throw rather than silently falling back to seeding
      const failDir = makeTempDir('pd-copy-fail-');
      try {
        process.env.VERCEL_DEPLOYMENT_ID = 'dpl_copy_fail_002';
        const expectedDest = resolveWritableDbPath(bundledDb, { tmpDir: failDir });
        fs.unlinkSync(expectedDest);
        fs.mkdirSync(expectedDest);
        assert.throws(() => {
          resolveWritableDbPath(bundledDb, { tmpDir: failDir });
        });
      } finally {
        removeDirSafe(failDir);
      }
    } finally {
      removeDirSafe(tmpDir);
    }
  });

  it('gracefully seeds a fresh DB in tmpDir when bundled DB file is absent on serverless', () => {
    const tmpDir = makeTempDir('pd-missing-tmp-');
    const missingSrc = path.join(tmpDir, 'nonexistent-parent', 'missing.db');
    try {
      process.env.VERCEL = '1';
      const target = resolveWritableDbPath(missingSrc, { tmpDir, forceTmp: true });
      assert.ok(target.startsWith(tmpDir));

      const db = initDatabase(target);
      try {
        const row = db.prepare("SELECT COUNT(*) AS cnt FROM sites WHERE status = 'published'").get();
        assert.equal(row.cnt, SEED_SITES.length);
      } finally {
        db.close();
      }
    } finally {
      removeDirSafe(tmpDir);
    }
  });

  it('serves all production routes + dynamic SEO/GA4/GSC + writes through api/index.js under VERCEL=1', async () => {
    const deployId = `dpl_http_${Date.now()}`;
    const bundledPublished = getBundledPublishedCount();
    process.env.VERCEL = '1';
    process.env.VERCEL_DEPLOYMENT_ID = deployId;
    process.env.SITE_URL = 'https://playdeck-test.vercel.app';
    process.env.GA4_MEASUREMENT_ID = 'G-ZEZWFKPHYL';
    process.env.GOOGLE_SITE_VERIFICATION = 'verify_$&_12345';
    process.env.ADMIN_PASSWORD = 'vercel-test-admin-pwd';

    const server = http.createServer((req, res) => handler(req, res));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    let tmpDbPath = '';

    try {
      const home = await fetch(`${base}/`);
      assert.equal(home.status, 200);
      const homeHtml = await home.text();
      assert.ok(!homeHtml.includes('<!-- PLAYDECK_DYNAMIC_HEAD -->'), 'placeholder must be replaced');
      assert.ok(homeHtml.includes('<link rel="canonical" href="https://playdeck-test.vercel.app/" />'));
      assert.ok(homeHtml.includes('content="verify_$&_12345"'), '$& in env var must not expand replacement pattern');
      assert.ok(homeHtml.includes('googletagmanager.com/gtag/js?id=G-ZEZWFKPHYL'));
      assert.ok(home.headers.get('content-security-policy')?.includes('https://www.googletagmanager.com'));

      // Verify multi-value x-forwarded-host handling when SITE_URL is unset
      delete process.env.SITE_URL;
      const proxiedRobots = await fetch(`${base}/robots.txt`, {
        headers: { 'x-forwarded-proto': 'https, http', 'x-forwarded-host': 'playdeck-edge.vercel.app, internal.proxy' }
      });
      assert.equal(proxiedRobots.status, 200);
      assert.ok((await proxiedRobots.text()).includes('Sitemap: https://playdeck-edge.vercel.app/sitemap.xml'));
      process.env.SITE_URL = 'https://playdeck-test.vercel.app';

      tmpDbPath = getVercelApp().locals.dbPath;
      assert.ok(tmpDbPath.startsWith(path.resolve(os.tmpdir())), `DB must run in tmpdir, got ${tmpDbPath}`);

      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      const healthBody = await health.json();
      assert.equal(healthBody.ok, true);
      assert.equal(healthBody.stats.published, bundledPublished);

      const boot = await fetch(`${base}/api/bootstrap`);
      assert.equal(boot.status, 200);
      const bootBody = await boot.json();
      assert.equal(bootBody.isAdmin, false);
      assert.ok(bootBody.sites.some((s) => s.slug === 'fighter-32kb'));

      const fighter = await fetch(`${base}/play/fighter-32kb`);
      assert.equal(fighter.status, 200);
      const fighterHtml = await fighter.text();
      assert.ok(fighterHtml.includes('32KB Fighter'));
      assert.ok(fighterHtml.includes('https://playdeck-test.vercel.app/play/fighter-32kb'));
      assert.ok(fighterHtml.includes('G-ZEZWFKPHYL'));

      for (const route of ['/about', '/privacy', '/contact', '/llms.txt', '/sitemap.xml', '/robots.txt', '/badge.svg']) {
        const res = await fetch(`${base}${route}`);
        assert.equal(res.status, 200, `expected HTTP 200 for ${route}, got ${res.status}`);
        const text = await res.text();
        if (route !== '/badge.svg') {
          assert.ok(text.includes('https://playdeck-test.vercel.app'), `expected SITE_URL in ${route}`);
        }
      }

      // Direct hit to /api/index or /api/index.js must not leak source code
      const directEntry = await fetch(`${base}/api/index.js`);
      assert.equal(directEntry.status, 404);
      const directFunc = await fetch(`${base}/api/index`);
      assert.equal(directFunc.status, 404);

      // Write endpoints must succeed on the /tmp SQLite copy
      const track = await fetch(`${base}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_type: 'pageview', path: '/', utm_source: 'vercel-test' })
      });
      assert.equal(track.status, 200);

      const interact = await fetch(`${base}/api/sites/fighter-32kb/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'like', sessionId: 'vercel_smoke_sess' })
      });
      assert.equal(interact.status, 200);
      const interactBody = await interact.json();
      assert.equal(interactBody.ok, true);
      assert.equal(interactBody.site.liked, true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      resetVercelApp();
      if (tmpDbPath) {
        for (const suffix of ['', '-wal', '-shm']) {
          try {
            fs.unlinkSync(`${tmpDbPath}${suffix}`);
          } catch {
            // ignore
          }
        }
      }
    }
  });

  it('preserves local/Render server/index.js startup and static asset serving', async () => {
    const tmpDir = makeTempDir('pd-local-srv-');
    const localDb = path.join(tmpDir, 'local.db');
    const port = await getFreePort();
    const child = spawn(process.execPath, ['--no-warnings', 'server/index.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        CRAWL_INTERVAL_HOURS: '0',
        PLAYDECK_DB_PATH: localDb
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('server/index.js failed to start within 5s')), 5000);
        let stderr = '';
        child.stdout.on('data', (chunk) => {
          if (chunk.toString().includes('PlayDeck server listening')) {
            clearTimeout(timeout);
            resolve();
          }
        });
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('exit', (code) => {
          clearTimeout(timeout);
          reject(new Error(`server/index.js exited early (${code}): ${stderr}`));
        });
      });

      const base = `http://127.0.0.1:${port}`;
      const home = await fetch(`${base}/`);
      assert.equal(home.status, 200);
      assert.ok((await home.text()).includes('PlayDeck'));

      const css = await fetch(`${base}/styles.css`);
      assert.equal(css.status, 200);
      assert.ok((await css.text()).includes(':root'));

      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).ok, true);
    } finally {
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
      removeDirSafe(tmpDir);
    }
  });
});
