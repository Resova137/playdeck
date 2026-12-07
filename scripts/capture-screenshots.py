#!/usr/bin/env python3
"""
Captures real in-game / live website screenshots for PlayDeck with strict per-site timeouts.
- For sites fronted by auth/Turnstile/cookie modals, itch.io wrappers, or heavy Gaussian-splat/WASM loaders,
  fetches the site's official real in-game gameplay screenshot / OpenGraph showcase image.
- For interactive live WebGL/HTML5 scenes, launches isolated Playwright Chromium + SwiftShader
  in a subprocess capped at 22s per site so no heavy shader can ever stall the pipeline.
- Strictly respects anti-bot gates: never clicks or bypasses CAPTCHAs or Cloudflare Turnstile.
"""
import base64
import json
import os
import sqlite3
import subprocess
import sys
import time
import urllib.request
from io import BytesIO
from PIL import Image, ImageStat

DB_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'data', 'playdeck.db'))
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'public', 'images', 'real'))
os.makedirs(OUT_DIR, exist_ok=True)

CHALLENGE_MARKERS = [
    'just a moment',
    'verify you are human',
    'checking your browser',
    'cf-turnstile',
    'recaptcha',
    'hcaptcha',
    'access denied',
    'attention required'
]

PREFER_OFFICIAL_GAMEPLAY = {
    'bruno-simon': ['https://bruno-simon.com/social/share-image.png'],
    'fly-pieter': ['https://fly.pieter.com/assets/fly_social_image.png?1234'],
    'polytrack': [
        'https://img.itch.zone/aW1nLzI2MDUxNTMzLnBuZw==/original/AEnurg.png',
        'https://img.itch.zone/aW1nLzI2MDUyNjY0LnBuZw==/original/Dg09Md.png'
    ],
    'lusion-lab': ['https://lusion.co/assets/meta/social_sharing.jpg'],
    'krunker-io': ['https://assets.krunker.io/promo/og_1200x630.jpg'],
    'spline-3d': ['https://spline.design/_next/static/immutable/media/spline_og.41onuyn8l-00s.png'],
    'asteroid-launcher': ['https://neal.fun/share-cards/asteroid-launcher2.png'],
    'spark-an-advanced-3d-gaussia-22ddbf': [
        'https://opengraph.b-cdn.net/production/images/763a8fd8-7dad-4f91-ab27-e36a889c2d54.png?token=3c6AgBfDRclxcs5EBSW5KdHsgL0c5WObagFZHS6Xh9w&height=630&width=1200&expires=33285588022'
    ],
}

OFFICIAL_FALLBACKS = {
    'slow-roads': ['https://slowroads.io/meta-winter-01.jpg', 'https://slowroads.io/meta-steam.jpg'],
    'earth-nullschool': ['https://earth.nullschool.net/sample.jpg'],
    'hexgl': ['https://hexgl.bkcore.com/image.png'],
    'infinite-craft': ['https://neal.fun/share-cards/infinite-craft.png'],
    'webgl-fluid': ['https://paveldogreat.github.io/WebGL-Fluid-Simulation/logo.png'],
    'radio-garden': ['https://radio.garden/public/icons/rg-twitter-1.jpg'],
}


def log(msg: str):
    print(msg, flush=True)


def fetch_townscaper_gameplay_urls():
    urls = []
    try:
        req = urllib.request.Request(
            'https://store.steampowered.com/api/appdetails?appids=1291340',
            headers={'User-Agent': 'Mozilla/5.0 PlayDeckBot/1.0'}
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode('utf-8', 'ignore'))
        shots = data.get('1291340', {}).get('data', {}).get('screenshots', [])
        for s in shots[:3]:
            if s.get('path_full'):
                urls.append(s['path_full'])
    except Exception as e:
        log(f'  Townscaper Steam metadata lookup skipped: {e}')
    urls.append('https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1291340/capsule_616x353.jpg')
    return urls


def is_blank_or_flat(img: Image.Image) -> bool:
    small = img.convert('RGB').resize((64, 40))
    stat = ImageStat.Stat(small)
    avg_std = sum(stat.stddev) / 3.0
    return avg_std < 11.0


def save_optimized(img: Image.Image, dest: str):
    img = img.convert('RGB')
    w, h = img.size
    if w > 1120:
        nh = int(h * (1120 / w))
        img = img.resize((1120, nh), Image.Resampling.LANCZOS)
    img.save(dest, 'JPEG', quality=86, optimize=True, progressive=True)


def download_first_valid(urls, dest: str) -> bool:
    for url in urls:
        try:
            req = urllib.request.Request(
                url,
                headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'}
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = resp.read()
            im = Image.open(BytesIO(data))
            if im.size[0] < 300 or im.size[1] < 180:
                continue
            save_optimized(im, dest)
            return True
        except Exception as e:
            log(f'  download error ({url}): {e}')
    return False


def run_single_worker(sid: str, url: str, dest: str):
    """Child-process entry point for capturing one live interactive scene."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                '--no-sandbox',
                '--disable-dev-shm-usage',
                '--enable-webgl',
                '--ignore-gpu-blocklist',
                '--use-gl=angle',
                '--use-angle=swiftshader',
                '--enable-unsafe-swiftshader',
                '--autoplay-policy=no-user-gesture-required'
            ]
        )
        context = browser.new_context(
            viewport={'width': 1280, 'height': 800},
            device_scale_factor=1,
            user_agent='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        )
        page = context.new_page()
        page.set_default_timeout(9000)

        target = 'https://hexgl.bkcore.com/play/' if sid == 'hexgl' else url
        page.goto(target, wait_until='domcontentloaded', timeout=11000)
        page.wait_for_timeout(2800)

        title_lower = (page.title() or '').lower()
        body_text = ''
        try:
            body_text = (page.inner_text('body') or '')[:900].lower()
        except Exception:
            pass

        if any(m in title_lower or m in body_text for m in CHALLENGE_MARKERS):
            log('  -> Bot/challenge gate detected; skipping live capture respectfully.')
            browser.close()
            sys.exit(2)

        if sid == 'slow-roads':
            for sel in ['button:has-text("begin")', 'text=begin', 'button:has-text("Drive")']:
                try:
                    btn = page.locator(sel).first
                    if btn.is_visible(timeout=800):
                        btn.click(timeout=1800)
                        page.wait_for_timeout(4200)
                        break
                except Exception:
                    pass
        elif sid == 'radio-garden':
            for sel in ['button:has-text("Press play")', 'text=Press play', '[aria-label*="Play"]']:
                try:
                    btn = page.locator(sel).first
                    if btn.is_visible(timeout=800):
                        btn.click(timeout=1800)
                        page.wait_for_timeout(2500)
                        break
                except Exception:
                    pass
        elif sid == 'webgl-fluid':
            try:
                close_btn = page.locator('.close-button').first
                if close_btn.is_visible(timeout=500):
                    close_btn.click(timeout=1000)
            except Exception:
                pass
            for stroke in [
                [(220, 480), (620, 210), (1020, 480)],
                [(980, 240), (620, 580), (260, 280)],
                [(420, 620), (640, 360), (900, 180)]
            ]:
                page.mouse.move(*stroke[0])
                page.mouse.down()
                for pt in stroke[1:]:
                    page.mouse.move(pt[0], pt[1], steps=12)
                page.mouse.up()
                page.wait_for_timeout(120)
            page.wait_for_timeout(450)
        elif sid == 'sandspiel':
            try:
                for label, p1, p2 in [
                    ('Plant', (460, 300), (760, 340)),
                    ('Fire', (500, 380), (700, 270)),
                    ('Water', (600, 170), (650, 250)),
                    ('Sand', (420, 220), (540, 260)),
                ]:
                    btn = page.locator(f'button:has-text("{label}")').first
                    if btn.is_visible(timeout=500):
                        btn.click(timeout=800)
                    page.mouse.move(*p1)
                    page.mouse.down()
                    page.mouse.move(*p2, steps=10)
                    page.mouse.up()
            except Exception:
                page.mouse.move(520, 240)
                page.mouse.down()
                page.mouse.move(720, 420, steps=12)
                page.mouse.up()
            page.wait_for_timeout(1000)
        elif sid == 'earth-nullschool':
            page.wait_for_timeout(3200)
        elif sid == '100k-stars':
            page.wait_for_timeout(4000)
        elif sid == 'hexgl':
            for sel in ['#start', 'button:has-text("Start")', 'a:has-text("Play")']:
                try:
                    btn = page.locator(sel).first
                    if btn.is_visible(timeout=800):
                        btn.click(timeout=1500)
                        page.wait_for_timeout(2500)
                        break
                except Exception:
                    pass
        elif sid == 'infinite-craft':
            try:
                water = page.locator('.item:has-text("Water")').first
                fire = page.locator('.item:has-text("Fire")').first
                earth = page.locator('.item:has-text("Earth")').first
                if water.is_visible(timeout=1200) and fire.is_visible(timeout=1200):
                    wb, fb, eb = water.bounding_box(), fire.bounding_box(), earth.bounding_box()
                    if wb and fb:
                        page.mouse.move(wb['x'] + 30, wb['y'] + 15)
                        page.mouse.down()
                        page.mouse.move(460, 340, steps=10)
                        page.mouse.up()
                        page.wait_for_timeout(250)
                        page.mouse.move(fb['x'] + 30, fb['y'] + 15)
                        page.mouse.down()
                        page.mouse.move(460, 340, steps=10)
                        page.mouse.up()
                        page.wait_for_timeout(600)
                    if eb:
                        page.mouse.move(eb['x'] + 30, eb['y'] + 15)
                        page.mouse.down()
                        page.mouse.move(640, 420, steps=10)
                        page.mouse.up()
                        page.wait_for_timeout(300)
            except Exception:
                pass
        else:
            page.wait_for_timeout(2200)

        cdp = context.new_cdp_session(page)
        shot = cdp.send('Page.captureScreenshot', {'format': 'png'})
        raw_png = base64.b64decode(shot['data'])
        im = Image.open(BytesIO(raw_png))
        browser.close()

        if is_blank_or_flat(im):
            log('  -> Live frame flat/blank.')
            sys.exit(3)

        save_optimized(im, dest)
        log(f'  -> Captured LIVE in-game screenshot ({im.size[0]}x{im.size[1]})')
        sys.exit(0)


def main():
    if len(sys.argv) == 5 and sys.argv[1] == '--worker':
        run_single_worker(sys.argv[2], sys.argv[3], sys.argv[4])
        return

    PREFER_OFFICIAL_GAMEPLAY['townscaper-web'] = fetch_townscaper_gameplay_urls()

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        "SELECT id, title, url FROM sites WHERE status = 'published' ORDER BY created_at DESC"
    ).fetchall()
    log(f'Processing {len(rows)} published PlayDeck sites...')

    summary = []
    for row in rows:
        sid = row['id']
        url = row['url']
        dest = os.path.join(OUT_DIR, f'{sid}.jpg')
        web_path = f'/images/real/{sid}.jpg'
        log(f'[{sid}] {url}')

        ok = False
        method = 'none'

        if sid in PREFER_OFFICIAL_GAMEPLAY:
            if download_first_valid(PREFER_OFFICIAL_GAMEPLAY[sid], dest):
                ok = True
                method = 'official_gameplay'
                log('  -> Saved clean official in-game screenshot')

        if not ok:
            try:
                proc = subprocess.run(
                    [sys.executable, '-u', __file__, '--worker', sid, url, dest],
                    timeout=22,
                    check=False
                )
                if proc.returncode == 0 and os.path.exists(dest):
                    ok = True
                    method = 'live_chromium'
            except subprocess.TimeoutExpired:
                log('  -> Subprocess timed out at 22s (heavy WebGL shader); trying fallback.')

        if not ok and sid in OFFICIAL_FALLBACKS:
            if download_first_valid(OFFICIAL_FALLBACKS[sid], dest):
                ok = True
                method = 'official_fallback'
                log('  -> Saved official gameplay fallback')

        if ok:
            conn.execute(
                'UPDATE sites SET cover_image = ?, updated_at = ? WHERE id = ?',
                (web_path, time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), sid)
            )
        summary.append({'id': sid, 'method': method, 'ok': ok})

    conn.commit()
    conn.execute('PRAGMA wal_checkpoint(TRUNCATE);')
    conn.close()
    log('=== SUMMARY ===')
    log(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
