#!/usr/bin/env python3
"""
Capture real live screenshots for newly added PlayDeck sites.
Usage: python3 scripts/capture-new-covers.py [id ...]
- One subprocess per site with a hard timeout so heavy WebGL never stalls.
- Never touches CAPTCHAs / Cloudflare challenges: if a challenge marker is seen,
  the site's own official og:image is used instead.
"""
import os, sys, json, subprocess, urllib.request
from io import BytesIO
from PIL import Image, ImageStat

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'public', 'images', 'real'))
os.makedirs(OUT, exist_ok=True)

# id: (url, wait_ms, actions, og_fallback)
# actions: list of ("click", x, y) | ("key", name, hold_ms) | ("move", x, y) | ("wait", ms) | ("frame", substring)
SITES = {
    '1in8b-life':        ('https://1in8b.life/en/', 5000, [], 'https://1in8b.life/og-en.png'),
    'fighter-32kb':      ('https://remix.ui8.ai/fly', 6000, [('frame', 'fragment-preview'), ('click', 480, 300), ('move', 380, 260), ('wait', 2500)], None),
    'history-of-flights':('https://fly.lengo.io/', 9000, [], 'https://fly.lengo.io/art/screenshots/bleriot-dover.webp'),
    'geofs':             ('https://www.geo-fs.com/geofs.php', 14000, [], 'https://www.geo-fs.com/images/photos/header1.jpg?v=35'),
    'krillion':          ('https://krillion.io/', 4000, [], 'https://krillion.io/og.png'),
    'capybara-delivery': ('https://capybara-vibejam26.leocoout.dev/', 9000, [], 'https://capybara-vibejam26.leocoout.dev/images/capybara_thumbnail.png?v=1'),
    'messenger-abeto':   ('https://messenger.abeto.co/', 12000, [], 'https://messenger.abeto.co/assets/images/social.jpg'),
    'slither-io':        ('https://slither.io/', 6000, [], None),
    'quick-draw':        ('https://quickdraw.withgoogle.com/', 4000, [], None),
    # Dec 2026 additions (covers are in-game screens: a WenWare 360° round, the 大厂模拟器 dashboard after onboarding)
    'wenware':           ('https://wen-ware.com/play/', 9000, [('text', 'Start game'), ('wait', 8000)], None),
    'bigtech-simulator': ('https://www.bigtech-simulator.com/', 5000, [('text', '我已阅读'), ('text', '随机重置'), ('text', '研发 (Dev)'), ('text', '提交申请'), ('wait', 3000)], None),
}
MARKERS = ['just a moment', 'verify you are human', 'checking your browser', 'cf-turnstile', 'recaptcha', 'hcaptcha', 'access denied']


def flat(img):
    st = ImageStat.Stat(img.convert('L').resize((160, 90)))
    return st.stddev[0] < 9


def save(img, dest):
    img = img.convert('RGB')
    w, h = img.size
    tw, th = 1280, 720
    s = max(tw / w, th / h)
    img = img.resize((int(w * s + .5), int(h * s + .5)), Image.LANCZOS)
    l, t = (img.width - tw) // 2, (img.height - th) // 2
    img.crop((l, t, l + tw, t + th)).save(dest, 'JPEG', quality=84, optimize=True, progressive=True)


def worker(sid):
    import asyncio
    from playwright.async_api import async_playwright
    url, wait_ms, actions, _ = SITES[sid]

    async def run():
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
            pg = await b.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
            try:
                await pg.goto(url, wait_until='load', timeout=40000)
            except Exception as e:
                print('goto', e, file=sys.stderr)
            await pg.wait_for_timeout(wait_ms)
            html = (await pg.content()).lower()
            if any(m in html[:20000] for m in MARKERS):
                print('GATED'); await b.close(); return
            target = pg
            for a in actions:
                if a[0] == 'frame':
                    for f in pg.frames:
                        if a[1] in f.url:
                            target = f
                elif a[0] == 'click':
                    await pg.mouse.click(a[1], a[2])
                elif a[0] == 'move':
                    await pg.mouse.move(a[1], a[2], steps=8)
                elif a[0] == 'key':
                    await pg.keyboard.down(a[1]); await pg.wait_for_timeout(a[2]); await pg.keyboard.up(a[1])
                elif a[0] == 'wait':
                    await pg.wait_for_timeout(a[1])
                elif a[0] == 'text':
                    try:
                        await pg.get_by_text(a[1], exact=False).first.click(timeout=4000)
                    except Exception as e:
                        print('text', a[1], e, file=sys.stderr)
            if target is not pg:
                el = await target.frame_element()
                await el.screenshot(path=f'/tmp/cov_{sid}.png')
            else:
                await pg.screenshot(path=f'/tmp/cov_{sid}.png')
            print('OK')
            await b.close()
    asyncio.run(run())


def main():
    if len(sys.argv) == 3 and sys.argv[1] == '--worker':
        return worker(sys.argv[2])
    ids = sys.argv[1:] or list(SITES)
    og_only = os.environ.get('OG_ONLY') == '1'  # live render showed a modal/loading screen
    report = {}
    for sid in ids:
        dest = os.path.join(OUT, f'{sid}.jpg')
        status = 'fail'
        try:
            if og_only:
                raise subprocess.TimeoutExpired('og-only', 0)
            r = subprocess.run([sys.executable, __file__, '--worker', sid], capture_output=True, text=True, timeout=int(os.environ.get('TMO', '95')))
            png = f'/tmp/cov_{sid}.png'
            if 'OK' in r.stdout and os.path.exists(png):
                img = Image.open(png)
                if not flat(img):
                    save(img, dest); status = 'live'
                else:
                    status = 'flat'
            elif 'GATED' in r.stdout:
                status = 'gated'
        except subprocess.TimeoutExpired:
            status = 'timeout'
        og = SITES[sid][3]
        if status != 'live' and og:
            try:
                req = urllib.request.Request(og, headers={'User-Agent': 'Mozilla/5.0'})
                img = Image.open(BytesIO(urllib.request.urlopen(req, timeout=20).read()))
                save(img, dest); status += '+og'
            except Exception as e:
                status += f'+og_err({e})'
        report[sid] = status
        print(sid, status, flush=True)
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
