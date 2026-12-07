import { esc, formatNum } from '../api.js?v=4';
import { t, siteTitle, siteSubtitle, getLang } from '../i18n.js?v=4';

/**
 * Tinder-style anti-overload instant discovery deck:
 * - Drag left to pass / next, drag right to like & save
 * - One big primary Play button + StumbleUpon-style Surprise Roll button
 * - Supports looping preview videos or real live in-game screenshots
 */
export class DiscoveryDeckController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.deck = [];
    this.index = 0;
    this.dragging = false;
    this.startX = 0;
    this.startY = 0;
    this.dx = 0;
    this.dy = 0;
    this.animating = false;

    this.mountEl = document.getElementById('tinderDeckMount');
    this.bindKeyboard();
  }

  setSites(sites) {
    const prevId = this.deck[this.index]?.id;
    this.deck = [...(sites || [])].sort(
      (a, b) => (b.personal_score || b.hot_score || 0) - (a.personal_score || a.hot_score || 0)
    );
    if (prevId) {
      const keepIdx = this.deck.findIndex((s) => s.id === prevId);
      this.index = keepIdx >= 0 ? keepIdx : 0;
    } else {
      this.index = 0;
    }
    this.render();
  }

  currentSite() {
    if (!this.deck.length) return null;
    return this.deck[this.index % this.deck.length];
  }

  nextSite() {
    if (this.deck.length < 2) return null;
    return this.deck[(this.index + 1) % this.deck.length];
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.view !== 'explore') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (document.getElementById('detailModal')?.classList.contains('is-open')) return;
      if (document.getElementById('sandboxModal')?.classList.contains('is-open')) return;
      if (document.getElementById('trendingDrawer')?.classList.contains('is-open')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.swipeOut('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.swipeOut('right');
      }
    });
  }

  render() {
    if (!this.mountEl) return;
    const cur = this.currentSite();
    const next = this.nextSite();
    const zh = getLang() === 'zh';

    if (!cur) {
      this.mountEl.innerHTML = '';
      return;
    }

    const isHybrid = cur.open_mode === 'hybrid';
    const mediaHtml = cur.preview_video_url
      ? `<video class="deck-media-el" src="${esc(cur.preview_video_url)}" poster="${esc(cur.cover_image)}" autoplay muted loop playsinline></video>`
      : `<img class="deck-media-el" src="${esc(cur.cover_image)}" alt="${esc(siteTitle(cur))}" draggable="false" onerror="this.src='/images/real/slow-roads.jpg'" />`;

    const nextBg = next
      ? `<div class="deck-card-behind" aria-hidden="true">
           <img src="${esc(next.cover_image)}" alt="" draggable="false" />
         </div>`
      : '';

    this.mountEl.innerHTML = `
      <div class="deck-stage">
        <div class="deck-header-row">
          <div class="deck-lead">
            <span class="deck-kicker">${zh ? '一划发现 · 实机画面预览' : 'Swipe to discover · Live gameplay preview'}</span>
            <span class="deck-counter">${(this.index % this.deck.length) + 1} / ${this.deck.length}</span>
          </div>
          <button type="button" class="btn-chrome btn-sm deck-roll-btn" id="deckSurpriseBtn">
            <span aria-hidden="true">🎲</span>
            <span>${zh ? '手气不错 · 随机推一个' : 'Surprise me'}</span>
          </button>
        </div>

        <div class="deck-stack" id="deckStack">
          ${nextBg}
          <article class="deck-card" id="activeDeckCard" data-site-id="${esc(cur.id)}">
            <div class="deck-stamp is-pass" id="stampPass">${zh ? '换一个' : 'NEXT'}</div>
            <div class="deck-stamp is-like" id="stampLike">${zh ? '已收藏 ♥' : 'SAVED ♥'}</div>

            <div class="deck-media-wrap">
              ${mediaHtml}
              <div class="deck-top-pills">
                <span class="glass-pill">${esc(cur.tech_stack?.[0] || 'WebGL')}</span>
                <span class="glass-pill ${isHybrid ? 'is-mint' : ''}">${esc(isHybrid ? t('cardHybrid') : t('cardDirect'))}</span>
              </div>
            </div>

            <div class="deck-glass-caption">
              <div class="deck-caption-main">
                <h1 class="deck-title">${esc(siteTitle(cur))}</h1>
                <p class="deck-sub">${esc(siteSubtitle(cur))}</p>
              </div>
              <div class="deck-caption-meta">
                <span class="deck-domain">${esc(cur.domain)}</span>
                <button type="button" class="deck-info-link" id="deckInfoBtn">${zh ? '查看详情' : 'Details'}</button>
              </div>
            </div>
          </article>
        </div>

        <div class="deck-controls">
          <button type="button" class="deck-circle-btn is-skip" id="deckSkipBtn" title="${zh ? '换下一个 (←)' : 'Next (←)'}">
            <span aria-hidden="true">✕</span>
            <span class="deck-btn-label">${zh ? '换一个' : 'Next'}</span>
          </button>

          <button type="button" class="deck-play-hero" id="deckPlayBtn">
            <span class="play-tri" aria-hidden="true">▶</span>
            <span>${zh ? '直接去玩' : 'Play now'}</span>
            <span aria-hidden="true">↗</span>
          </button>

          <button type="button" class="deck-circle-btn is-save ${cur.saved ? 'is-active' : ''}" id="deckSaveBtn" title="${zh ? '喜欢并收藏 (→)' : 'Save & like (→)'}">
            <span aria-hidden="true">${cur.saved ? '♥' : '♡'}</span>
            <span class="deck-btn-label">${zh ? '喜欢' : 'Like'}</span>
          </button>
        </div>

        <p class="deck-hint-line">
          ${zh ? '左右拖拽卡片切换 · 或按键盘 ← / → · 点中间绿色大按钮直接开玩' : 'Drag card left or right · or press ← / → · tap the big button to jump in'}
        </p>
      </div>
    `;

    this.bindActiveCardEvents(cur);
  }

  bindActiveCardEvents(cur) {
    const card = document.getElementById('activeDeckCard');
    const stampPass = document.getElementById('stampPass');
    const stampLike = document.getElementById('stampLike');

    document.getElementById('deckSkipBtn')?.addEventListener('click', () => this.swipeOut('left'));
    document.getElementById('deckSaveBtn')?.addEventListener('click', () => this.swipeOut('right'));
    document.getElementById('deckPlayBtn')?.addEventListener('click', () => {
      this.callbacks.onLaunch(cur.id, { preferSandbox: cur.open_mode === 'hybrid' });
    });
    document.getElementById('deckInfoBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenDetail(cur.id);
    });
    document.getElementById('deckSurpriseBtn')?.addEventListener('click', () => this.surpriseRoll());

    if (!card) return;

    const onPointerDown = (e) => {
      if (this.animating) return;
      if (e.target.closest('button')) return;
      this.dragging = true;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.dx = 0;
      this.dy = 0;
      card.style.transition = 'none';
      card.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e) => {
      if (!this.dragging) return;
      this.dx = e.clientX - this.startX;
      this.dy = (e.clientY - this.startY) * 0.28;
      const rot = Math.max(-18, Math.min(18, this.dx * 0.055));
      card.style.transform = `translate3d(${this.dx}px, ${this.dy}px, 0) rotate(${rot}deg)`;

      const ratio = Math.min(1, Math.abs(this.dx) / 110);
      if (this.dx < -16) {
        if (stampPass) stampPass.style.opacity = String(ratio);
        if (stampLike) stampLike.style.opacity = '0';
      } else if (this.dx > 16) {
        if (stampLike) stampLike.style.opacity = String(ratio);
        if (stampPass) stampPass.style.opacity = '0';
      } else {
        if (stampPass) stampPass.style.opacity = '0';
        if (stampLike) stampLike.style.opacity = '0';
      }
    };

    const onPointerUp = () => {
      if (!this.dragging) return;
      this.dragging = false;
      if (this.dx < -95) {
        this.swipeOut('left');
      } else if (this.dx > 95) {
        this.swipeOut('right');
      } else {
        card.style.transition = 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
        card.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
        if (stampPass) stampPass.style.opacity = '0';
        if (stampLike) stampLike.style.opacity = '0';
      }
    };

    card.addEventListener('pointerdown', onPointerDown);
    card.addEventListener('pointermove', onPointerMove);
    card.addEventListener('pointerup', onPointerUp);
    card.addEventListener('pointercancel', onPointerUp);
  }

  swipeOut(direction) {
    if (this.animating || this.deck.length === 0) return;
    const cur = this.currentSite();
    const card = document.getElementById('activeDeckCard');
    const stampPass = document.getElementById('stampPass');
    const stampLike = document.getElementById('stampLike');
    this.animating = true;

    if (direction === 'right' && cur) {
      if (stampLike) stampLike.style.opacity = '1';
      if (!cur.liked) this.callbacks.onToggleLike(cur.id);
      if (!cur.saved) this.callbacks.onToggleSave(cur.id);
    } else if (stampPass) {
      stampPass.style.opacity = '1';
    }

    if (card) {
      const flyX = direction === 'right' ? 540 : -540;
      const rot = direction === 'right' ? 18 : -18;
      card.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.28s ease';
      card.style.transform = `translate3d(${flyX}px, 24px, 0) rotate(${rot}deg)`;
      card.style.opacity = '0';
    }

    setTimeout(() => {
      this.index = (this.index + 1) % this.deck.length;
      this.animating = false;
      this.render();
    }, 260);
  }

  surpriseRoll() {
    if (this.deck.length < 2 || this.animating) return;
    let pick = this.index;
    for (let tries = 0; tries < 6 && pick === this.index; tries++) {
      pick = Math.floor(Math.random() * this.deck.length);
    }
    this.index = pick;
    this.render();
  }
}
