#!/usr/bin/env python3
"""Render the PlayDeck 16:9 promo (v7) deterministically, 60fps, from scripts/reel/compose_16x9.html.

Usage:
  python3 scripts/render-promo-16x9.py test 0.5 1.6 3.9 ...   # stills + contact sheet
  python3 scripts/render-promo-16x9.py full [workers]         # all frames -> mp4
  python3 scripts/render-promo-16x9.py encode                 # re-encode existing frames
"""
import importlib.util
import json
import os
import subprocess
import sys
import time
from multiprocessing import Process

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.environ.get('ARTIFACT_DIR', '/home/antigravity/.gemini/jetski/brain/v1/default/'
                     'jetski_remote_agents_3p_devbox/58e0da24-f85d-4334-bdb8-7513405b4fb2')
CLIP_DIR = os.environ.get('CLIP_DIR', '/tmp/vt/clips')
FRAMES_DIR = os.environ.get('FRAMES_DIR', '/tmp/vt/frames16')
FPS = 60
SUB = int(os.environ.get('SUB', '2'))  # temporal sub-frames per output frame (motion blur)
DUR = 30.8
W, H = 1920, 1080
COMPOSE = 'file://' + os.path.join(ROOT, 'scripts', 'reel', os.environ.get('COMPOSE_FILE', 'compose_16x9.html'))


def clips_meta():
    meta = {}
    if os.path.isdir(CLIP_DIR):
        for name in sorted(os.listdir(CLIP_DIR)):
            d = os.path.join(CLIP_DIR, name)
            if not os.path.isdir(d):
                continue
            n = len([f for f in os.listdir(d) if f.endswith('.jpg')])
            if n > 10:
                entry = {'dir': 'file://' + d, 'n': n}
                mp = os.path.join(d, 'meta.json')
                if os.path.isfile(mp):
                    with open(mp) as mf:
                        entry['meta'] = json.load(mf)
                meta[name] = entry
    return meta


def open_page(pw):
    browser = pw.chromium.launch(args=['--allow-file-access-from-files', '--disable-web-security'])
    page = browser.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    init = f"window.CLIPS = {json.dumps(clips_meta())}; window.REAL_DIR = 'file://{ROOT}/public/images/real';"
    page.add_init_script(init)
    page.goto(COMPOSE)
    page.evaluate('() => window.__ready')
    return browser, page, errors


def render_range(start, end, out_dir):
    with sync_playwright() as pw:
        browser, page, errors = open_page(pw)
        clock = time.time()
        for i in range(start, end):
            page.evaluate('t => window.renderFrame(t)', i / (FPS * SUB))
            page.screenshot(path=f'{out_dir}/f_{i:05d}.jpg', type='jpeg', quality=93)
            if (i - start) % 60 == 0:
                print(f'[{start}-{end}] frame {i} {(time.time() - clock) / max(1, i - start + 1):.2f}s/f', flush=True)
        if errors:
            print('ERRORS:', errors[:10], flush=True)
        browser.close()


def test(times):
    out = os.path.join(ART, 'scratch', 'p16test')
    os.makedirs(out, exist_ok=True)
    with sync_playwright() as pw:
        browser, page, errors = open_page(pw)
        paths = []
        for k, t in enumerate(times):
            page.evaluate('t => window.renderFrame(t)', t)
            p = f'{out}/t_{k:02d}.jpg'
            page.screenshot(path=p, type='jpeg', quality=85)
            paths.append(p)
        print('ERRORS:', errors[:20])
        browser.close()
    cols = min(len(paths), 4)
    rows = (len(paths) + cols - 1) // cols
    tw, th = 480, 270
    args = ['ffmpeg', '-y', '-loglevel', 'error']
    for p in paths:
        args += ['-i', p]
    filt = ''.join(f'[{i}:v]scale={tw}:{th},drawtext=text=\'{times[i]:.2f}s\':fontcolor=yellow:fontsize=24:x=8:y=8:box=1:boxcolor=black@0.55[v{i}];'
                   for i in range(len(paths)))
    pad = cols * rows - len(paths)
    for j in range(pad):
        filt += f'color=black:s={tw}x{th}:d=1[p{j}];'
    inputs = ''.join(f'[v{i}]' for i in range(len(paths))) + ''.join(f'[p{j}]' for j in range(pad))
    layout = '|'.join(f'{(i % cols) * tw}_{(i // cols) * th}' for i in range(cols * rows))
    filt += f'{inputs}xstack=inputs={cols * rows}:layout={layout}'
    sheet = os.path.join(ART, 'scratch', 'p16_sheet.jpg')
    subprocess.run(args + ['-filter_complex', filt, '-frames:v', '1', sheet], check=True)
    print(sheet)


def load_audio_module():
    spec = importlib.util.spec_from_file_location('rvr', os.path.join(ROOT, 'scripts', 'render-viral-reel.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# Timeline mirrors T in compose_16x9.html (v8)
SFX = [
    (0.02, 'impact', 0.6),                       # cold open on 32KB Fighter
    (1.00, 'impact', 0.75),                      # "无需下载"
    (1.38, 'tick', 0.35),
    (4.20, 'whoosh', 0.6),                       # browser -> phone (plane into Card 0)
    (5.20, 'chime', 0.45),                       # landed in PlayDeck
    (6.17, 'whoosh', 0.5),                       # swipe Card 0 (Plane) right
    (6.80, 'tap', 0.6),                          # tap "Be born" on 1 in 8 Billion
    *[(x, 'tick', 0.2) for x in (7.00, 7.15, 7.30, 7.45, 7.62)],  # country roulette
    (7.82, 'chime', 0.55),                       # birth certificate lands
    (8.87, 'whoosh', 0.5),                       # swipe Card 1 right -> WenWare
    (9.35, 'riser', 0.7),                        # rising into full-screen WenWare
    (9.50, 'tap', 0.6),                          # tap "直接去玩"
    (10.50, 'impact', 0.9),                      # full-screen WenWare = musical drop (beat 21)
    *[(11.45 + k * 0.14, 'tick', 0.16) for k in range(6)],        # dragging When? timeline
    (12.55, 'whoosh', 0.5),                      # expand world map
    (13.02, 'tap', 0.6),                         # drop location pin on map
    (13.38, 'tap', 0.65),                        # tap Submit
    (14.55, 'chime', 0.6),                       # score & answer reveal chime
    (16.25, 'chime', 0.45),                      # historical event card unfurled
    (17.90, 'whoosh', 0.55),                     # collapse back to phone
    (19.27, 'whoosh', 0.5),                      # swipe Card 2 (WenWare) right
    (19.92, 'whoosh', 0.5),                      # swipe Card 3 (BigTech) left
    (20.30, 'whoosh', 0.6),                      # 3D helix
    (23.75, 'whoosh', 0.55),                     # trending panel
    (25.60, 'tap', 0.5),                         # tap "月" tab
    (27.00, 'whoosh', 0.5),                      # outro ring (beat 54)
    (27.30, 'chime', 0.55),                      # PlayDeck logo
    (28.60, 'tick', 0.35),                       # CTA pill
]


def encode():
    wav = '/tmp/vt/promo16.wav'
    # 120 BPM grid: drop on beat 21 (10.5s, full-screen WenWare), outro calm from beat 54 (27.0s)
    load_audio_module().build_soundtrack_wav(wav, total_sec=DUR, sfx_events=SFX, drop_beat=21, outro_beat=54, lead_beat=22)
    out = os.path.join(ART, os.environ.get('OUT_NAME', 'PlayDeck_Promo_16x9.mp4'))
    vf = 'format=yuv420p' if SUB == 1 else f"tmix=frames={SUB},select='not(mod(n+1\\,{SUB}))',setpts=N/({FPS}*TB),format=yuv420p"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS * SUB), '-i', f'{FRAMES_DIR}/f_%05d.jpg',
                    '-i', wav, '-map', '0:v', '-map', '1:a', '-vf', vf,
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-profile:v', 'high',
                    '-r', str(FPS), '-af', 'highpass=f=30,loudnorm=I=-14:TP=-2:LRA=7,alimiter=limit=0.8:level=false,volume=-1.3dB',
                    '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '192k',
                    '-shortest', '-movflags', '+faststart', out], check=True)
    print(out)


def full(workers):
    os.makedirs(FRAMES_DIR, exist_ok=True)
    total = int(DUR * FPS * SUB)
    todo = [i for i in range(total) if not os.path.exists(f'{FRAMES_DIR}/f_{i:05d}.jpg')]
    if todo:
        lo = todo[0]
        chunk = (total - lo + workers - 1) // workers
        procs = [Process(target=render_range, args=(lo + k * chunk, min(total, lo + (k + 1) * chunk), FRAMES_DIR))
                 for k in range(workers)]
        for p in procs:
            p.start()
        for p in procs:
            p.join()
    encode()


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'test'
    if mode == 'test':
        test([float(x) for x in sys.argv[2:]] or [
            0.6, 2.2, 4.55, 4.95,
            5.15, 5.45, 6.15, 6.82,
            7.40, 8.15, 9.25, 9.75,
            10.75, 11.85, 12.75, 13.10,
            13.45, 15.80, 17.60, 18.45,
            20.5, 24.75, 27.2, 29.0,
        ])
    elif mode == 'encode':
        encode()
    else:
        full(int(sys.argv[2]) if len(sys.argv) > 2 else 2)
