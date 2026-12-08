#!/usr/bin/env python3
"""Capture the live WebGL footage used by the v4 reel (deterministic 60fps virtual time)."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from vt_capture import capture_clip  # noqa: E402

OUT = os.environ.get('CLIP_DIR', '/tmp/vt/clips')
only = set(sys.argv[1:])


def want(name):
    return not only or name in only


# ---------- 1. WebGL Fluid (hero) ----------
if want('fluid'):
    def fluid_setup(pg):
        pg.add_style_tag(content='body > *:not(canvas){display:none !important;} .dg{display:none!important}')
        pg.evaluate("""() => {
          try {
            // brand palette only (lime / cyan / electric blue / amber / ice) - no purple, no wash-out
            const PAL = [[0.78,1,0],[0,0.85,1],[0.08,0.35,1],[1,0.42,0.02],[0.75,1,0.2],[0,1,0.75]];
            let k = 0;
            window.generateColor = function () {
              const c = PAL[(k++) % PAL.length];
              return { r: c[0] * 0.11, g: c[1] * 0.11, b: c[2] * 0.11 };
            };
            config.COLORFUL = true;
            config.DENSITY_DISSIPATION = 1.6; config.VELOCITY_DISSIPATION = 0.25;
            config.SPLAT_RADIUS = 0.22; config.SPLAT_FORCE = 6000;
            config.BLOOM_INTENSITY = 0.28; config.BLOOM_THRESHOLD = 0.75;
            config.SUNRAYS_WEIGHT = 0.45; config.CURL = 34;
            config.BACK_COLOR = {r: 0, g: 0, b: 0};
            try { splatStack.length = 0; } catch (e) {}
          } catch (e) {}
        }""")
        pg.mouse.move(270, 480)
        pg.mouse.down()

    def fluid_pointer(pg, i, fps):
        t = i / fps
        # Lissajous finger path; a single accent splat every 2 beats (60 frames @120 BPM)
        x = 270 + math.sin(t * 2.6) * 200 + math.cos(t * 6.1) * 45
        y = 480 + math.cos(t * 1.9) * 330 + math.sin(t * 4.3) * 60
        pg.mouse.move(x, y)
        if i >= 0 and i % 60 == 0:
            pg.evaluate('try { splatStack.push(1) } catch(e) {}')

    capture_clip('https://paveldogreat.github.io/WebGL-Fluid-Simulation/', f'{OUT}/fluid', frames=450,
                 size=(540, 960), setup=fluid_setup, pointer=fluid_pointer, pre_frames=40, warmup_ms=2500)

HIDE_THREE = '#info, .lil-gui, div[style*="z-index: 10000"], div[style*="z-index:10000"] {display:none !important}'

# ---------- 2. Three.js Ocean sunset (dive hero) with slow cinematic orbit ----------
if want('ocean'):
    def ocean_setup(pg):
        pg.add_style_tag(content=HIDE_THREE)
        pg.mouse.move(200, 520)
        pg.mouse.down()

    def ocean_pointer(pg, i, fps):
        # slow drift that keeps the low sun in frame (camera pans toward it) + gentle vertical sway
        pg.mouse.move(200 - i * 0.3, 520 - math.sin(i / fps * 0.8) * 6)

    capture_clip('https://threejs.org/examples/webgl_shaders_ocean.html', f'{OUT}/ocean', frames=300,
                 size=(540, 960), setup=ocean_setup, pointer=ocean_pointer, pre_frames=10, warmup_ms=5000)

# ---------- 3. GPGPU Birds (inverted to a dark night sky) ----------
if want('birds'):
    def birds_setup(pg):
        pg.add_style_tag(content=HIDE_THREE + ' canvas{filter: invert(1) brightness(1.15) contrast(1.1);} body{background:#000}')

    def birds_pointer(pg, i, fps):
        t = i / fps
        pg.mouse.move(270 + math.sin(t * 1.3) * 220, 480 + math.cos(t * 0.9) * 380)

    capture_clip('https://threejs.org/examples/webgl_gpgpu_birds.html', f'{OUT}/birds', frames=360,
                 size=(540, 960), setup=birds_setup, pointer=birds_pointer, pre_frames=30, warmup_ms=4000)

# ---------- 4. Earth Nullschool live wind globe (slow; optional) ----------
if want('earth'):
    def earth_setup(pg):
        pg.add_style_tag(content='#sponsor, #menu, #details, .fill-screen + div, #notice, [class*="app"], #show-menu {display:none !important}')

    capture_clip('https://earth.nullschool.net/#current/wind/surface/level/orthographic=-240.00,25.00,560',
                 f'{OUT}/earth', frames=150, size=(540, 960), setup=earth_setup, warmup_ms=9000)


def resolve_frame_url(share_url, needle, wait_ms=5000):
    """The Forge share page hosts the game in a signed iframe; return that iframe URL."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = b.new_page(viewport={'width': 1280, 'height': 800})
        pg.goto(share_url, wait_until='load', timeout=60000)
        pg.wait_for_timeout(wait_ms)
        urls = [f.url for f in pg.frames if needle in f.url]
        b.close()
    if not urls:
        raise SystemExit(f'iframe {needle} not found on {share_url}')
    return urls[0]


# ---------- 5. 32KB Fighter: real gameplay, chase -> cockpit -> top-down ----------
FIGHTER_W, FIGHTER_H = int(os.environ.get('FW', 1280)), int(os.environ.get('FH', 800))
if want('fighter'):
    furl = resolve_frame_url('https://remix.ui8.ai/fly', 'fragment-preview')
    VIEW_SWITCH = {int(os.environ.get('SW1', 150)), int(os.environ.get('SW2', 235))}

    def fighter_setup(pg):
        pg.mouse.move(FIGHTER_W / 2, FIGHTER_H / 2)

    def fighter_pointer(pg, i, fps):
        t = i / fps
        cx, cy = FIGHTER_W / 2, FIGHTER_H / 2
        # sweeping S-turns: bank right, then hard left, then ease back
        dx = math.sin(t * 1.6) * FIGHTER_W * 0.38 + math.sin(t * 3.7) * FIGHTER_W * 0.04
        dy = math.sin(t * 0.9) * FIGHTER_H * 0.10
        pg.mouse.move(cx + dx, cy + dy)
        if i in VIEW_SWITCH:
            pg.keyboard.press('Space')

    capture_clip(furl, f"{OUT}/{os.environ.get('FDIR', 'fighter')}", frames=int(os.environ.get('FN', 330)), size=(FIGHTER_W, FIGHTER_H),
                 setup=fighter_setup, pointer=fighter_pointer, pre_frames=30, warmup_ms=4000, quality=90)

# ---------- 6. 1 in 8 Billion: press "Be born" ----------
if want('life'):
    def life_setup(pg):
        pg.mouse.move(270, 480)

    def life_pointer(pg, i, fps):
        # glide the cursor to the real "Be born" button, then click it
        if i == 48:
            try:
                pg.get_by_role('button', name='Be born').first.click(timeout=2000)
            except Exception:
                pg.mouse.click(270, 860)

    capture_clip('https://1in8b.life/en/', f'{OUT}/life', frames=int(os.environ.get('LN', 240)), size=(540, 960),
                 setup=life_setup, pointer=life_pointer, pre_frames=0, warmup_ms=4000, quality=90)

# ---------- 7. WenWare (Vibe Jam 2026): historical 360° scene, slow drag-pan ----------
if want('wenware'):
    WW_W, WW_H = int(os.environ.get('WW', 1920)), int(os.environ.get('WH', 1016))

    def ww_setup(pg):
        ok = pg.evaluate("""() => {
          const b = [...document.querySelectorAll('button, a, div[role=button]')].find(e => /start game/i.test(e.textContent || ''));
          if (b) { b.click(); return true; } return false; }""")
        print('start clicked', ok, flush=True)
        pg.wait_for_timeout(int(os.environ.get('WWAIT', 9000)))
        pg.mouse.move(WW_W * 0.42, WW_H * 0.38)
        pg.mouse.down()

    def ww_pointer(pg, i, fps):
        # slow cinematic pan (drag), eased in so the first frames are steady
        t = max(0, i) / fps
        ease = min(1.0, t / 0.8)
        pg.mouse.move(WW_W * 0.42 - t * 95 * ease, WW_H * 0.38 + math.sin(t * 0.7) * 6)

    capture_clip('https://wen-ware.com/play/', f'{OUT}/wenware', frames=int(os.environ.get('WN', 240)), size=(WW_W, WW_H),
                 setup=ww_setup, pointer=ww_pointer, pre_frames=0, warmup_ms=8000, quality=90)

# ---------- 8. WenWare interactive play demo (pan -> timeline -> map -> pin -> submit -> result) ----------
if want('wenware_play'):
    import json as _json
    from vt_capture import VT_INIT
    from playwright.sync_api import sync_playwright

    WP_W, WP_H = int(os.environ.get('WPW', 1920)), int(os.environ.get('WPH', 968))
    WP_N = int(os.environ.get('WPN', 430))
    WP_DIR = f"{OUT}/{os.environ.get('WPDIR', 'wenware_play')}"
    os.makedirs(WP_DIR, exist_ok=True)
    fps = 60
    dt = 1000.0 / fps

    def ease_in_out(p):
        p = max(0.0, min(1.0, p))
        return 3 * p * p - 2 * p * p * p

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=[
            '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
            '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'
        ])
        pg = b.new_page(viewport={'width': WP_W, 'height': WP_H})
        pg.add_init_script(VT_INIT)
        pg.goto('https://wen-ware.com/play/', wait_until='load', timeout=60000)
        pg.wait_for_timeout(4000)
        pg.evaluate("() => [...document.querySelectorAll('button, a, div[role=button]')].find(e => /start game/i.test(e.textContent||'')).click()")
        # Wait until 360 scene loaded & timer visible
        pg.wait_for_function("""() => {
          const txt = document.body.innerText;
          return /0:[2345]\\d/.test(txt) && !document.querySelector('.loading-overlay:not(.hidden)');
        }""", timeout=45000)
        pg.wait_for_timeout(1500)

        # Pre-warm expanded world map tiles into Chromium cache so expand has zero white squares
        pg.evaluate("() => document.querySelector('.map-expand-button')?.click()")
        pg.wait_for_timeout(3500)
        mrect_exp = pg.evaluate("() => { const r = document.querySelector('.map-dock').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }")
        pg.evaluate("() => document.querySelector('.map-expand-button')?.click()")
        pg.wait_for_timeout(800)

        # Measure exact UI coordinates for synced cursor animation
        ui = pg.evaluate("""() => {
          const box = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
          return {
            timeline: box('#timeline-canvas'),
            expand: box('.map-expand-button'),
            action: box('.guess-action-overlay'),
          };
        }""")
        tl = ui['timeline'] or [566, WP_H - 86, 788, 62]
        exb = ui['expand'] or [WP_W - 59, WP_H - 253, 28, 28]
        act = ui['action'] or [WP_W - 176, WP_H - 86, 152, 62]

        tl_y = tl[1] + tl[3] * 0.5
        tl_x0 = tl[0] + tl[2] * 0.85
        tl_x1 = tl[0] - 160  # drag smoothly left across timeline to advance year visibly
        ex_x, ex_y = exb[0] + exb[2] * 0.5, exb[1] + exb[3] * 0.5
        pin_x = mrect_exp[0] + mrect_exp[2] * 0.525  # Europe / Mediterranean
        pin_y = mrect_exp[1] + mrect_exp[3] * 0.22
        sub_x, sub_y = act[0] + act[2] * 0.5, act[1] + act[3] * 0.5

        pan_x0, pan_x1, pan_y = WP_W * 0.60, WP_W * 0.32, WP_H * 0.44

        meta = {
            'w': WP_W, 'h': WP_H, 'fps': fps, 'n': WP_N,
            'pan': {'f0': 0, 'f1': 78, 'x0': pan_x0, 'x1': pan_x1, 'y': pan_y},
            'timeline': {'f0': 88, 'f1': 142, 'x0': tl_x0, 'x1': tl_x1, 'y': tl_y},
            'expand': {'f': 156, 'x': ex_x, 'y': ex_y},
            'pin': {'f': 184, 'x': pin_x, 'y': pin_y},
            'submit': {'f': 206, 'x': sub_x, 'y': sub_y},
        }
        with open(os.path.join(WP_DIR, 'meta.json'), 'w') as mf:
            _json.dump(meta, mf, indent=2)
        print('wenware_play meta:', meta, flush=True)

        pg.evaluate('window.__vtEnable()')
        pg.mouse.move(pan_x0, pan_y)
        pg.mouse.down()

        import time as _time
        t0 = _time.time()
        for i in range(WP_N):
            # 1. Smooth 360 scene pan (frames 0..78)
            if 0 <= i <= 78:
                k = ease_in_out(i / 78.0)
                pg.mouse.move(pan_x0 + (pan_x1 - pan_x0) * k, pan_y + math.sin(k * math.pi) * -12)
                if i == 78:
                    pg.mouse.up()
            # 2. Drag timeline to guess year (frames 88..142)
            elif i == 88:
                pg.mouse.move(tl_x0, tl_y)
                pg.mouse.down()
            elif 88 < i <= 142:
                k = ease_in_out((i - 88) / 54.0)
                pg.mouse.move(tl_x0 + (tl_x1 - tl_x0) * k, tl_y)
                if i == 142:
                    pg.mouse.up()
                    yr = pg.evaluate("() => document.getElementById('timeline-year-label')?.textContent?.trim()")
                    print('wenware_play guessed year:', yr, flush=True)
            # 3. Expand world map (frame 156)
            elif i == 156:
                pg.evaluate("() => document.querySelector('.map-expand-button')?.click()")
                pg.wait_for_timeout(450)
                pg.evaluate(f'window.__vtStep({dt})')
            # 4. Drop pin on map (frame 184)
            elif i == 184:
                pg.mouse.click(pin_x, pin_y)
                pg.wait_for_timeout(200)
            # 5. Click Submit (frame 206) — step 3 frames + settle so MapLibre paints full height with zero white bar
            elif i == 206:
                pg.evaluate("() => document.getElementById('submit-guess')?.click()")
                pg.wait_for_timeout(450)
                for _ in range(3):
                    pg.evaluate(f'window.__vtStep({dt})')
                pg.wait_for_timeout(250)

            pg.evaluate(f'window.__vtStep({dt})')
            pg.screenshot(path=os.path.join(WP_DIR, f'f_{i:05d}.jpg'), type='jpeg', quality=90)
            if i % 60 == 0:
                print(f'wenware_play frame {i}/{WP_N} ({(_time.time()-t0)/max(1,i+1)*1000:.0f} ms/f)', flush=True)
        print(f'captured {WP_N} wenware_play frames in {_time.time()-t0:.1f}s', flush=True)
        b.close()

