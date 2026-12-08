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
