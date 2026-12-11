/**
 * Server-side SEO engine for PlayDeck:
 * - Dynamic /robots.txt, /sitemap.xml, and /llms.txt (AI search engine index)
 * - Programmatic SEO landing pages (/play/:slug and /category/:id) with JSON-LD VideoGame & ItemList schema
 * - Compliance & info pages (/about, /privacy, /contact) for AdSense & search trust
 * - Optional env-driven free analytics (GA4_MEASUREMENT_ID / CF_WEB_ANALYTICS_TOKEN)
 * - Embeddable "Featured on PlayDeck" SVG backlink badge (/badge.svg)
 */

const GA4_ID_RE = /^G-[A-Z0-9]{4,20}$/i;
const CF_TOKEN_RE = /^[a-zA-Z0-9_-]{8,128}$/;

function escHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getAnalyticsConfig() {
  const rawGa4 = String(process.env.GA4_MEASUREMENT_ID || '').trim();
  const rawCf = String(process.env.CF_WEB_ANALYTICS_TOKEN || '').trim();
  return {
    ga4Id: GA4_ID_RE.test(rawGa4) ? rawGa4.toUpperCase() : '',
    cfToken: CF_TOKEN_RE.test(rawCf) ? rawCf : ''
  };
}

export function getAnalyticsCspSources() {
  const { ga4Id, cfToken } = getAnalyticsConfig();
  const scriptSrc = [];
  const connectSrc = [];
  if (ga4Id) {
    scriptSrc.push('https://www.googletagmanager.com');
    connectSrc.push(
      'https://www.google-analytics.com',
      'https://*.google-analytics.com',
      'https://*.analytics.google.com'
    );
  }
  if (cfToken) {
    scriptSrc.push('https://static.cloudflareinsights.com');
    connectSrc.push('https://cloudflareinsights.com');
  }
  return { scriptSrc, connectSrc };
}

export function renderAnalyticsTags() {
  const { ga4Id, cfToken } = getAnalyticsConfig();
  const tags = [];
  if (ga4Id) {
    tags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${escHtml(ga4Id)}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${escHtml(ga4Id)}');</script>`
    );
  }
  if (cfToken) {
    tags.push(
      `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${escHtml(cfToken)}"}'></script>`
    );
  }
  return tags.join('\n  ');
}

export function getBaseUrl(req) {
  const configured = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3456')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

export function renderRobotsTxt(baseUrl) {
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /play/',
    'Allow: /category/',
    'Allow: /about',
    'Allow: /privacy',
    'Allow: /contact',
    'Allow: /llms.txt',
    'Disallow: /api/',
    'Disallow: /admin',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    ''
  ].join('\n');
}

export function renderSitemapXml(baseUrl, sites, categories) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${baseUrl}/about`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/privacy`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${baseUrl}/contact`, lastmod: today, changefreq: 'monthly', priority: '0.5' }
  ];

  for (const cat of categories) {
    if (cat.id === 'all') continue;
    urls.push({
      loc: `${baseUrl}/category/${encodeURIComponent(cat.id)}`,
      lastmod: today,
      changefreq: 'daily',
      priority: '0.8'
    });
  }

  for (const s of sites) {
    const mod = String(s.updated_at || s.created_at || today).slice(0, 10);
    urls.push({
      loc: `${baseUrl}/play/${encodeURIComponent(s.slug || s.id)}`,
      lastmod: mod,
      changefreq: 'weekly',
      priority: '0.9'
    });
  }

  const body = urls
    .map(
      (u) => `  <url>
    <loc>${escHtml(u.loc)}</loc>
    <lastmod>${escHtml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function renderFeaturedBadgeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="188" height="36" viewBox="0 0 188 36" fill="none">
  <rect x="0.5" y="0.5" width="187" height="35" rx="10" fill="#111419" stroke="#2D3440"/>
  <rect x="9" y="8" width="20" height="20" rx="5.5" fill="#C8FF00"/>
  <path d="M16.2 13.4L23 18L16.2 22.6V13.4Z" fill="#0B0D0F"/>
  <text x="37" y="15.5" fill="#9AA3B2" font-family="system-ui,-apple-system,sans-serif" font-size="8.5" font-weight="600" letter-spacing="0.4">FEATURED ON</text>
  <text x="37" y="27" fill="#F3F5F8" font-family="system-ui,-apple-system,sans-serif" font-size="12.5" font-weight="800">PlayDeck</text>
  <text x="167" y="22.5" fill="#C8FF00" font-family="system-ui,sans-serif" font-size="13" font-weight="700">↗</text>
</svg>`;
}

export function renderSiteSeoPage({ baseUrl, site, similar = [], category }) {
  const slug = site.slug || site.id;
  const pageUrl = `${baseUrl}/play/${encodeURIComponent(slug)}`;
  const titleEn = site.title_en || site.title;
  const descEn = site.description_en || site.subtitle_en || site.description || '';
  const imageUrl = site.cover_image?.startsWith('http')
    ? site.cover_image
    : `${baseUrl}${site.cover_image || '/images/og-cover.jpg'}`;
  const techPrimary = site.tech_stack?.[0] || 'Three.js';
  const catName = category?.name_en || site.category;
  const verifyTag = process.env.GOOGLE_SITE_VERIFICATION
    ? `<meta name="google-site-verification" content="${escHtml(process.env.GOOGLE_SITE_VERIFICATION)}" />`
    : '';
  const analyticsTags = renderAnalyticsTags();

  const playHref = (() => {
    try {
      const u = new URL(site.url);
      if (!u.searchParams.has('ref')) u.searchParams.set('ref', 'playdeck');
      return u.toString();
    } catch {
      return site.url;
    }
  })();

  const ldJson = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: titleEn,
    alternateName: site.title !== titleEn ? site.title : undefined,
    description: descEn,
    url: pageUrl,
    image: imageUrl,
    genre: catName,
    playMode: (site.tags || []).includes('multiplayer') ? 'MultiPlayer' : 'SinglePlayer',
    applicationCategory: 'Game',
    operatingSystem: 'Web Browser',
    author: {
      '@type': 'Person',
      name: site.creator
    },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock'
    }
  };

  const badgeEmbed = `<a href="${pageUrl}" target="_blank" rel="noopener"><img src="${baseUrl}/badge.svg" alt="Featured on PlayDeck" height="36" /></a>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Play ${escHtml(titleEn)} Free Online (${escHtml(techPrimary)} Browser World) | PlayDeck</title>
  <meta name="description" content="${escHtml(descEn.slice(0, 158))}" />
  <link rel="canonical" href="${escHtml(pageUrl)}" />
  ${verifyTag}
  ${analyticsTags}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PlayDeck" />
  <meta property="og:title" content="${escHtml(titleEn)} — Play Free in Browser | PlayDeck" />
  <meta property="og:description" content="${escHtml(descEn.slice(0, 180))}" />
  <meta property="og:image" content="${escHtml(imageUrl)}" />
  <meta property="og:url" content="${escHtml(pageUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escHtml(titleEn)} — Play Free on PlayDeck" />
  <meta name="twitter:description" content="${escHtml(descEn.slice(0, 160))}" />
  <meta name="twitter:image" content="${escHtml(imageUrl)}" />
  <script type="application/ld+json">${JSON.stringify(ldJson)}</script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; background: #0d0f12; color: #f3f5f8; line-height: 1.6; }
    a { color: inherit; text-decoration: none; }
    .nav { position: sticky; top: 0; z-index: 10; background: rgba(13,15,18,.88); backdrop-filter: blur(16px); border-bottom: 1px solid rgba(255,255,255,.08); padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.05rem; }
    .brand-dot { width: 26px; height: 26px; border-radius: 7px; background: #c8ff00; color: #0b0d0f; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 32px 20px 64px; }
    .crumbs { font-size: .84rem; color: #8c96a6; margin-bottom: 18px; display: flex; gap: 8px; flex-wrap: wrap; }
    .crumbs a:hover { color: #c8ff00; }
    .hero { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, .8fr); gap: 28px; align-items: start; background: linear-gradient(160deg, rgba(28,33,42,.74), rgba(17,20,26,.9)); border: 1px solid rgba(255,255,255,.12); border-radius: 22px; padding: 24px; box-shadow: 0 24px 60px rgba(0,0,0,.45); }
    .shot { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 16px; border: 1px solid rgba(255,255,255,.12); display: block; }
    h1 { margin: 0 0 8px; font-size: clamp(1.5rem, 3vw, 2.1rem); line-height: 1.2; letter-spacing: -.02em; }
    .sub { color: #b7c0ce; margin: 0 0 18px; font-size: .96rem; }
    .cta-row { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
    .btn-lime { display: inline-flex; align-items: center; gap: 8px; padding: 13px 26px; border-radius: 999px; background: #c8ff00; color: #0b0d0f; font-weight: 800; font-size: .96rem; }
    .btn-lime:hover { background: #d7ff42; }
    .btn-chrome { display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 999px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); font-weight: 600; font-size: .9rem; }
    .pills { display: flex; gap: 8px; flex-wrap: wrap; margin: 14px 0; }
    .pill { font-size: .78rem; padding: 4px 11px; border-radius: 999px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); color: #cfd6e1; }
    .pill.tech { color: #c8ff00; border-color: rgba(200,255,0,.3); }
    .box { margin-top: 16px; padding: 14px 16px; border-radius: 14px; background: rgba(11,13,16,.7); border: 1px solid rgba(255,255,255,.08); font-size: .88rem; color: #b7c0ce; }
    .section { margin-top: 38px; }
    .section h2 { font-size: 1.15rem; margin: 0 0 14px; }
    .sim-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
    .sim-card { background: rgba(24,28,36,.8); border: 1px solid rgba(255,255,255,.1); border-radius: 16px; overflow: hidden; transition: border-color .2s; }
    .sim-card:hover { border-color: rgba(200,255,0,.45); }
    .sim-card img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; }
    .sim-card div { padding: 10px 12px; }
    .sim-card strong { display: block; font-size: .9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sim-card span { font-size: .78rem; color: #8c96a6; }
    .badge-box { margin-top: 36px; padding: 18px 20px; border-radius: 16px; background: rgba(24,28,36,.65); border: 1px solid rgba(255,255,255,.1); }
    .badge-code { width: 100%; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: #0a0c0f; border: 1px solid rgba(255,255,255,.12); color: #c8ff00; font-family: monospace; font-size: .78rem; }
    @media (max-width: 820px) { .hero { grid-template-columns: 1fr; } .sim-grid { grid-template-columns: repeat(2, 1fr); } }
  </style>
</head>
<body>
  <header class="nav">
    <a class="brand" href="/"><span class="brand-dot">▶</span><span>PlayDeck</span></a>
    <a class="btn-chrome" href="/">Swipe more 3D worlds ↗</a>
  </header>

  <main class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="/">PlayDeck</a> <span>/</span>
      <a href="/category/${encodeURIComponent(site.category)}">${escHtml(catName)}</a> <span>/</span>
      <span>${escHtml(titleEn)}</span>
    </nav>

    <section class="hero">
      <div>
        <img class="shot" src="${escHtml(site.cover_image)}" alt="${escHtml(titleEn)} live gameplay screenshot" />
        <div class="box">
          <strong style="color:#f3f5f8;">Controls &amp; How to Play:</strong>
          ${escHtml(site.controls_en || site.controls_hint || 'Play directly in your browser using mouse or keyboard.')}
        </div>
      </div>

      <div>
        <div class="pills">
          <span class="pill tech">${escHtml(techPrimary)}</span>
          <span class="pill">${escHtml(site.domain)}</span>
          <span class="pill">Free · No Download</span>
        </div>
        <h1>${escHtml(titleEn)}</h1>
        <p class="sub">${escHtml(descEn)}</p>
        <div class="cta-row">
          <a class="btn-lime" href="${escHtml(playHref)}" target="_blank" rel="noopener noreferrer">▶ Play now free ↗</a>
          <a class="btn-chrome" href="/">Discover random 3D game</a>
        </div>
        <div class="box">
          <strong style="color:#f3f5f8;">Creator:</strong> ${escHtml(site.creator)} (${escHtml(site.creator_handle || site.domain)})<br/>
          <strong style="color:#f3f5f8;">Why players love it:</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            ${(site.highlights_en?.length ? site.highlights_en : site.highlights || []).map((h) => `<li>${escHtml(h)}</li>`).join('')}
          </ul>
        </div>
      </div>
    </section>

    <section class="section">
      <h2>More Playable ${escHtml(catName)} Worlds on PlayDeck</h2>
      <div class="sim-grid">
        ${similar
          .map(
            (s) => `
          <a class="sim-card" href="/play/${encodeURIComponent(s.slug || s.id)}">
            <img src="${escHtml(s.cover_image)}" alt="${escHtml(s.title_en || s.title)}" loading="lazy" />
            <div>
              <strong>${escHtml(s.title_en || s.title)}</strong>
              <span>${escHtml(s.tech_stack?.[0] || 'WebGL')} · ${escHtml(s.domain)}</span>
            </div>
          </a>`
          )
          .join('')}
      </div>
    </section>

    <section class="badge-box">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <strong>Are you the creator of ${escHtml(titleEn)}?</strong>
          <div style="font-size:.84rem;color:#9aa3b2;">Embed the "Featured on PlayDeck" badge in your README or game footer:</div>
        </div>
        <img src="/badge.svg" alt="Featured on PlayDeck" height="36" />
      </div>
      <input class="badge-code" readonly value="${escHtml(badgeEmbed)}" onclick="this.select()" aria-label="Badge HTML embed code" />
    </section>

    <footer style="margin-top:40px;padding-top:20px;border-top:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:.84rem;color:#8c96a6;">
      <span>PlayDeck · Zero-download browser games &amp; interactive 3D worlds</span>
      <span style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="/about">About</a>
        <a href="/privacy">Privacy</a>
        <a href="/contact">Contact</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/sitemap.xml">Sitemap</a>
      </span>
    </footer>
  </main>
</body>
</html>`;
}

export function renderCategorySeoPage({ baseUrl, category, sites }) {
  const pageUrl = `${baseUrl}/category/${encodeURIComponent(category.id)}`;
  const verifyTag = process.env.GOOGLE_SITE_VERIFICATION
    ? `<meta name="google-site-verification" content="${escHtml(process.env.GOOGLE_SITE_VERIFICATION)}" />`
    : '';
  const analyticsTags = renderAnalyticsTags();
  const ldJson = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Best Free ${category.name_en} Three.js & WebGL Browser Games`,
    url: pageUrl,
    numberOfItems: sites.length,
    itemListElement: sites.map((s, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: s.title_en || s.title,
      url: `${baseUrl}/play/${encodeURIComponent(s.slug || s.id)}`
    }))
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Best Free ${escHtml(category.name_en)} Three.js &amp; WebGL Browser Games | PlayDeck</title>
  <meta name="description" content="${escHtml(category.desc_en || category.desc)} — Play ${sites.length}+ instant browser 3D games and interactive web worlds with zero download on PlayDeck." />
  <link rel="canonical" href="${escHtml(pageUrl)}" />
  ${verifyTag}
  ${analyticsTags}
  <meta property="og:title" content="Best Free ${escHtml(category.name_en)} Browser 3D Worlds | PlayDeck" />
  <meta property="og:description" content="${escHtml(category.desc_en || category.desc)}" />
  <meta property="og:image" content="${escHtml(`${baseUrl}/images/og-cover.jpg`)}" />
  <script type="application/ld+json">${JSON.stringify(ldJson)}</script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; background: #0d0f12; color: #f3f5f8; }
    a { color: inherit; text-decoration: none; }
    .nav { background: rgba(13,15,18,.9); border-bottom: 1px solid rgba(255,255,255,.08); padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; }
    .dot { width: 26px; height: 26px; border-radius: 7px; background: #c8ff00; color: #0b0d0f; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 32px 20px 64px; }
    h1 { margin: 0 0 8px; font-size: clamp(1.6rem, 3vw, 2.2rem); }
    .sub { color: #9aa3b2; margin: 0 0 26px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 18px; }
    .card { background: rgba(24,28,36,.82); border: 1px solid rgba(255,255,255,.11); border-radius: 18px; overflow: hidden; transition: transform .2s, border-color .2s; }
    .card:hover { transform: translateY(-4px); border-color: rgba(200,255,0,.45); }
    .card img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; }
    .body { padding: 14px 16px; }
    .body h2 { margin: 0 0 6px; font-size: 1rem; }
    .body p { margin: 0; font-size: .84rem; color: #a7b0be; line-height: 1.45; }
  </style>
</head>
<body>
  <header class="nav">
    <a class="brand" href="/"><span class="dot">▶</span><span>PlayDeck</span></a>
    <a href="/" style="color:#c8ff00;font-weight:700;font-size:.9rem;">← Open Interactive Swipe Deck</a>
  </header>
  <main class="wrap">
    <h1>Best Free ${escHtml(category.name_en)} 3D Web Worlds</h1>
    <p class="sub">${escHtml(category.desc_en || category.desc)} — ${sites.length} curated playable browser sites with real gameplay previews.</p>
    <div class="grid">
      ${sites
        .map(
          (s) => `
        <a class="card" href="/play/${encodeURIComponent(s.slug || s.id)}">
          <img src="${escHtml(s.cover_image)}" alt="${escHtml(s.title_en || s.title)}" loading="lazy" />
          <div class="body">
            <h2>${escHtml(s.title_en || s.title)}</h2>
            <p>${escHtml(s.subtitle_en || s.subtitle)}</p>
          </div>
        </a>`
        )
        .join('')}
    </div>
    <footer style="margin-top:42px;padding-top:20px;border-top:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:.84rem;color:#8c96a6;">
      <span>PlayDeck · Zero-download browser games &amp; interactive 3D worlds</span>
      <span style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="/about">About</a>
        <a href="/privacy">Privacy</a>
        <a href="/contact">Contact</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/sitemap.xml">Sitemap</a>
      </span>
    </footer>
  </main>
</body>
</html>`;
}

export function renderLlmsTxt(baseUrl, sites = [], categories = []) {
  const catLines = categories
    .filter((c) => c.id !== 'all')
    .map((c) => `- [${c.name_en || c.name}](${baseUrl}/category/${encodeURIComponent(c.id)}): ${c.desc_en || c.desc || ''}`);

  const topSites = sites.slice(0, 40).map((s) => {
    const title = s.title_en || s.title;
    const creator = s.creator ? ` by ${s.creator}` : '';
    const tech = s.tech_stack?.[0] ? ` (${s.tech_stack[0]})` : '';
    const summary = String(s.subtitle_en || s.description_en || s.subtitle || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    return `- [${title}](${baseUrl}/play/${encodeURIComponent(s.slug || s.id)})${creator}${tech}: ${summary}`;
  });

  return [
    '# PlayDeck',
    '',
    '> PlayDeck is a curated, swipeable discovery feed for zero-download browser games and interactive Three.js, WebGL, WebGPU, and AI web worlds — every listing uses real gameplay previews and launches straight in your browser.',
    '',
    '## Core Pages',
    `- [Home — Swipe & Discover Playable Browser Games](${baseUrl}/): Tinder-style discovery deck, trending charts (week/month/year), and filterable catalog updated every 6 hours.`,
    `- [About PlayDeck](${baseUrl}/about): Editorial standards, 100% real gameplay policy, and how automated curation works.`,
    `- [Privacy Policy](${baseUrl}/privacy): Local-first session handling, analytics, cookies, and external game links.`,
    `- [Contact & Submissions](${baseUrl}/contact): Submit a zero-download browser game, update creator credits, or inquire about featured placements.`,
    `- [XML Sitemap](${baseUrl}/sitemap.xml): Full index of PlayDeck pages and playable game landing pages.`,
    '',
    '## Categories',
    ...catLines,
    '',
    `## Featured Zero-Download Browser Games (${sites.length} published)`,
    ...topSites,
    ''
  ].join('\n');
}

function renderStaticInfoPage({ baseUrl, path, title, description, activeNav, contentHtml }) {
  const pageUrl = `${baseUrl}${path}`;
  const verifyTag = process.env.GOOGLE_SITE_VERIFICATION
    ? `<meta name="google-site-verification" content="${escHtml(process.env.GOOGLE_SITE_VERIFICATION)}" />`
    : '';
  const analyticsTags = renderAnalyticsTags();
  const navLink = (href, label, id) =>
    `<a href="${href}" class="nav-link${activeNav === id ? ' is-active' : ''}">${label}</a>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)} | PlayDeck</title>
  <meta name="description" content="${escHtml(description)}" />
  <link rel="canonical" href="${escHtml(pageUrl)}" />
  ${verifyTag}
  ${analyticsTags}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PlayDeck" />
  <meta property="og:title" content="${escHtml(title)} | PlayDeck" />
  <meta property="og:description" content="${escHtml(description)}" />
  <meta property="og:url" content="${escHtml(pageUrl)}" />
  <meta property="og:image" content="${escHtml(`${baseUrl}/images/og-cover.jpg`)}" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Plus Jakarta Sans', 'Noto Sans SC', system-ui, -apple-system, sans-serif; background: #0d0f12; color: #f3f5f8; line-height: 1.68; }
    a { color: #c8ff00; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .nav { position: sticky; top: 0; z-index: 10; background: rgba(13,15,18,.88); backdrop-filter: blur(16px); border-bottom: 1px solid rgba(255,255,255,.08); padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.05rem; color: #f3f5f8; }
    .brand:hover { text-decoration: none; }
    .brand-dot { width: 26px; height: 26px; border-radius: 7px; background: #c8ff00; color: #0b0d0f; display: inline-flex; align-items: center; justify-content: center; font-weight: 900; }
    .nav-links { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; font-size: .9rem; }
    .nav-link { color: #b7c0ce; font-weight: 600; }
    .nav-link:hover, .nav-link.is-active { color: #c8ff00; text-decoration: none; }
    .wrap { max-width: 860px; margin: 0 auto; padding: 36px 20px 72px; }
    .eyebrow { display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; border-radius: 999px; background: rgba(200,255,0,.1); border: 1px solid rgba(200,255,0,.28); color: #c8ff00; font-size: .78rem; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; margin-bottom: 14px; }
    h1 { margin: 0 0 10px; font-size: clamp(1.7rem, 3.2vw, 2.3rem); line-height: 1.18; letter-spacing: -.02em; }
    .lead { color: #b7c0ce; font-size: 1rem; margin: 0 0 28px; }
    .panel { background: linear-gradient(160deg, rgba(28,33,42,.74), rgba(17,20,26,.9)); border: 1px solid rgba(255,255,255,.11); border-radius: 20px; padding: 24px; margin-bottom: 18px; }
    .panel h2 { margin: 0 0 10px; font-size: 1.14rem; color: #f3f5f8; }
    .panel p { margin: 0 0 12px; color: #c3cbd8; font-size: .95rem; }
    .panel p:last-child { margin-bottom: 0; }
    .panel ul { margin: 8px 0 0; padding-left: 20px; color: #c3cbd8; font-size: .94rem; }
    .panel li { margin-bottom: 7px; }
    .stat-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 20px 0 24px; }
    .stat-card { background: rgba(17,20,26,.85); border: 1px solid rgba(255,255,255,.1); border-radius: 16px; padding: 16px; }
    .stat-card strong { display: block; font-size: 1.45rem; color: #c8ff00; line-height: 1.2; }
    .stat-card span { font-size: .82rem; color: #9aa3b2; }
    .btn-lime { display: inline-flex; align-items: center; gap: 8px; padding: 12px 22px; border-radius: 999px; background: #c8ff00; color: #0b0d0f; font-weight: 800; font-size: .93rem; border: none; cursor: pointer; }
    .btn-lime:hover { background: #d7ff42; text-decoration: none; }
    .btn-chrome { display: inline-flex; align-items: center; gap: 8px; padding: 11px 18px; border-radius: 999px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); color: #f3f5f8; font-weight: 600; font-size: .9rem; }
    .btn-chrome:hover { border-color: rgba(200,255,0,.45); text-decoration: none; }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; font-size: .86rem; color: #cfd6e1; font-weight: 600; }
    .input, .select, .textarea { width: 100%; padding: 11px 13px; border-radius: 12px; background: #0a0c0f; border: 1px solid rgba(255,255,255,.14); color: #f3f5f8; font: inherit; font-weight: 400; }
    .textarea { min-height: 108px; resize: vertical; }
    .input:focus, .select:focus, .textarea:focus { outline: none; border-color: #c8ff00; }
    .form-status { font-size: .86rem; color: #c8ff00; min-height: 1.2em; }
    .foot { margin-top: 40px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,.08); display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: .84rem; color: #8c96a6; }
    .foot a { color: #9aa3b2; }
    .foot a:hover { color: #c8ff00; }
    @media (max-width: 680px) { .stat-grid, .form-grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header class="nav">
    <a class="brand" href="/"><span class="brand-dot">▶</span><span>PlayDeck</span></a>
    <nav class="nav-links" aria-label="Site navigation">
      ${navLink('/', 'Discover', 'home')}
      ${navLink('/about', 'About', 'about')}
      ${navLink('/privacy', 'Privacy', 'privacy')}
      ${navLink('/contact', 'Contact', 'contact')}
    </nav>
  </header>
  <main class="wrap">
    ${contentHtml}
    <footer class="foot">
      <span>PlayDeck · Play directly in your browser, zero downloads</span>
      <span style="display:flex;gap:14px;flex-wrap:wrap;">
        <a href="/">Discover</a>
        <a href="/about">About</a>
        <a href="/privacy">Privacy</a>
        <a href="/contact">Contact</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/sitemap.xml">Sitemap</a>
      </span>
    </footer>
  </main>
</body>
</html>`;
}

export function renderAboutPage({ baseUrl, publishedCount = 0, categoryCount = 0 }) {
  return renderStaticInfoPage({
    baseUrl,
    path: '/about',
    title: 'About PlayDeck — Zero-Download Browser Game Discovery',
    description:
      'PlayDeck curates instant, zero-download Three.js, WebGL, WebGPU, and AI browser games with 100% real gameplay previews.',
    activeNav: 'about',
    contentHtml: `
    <span class="eyebrow">About PlayDeck</span>
    <h1>Discover playable web worlds with zero downloads.</h1>
    <p class="lead">
      PlayDeck is a fast, swipe-first discovery feed for browser games and interactive Three.js, WebGL, WebGPU, and AI web experiences.
      Open a card, jump straight into the game in your browser — no installers, no sign-up walls, no filler.
    </p>

    <div class="stat-grid">
      <div class="stat-card"><strong>${escHtml(publishedCount)}+</strong><span>Curated playable web games</span></div>
      <div class="stat-card"><strong>${escHtml(categoryCount)}</strong><span>Playable categories</span></div>
      <div class="stat-card"><strong>Every 6h</strong><span>Automated fresh-game discovery</span></div>
    </div>

    <section class="panel">
      <h2>Our Curation &amp; Gameplay Standards</h2>
      <ul>
        <li><strong>Zero downloads, instant play:</strong> Every featured title runs straight in a modern desktop or mobile browser. Executable installers and URL shorteners are automatically rejected.</li>
        <li><strong>100% real gameplay captures:</strong> Every cover preview and promo clip on PlayDeck is captured from actual live gameplay — never AI-generated fake box art.</li>
        <li><strong>Clear creator attribution:</strong> We link directly to original creators and playable web builds — including indie standouts such as <em>32KB Fighter (UI8 Forge)</em>, <em>WenWare</em>, and <em>1 in 8 Billion</em>.</li>
        <li><strong>Safety-screened community submissions:</strong> Visitors and indie makers can submit browser games anytime; every submission passes HTTPS, live availability, and content-policy checks before entering our owner review queue.</li>
      </ul>
    </section>

    <section class="panel">
      <h2>For Indie Game Creators</h2>
      <p>
        Built a playable Three.js, WebGL, or AI browser game? Submit it directly from the PlayDeck homepage, or reach out via our
        <a href="/contact">Contact page</a> to request attribution updates, showcase your launch, or embed the
        <code>Featured on PlayDeck</code> badge on your project page or GitHub README.
      </p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:16px;">
        <a class="btn-lime" href="/">▶ Open PlayDeck Swipe Feed</a>
        <a class="btn-chrome" href="/contact">Contact &amp; Submissions</a>
      </div>
    </section>`
  });
}

export function renderPrivacyPage({ baseUrl }) {
  return renderStaticInfoPage({
    baseUrl,
    path: '/privacy',
    title: 'Privacy Policy',
    description:
      'PlayDeck Privacy Policy explaining local session storage, aggregate analytics, cookies, advertising disclosures, and external browser game links.',
    activeNav: 'privacy',
    contentHtml: `
    <span class="eyebrow">Privacy Policy</span>
    <h1>Privacy Policy</h1>
    <p class="lead">Effective date: December 9, 2026 · Applies to PlayDeck (${escHtml(baseUrl)})</p>

    <section class="panel">
      <h2>1. Information We Collect</h2>
      <ul>
        <li><strong>Anonymous local session preferences:</strong> PlayDeck does not require visitor accounts. To personalize your swipe feed and remember your saved games, your browser stores an anonymous session identifier and bookmarks in local browser storage.</li>
        <li><strong>Aggregate traffic &amp; interaction metrics:</strong> We log privacy-friendly, non-personally-identifying events (such as page views, UTM campaign sources, referrer hostnames, and anonymous play/like/save counts) to understand which browser games players enjoy most.</li>
        <li><strong>Voluntary submissions &amp; inquiries:</strong> If you submit a game URL, post a review, or send a contact/sponsorship inquiry, we store only the fields you voluntarily enter (such as display name, website URL, email address, and message notes).</li>
      </ul>
    </section>

    <section class="panel">
      <h2>2. Analytics &amp; Cookies</h2>
      <p>
        PlayDeck may use lightweight third-party measurement tools such as Google Analytics 4 or Cloudflare Web Analytics to measure aggregate visits, top referral channels, and popular game pages.
      </p>
      <p>
        Essential cookies are used solely for site operator administration. In the future, PlayDeck may display third-party advertising (such as Google AdSense or web-game ad networks). Third-party vendors, including Google, may use cookies to serve ads based on a visitor's prior visits to this website or other websites.
      </p>
      <p>
        You may opt out of personalized advertising at any time via
        <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Google Ads Settings</a>
        or <a href="https://optout.aboutads.info/" target="_blank" rel="noopener noreferrer">aboutads.info</a>.
      </p>
    </section>

    <section class="panel">
      <h2>3. Third-Party Browser Games &amp; External Links</h2>
      <p>
        PlayDeck is a discovery directory that links to playable web games hosted by independent creators on external websites. Once you click through to play a game on an external domain, that third-party site's own privacy policy and terms apply. We do not control external sites and do not sell your personal data.
      </p>
    </section>

    <section class="panel">
      <h2>4. Data Retention, Children's Privacy &amp; Your Rights</h2>
      <p>
        PlayDeck is intended for a general audience and does not knowingly collect personal information from children under 13.
        You may clear your local saved preferences anytime through your browser settings. To request correction or deletion of any review, game listing, creator credit, or inquiry you submitted, please contact us via <a href="/contact">/contact</a>.
      </p>
    </section>`
  });
}

export function renderContactPage({ baseUrl }) {
  return renderStaticInfoPage({
    baseUrl,
    path: '/contact',
    title: 'Contact, Submissions & Partnerships',
    description:
      'Contact PlayDeck to submit a zero-download browser game, update creator attribution, request removal, or discuss featured sponsorships.',
    activeNav: 'contact',
    contentHtml: `
    <span class="eyebrow">Contact PlayDeck</span>
    <h1>Contact, Creator Requests &amp; Partnerships</h1>
    <p class="lead">
      Reach out to suggest a zero-download browser game, update creator credits or screenshots, request listing removal, or ask about featured placements.
    </p>

    <section class="panel">
      <h2>Send a Message</h2>
      <form id="contactPageForm">
        <input type="text" id="cpHoneypot" name="website_confirm" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0;" aria-hidden="true" />
        <div class="form-grid">
          <label class="field">
            <span>Name / Studio / Game *</span>
            <input class="input" id="cpName" type="text" maxlength="80" placeholder="Your name or studio" required />
          </label>
          <label class="field">
            <span>Contact Email *</span>
            <input class="input" id="cpEmail" type="email" maxlength="120" placeholder="you@example.com" required />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span>Website / Game URL (optional)</span>
            <input class="input" id="cpUrl" type="url" placeholder="https://your-game.com" />
          </label>
          <label class="field">
            <span>Topic</span>
            <select class="select" id="cpTopic">
              <option value="general_contact">General Inquiry / Feedback</option>
              <option value="creator_request">Creator Attribution / Update / Removal</option>
              <option value="launch_review">Indie Game Launch Fast-Track</option>
              <option value="featured_week">Featured Spotlight / Sponsorship</option>
              <option value="custom">Other Partnership</option>
            </select>
          </label>
        </div>
        <label class="field">
          <span>Message *</span>
          <textarea class="textarea" id="cpNotes" maxlength="400" placeholder="Tell us about your browser game, attribution request, or partnership idea..." required></textarea>
        </label>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <span class="form-status" id="cpStatus" role="status" aria-live="polite"></span>
          <button type="submit" class="btn-lime" id="cpSubmitBtn">Send message ↗</button>
        </div>
      </form>
    </section>

    <section class="panel">
      <h2>Other Ways to Reach Us</h2>
      <ul>
        <li><strong>Submit a browser game directly:</strong> Click <strong>+ Submit game</strong> in the top bar of the <a href="/">PlayDeck homepage</a> to add a playable HTTPS link to our review queue.</li>
        <li><strong>Open-source &amp; technical feedback:</strong> Open an issue on <a href="https://github.com/Resova137/playdeck/issues" target="_blank" rel="noopener noreferrer">GitHub (Resova137/playdeck)</a>.</li>
      </ul>
    </section>

    <script>
      (function () {
        const form = document.getElementById('contactPageForm');
        const status = document.getElementById('cpStatus');
        const btn = document.getElementById('cpSubmitBtn');
        if (!form) return;
        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          status.style.color = '#c8ff00';
          status.textContent = 'Sending...';
          btn.disabled = true;
          try {
            const res = await fetch('/api/sponsor-inquiries', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                website_confirm: document.getElementById('cpHoneypot').value,
                company: document.getElementById('cpName').value.trim(),
                contact_email: document.getElementById('cpEmail').value.trim(),
                site_url: document.getElementById('cpUrl').value.trim(),
                package_id: document.getElementById('cpTopic').value,
                notes: document.getElementById('cpNotes').value.trim()
              })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              status.style.color = '#ff7b72';
              status.textContent = data.error || 'Could not send message. Please check your inputs.';
            } else {
              status.style.color = '#c8ff00';
              status.textContent = 'Received! Thank you — we will review your message soon.';
              form.reset();
            }
          } catch {
            status.style.color = '#ff7b72';
            status.textContent = 'Network error. Please try again.';
          } finally {
            btn.disabled = false;
          }
        });
      })();
    </script>`
  });
}
