import { api, esc, formatNum, showToast } from '../api.js?v=6';
import { t, siteTitle, siteDesc, siteControls, siteHighlights, catLabel } from '../i18n.js?v=6';
import { Ambient3DController } from './ambient3d.js?v=6';

export class SwipeController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.ambient = new Ambient3DController();
    this.items = [];
    this.activeIndex = 0;
    this.activeCategory = 'all';
    this.observer = null;
    this.dwellTimer = null;
    this.commentsOpenForId = null;

    this.viewport = document.getElementById('swipeViewport');
    this.counterEl = document.getElementById('swipeCounter');
    this.catPillsEl = document.getElementById('swipeCategoryPills');
    this.tastePillEl = document.getElementById('swipeTastePill');
    this.commentsDrawer = document.getElementById('swipeCommentsDrawer');

    this.bindStaticControls();
  }

  bindStaticControls() {
    document.getElementById('swipePrevBtn')?.addEventListener('click', () => this.goTo(this.activeIndex - 1));
    document.getElementById('swipeNextBtn')?.addEventListener('click', () => this.goTo(this.activeIndex + 1));
    document.getElementById('closeSwipeComments')?.addEventListener('click', () => this.closeComments());

    document.getElementById('swipeCommentForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.commentsOpenForId) return;
      const authorEl = document.getElementById('swipeCommentAuthor');
      const inputEl = document.getElementById('swipeCommentInput');
      const content = inputEl.value.trim();
      if (content.length < 2) return;
      try {
        const res = await api.addReview(this.commentsOpenForId, {
          author: authorEl.value.trim() || 'Player',
          rating: 5,
          content
        });
        inputEl.value = '';
        this.renderCommentsList(res.reviews);
        showToast(t('postReview') + ' ✓');
      } catch (err) {
        showToast(err.message);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.view !== 'swipe') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (document.getElementById('detailModal')?.classList.contains('is-open')) return;
      if (document.getElementById('sandboxModal')?.classList.contains('is-open')) return;

      if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        this.goTo(this.activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        this.goTo(this.activeIndex - 1);
      } else if (e.key === 'l' || e.key === 'L') {
        const cur = this.items[this.activeIndex];
        if (cur) this.callbacks.onToggleLike(cur.id);
      } else if (e.key === 's' || e.key === 'S') {
        const cur = this.items[this.activeIndex];
        if (cur) this.callbacks.onToggleSave(cur.id);
      } else if (e.key === 'Enter') {
        const cur = this.items[this.activeIndex];
        if (cur) this.callbacks.onLaunch(cur.id, { preferSandbox: false });
      } else if (e.key === 'c' || e.key === 'C') {
        const cur = this.items[this.activeIndex];
        if (cur) this.openComments(cur);
      } else if (e.key === 'Escape') {
        this.closeComments();
      }
    });
  }

  renderCategoryPills(categories) {
    if (!this.catPillsEl) return;
    this.catPillsEl.innerHTML = (categories || [])
      .map(
        (c) => `
        <button class="swipe-cat-btn ${c.id === this.activeCategory ? 'is-active' : ''}" data-swipe-cat="${esc(c.id)}">
          ${esc(catLabel(c))}
        </button>
      `
      )
      .join('');

    this.catPillsEl.onclick = (e) => {
      const btn = e.target.closest('[data-swipe-cat]');
      if (!btn) return;
      this.activeCategory = btn.dataset.swipeCat;
      this.load(categories);
    };
  }

  async load(categories, cachedSites = []) {
    if (categories) this.renderCategoryPills(categories);
    const localList = cachedSites.filter(
      (s) => this.activeCategory === 'all' || s.category === this.activeCategory
    );
    if (localList.length > 0) {
      this.items = [...localList].sort(
        (a, b) => (b.personal_score || b.hot_score || 0) - (a.personal_score || a.hot_score || 0)
      );
      this.activeIndex = 0;
      if (this.tastePillEl) this.tastePillEl.textContent = t('swipeHint');
      this.renderSlides();
      this.viewport?.scrollTo({ top: 0, behavior: 'instant' });
      this.activateSlide(0);
    }

    try {
      const data = await api.getSwipeFeed(this.activeCategory);
      if (data?.items?.length) {
        this.items = data.items;
        this.activeIndex = 0;
        if (this.tastePillEl) this.tastePillEl.textContent = t('swipeHint');
        this.renderSlides();
        this.viewport?.scrollTo({ top: 0, behavior: 'instant' });
        this.activateSlide(0);
      }
    } catch {
      // local hydrated list already rendered
    }
  }

  renderSlides() {
    if (!this.viewport) return;
    if (this.items.length === 0) {
      this.viewport.innerHTML = `
        <div class="swipe-slide">
          <div style="text-align:center;z-index:2;"><h3>${esc(t('swipeNoItems'))}</h3></div>
        </div>
      `;
      return;
    }

    this.viewport.innerHTML = this.items.map((site, idx) => this.slideHTML(site, idx)).join('');
    this.viewport.onclick = (e) => {
      const playDirect = e.target.closest('[data-swipe-play]');
      if (playDirect) {
        this.callbacks.onLaunch(playDirect.dataset.swipePlay, { preferSandbox: false });
        return;
      }
      const playSandbox = e.target.closest('[data-swipe-sandbox]');
      if (playSandbox) {
        this.callbacks.onLaunch(playSandbox.dataset.swipeSandbox, { preferSandbox: true });
        return;
      }
      const likeBtn = e.target.closest('[data-swipe-like]');
      if (likeBtn) {
        this.callbacks.onToggleLike(likeBtn.dataset.swipeLike);
        return;
      }
      const saveBtn = e.target.closest('[data-swipe-save]');
      if (saveBtn) {
        this.callbacks.onToggleSave(saveBtn.dataset.swipeSave);
        return;
      }
      const commentBtn = e.target.closest('[data-swipe-comments]');
      if (commentBtn) {
        const site = this.items.find((x) => x.id === commentBtn.dataset.swipeComments);
        if (site) this.openComments(site);
        return;
      }
      const shareBtn = e.target.closest('[data-swipe-share]');
      if (shareBtn) {
        const site = this.items.find((x) => x.id === shareBtn.dataset.swipeShare);
        if (site) {
          navigator.clipboard?.writeText(site.url).catch(() => {});
          showToast(`${t('toastCopied')} ${site.url}`);
        }
        return;
      }
      const detailBtn = e.target.closest('[data-swipe-detail]');
      if (detailBtn) this.callbacks.onOpenDetail(detailBtn.dataset.swipeDetail);
    };

    if (this.observer) this.observer.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number(entry.target.dataset.slideIndex);
            if (!Number.isNaN(idx) && idx !== this.activeIndex) {
              this.activateSlide(idx);
            }
          }
        }
      },
      { root: this.viewport, threshold: 0.65 }
    );

    this.viewport.querySelectorAll('.swipe-slide').forEach((el) => this.observer.observe(el));
  }

  slideHTML(site, idx) {
    const isHybrid = site.open_mode === 'hybrid';
    const initial = (site.creator || 'P').slice(0, 1).toUpperCase();
    const mediaHtml = site.preview_video_url
      ? `<video class="swipe-visual-video" src="${esc(site.preview_video_url)}" poster="${esc(site.cover_image)}" autoplay muted loop playsinline></video>`
      : `<img class="swipe-visual-img" src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" onerror="this.src='/images/real/lusion-lab.jpg'" />`;

    return `
      <article class="swipe-slide" data-slide-index="${idx}" data-site-id="${esc(site.id)}">
        <div class="swipe-backdrop-blur" style="background-image:url('${esc(site.cover_image)}')"></div>
        <canvas class="swipe-ambient-canvas" data-ambient-for="${esc(site.id)}"></canvas>

        <div class="swipe-stage-card">
          <div class="swipe-visual-pane">
            ${mediaHtml}
            <div class="swipe-visual-overlay">
              <div class="swipe-match-chip">
                <span class="match-score">${site.match_percent || 94}% ${esc(t('swipeMatch'))}</span>
                <span>· ${esc(t('swipeVideoReady'))}</span>
              </div>
              <div class="swipe-controls-hint">
                <span>${esc(t('swipeControls'))}: ${esc(siteControls(site))}</span>
              </div>
            </div>
          </div>

          <div class="swipe-info-pane">
            <div>
              <div class="swipe-meta-top">
                <div class="swipe-creator">
                  <span class="swipe-creator-avatar">${esc(initial)}</span>
                  <div>
                    <div style="font-weight:700;font-size:0.9rem;">${esc(site.creator)}</div>
                    <div style="font-family:var(--font-mono);font-size:0.74rem;color:var(--ink-muted);">${esc(site.domain)}</div>
                  </div>
                </div>
                <span class="mode-badge ${isHybrid ? 'is-hybrid' : 'is-direct'}">
                  ${esc(isHybrid ? t('cardHybrid') : t('cardDirect'))}
                </span>
              </div>

              <h2 class="swipe-title">${esc(siteTitle(site))}</h2>
              <p class="swipe-pitch">${esc(siteDesc(site))}</p>

              <ul class="swipe-highlights">
                ${siteHighlights(site).map((h) => `<li>${esc(h)}</li>`).join('')}
              </ul>
            </div>

            <div class="swipe-cta-block">
              <div class="swipe-cta-row">
                <button class="swipe-play-primary" data-swipe-play="${esc(site.id)}">
                  <span>${esc(t('swipeDirectCta'))}</span>
                </button>
                ${
                  isHybrid
                    ? `<button class="swipe-play-sandbox" data-swipe-sandbox="${esc(site.id)}">${esc(t('swipeSandboxCta'))}</button>`
                    : ''
                }
              </div>
              <div class="swipe-domain-line">
                <span>${esc(site.tech_stack?.[0] || 'WebGL')} · ${esc(site.source_name || 'Curated')}</span>
                <span>${formatNum(site.score_week || site.hot_score)} ${esc(t('buzzUnit'))}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="swipe-action-rail">
          <button class="rail-btn ${site.liked ? 'is-liked' : ''}" data-swipe-like="${esc(site.id)}">
            <span class="rail-circle">${site.liked ? '♥' : '♡'}</span>
            <span data-rail-like-count="${esc(site.id)}">${site.likes_count > 0 ? formatNum(site.likes_count) : esc(t('detailLike'))}</span>
          </button>
          <button class="rail-btn ${site.saved ? 'is-saved' : ''}" data-swipe-save="${esc(site.id)}">
            <span class="rail-circle">${site.saved ? '★' : '☆'}</span>
            <span data-rail-save-count="${esc(site.id)}">${site.saves_count > 0 ? formatNum(site.saves_count) : esc(t('detailSave'))}</span>
          </button>
          <button class="rail-btn" data-swipe-comments="${esc(site.id)}">
            <span class="rail-circle">💬</span>
            <span>${esc(t('swipeComments'))}</span>
          </button>
          <button class="rail-btn" data-swipe-share="${esc(site.id)}">
            <span class="rail-circle">↗</span>
            <span>${esc(t('swipeShare'))}</span>
          </button>
          <button class="rail-btn" data-swipe-detail="${esc(site.id)}">
            <span class="rail-circle">⋯</span>
            <span>${esc(t('swipeDetails'))}</span>
          </button>
        </div>
      </article>
    `;
  }

  activateSlide(index) {
    if (!this.items[index]) return;
    this.activeIndex = index;
    const site = this.items[index];

    if (this.counterEl) {
      this.counterEl.textContent = `${index + 1} / ${this.items.length}`;
    }

    const slideEl = this.viewport?.querySelector(`.swipe-slide[data-slide-index="${index}"]`);
    const canvas = slideEl?.querySelector('canvas.swipe-ambient-canvas');
    if (document.body.dataset.view === 'swipe' && canvas) {
      this.ambient.attach(canvas, site.ambient_theme);
    }

    clearTimeout(this.dwellTimer);
    this.dwellTimer = setTimeout(() => {
      if (document.body.dataset.view === 'swipe' && this.items[this.activeIndex]?.id === site.id) {
        api.interact(site.id, 'swipe_dwell').catch(() => {});
      }
    }, 3500);
  }

  goTo(index) {
    if (!this.viewport || this.items.length === 0) return;
    const bounded = Math.max(0, Math.min(this.items.length - 1, index));
    const slideEl = this.viewport.querySelector(`.swipe-slide[data-slide-index="${bounded}"]`);
    slideEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.activateSlide(bounded);
  }

  syncItemState(updatedSite) {
    const idx = this.items.findIndex((x) => x.id === updatedSite.id);
    if (idx === -1) return;
    this.items[idx] = { ...this.items[idx], ...updatedSite };

    const likeBtn = this.viewport?.querySelector(`[data-swipe-like="${CSS.escape(updatedSite.id)}"]`);
    if (likeBtn) {
      likeBtn.classList.toggle('is-liked', Boolean(updatedSite.liked));
      likeBtn.querySelector('.rail-circle').textContent = updatedSite.liked ? '♥' : '♡';
      const cnt = likeBtn.querySelector('[data-rail-like-count]');
      if (cnt) cnt.textContent = updatedSite.likes_count > 0 ? formatNum(updatedSite.likes_count) : t('detailLike');
    }

    const saveBtn = this.viewport?.querySelector(`[data-swipe-save="${CSS.escape(updatedSite.id)}"]`);
    if (saveBtn) {
      saveBtn.classList.toggle('is-saved', Boolean(updatedSite.saved));
      saveBtn.querySelector('.rail-circle').textContent = updatedSite.saved ? '★' : '☆';
      const cnt = saveBtn.querySelector('[data-rail-save-count]');
      if (cnt) cnt.textContent = updatedSite.saves_count > 0 ? formatNum(updatedSite.saves_count) : t('detailSave');
    }
  }

  async openComments(site) {
    this.commentsOpenForId = site.id;
    document.getElementById('swipeCommentsTitle').textContent = `${siteTitle(site)} · ${t('swipeComments')}`;
    document.getElementById('swipeCommentsSub').textContent = `★ ${site.rating_avg} · ${site.rating_count}`;
    this.commentsDrawer?.classList.add('is-open');
    this.commentsDrawer?.setAttribute('aria-hidden', 'false');

    const data = await api.getSiteDetail(site.id);
    this.renderCommentsList(data.reviews || []);
  }

  renderCommentsList(reviews) {
    const listEl = document.getElementById('swipeCommentsList');
    if (!listEl) return;
    if (reviews.length === 0) {
      listEl.innerHTML = `<p class="muted-text">—</p>`;
      return;
    }
    listEl.innerHTML = reviews
      .map(
        (r) => `
        <div class="review-item">
          <div class="review-top">
            <span class="review-author">${esc(r.author)}</span>
            <span class="review-stars">${'★'.repeat(r.rating)}</span>
          </div>
          <p class="review-body">${esc(r.content)}</p>
        </div>
      `
      )
      .join('');
  }

  closeComments() {
    this.commentsOpenForId = null;
    this.commentsDrawer?.classList.remove('is-open');
    this.commentsDrawer?.setAttribute('aria-hidden', 'true');
  }

  pause() {
    clearTimeout(this.dwellTimer);
    this.ambient.detach();
    this.closeComments();
  }
}
