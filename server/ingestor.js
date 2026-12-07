import net from 'node:net';

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i
];

function isPrivateIp(hostname) {
  const clean = hostname.replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (version === 6) {
    const lower = clean.toLowerCase();
    return lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd');
  }
  return false;
}

export function validateExternalUrl(rawUrl) {
  let normalized = String(rawUrl || '').trim();
  if (!normalized) {
    throw new Error('请输入有效的网站链接');
  }
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('URL 格式不合法，请检查后重试');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http:// 或 https:// 协议的公开站点');
  }

  if (
    PRIVATE_HOST_PATTERNS.some((re) => re.test(parsed.hostname)) ||
    isPrivateIp(parsed.hostname)
  ) {
    throw new Error('出于安全限制，不允许抓取内网或本机地址');
  }

  return parsed;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  const named = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&ndash;': '–',
    '&mdash;': '—',
    '&nbsp;': ' ',
    '&middot;': '·',
    '&hellip;': '…',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&copy;': '©'
  };
  return str
    .replace(/&[a-z]+;|&#\d+;|&#x[0-9a-f]+;/gi, (entity) => {
      const lower = entity.toLowerCase();
      if (named[lower]) return named[lower];
      if (lower.startsWith('&#x')) {
        const code = parseInt(lower.slice(3, -1), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
      }
      if (lower.startsWith('&#')) {
        const code = parseInt(lower.slice(2, -1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
      }
      return entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeta(html, attrName, attrValue) {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']+)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']+)["'][^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match ? decodeHtmlEntities(match[1]) : '';
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? decodeHtmlEntities(match[1]) : '';
}

function resolveMaybeRelativeUrl(maybeUrl, baseUrl) {
  if (!maybeUrl) return '';
  try {
    return new URL(maybeUrl, baseUrl).toString();
  } catch {
    return '';
  }
}

function analyzeFramePolicy(xFrameOptions, csp) {
  const xfo = String(xFrameOptions || '').toLowerCase();
  const cspLower = String(csp || '').toLowerCase();

  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return {
      embedAllowed: false,
      recommendedOpenMode: 'direct',
      framePolicyNote: `检测到响应头 X-Frame-Options: ${xFrameOptions}，目标站禁止第三方页面 iframe 嵌套；系统自动切换为「直链跃迁」模式，保证全屏帧率与键鼠权限。`
    };
  }

  const faMatch = cspLower.match(/frame-ancestors\s+([^;]+)/);
  if (faMatch) {
    const directive = faMatch[1].trim();
    if (directive.includes("'none'") || directive.includes("'self'") || !directive.includes('*')) {
      return {
        embedAllowed: false,
        recommendedOpenMode: 'direct',
        framePolicyNote: `检测到 CSP 策略 frame-ancestors ${directive}，限制跨站嵌入；已自动采用「直链跃迁」方案，点击直达原站。`
      };
    }
  }

  return {
    embedAllowed: true,
    recommendedOpenMode: 'hybrid',
    framePolicyNote: '未检测到 X-Frame-Options / frame-ancestors 拦截，已启用「混合模式」：既支持站内沙盒快速试玩，也支持一键新窗口全屏打开。'
  };
}

function detectTechAndCategory(html, urlObj) {
  const corpus = `${urlObj.hostname} ${urlObj.pathname} ${html.slice(0, 60000)}`.toLowerCase();
  const tech = [];

  if (/three(\.min)?\.js|\bthreejs\b|@react-three/i.test(corpus)) tech.push('Three.js');
  if (/\bwebgpu\b|navigator\.gpu|\bwgsl\b/i.test(corpus)) tech.push('WebGPU');
  if (/\bwebgl2?\b|getcontext\(['"]webgl|\bglsl\b|\bshader\b/i.test(corpus)) tech.push('WebGL');
  if (/\bplaycanvas\b/i.test(corpus)) tech.push('PlayCanvas');
  if (/babylon(\.min)?\.js|\bbabylonjs\b/i.test(corpus)) tech.push('Babylon.js');
  if (/unityloader|unityinstance|createunityinstance/i.test(corpus)) tech.push('Unity WebGL');
  if (/\.wasm\b|\bwebassembly\b/i.test(corpus)) tech.push('WASM');
  if (/spline\.design|spline-viewer/i.test(corpus)) tech.push('Spline 3D');
  if (/\bphaser\b/i.test(corpus)) tech.push('Phaser');
  if (/\b(openai|anthropic|claude|llm|chatgpt|ai-generated|generative ai)\b/i.test(corpus)) tech.push('AI Engine');
  if (/<canvas\b|generative art|weavesilk/i.test(corpus) && tech.length === 0) tech.push('HTML5 Canvas');

  if (tech.length === 0) {
    tech.push('WebGL', 'Interactive HTML5');
  }

  let category = '3d-worlds';
  if (/\b(race|racing|drive|driving|car|road|track|flight|fly|plane)\b/i.test(corpus)) {
    category = 'racing';
  } else if (/\b(openai|llm|prompt|chatgpt|ai-generated|infinite-craft)\b/i.test(corpus)) {
    category = 'ai-native';
  } else if (/\b(sand|fluid|physics|music|audio|synth|shader|particle|patatap|silk|generative)\b/i.test(corpus)) {
    category = 'physics-art';
  } else if (/\b(fps|shoot|shooter|arena|battle|combat|multiplayer)\b/i.test(corpus)) {
    category = 'action';
  } else if (/\b(town|townscaper|voxel|city|sandbox)\b/i.test(corpus)) {
    category = 'sandbox';
  } else if (/\b(studio|tool|editor|map|globe|star|earth|design|spline)\b/i.test(corpus)) {
    category = '3d-tools';
  }

  return { tech: [...new Set(tech)].slice(0, 4), category };
}

function buildFallbackTitle(urlObj) {
  const host = urlObj.hostname.replace(/^www\./, '');
  const seg = urlObj.pathname.split('/').filter(Boolean).pop();
  const base = seg ? `${host} · ${seg}` : host;
  return base.replace(/[-_]+/g, ' ');
}

/**
 * Smart URL Prober:
 * Attempts a live HTTP fetch to extract OpenGraph metadata, detect WebGL/Three.js stack,
 * and inspect X-Frame-Options / CSP frame-ancestors headers.
 * Gracefully degrades to intelligent domain heuristics if the host is unreachable.
 */
export async function probeSiteUrl(rawUrl) {
  const urlObj = validateExternalUrl(rawUrl);
  const startedAt = Date.now();

  try {
    const response = await fetch(urlObj.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(6500),
      headers: {
        'User-Agent': 'PlayDeckBot/1.0 (+https://playdeck.local; WebGL Discovery Indexer)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
      }
    });

    const contentType = response.headers.get('content-type') || '';
    const xFrameOptions = response.headers.get('x-frame-options') || '';
    const csp = response.headers.get('content-security-policy') || '';
    const frameAnalysis = analyzeFramePolicy(xFrameOptions, csp);

    let html = '';
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      const reader = response.body?.getReader();
      if (reader) {
        const chunks = [];
        let total = 0;
        while (total < 240_000) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          total += value.byteLength;
        }
        reader.cancel().catch(() => {});
        html = Buffer.concat(chunks).toString('utf8');
      } else {
        html = (await response.text()).slice(0, 240_000);
      }
    }

    const ogTitle = extractMeta(html, 'property', 'og:title') || extractMeta(html, 'name', 'twitter:title');
    const title = ogTitle || extractTitle(html) || buildFallbackTitle(urlObj);
    const description =
      extractMeta(html, 'property', 'og:description') ||
      extractMeta(html, 'name', 'description') ||
      extractMeta(html, 'name', 'twitter:description') ||
      `Interactive 3D browser experience hosted on ${urlObj.hostname}, playable instantly with zero download.`;

    const ogImageRaw =
      extractMeta(html, 'property', 'og:image') || extractMeta(html, 'name', 'twitter:image');
    const ogImage = resolveMaybeRelativeUrl(ogImageRaw, response.url || urlObj.toString());

    const { tech, category } = detectTechAndCategory(html, urlObj);

    return {
      fetchMode: 'live',
      httpStatus: response.status,
      latencyMs: Date.now() - startedAt,
      url: response.url || urlObj.toString(),
      domain: urlObj.hostname.replace(/^www\./, ''),
      title: title.slice(0, 80),
      subtitle: description.slice(0, 72),
      description: description.slice(0, 320),
      cover_image: ogImage || '/images/real/lusion-lab.jpg',
      detected_og_image: ogImage || null,
      creator: urlObj.hostname.replace(/^www\./, '').split('.')[0],
      category,
      tech_stack: tech,
      tags: [tech[0] || 'WebGL', '独立网页', '免下载直玩'],
      embed_allowed: frameAnalysis.embedAllowed,
      recommended_open_mode: frameAnalysis.recommendedOpenMode,
      frame_policy_note: frameAnalysis.framePolicyNote,
      headers_inspected: {
        'x-frame-options': xFrameOptions || '(未设置)',
        'content-security-policy': csp ? csp.slice(0, 140) : '(未限制 frame-ancestors)'
      }
    };
  } catch (err) {
    // Graceful heuristic fallback when external network access is restricted or target blocks bots
    const { tech, category } = detectTechAndCategory('', urlObj);
    return {
      fetchMode: 'heuristic_fallback',
      httpStatus: null,
      latencyMs: Date.now() - startedAt,
      warning: `实时抓取受网络或目标站防爬策略限制（${err.message}），已自动启用智能域名解析与安全默认直链模式，你仍可手动补全信息并入库。`,
      url: urlObj.toString(),
      domain: urlObj.hostname.replace(/^www\./, ''),
      title: buildFallbackTitle(urlObj),
      subtitle: `来自 ${urlObj.hostname} 的独立网页 3D / 互动作品`,
      description: `由社区提交收录的在线互动站点（${urlObj.hostname}）。采用安全直链跃迁模式，一键新标签页全屏启动，无下载门槛。`,
      cover_image: '/images/real/bruno-simon.jpg',
      detected_og_image: null,
      creator: urlObj.hostname.replace(/^www\./, '').split('.')[0],
      category,
      tech_stack: tech,
      tags: ['独立开发', '即点即玩', tech[0] || 'WebGL'],
      embed_allowed: false,
      recommended_open_mode: 'direct',
      frame_policy_note: '未获取到目标站安全头，按行业最佳实践默认启用「直链跃迁」模式，避免 iframe 白屏与跨域报错。',
      headers_inspected: {
        'x-frame-options': '(离线启发式模式)',
        'content-security-policy': '(离线启发式模式)'
      }
    };
  }
}
