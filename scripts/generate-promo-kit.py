#!/usr/bin/env python3
"""
Generates PlayDeck's real studio-grade promotional media kit using actual captured in-game screenshots:
1. public/images/og-cover.jpg + Artifact PlayDeck_OG_Launch_Banner.png (1200x630 OpenGraph / X / Product Hunt)
2. Artifact PlayDeck_Xiaohongshu_Poster.png (1080x1440 3:4 Xiaohongshu / Instagram poster)
3. Artifact PlayDeck_Promo_Douyin_9x16.mp4 (1080x1920 30fps vertical short promo video)
4. Artifact PlayDeck_Promo_Launch_16x9.mp4 (1280x720 30fps horizontal launch video)
"""
import base64
import os
import subprocess
import tempfile
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
REAL_DIR = os.path.join(ROOT, 'public', 'images', 'real')
OG_DEST = os.path.join(ROOT, 'public', 'images', 'og-cover.jpg')
ARTIFACT_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/58e0da24-f85d-4334-bdb8-7513405b4fb2'

def img_data_uri(filename: str) -> str:
    p = os.path.join(REAL_DIR, filename)
    with open(p, 'rb') as f:
        b64 = base64.b64encode(f.read()).decode('ascii')
    return f'data:image/jpeg;base64,{b64}'


def render_html_png(browser, html: str, width: int, height: int, out_png: str, scale: int = 1):
    ctx = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=scale)
    page = ctx.new_page()
    page.set_content(html, wait_until='load')
    page.wait_for_timeout(180)
    page.screenshot(path=out_png, type='png')
    ctx.close()


def build_og_banner_html() -> str:
    s1 = img_data_uri('slow-roads.jpg')
    s2 = img_data_uri('townscaper-web.jpg')
    s3 = img_data_uri('bruno-simon.jpg')
    s4 = img_data_uri('open-source-balloon-simulati-4b68ce.jpg')
    s5 = img_data_uri('earth-nullschool.jpg')
    s6 = img_data_uri('polytrack.jpg')
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      width: 1200px; height: 630px; overflow: hidden; position: relative;
      background: radial-gradient(circle at 80% 15%, rgba(200,255,0,0.14), transparent 44%),
                  radial-gradient(circle at 14% 85%, rgba(56,189,248,0.09), transparent 45%),
                  linear-gradient(145deg, #0b0d10 0%, #12161d 58%, #0c0e13 100%);
      font-family: 'Noto Sans CJK SC', 'Liberation Sans', sans-serif; color: #f3f5f8;
      display: flex; align-items: center; padding: 54px 60px; gap: 44px;
    }}
    .left {{ flex: 0 0 515px; display: flex; flex-direction: column; gap: 20px; z-index: 2; }}
    .brand-row {{ display: flex; align-items: center; gap: 14px; }}
    .logo {{
      width: 48px; height: 48px; border-radius: 13px; background: #c8ff00; color: #0b0d0f;
      display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 900;
      box-shadow: 0 10px 28px rgba(200,255,0,0.32);
    }}
    .brand-name {{ font-size: 32px; font-weight: 800; letter-spacing: -0.03em; }}
    .pill {{
      display: inline-flex; align-items: center; gap: 8px; width: fit-content;
      padding: 7px 15px; border-radius: 999px; font-size: 14px; font-weight: 700;
      background: rgba(200,255,0,0.12); border: 1px solid rgba(200,255,0,0.38); color: #c8ff00;
    }}
    h1 {{ font-size: 48px; font-weight: 800; line-height: 1.12; letter-spacing: -0.03em; }}
    h1 span {{ color: #c8ff00; }}
    .sub {{ font-size: 19px; color: #aeb7c5; line-height: 1.5; }}
    .cta-row {{ display: flex; align-items: center; gap: 14px; margin-top: 8px; }}
    .cta {{
      padding: 13px 26px; border-radius: 999px; background: #c8ff00; color: #0b0d0f;
      font-weight: 800; font-size: 17px; box-shadow: 0 12px 30px rgba(200,255,0,0.28);
    }}
    .tag-chip {{
      padding: 10px 16px; border-radius: 999px; background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.14); color: #dbe2ec; font-size: 14px; font-weight: 600;
    }}
    .right {{
      flex: 1; display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px;
      transform: perspective(1100px) rotateY(-8deg) rotateZ(1.2deg);
    }}
    .gcard {{
      border-radius: 16px; overflow: hidden; background: rgba(24,29,38,0.85);
      border: 1px solid rgba(255,255,255,0.16);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 36px rgba(0,0,0,0.5);
    }}
    .gcard img {{ width: 100%; height: 130px; object-fit: cover; display: block; }}
    .gcap {{
      padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;
      font-size: 13px; font-weight: 700; background: rgba(15,18,24,0.92);
    }}
    .gcap span {{ font-size: 11px; color: #c8ff00; font-weight: 600; }}
    </style></head><body>
      <div class="left">
        <div class="brand-row"><div class="logo">▶</div><div class="brand-name">PlayDeck</div></div>
        <div class="pill">● Real Gameplay Previews · Zero Download</div>
        <h1>Swipe &amp; Play <span>3D Web Worlds</span> Instantly.</h1>
        <p class="sub">Tinder-style discovery for the best indie Three.js, WebGL &amp; AI browser games — no 50GB installs, just swipe and play.</p>
        <div class="cta-row">
          <div class="cta">▶ Play Free in Browser ↗</div>
          <div class="tag-chip">Three.js · WebGL · AI</div>
        </div>
      </div>
      <div class="right">
        <div class="gcard"><img src="{s1}"/><div class="gcap">Slow Roads <span>Three.js</span></div></div>
        <div class="gcard"><img src="{s2}"/><div class="gcap">Townscaper <span>WebGL</span></div></div>
        <div class="gcard"><img src="{s3}"/><div class="gcap">Bruno Simon 3D <span>Physics</span></div></div>
        <div class="gcard"><img src="{s4}"/><div class="gcap">Ballooning 3D <span>Open Source</span></div></div>
        <div class="gcard"><img src="{s5}"/><div class="gcap">Earth Wind <span>Live Globe</span></div></div>
        <div class="gcard"><img src="{s6}"/><div class="gcap">PolyTrack <span>Racing</span></div></div>
      </div>
    </body></html>"""


def build_xhs_poster_html() -> str:
    hero = img_data_uri('slow-roads.jpg')
    g1 = img_data_uri('townscaper-web.jpg')
    g2 = img_data_uri('bruno-simon.jpg')
    g3 = img_data_uri('open-source-balloon-simulati-4b68ce.jpg')
    g4 = img_data_uri('earth-nullschool.jpg')
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      width: 1080px; height: 1440px; overflow: hidden; padding: 54px 56px;
      background: radial-gradient(circle at 50% 8%, rgba(200,255,0,0.16), transparent 40%),
                  linear-gradient(175deg, #0c0e12 0%, #131820 55%, #0b0d10 100%);
      font-family: 'Noto Sans CJK SC', 'Liberation Sans', sans-serif; color: #f3f5f8;
      display: flex; flex-direction: column; justify-content: space-between;
    }}
    .top {{ display: flex; justify-content: space-between; align-items: center; }}
    .brand {{ display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 800; }}
    .logo {{
      width: 48px; height: 48px; border-radius: 13px; background: #c8ff00; color: #0b0d0f;
      display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 900;
    }}
    .badge {{
      padding: 10px 20px; border-radius: 999px; font-size: 20px; font-weight: 700;
      background: rgba(200,255,0,0.14); border: 1px solid rgba(200,255,0,0.42); color: #c8ff00;
    }}
    .headline {{ margin-top: 24px; }}
    h1 {{ font-size: 62px; font-weight: 900; line-height: 1.18; letter-spacing: -0.02em; }}
    h1 span {{ color: #c8ff00; }}
    .sub {{ margin-top: 14px; font-size: 26px; color: #aeb7c5; }}
    .deck-card {{
      position: relative; margin-top: 26px; border-radius: 30px; overflow: hidden;
      border: 2px solid rgba(255,255,255,0.18); height: 470px;
      box-shadow: 0 28px 68px rgba(0,0,0,0.62);
    }}
    .deck-card img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
    .pill-tl {{
      position: absolute; top: 22px; left: 22px; padding: 8px 18px; border-radius: 999px;
      background: rgba(13,16,22,0.68); backdrop-filter: blur(16px);
      border: 1px solid rgba(255,255,255,0.22); font-size: 19px; font-weight: 700;
    }}
    .glass-cap {{
      position: absolute; left: 22px; right: 22px; bottom: 22px; padding: 22px 26px;
      border-radius: 22px; background: rgba(15,19,26,0.78); backdrop-filter: blur(22px);
      border: 1px solid rgba(255,255,255,0.18); display: flex; justify-content: space-between; align-items: center;
    }}
    .glass-cap h2 {{ font-size: 32px; font-weight: 800; margin-bottom: 4px; }}
    .glass-cap p {{ font-size: 20px; color: #c9d1dd; }}
    .play-pill {{
      padding: 16px 32px; border-radius: 999px; background: #c8ff00; color: #0b0d0f;
      font-size: 22px; font-weight: 900; white-space: nowrap;
    }}
    .mini-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 24px; }}
    .mcard {{
      border-radius: 18px; overflow: hidden; background: rgba(25,30,39,0.85);
      border: 1px solid rgba(255,255,255,0.14);
    }}
    .mcard img {{ width: 100%; height: 155px; object-fit: cover; display: block; }}
    .mcard div {{ padding: 10px 12px; font-size: 18px; font-weight: 700; text-align: center; }}
    .footer {{
      margin-top: 24px; padding: 22px 28px; border-radius: 22px;
      background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12);
      display: flex; justify-content: space-between; align-items: center; font-size: 22px;
    }}
    .footer strong {{ color: #c8ff00; }}
    </style></head><body>
      <div>
        <div class="top">
          <div class="brand"><div class="logo">▶</div><span>PlayDeck</span></div>
          <div class="badge">零下载 · 全实机画面</div>
        </div>
        <div class="headline">
          <h1>不用下 50G 客户端！<br/>浏览器里藏着这些 <span>3D 宝藏网页</span></h1>
          <p class="sub">像刷 Tinder 一样左划换一个 · 点中间绿钮直接全屏开玩</p>
        </div>
        <div class="deck-card">
          <img src="{hero}" />
          <div class="pill-tl">Three.js · 实时程序化世界</div>
          <div class="glass-cap">
            <div><h2>Slow Roads 无限公路漫游</h2><p>雪山森林日落公路 · 浏览器 60 帧秒开解压</p></div>
            <div class="play-pill">▶ 直接去玩 ↗</div>
          </div>
        </div>
        <div class="mini-grid">
          <div class="mcard"><img src="{g1}"/><div>海上造镇</div></div>
          <div class="mcard"><img src="{g2}"/><div>3D 越野沙盘</div></div>
          <div class="mcard"><img src="{g3}"/><div>热气球航拍</div></div>
          <div class="mcard"><img src="{g4}"/><div>全球实时风场</div></div>
        </div>
      </div>
      <div class="footer">
        <span>收录 20+ 独立 Three.js / WebGL / AI 网页 · 每日自动更新</span>
        <strong>PlayDeck ↗</strong>
      </div>
    </body></html>"""


def build_video_slide_html(w: int, h: int, kind: str, **kw) -> str:
    is_vert = h > w
    if kind == 'intro':
        f1 = 78 if is_vert else 60
        f2 = 34 if is_vert else 26
        return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        * {{ box-sizing: border-box; margin: 0; padding: 0; }}
        body {{
          width: {w}px; height: {h}px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; text-align: center; padding: 70px;
          background: radial-gradient(circle at 50% 35%, rgba(200,255,0,0.2), transparent 52%), #0b0d10;
          font-family: 'Noto Sans CJK SC', 'Liberation Sans', sans-serif; color: #f3f5f8; gap: 30px;
        }}
        .pill {{ padding: 12px 26px; border-radius: 999px; background: rgba(200,255,0,0.14); border: 1.5px solid rgba(200,255,0,0.5); color: #c8ff00; font-size: {f2}px; font-weight: 800; }}
        h1 {{ font-size: {f1}px; font-weight: 900; line-height: 1.2; letter-spacing: -0.02em; }}
        h1 span {{ color: #c8ff00; }}
        p {{ font-size: {f2}px; color: #aeb7c5; max-width: 900px; }}
        </style></head><body>
          <div class="pill">ZERO DOWNLOAD · 浏览器直接玩</div>
          <h1>还在下 50G 客户端？<br/><span>这些 3D 神作</span>点开网页就能玩</h1>
          <p>Swipe &amp; Play Real Three.js / WebGL / AI Browser Worlds</p>
        </body></html>"""

    if kind == 'outro':
        f1 = 74 if is_vert else 58
        f2 = 32 if is_vert else 24
        return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        * {{ box-sizing: border-box; margin: 0; padding: 0; }}
        body {{
          width: {w}px; height: {h}px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; text-align: center; padding: 70px;
          background: radial-gradient(circle at 50% 45%, rgba(200,255,0,0.22), transparent 54%), #0b0d10;
          font-family: 'Noto Sans CJK SC', 'Liberation Sans', sans-serif; color: #f3f5f8; gap: 28px;
        }}
        .logo {{ width: 112px; height: 112px; border-radius: 30px; background: #c8ff00; color: #0b0d0f; font-size: 56px; font-weight: 900; display: flex; align-items: center; justify-content: center; box-shadow: 0 20px 54px rgba(200,255,0,0.38); }}
        h1 {{ font-size: {f1}px; font-weight: 900; letter-spacing: -0.03em; }}
        p {{ font-size: {f2}px; color: #cbd5e1; }}
        .cta {{ margin-top: 12px; padding: 20px 48px; border-radius: 999px; background: #c8ff00; color: #0b0d0f; font-size: {f2 + 2}px; font-weight: 900; }}
        </style></head><body>
          <div class="logo">▶</div>
          <h1>PlayDeck</h1>
          <p>一划发现 · 实机预览 · 零下载 3D 网页导航站</p>
          <div class="cta">左划换一个 · 点一下直接开玩 ↗</div>
        </body></html>"""

    # Gameplay showcase slide
    img_uri = img_data_uri(kw['file'])
    idx = kw['idx']
    total = kw['total']
    title_zh = kw['title_zh']
    title_en = kw['title_en']
    tech = kw['tech']
    card_h = '1060px' if is_vert else '470px'
    pad = '76px 52px' if is_vert else '38px 56px'
    hsize = '52px' if is_vert else '36px'
    subsize = '28px' if is_vert else '20px'
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      width: {w}px; height: {h}px; padding: {pad};
      background: radial-gradient(circle at 50% 10%, rgba(200,255,0,0.12), transparent 45%), #0c0e12;
      font-family: 'Noto Sans CJK SC', 'Liberation Sans', sans-serif; color: #f3f5f8;
      display: flex; flex-direction: column; justify-content: space-between;
    }}
    .bar {{ display: flex; justify-content: space-between; align-items: center; }}
    .brand {{ display: flex; align-items: center; gap: 12px; font-size: 30px; font-weight: 800; }}
    .dot {{ width: 40px; height: 40px; border-radius: 11px; background: #c8ff00; color: #0b0d0f; display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 900; }}
    .step {{ padding: 8px 18px; border-radius: 999px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); font-size: 22px; font-weight: 700; color: #c8ff00; }}
    .card {{
      position: relative; width: 100%; height: {card_h}; border-radius: 30px; overflow: hidden;
      border: 2px solid rgba(255,255,255,0.18); box-shadow: 0 30px 72px rgba(0,0,0,0.65);
    }}
    .card img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
    .tag {{ position: absolute; top: 24px; left: 24px; padding: 10px 20px; border-radius: 999px; background: rgba(13,16,22,0.72); border: 1px solid rgba(255,255,255,0.22); font-size: 22px; font-weight: 700; }}
    .glass {{
      position: absolute; left: 24px; right: 24px; bottom: 24px; padding: 26px 30px; border-radius: 24px;
      background: rgba(14,18,24,0.82); border: 1px solid rgba(255,255,255,0.18);
      display: flex; justify-content: space-between; align-items: center; gap: 20px;
    }}
    .glass h2 {{ font-size: {hsize}; font-weight: 900; margin-bottom: 6px; }}
    .glass p {{ font-size: {subsize}; color: #cbd5e1; }}
    .play {{ padding: 16px 32px; border-radius: 999px; background: #c8ff00; color: #0b0d0f; font-size: 24px; font-weight: 900; white-space: nowrap; }}
    .prog {{ display: flex; gap: 10px; }}
    .seg {{ flex: 1; height: 8px; border-radius: 99px; background: rgba(255,255,255,0.14); }}
    .seg.on {{ background: #c8ff00; }}
    </style></head><body>
      <div class="bar">
        <div class="brand"><div class="dot">▶</div><span>PlayDeck</span></div>
        <div class="step">{idx} / {total} · 实机画面</div>
      </div>
      <div class="card">
        <img src="{img_uri}" />
        <div class="tag">{tech}</div>
        <div class="glass">
          <div><h2>{title_zh}</h2><p>{title_en}</p></div>
          <div class="play">▶ 直接玩 ↗</div>
        </div>
      </div>
      <div class="prog">
        {''.join(f'<div class="seg {"on" if i < idx else ""}"></div>' for i in range(total))}
      </div>
    </body></html>"""


def encode_montage_video(slide_pngs, durations, width, height, out_mp4):
    """Build smooth Ken Burns zoomed H.264 MP4 from slide PNGs using ffmpeg."""
    with tempfile.TemporaryDirectory() as tmp:
        seg_paths = []
        for i, (png, dur) in enumerate(zip(slide_pngs, durations)):
            seg = os.path.join(tmp, f'seg_{i:02d}.mp4')
            frames = int(dur * 30)
            # Gentle zoom-in 1.0 -> 1.06 for cinematic motion + subtle fade-in/out
            vf = (
                f"scale={width}:{height}:force_original_aspect_ratio=increase,"
                f"crop={width}:{height},"
                f"zoompan=z='min(zoom+0.0011,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps=30,"
                f"fade=t=in:st=0:d=0.18,fade=t=out:st={max(0.2, dur - 0.18):.2f}:d=0.18"
            )
            subprocess.run(
                [
                    'ffmpeg', '-y', '-loglevel', 'error',
                    '-loop', '1', '-i', png,
                    '-vf', vf, '-t', str(dur),
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', '-preset', 'fast',
                    seg
                ],
                check=True
            )
            seg_paths.append(seg)

        concat_txt = os.path.join(tmp, 'list.txt')
        with open(concat_txt, 'w') as f:
            for s in seg_paths:
                f.write(f"file '{s}'\n")

        subprocess.run(
            [
                'ffmpeg', '-y', '-loglevel', 'error',
                '-f', 'concat', '-safe', '0', '-i', concat_txt,
                '-c', 'copy', '-movflags', '+faststart',
                out_mp4
            ],
            check=True
        )


def main():
    slides_meta = [
        {'file': 'slow-roads.jpg', 'title_zh': 'Slow Roads 无限公路', 'title_en': 'Procedural sunset & winter driving in Three.js', 'tech': 'Three.js · 60fps'},
        {'file': 'townscaper-web.jpg', 'title_zh': 'Townscaper 海滨造镇', 'title_en': 'Click water to grow cozy European coastal towns', 'tech': 'WebGL · 治愈解压'},
        {'file': 'bruno-simon.jpg', 'title_zh': 'Bruno Simon 3D 沙盘', 'title_en': 'Drive a physics toy jeep across a 3D miniature world', 'tech': 'Three.js · Physics'},
        {'file': 'polytrack.jpg', 'title_zh': 'PolyTrack 极速低模飞车', 'title_en': 'TrackMania-style 360° loops & ghost leaderboard', 'tech': 'Three.js · 竞速'},
        {'file': 'open-source-balloon-simulati-4b68ce.jpg', 'title_zh': 'Ballooning 热气球航拍', 'title_en': 'Open-source procedural terrain hot-air ballooning', 'tech': 'Three.js · 开源'},
        {'file': 'earth-nullschool.jpg', 'title_zh': 'Earth 全球实时风场', 'title_en': 'Live supercomputer global wind & cyclone 3D globe', 'tech': 'WebGL · 数据可视化'},
    ]

    og_artifact = os.path.join(ARTIFACT_DIR, 'PlayDeck_OG_Launch_Banner.png')
    xhs_artifact = os.path.join(ARTIFACT_DIR, 'PlayDeck_Xiaohongshu_Poster.png')
    mp4_vert = os.path.join(ARTIFACT_DIR, 'PlayDeck_Promo_Douyin_9x16.mp4')
    mp4_land = os.path.join(ARTIFACT_DIR, 'PlayDeck_Promo_Launch_16x9.mp4')

    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

        # 1. OG / Launch Hero Banner (1200x630)
        render_html_png(browser, build_og_banner_html(), 1200, 630, og_artifact, scale=1)
        Image.open(og_artifact).convert('RGB').save(OG_DEST, 'JPEG', quality=88, optimize=True, progressive=True)
        print('Saved OG banner:', og_artifact, 'and', OG_DEST, flush=True)

        # 2. Xiaohongshu 3:4 Vertical Poster (1080x1440)
        render_html_png(browser, build_xhs_poster_html(), 1080, 1440, xhs_artifact, scale=1)
        print('Saved Xiaohongshu poster:', xhs_artifact, flush=True)

        # 3. Render 9:16 Vertical Promo Video slides + encode MP4
        v_pngs, v_durs = [], []
        p_intro = os.path.join(tmp, 'v_intro.png')
        render_html_png(browser, build_video_slide_html(1080, 1920, 'intro'), 1080, 1920, p_intro)
        v_pngs.append(p_intro); v_durs.append(2.2)

        for i, m in enumerate(slides_meta, 1):
            sp = os.path.join(tmp, f'v_s{i}.png')
            render_html_png(browser, build_video_slide_html(1080, 1920, 'slide', idx=i, total=len(slides_meta), **m), 1080, 1920, sp)
            v_pngs.append(sp); v_durs.append(1.8)

        p_outro = os.path.join(tmp, 'v_outro.png')
        render_html_png(browser, build_video_slide_html(1080, 1920, 'outro'), 1080, 1920, p_outro)
        v_pngs.append(p_outro); v_durs.append(2.4)

        # 4. Render 16:9 Landscape Promo Video slides + encode MP4
        l_pngs, l_durs = [], []
        lp_intro = os.path.join(tmp, 'l_intro.png')
        render_html_png(browser, build_video_slide_html(1280, 720, 'intro'), 1280, 720, lp_intro)
        l_pngs.append(lp_intro); l_durs.append(2.2)

        for i, m in enumerate(slides_meta, 1):
            sp = os.path.join(tmp, f'l_s{i}.png')
            render_html_png(browser, build_video_slide_html(1280, 720, 'slide', idx=i, total=len(slides_meta), **m), 1280, 720, sp)
            l_pngs.append(sp); l_durs.append(1.8)

        lp_outro = os.path.join(tmp, 'l_outro.png')
        render_html_png(browser, build_video_slide_html(1280, 720, 'outro'), 1280, 720, lp_outro)
        l_pngs.append(lp_outro); l_durs.append(2.4)

        browser.close()

        print('Encoding 9:16 vertical MP4...', flush=True)
        encode_montage_video(v_pngs, v_durs, 1080, 1920, mp4_vert)
        print('Saved vertical MP4:', mp4_vert, os.path.getsize(mp4_vert) // 1024, 'KB', flush=True)

        print('Encoding 16:9 landscape MP4...', flush=True)
        encode_montage_video(l_pngs, l_durs, 1280, 720, mp4_land)
        print('Saved landscape MP4:', mp4_land, os.path.getsize(mp4_land) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
