import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.js';

let server;
let baseUrl;
let app;

async function apiJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

describe('PlayDeck Full-Stack API (Refined Style C + Free Auto-Radar)', () => {
  before(async () => {
    app = createApp({ dbPath: ':memory:' });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    app.locals.db.close();
  });

  it('serves health, bilingual meta, tag facets, and 4 free crawler sources', async () => {
    const { status, body } = await apiJson('/api/health');
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.stats.published, 16);

    const meta = await apiJson('/api/meta');
    assert.equal(meta.status, 200);
    assert.equal(meta.body.kpis.totalSites, 16);
    assert.ok(meta.body.tagFacets.length >= 10);
    assert.equal(meta.body.freeSources.length, 4);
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
    // Top of year (Bruno Simon) differs from top of week (Fly.pieter.com)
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
    assert.equal(swipe.body.items.length, 16);
    assert.equal(swipe.body.tasteSummary.topCategories[0].id, 'racing');
  });

  it('exposes crawler status, blocks SSRF URLs, and supports CRUD + batch import', async () => {
    const statusRes = await apiJson('/api/crawler/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.sources.length, 4);
    assert.equal(statusRes.body.healthSummary.healthy, 16);

    const ssrf = await apiJson('/api/ingest/probe', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://127.0.0.1:8080/secret' })
    });
    assert.equal(ssrf.status, 400);

    const created = await apiJson('/api/sites', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://weavesilk.com/',
        title: 'Silk Generative Art',
        subtitle: 'Interactive generative silk drawing canvas',
        category: 'physics-art',
        open_mode: 'hybrid',
        tags: ['chill', 'audio-visual']
      })
    });
    assert.equal(created.status, 201);
    const del = await apiJson(`/api/sites/${created.body.site.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
  });
});
