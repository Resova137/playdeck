# PlayDeck

A next-gen discovery hub for playable **Three.js, WebGL, WebGPU, and AI-built 3D web worlds** — zero downloads, instant launch, auto-detected bilingual EN/ZH UI, weekly/monthly/yearly trending radar, custom multi-tag filtering, and a **$0 free multi-source automated crawler + dead-link patrol**.

**Live site:** [https://playdeck-neon.vercel.app](https://playdeck-neon.vercel.app)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FResova137%2Fplaydeck)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Resova137/playdeck)

## Highlights

- **Refined Graphite + Acid-Lime UI (`#C8FF00`)**: Left slim icon rail, spacious uncluttered masonry cards, zero shouting ALL-CAPS.
- **Auto Bilingual (`EN / 中文`)**: Automatically matches the visitor's browser language (defaults to English for non-Chinese browsers) with an instant `EN / 中` toggle.
- **Trending Radar**: Weibo-style homepage hot panel switching across `This week`, `This month`, and `This year`.
- **Multi-Tag Custom Filtering & Personalization**: Combine multiple tags (`Match all` / `Match any`), rendering engine (`Three.js`, `WebGL2`, `WebGPU`, `WASM`, `AI Engine`), launch mode (`In-app preview` vs `Direct fullscreen`), and discovery source — plus live personalized ranking powered by likes, saves, and play clicks.
- **Video-Ready Reels Mode**: Supports short MP4/WebM gameplay preview clips (`preview_video_url`) with automatic fallback to cover artwork + interactive 3D ambient canvas.
- **$0 Free Multi-Source Auto-Crawler & Link-Rot Patrol** (`server/crawler.js`):
  - **Hacker News** — Algolia free public API (`Show HN` Three.js/WebGL/WebGPU launches)
  - **GitHub** — Free Search API filtering playable live `homepage` 3D web games (excludes SDKs/engines)
  - **Reddit** — Public feeds (`r/threejs`, `r/WebGames`, `r/InternetIsBeautiful`)
  - **itch.io** — Public Web / Three.js RSS feeds
  - Automatically inspects `X-Frame-Options` and `CSP frame-ancestors` to assign `direct` vs `hybrid` launch mode, and archives dead links after 3 consecutive failed health checks.

## Zero-Local-Docker Cloud Deployment

1. **Free Serverless Cloud Hosting — Vercel Hobby ($0/mo, no sleep screen)**: Configured via `vercel.json` + `api/index.js` (Node.js `22.x`, Express + `node:sqlite`, cold-start copy of bundled `data/playdeck.db` to writable `/tmp`). Production instance runs at `https://playdeck-neon.vercel.app`.
2. **Legacy / Alternative Cloud Hosting (Render / Railway / Zeabur)**: `render.yaml` + `.node-version` and `railway.json` remain intact for one-click container hosting with `/api/health` — no local Docker needed.
3. **Free 6-Hour Auto-Crawl via GitHub Actions**: `.github/workflows/auto-crawl.yml` runs automatically every 6 hours on GitHub's cloud runners for `$0`, syncing fresh playable 3D sites and pruning dead links.
4. **Optional Cloud VPS Docker**: `Dockerfile` and `docker-compose.yml` are included for self-hosting on any Linux VPS.

## Local Development & Scripts

```bash
npm install
npm test               # Run end-to-end API & recommender test suite
npm run crawl          # Run free multi-source hot-site crawl once
npm run health-patrol  # Check catalog for dead links
npm start              # Start server on :3456 with 6h background auto-crawler
```
