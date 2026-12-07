/**
 * Server-side SEO engine for PlayDeck:
 * - Dynamic /robots.txt and /sitemap.xml
 * - Programmatic SEO landing pages (/play/:slug and /category/:id) with JSON-LD VideoGame & ItemList schema
 * - Embeddable "Featured on PlayDeck" SVG backlink badge (/badge.svg)
 */

function escHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getBaseUrl(req) {
  const configured = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3456';
  return `${proto}://${host}`;
}

export function renderRobotsTxt(baseUrl) {
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /play/',
    'Allow: /category/',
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
    { loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' }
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
  </main>
</body>
</html>`;
}

export function renderCategorySeoPage({ baseUrl, category, sites }) {
  const pageUrl = `${baseUrl}/category/${encodeURIComponent(category.id)}`;
  const verifyTag = process.env.GOOGLE_SITE_VERIFICATION
    ? `<meta name="google-site-verification" content="${escHtml(process.env.GOOGLE_SITE_VERIFICATION)}" />`
    : '';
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
  </main>
</body>
</html>`;
}
