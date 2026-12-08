#!/usr/bin/env python3
"""
Virtual-time capture for real websites (timecut-style).

Hijacks requestAnimationFrame / performance.now / Date.now inside the page so that
every captured frame advances the page clock by exactly 1/FPS seconds, no matter how
slow the (software) WebGL renderer is. Result: buttery-smooth, judder-free 60fps clips
of real heavy WebGL sites, even on a 2-core VM without GPU.

Usage (as a library):
    capture_clip(url, out_dir, frames=180, fps=60, size=(720,1280), pointer=fn)
"""
import os
import time
from playwright.sync_api import sync_playwright

VT_INIT = r"""
(() => {
  const realRAF = window.requestAnimationFrame.bind(window);
  const realPerfNow = performance.now.bind(performance);
  const RealDate = Date;
  const realDateNow = Date.now;
  let vtOn = false, vtNow = 0, vtDateBase = 0, queue = [], nextId = 1;
  window.__vtEnable = () => {
    vtNow = realPerfNow();
    vtDateBase = realDateNow() - vtNow;
    vtOn = true;
  };
  performance.now = () => vtOn ? vtNow : realPerfNow();
  Date.now = () => vtOn ? Math.floor(vtDateBase + vtNow) : realDateNow();
  window.requestAnimationFrame = (cb) => {
    if (!vtOn) return realRAF(cb);
    const id = nextId++;
    queue.push({ id, cb });
    return id;
  };
  const realCancel = window.cancelAnimationFrame.bind(window);
  window.cancelAnimationFrame = (id) => {
    queue = queue.filter(q => q.id !== id);
    try { realCancel(id); } catch (e) {}
  };
  window.__vtStep = (ms) => {
    vtNow += ms;
    const q = queue; queue = [];
    for (const item of q) { try { item.cb(vtNow); } catch (e) { console.error(e); } }
    return q.length;
  };
})();
"""


def capture_clip(url, out_dir, frames=180, fps=60, size=(720, 1280), warmup_ms=3000,
                 setup=None, pointer=None, pre_frames=0, quality=88, dpr=1):
    """Capture `frames` deterministic frames into out_dir/f_00000.jpg ..."""
    os.makedirs(out_dir, exist_ok=True)
    dt = 1000.0 / fps
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=[
            '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
            '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'
        ])
        ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=dpr)
        page = ctx.new_page()
        page.add_init_script(VT_INIT)
        page.goto(url, wait_until='load', timeout=60000)
        page.wait_for_timeout(warmup_ms)
        if setup:
            setup(page)
        page.evaluate('window.__vtEnable()')
        # Run hidden pre-roll frames (no capture) so simulations are already alive at frame 0
        for i in range(pre_frames):
            if pointer:
                pointer(page, -pre_frames + i, fps)
            page.evaluate(f'window.__vtStep({dt})')
        t0 = time.time()
        for i in range(frames):
            if pointer:
                pointer(page, i, fps)
            page.evaluate(f'window.__vtStep({dt})')
            page.screenshot(path=os.path.join(out_dir, f'f_{i:05d}.jpg'), type='jpeg', quality=quality)
        el = time.time() - t0
        browser.close()
    print(f'captured {frames} frames of {url} in {el:.1f}s ({el / max(1, frames) * 1000:.0f} ms/frame)', flush=True)
