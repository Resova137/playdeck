import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.js';
import { SEED_SITES } from '../server/seedData.js';

let server;
let baseUrl;
let app;
const TEST_ADMIN_PWD = 'test-secret-playdeck-2026';

async function apiJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body, headers: res.headers };
}

describe('PlayDeck Full-Stack API (Security Auth + Safety Screening + Monetization + SEO)', () => {
  before(async () => {
    app = createApp({ dbPath: ':memory:', adminPassword: TEST_ADMIN_PWD, skipNetworkScreening: true });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    app.locals.db.close();
  });

  it('serves health, bilingual meta, tag facets, and honest zeroed likes', async () => {
    const { status, body } = await apiJson('/api/health');
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.stats.published, SEED_SITES.length);

    const boot = await apiJson('/api/bootstrap');
    assert.equal(boot.status, 200);
    assert.equal(boot.body.isAdmin, false);
    assert.equal(boot.body.crawlerStatus, null);
    assert.equal(boot.body.sites[0].likes_count, 0);
  });

  it('returns distinct Weibo-style trending lists across week, month, and year', async () => {
    const week = await apiJson('/api/trending?window=week');
    const month = await apiJson('/api/trending?window=month');
    const year = await apiJson('/api/trending?window=year');

    assert.equal(week.status, 200);
    assert.equal(week.body.items.length, 8);
    assert.equal(week.body.items[0].rank, 1);

    assert.equal(month.status, 200);
    assert.equal(year.status, 200);
    assert.notEqual(week.body.items[0].id, year.body.items[0].id);
  });

  it('supports custom multi-tag filtering (AND/OR), source filter, and bilingual search', async () => {
    const andTags = await apiJson('/api/sites?tags=chill,procedural&tagMode=all');
    assert.equal(andTags.status, 200);
    assert.ok(andTags.body.total >= 2);
    assert.ok(andTags.body.items.every((s) => s.tags.includes('chill') && s.tags.includes('procedural')));

    const orTags = await apiJson('/api/sites?tags=multiplayer,procedural&tagMode=any');
    assert.equal(orTags.status, 200);
    assert.ok(orTags.body.total > andTags.body.total);

    const bySource = await apiJson('/api/sites?source=GitHub');
    assert.equal(bySource.status, 200);
    assert.ok(bySource.body.total >= 3);

    const enSearch = await apiJson('/api/sites?q=scenic+driving');
    assert.equal(enSearch.status, 200);
    assert.ok(enSearch.body.items.some((s) => s.id === 'slow-roads'));
  });

  it('updates live taste profile and swipe recommendations after interactions', async () => {
    const sid = 'test_session_beta';
    const r1 = await apiJson('/api/sites/slow-roads/interact', {
      method: 'POST',
      body: JSON.stringify({ action: 'save', sessionId: sid })
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.body.site.saved, true);
    assert.equal(r1.body.taste.topCategories[0].id, 'racing');

    const swipe = await apiJson(`/api/feed/swipe?sessionId=${sid}`);
    assert.equal(swipe.status, 200);
    assert.equal(swipe.body.items.length, SEED_SITES.length);
    assert.equal(swipe.body.tasteSummary.topCategories[0].id, 'racing');
  });

  it('blocks anonymous access to admin routes & queues public submissions as pending', async () => {
    const anonCrawler = await apiJson('/api/crawler/status');
    assert.equal(anonCrawler.status, 401);

    const anonDelete = await apiJson('/api/sites/slow-roads', { method: 'DELETE' });
    assert.equal(anonDelete.status, 401);

    // Public community submission goes into pending review queue safely
    const sub = await apiJson('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://patatap.com/',
        title: 'Patatap Audio Visual',
        category: 'physics-art',
        subtitle: 'Keyboard sound & visual animation kit'
      })
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.body.pending, true);

    // Confirm pending submission does NOT appear on public catalog yet
    const pubList = await apiJson('/api/sites?q=Patatap');
    assert.equal(pubList.body.total, 0);

    // Wrong password rejected
    const badLogin = await apiJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'wrong-password' })
    });
    assert.equal(badLogin.status, 401);

    // Valid owner login sets HttpOnly cookie and unlocks admin routes + SSRF guard
    const login = await apiJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: TEST_ADMIN_PWD })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie && cookie.startsWith('pd_admin='));

    const statusRes = await apiJson('/api/crawler/status', { headers: { Cookie: cookie } });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.sources.length, 4);

    const ssrf = await apiJson('/api/ingest/probe', {
      method: 'POST',
      headers: { Cookie: cookie },
      body: JSON.stringify({ url: 'http://127.0.0.1:8080/secret' })
    });
    assert.equal(ssrf.status, 400);

    // Admin approves & then cleans up pending community submission
    const approved = await apiJson(`/api/sites/${sub.body.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie },
      body: JSON.stringify({ status: 'published' })
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.site.status, 'published');

    const del = await apiJson(`/api/sites/${sub.body.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie }
    });
    assert.equal(del.status, 200);
  });

  it('serves SEO robots.txt, dynamic sitemap.xml, SVG badge, and SSR /play/:slug & /category/:id pages', async () => {
    const robots = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robots.status, 200);
    const robotsTxt = await robots.text();
    assert.ok(robotsTxt.includes('Sitemap:'));
    assert.ok(robotsTxt.includes('Disallow: /admin'));

    const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    const xml = await sitemap.text();
    assert.ok(xml.includes('/play/slow-roads'));
    assert.ok(xml.includes('/category/racing'));

    const badge = await fetch(`${baseUrl}/badge.svg`);
    assert.equal(badge.status, 200);
    assert.ok((await badge.text()).includes('PlayDeck'));

    const gamePage = await fetch(`${baseUrl}/play/slow-roads`);
    assert.equal(gamePage.status, 200);
    const html = await gamePage.text();
    assert.ok(html.includes('"@type":"VideoGame"'));
    assert.ok(html.includes('Slow Roads'));

    const catPage = await fetch(`${baseUrl}/category/racing`);
    assert.equal(catPage.status, 200);
    assert.ok((await catPage.text()).includes('"@type":"ItemList"'));

    // AI search index (/llms.txt) and compliance pages (/about, /privacy, /contact)
    assert.ok(xml.includes('/about'));
    assert.ok(xml.includes('/privacy'));
    assert.ok(xml.includes('/contact'));

    const llms = await fetch(`${baseUrl}/llms.txt`);
    assert.equal(llms.status, 200);
    const llmsTxt = await llms.text();
    assert.ok(llmsTxt.includes('# PlayDeck'));
    assert.ok(llmsTxt.includes('zero-download'));
    assert.ok(llmsTxt.includes('/play/'));
    assert.ok(llmsTxt.includes('/about'));

    for (const [route, expected] of [
      ['/about', 'About PlayDeck'],
      ['/privacy', 'Privacy Policy'],
      ['/contact', 'Contact, Creator Requests']
    ]) {
      const page = await fetch(`${baseUrl}${route}`);
      assert.equal(page.status, 200);
      const pageHtml = await page.text();
      assert.ok(pageHtml.includes(expected));
      assert.ok(pageHtml.includes(`rel="canonical"`));
    }
  });

  it('injects validated GA4 / Cloudflare Web Analytics tags and CSP allowlists only when env vars are set', async () => {
    const prevGa4 = process.env.GA4_MEASUREMENT_ID;
    const prevCf = process.env.CF_WEB_ANALYTICS_TOKEN;
    try {
      process.env.GA4_MEASUREMENT_ID = 'G-TEST123456';
      process.env.CF_WEB_ANALYTICS_TOKEN = 'cf_token_demo_123456';
      const home = await fetch(`${baseUrl}/`);
      const html = await home.text();
      const csp = home.headers.get('content-security-policy') || '';
      assert.ok(html.includes('googletagmanager.com/gtag/js?id=G-TEST123456'));
      assert.ok(html.includes('static.cloudflareinsights.com/beacon.min.js'));
      assert.ok(csp.includes('https://www.googletagmanager.com'));
      assert.ok(csp.includes('https://www.google-analytics.com'));
      assert.ok(csp.includes('https://static.cloudflareinsights.com'));
      assert.ok(csp.includes('https://cloudflareinsights.com'));

      // Malformed/unsafe env values must be ignored completely
      process.env.GA4_MEASUREMENT_ID = 'G-BAD"><script>';
      process.env.CF_WEB_ANALYTICS_TOKEN = 'bad token!';
      const safeHome = await fetch(`${baseUrl}/`);
      const safeHtml = await safeHome.text();
      assert.ok(!safeHtml.includes('googletagmanager.com'));
      assert.ok(!safeHtml.includes('cloudflareinsights.com'));
    } finally {
      if (prevGa4 === undefined) delete process.env.GA4_MEASUREMENT_ID;
      else process.env.GA4_MEASUREMENT_ID = prevGa4;
      if (prevCf === undefined) delete process.env.CF_WEB_ANALYTICS_TOKEN;
      else process.env.CF_WEB_ANALYTICS_TOKEN = prevCf;
    }
  });

  it('enforces HTTP security headers, blocks unsafe submissions & spam reviews, and records sponsor inquiries + UTM analytics', async () => {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.ok(home.headers.get('content-security-policy')?.includes("object-src 'none'"));

    // Reject URL shortener
    const shortener = await apiJson('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://bit.ly/3xFake', title: 'Short Link Game' })
    });
    assert.equal(shortener.status, 400);
    assert.equal(shortener.body.code, 'url_shortener');

    // Reject executable download
    const exe = await apiJson('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://example.com/game-installer.exe', title: 'Exe Game' })
    });
    assert.equal(exe.status, 400);
    assert.equal(exe.body.code, 'download_file');

    // Reject prohibited gambling/scam policy terms
    const badPolicy = await apiJson('/api/submissions', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://example.com/play', title: 'Online Casino Real Money Bet' })
    });
    assert.equal(badPolicy.status, 400);

    // Reject review link spam
    const spamRev = await apiJson('/api/sites/slow-roads/reviews', {
      method: 'POST',
      body: JSON.stringify({ author: 'Bot', rating: 5, content: 'Visit https://spam.example.com now!' })
    });
    assert.equal(spamRev.status, 400);

    // Record UTM visit + sponsor inquiry -> verify both appear in authenticated admin overview
    await apiJson('/api/track', {
      method: 'POST',
      body: JSON.stringify({ event_type: 'pageview', path: '/', utm_source: 'xhs' })
    });

    const inq = await apiJson('/api/sponsor-inquiries', {
      method: 'POST',
      body: JSON.stringify({
        company: 'ThreeJS Indie Studio',
        contact_email: 'founder@indie3d.dev',
        site_url: 'https://indie3d.dev/',
        package_id: 'featured_week',
        notes: 'Launching next week!'
      })
    });
    assert.equal(inq.status, 201);

    const login = await apiJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: TEST_ADMIN_PWD })
    });
    const cookie = login.headers.get('set-cookie')?.split(';')[0];

    const overview = await apiJson('/api/admin/overview', { headers: { Cookie: cookie } });
    assert.equal(overview.status, 200);
    assert.ok(overview.body.inquiries.some((x) => x.company === 'ThreeJS Indie Studio'));
    assert.ok(overview.body.analytics.pageviews >= 1);
    assert.ok(overview.body.analytics.topSources.some((x) => x.channel === 'xhs'));

    const mark = await apiJson(`/api/admin/inquiries/${inq.body.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie },
      body: JSON.stringify({ status: 'contacted' })
    });
    assert.equal(mark.status, 200);
  });
});
