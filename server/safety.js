import dns from 'node:dns/promises';
import net from 'node:net';
import { validateExternalUrl } from './ingestor.js';

const URL_SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'cutt.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'rebrand.ly', 'dwz.cn', 'suo.im'
]);

const DANGEROUS_EXT_RE = /\.(exe|msi|dmg|pkg|apk|ipa|bat|cmd|sh|ps1|scr|zip|rar|7z|tar|gz|iso|dll)$/i;

// Multi-language policy blocklist (NSFW, gambling, phishing/scam, malware, illegal)
const PROHIBITED_PATTERNS = [
  { code: 'nsfw', re: /\b(porn|xxx|hentai|nsfw|onlyfans|camgirl|escort|sex\s*chat|nude\s*ai|undress\s*ai)\b|色情|成人视频|黄网|裸聊|约炮|情色/i },
  { code: 'gambling', re: /\b(online\s*casino|sportsbook|slot\s*machine|real\s*money\s*bet|baccarat|roulette\s*bet)\b|博彩|赌博|棋牌套现|威尼斯人|葡京|时时彩|六合彩|网赌/i },
  { code: 'scam_malware', re: /\b(wallet\s*drainer|seed\s*phrase|free\s*robux\s*hack|crack\s*download|keygen|trojan|ransomware|carding|phishing)\b|木马|外挂破解|刷单兼职|高仿假币|洗钱|代考|办假证/i },
  { code: 'spam_link', re: /\b(viagra|cialis|buy\s*followers|cheap\s*essay)\b|加微领取|免费看片|点击领现金/i }
];

export function sanitizeText(input, maxLen = 200) {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\uFEFF]/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isPrivateOrReservedIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertPublicDns(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (net.isIP(host)) {
    throw new Error('Raw IP address URLs are not allowed — please submit a domain name.');
  }
  let records = [];
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Domain could not be resolved via DNS. Please verify the URL is live.');
  }
  if (!records.length) {
    throw new Error('Domain has no valid public DNS records.');
  }
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw new Error('Private or internal network targets are blocked for security.');
    }
  }
}

export function screenTextPolicy(text) {
  const cleaned = String(text || '');
  for (const rule of PROHIBITED_PATTERNS) {
    if (rule.re.test(cleaned)) {
      return { ok: false, reason: rule.code };
    }
  }
  return { ok: true, reason: null };
}

export function createRateLimiter({ windowMs = 3600 * 1000, max = 10 } = {}) {
  const buckets = new Map();
  return {
    check(key) {
      const now = Date.now();
      const cutoff = now - windowMs;
      const arr = (buckets.get(key) || []).filter((ts) => ts > cutoff);
      if (arr.length >= max) {
        buckets.set(key, arr);
        return { allowed: false, remaining: 0 };
      }
      arr.push(now);
      buckets.set(key, arr);
      if (buckets.size > 5000) {
        for (const [k, v] of buckets.entries()) {
          if (!v.some((ts) => ts > cutoff)) buckets.delete(k);
        }
      }
      return { allowed: true, remaining: max - arr.length };
    },
    reset(key) {
      buckets.delete(key);
    }
  };
}

/**
 * 6-point automated compliance & safety pre-screening for community submissions:
 * 1. URL / protocol / shortener / executable / punycode hygiene
 * 2. Policy text filter (NSFW / gambling / phishing / malware / spam)
 * 3. DNS resolution check (anti-DNS-rebinding SSRF)
 * 4. Safe live HTTP probe (max 3 verified redirect hops, HTML content-type check)
 * 5. Live page metadata policy re-check + interactive 3D/AI tech signal detection
 * 6. Transparent safety score (0-100) + summary notes for owner 1-click moderation
 */
export async function screenSubmission({ url, title, subtitle = '', creator = '', skipNetwork = false } = {}) {
  const parsed = validateExternalUrl(url);
  if (parsed.username || parsed.password) {
    return { allowed: false, code: 'url_credentials', message: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (URL_SHORTENERS.has(host)) {
    return { allowed: false, code: 'url_shortener', message: 'URL shorteners are not allowed — please submit the direct website URL.' };
  }
  if (host.includes('xn--')) {
    return { allowed: false, code: 'punycode', message: 'Punycode domains require direct verification and cannot be auto-submitted.' };
  }
  if (DANGEROUS_EXT_RE.test(parsed.pathname)) {
    return { allowed: false, code: 'download_file', message: 'Direct file downloads are blocked — PlayDeck only lists instant browser web apps.' };
  }

  const cleanTitle = sanitizeText(title, 80);
  const cleanSubtitle = sanitizeText(subtitle, 110);
  const cleanCreator = sanitizeText(creator, 40);

  const textCheck = screenTextPolicy(`${parsed.toString()} ${cleanTitle} ${cleanSubtitle} ${cleanCreator}`);
  if (!textCheck.ok) {
    return {
      allowed: false,
      code: `policy_${textCheck.reason}`,
      message: 'Submission rejected by automated content safety policy.'
    };
  }

  const notes = [];
  let score = 0;

  if (parsed.protocol === 'https:') {
    score += 25;
    notes.push('HTTPS encrypted');
  } else {
    notes.push('HTTP (no TLS)');
  }

  score += 20;
  notes.push('Text policy clean');

  let detectedOgImage = '';
  let detectedTitle = '';
  let detectedDesc = '';
  let detectedTech = ['Three.js', 'WebGL'];
  let openMode = 'direct';

  if (skipNetwork) {
    score += 35;
    notes.push('Offline/test mode check');
    return {
      allowed: true,
      url: parsed.toString(),
      domain: host,
      title: cleanTitle,
      subtitle: cleanSubtitle,
      creator: cleanCreator || host.split('.')[0],
      safetyScore: Math.min(100, score),
      safetyVerdict: score >= 75 ? 'pass' : 'review',
      safetyNotes: notes.join(' · '),
      detectedOgImage,
      detectedTech,
      openMode
    };
  }

  // Step 3: Anti-DNS-rebinding SSRF check
  try {
    await assertPublicDns(parsed.hostname);
    score += 10;
    notes.push('DNS public IP verified');
  } catch (err) {
    return { allowed: false, code: 'dns_blocked', message: err.message };
  }

  // Step 4: Safe live fetch with manual verified redirect hops
  let currentUrl = parsed.toString();
  let finalRes = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'PlayDeckSafetyBot/1.0 (+https://playdeck.app)',
          Accept: 'text/html,application/xhtml+xml'
        }
      });

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const nextParsed = validateExternalUrl(new URL(loc, currentUrl).toString());
        const nextHost = nextParsed.hostname.replace(/^www\./, '').toLowerCase();
        if (URL_SHORTENERS.has(nextHost) || DANGEROUS_EXT_RE.test(nextParsed.pathname)) {
          return { allowed: false, code: 'unsafe_redirect', message: 'Redirect destination blocked by safety policy.' };
        }
        await assertPublicDns(nextParsed.hostname);
        currentUrl = nextParsed.toString();
        continue;
      }

      finalRes = res;
      break;
    }

    if (!finalRes) {
      return { allowed: false, code: 'too_many_redirects', message: 'Site has too many redirects.' };
    }
    if (finalRes.status >= 400) {
      return {
        allowed: false,
        code: 'unreachable',
        message: `Target site returned HTTP ${finalRes.status}. Only live playable URLs are accepted.`
      };
    }

    const ct = String(finalRes.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.includes('text/html') && !ct.includes('application/xhtml')) {
      return {
        allowed: false,
        code: 'non_html',
        message: 'Target URL does not serve a playable web page (text/html).'
      };
    }

    score += 20;
    notes.push(`Live HTTP ${finalRes.status}`);

    const xfo = String(finalRes.headers.get('x-frame-options') || '').toLowerCase();
    const csp = String(finalRes.headers.get('content-security-policy') || '').toLowerCase();
    const blocksEmbed =
      xfo.includes('deny') ||
      xfo.includes('sameorigin') ||
      /frame-ancestors\s+[^;]*('none'|'self')/i.test(csp);
    openMode = blocksEmbed ? 'direct' : 'hybrid';

    const html = (await finalRes.text()).slice(0, 180000);
    const titleMatch = html.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+(?:name=["']description["']|property=["']og:description["'])[^>]+content=["']([^"']{1,300})["']/i) ||
      html.match(/content=["']([^"']{1,300})["'][^>]+(?:name=["']description["']|property=["']og:description["'])/i);
    const ogImgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']{1,500})["']/i) ||
      html.match(/content=["']([^"']{1,500})["'][^>]+property=["']og:image["']/i);

    detectedTitle = sanitizeText(titleMatch?.[1] || '', 80);
    detectedDesc = sanitizeText(descMatch?.[1] || '', 160);
    if (ogImgMatch?.[1]) {
      try {
        const resolvedImg = new URL(ogImgMatch[1], currentUrl);
        if (resolvedImg.protocol === 'https:') {
          detectedOgImage = resolvedImg.toString();
          score += 10;
          notes.push('OpenGraph cover found');
        }
      } catch {
        // ignore invalid og:image
      }
    }

    // Re-run policy filter on live page HTML title + description
    const pagePolicy = screenTextPolicy(`${detectedTitle} ${detectedDesc}`);
    if (!pagePolicy.ok) {
      return {
        allowed: false,
        code: `page_policy_${pagePolicy.reason}`,
        message: 'Live website content triggered PlayDeck safety policy and cannot be listed.'
      };
    }

    // Detect interactive 3D / WebGL / AI web app signals
    const techs = [];
    if (/three(\.min)?\.js|@react-three|THREE\./i.test(html)) techs.push('Three.js');
    if (/webgl2?|babylon|playcanvas|pixi|shader|glsl/i.test(html)) techs.push('WebGL');
    if (/webgpu|navigator\.gpu/i.test(html)) techs.push('WebGPU');
    if (/\.wasm\b|webassembly/i.test(html)) techs.push('WASM');
    if (/<canvas\b/i.test(html)) {
      if (!techs.length) techs.push('HTML5 Canvas');
    }
    if (techs.length > 0) {
      detectedTech = techs.slice(0, 3);
      score += 15;
      notes.push(`Detected ${detectedTech.join('/')}`);
    } else {
      notes.push('No WebGL/canvas marker in static HTML (manual check advised)');
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      notes.push('Live probe timed out (flagged for manual check)');
    } else {
      return {
        allowed: false,
        code: 'fetch_error',
        message: 'Could not reach the submitted URL. Make sure the site is publicly online.'
      };
    }
  } finally {
    clearTimeout(timer);
  }

  return {
    allowed: true,
    url: currentUrl,
    domain: new URL(currentUrl).hostname.replace(/^www\./, '').toLowerCase(),
    title: cleanTitle || detectedTitle || host,
    subtitle: cleanSubtitle || detectedDesc || `Playable 3D web experience on ${host}`,
    creator: cleanCreator || host.split('.')[0],
    safetyScore: Math.min(100, score),
    safetyVerdict: score >= 75 ? 'pass' : 'review',
    safetyNotes: notes.join(' · '),
    detectedOgImage,
    detectedTech,
    openMode
  };
}
