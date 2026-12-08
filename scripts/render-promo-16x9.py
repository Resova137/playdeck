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
DUR = 26.3
W, H = 1920, 1080
COMPOSE = 'file://' + os.path.join(ROOT, 'scripts', 'reel', 'compose_16x9.html')


def clips_meta():
    meta = {}
    if os.path.isdir(CLIP_DIR):
        for name in sorted(os.listdir(CLIP_DIR)):
            d = os.path.join(CLIP_DIR, name)
            n = len([f for f in os.listdir(d) if f.endswith('.jpg')])
            if n > 10:
                meta[name] = {'dir': 'file://' + d, 'n': n}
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
    filt = ''.join(f'[{i}:v]scale={tw}:{th},drawtext=text=\'{times[i]:.2f}\':fontcolor=yellow:fontsize=24:x=8:y=8[v{i}];'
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


# Timeline mirrors T in compose_16x9.html
SFX = [
    (0.02, 'impact', 0.6),                      # cold open on the plane
    (1.0, 'impact', 0.75),                      # "无需下载"
    (1.38, 'tick', 0.35),
    (3.3, 'whoosh', 0.5),                       # new tab
    *[(3.42 + k * 0.06, 'tick', 0.12) for k in range(5)],   # typing the URL
    (3.95, 'chime', 0.5),                       # WenWare loaded
    (4.15, 'impact', 0.55),                     # "这居然只是个网页？"
    (5.7, 'whoosh', 0.6),                       # browser -> phone
    (6.55, 'chime', 0.45),
    (7.37, 'whoosh', 0.5),                      # like card 0
    (7.75, 'tap', 0.6),                         # "Be born"
    *[(x, 'tick', 0.2) for x in (7.95, 8.1, 8.25, 8.42, 8.6)],   # birthplace roulette
    (8.78, 'chime', 0.5),
    (9.07, 'whoosh', 0.5),                      # like card 1
    (9.5, 'riser', 0.7),                        # into the game
    (9.68, 'tap', 0.6),                         # 直接去玩
    (10.55, 'impact', 0.95),                    # full-screen game = drop
    (11.75, 'tick', 0.4),                       # cockpit view
    (13.6, 'whoosh', 0.55),                     # back to the phone
    (14.67, 'whoosh', 0.5),                     # like card 2
    (15.22, 'whoosh', 0.5),                     # skip card 3
    (15.55, 'whoosh', 0.6),                     # helix
    (19.3, 'whoosh', 0.55),                     # trending
    (21.15, 'tap', 0.5),                        # tab tap
    (22.5, 'whoosh', 0.5),
    (22.8, 'chime', 0.55),                      # logo
    (24.1, 'tick', 0.35),                       # CTA
]


def encode():
    wav = '/tmp/vt/promo16.wav'
    # 120 BPM grid: drop on beat 21 (10.5s, full-screen game), outro calm from beat 45 (22.5s), lead hook over the flight
    load_audio_module().build_soundtrack_wav(wav, total_sec=DUR, sfx_events=SFX, drop_beat=21, outro_beat=45, lead_beat=22)
    out = os.path.join(ART, os.environ.get('OUT_NAME', 'PlayDeck_Promo_16x9.mp4'))
    vf = 'format=yuv420p' if SUB == 1 else f"tmix=frames={SUB},select='not(mod(n+1\\,{SUB}))',setpts=N/({FPS}*TB),format=yuv420p"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS * SUB), '-i', f'{FRAMES_DIR}/f_%05d.jpg',
                    '-i', wav, '-map', '0:v', '-map', '1:a', '-vf', vf,
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-profile:v', 'high',
                    '-r', str(FPS), '-af', 'highpass=f=30,loudnorm=I=-14:TP=-2:LRA=7,alimiter=limit=0.8:level=false,volume=-0.5dB',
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
        test([float(x) for x in sys.argv[2:]] or [0.2, 1.6, 3.5, 4.6, 6.0, 6.9, 7.4, 8.3, 9.68, 10.1, 11.2, 12.5, 13.95, 15.2, 17.5, 21.3, 23.0, 25.5])
    elif mode == 'encode':
        encode()
    else:
        full(int(sys.argv[2]) if len(sys.argv) > 2 else 2)
