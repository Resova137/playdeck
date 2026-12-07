import { api, esc, formatNum, showToast } from '../api.js?v=5';
import { t, siteTitle, siteDesc, siteControls, tagLabel, catLabel, getLang } from '../i18n.js?v=5';

export class OverlayController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.detailModal = document.getElementById('detailModal');
    this.detailDialog = document.getElementById('detailDialog');
    this.sandboxModal = document.getElementById('sandboxModal');
    this.sandboxDialog = document.getElementById('sandboxDialog');
    this.savedBackdrop = document.getElementById('savedDrawerBackdrop');
    this.savedBody = document.getElementById('savedDrawerBody');

    this.detailModal?.addEventListener('click', (e) => {
      if (e.target === this.detailModal) this.closeDetail();
    });
    this.sandboxModal?.addEventListener('click', (e) => {
      if (e.target === this.sandboxModal) this.closeSandbox();
    });
    this.savedBackdrop?.addEventListener('click', (e) => {
      if (e.target === this.savedBackdrop) this.closeSavedDrawer();
    });
    document.getElementById('closeSavedDrawer')?.addEventListener('click', () => this.closeSavedDrawer());

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeSandbox();
        this.closeDetail();
        this.closeSavedDrawer();
      }
    });
  }

  async openDetail(siteId, tagFacets = [], cachedSites = []) {
    let site = cachedSites.find((s) => s.id === siteId) || null;
    let reviews = [];
    let similar = cachedSites.filter((s) => s.id !== siteId && site && s.category === site.category).slice(0, 4);
    try {
      const data = await api.getSiteDetail(siteId);
      site = data.site;
      reviews = data.reviews || [];
      similar = data.similar || similar;
    } catch {
      if (!site) return;
    }
    api.interact(site.id, 'view').catch(() => {});

    const isHybrid = site.open_mode === 'hybrid';
    const zh = getLang() === 'zh';

    this.detailDialog.innerHTML = `
      <div class="detail-left">
        <div class="detail-media-wrap">
          <img src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" onerror="this.src='/images/real/lusion-lab.jpg'" />
        </div>
        <div class="detail-policy-bar">
          <strong>${zh ? '打开策略：' : 'Launch mode: '}${esc(isHybrid ? t('modeHybrid') : t('modeDirect'))}</strong>
          · ${esc(site.source_name || 'Curated')}<br/>
          ${esc(site.frame_policy_note || '')}
        </div>
      </div>

      <div class="detail-right">
        <div class="detail-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
              <span class="mini-tag is-tech">${esc(site.domain)}</span>
              <span class="mini-tag">${esc(site.source_name || 'Curated')}</span>
            </div>
            <h2 class="detail-title">${esc(siteTitle(site))}</h2>
            <p class="muted-text" style="margin-top:4px;">${esc(site.creator)} (${esc(site.creator_handle || site.domain)})</p>
          </div>
          <button class="icon-close" id="closeDetailBtn" aria-label="Close">✕</button>
        </div>

        <div class="detail-cta-bar">
          <button class="btn-lime" id="detailDirectPlay">
            <span>${esc(t('detailLaunch'))}</span>
          </button>
          ${
            isHybrid
              ? `<button class="btn-chrome" id="detailSandboxPlay">${esc(t('detailSandbox'))}</button>`
              : ''
          }
          <button class="btn-chrome" id="detailLikeBtn">
            ${site.liked ? '♥ ' + esc(t('detailLiked')) : '♡ ' + esc(t('detailLike'))}${site.likes_count > 0 ? ` (${formatNum(site.likes_count)})` : ''}
          </button>
          <button class="btn-chrome" id="detailSaveBtn">
            ${site.saved ? '★ ' + esc(t('detailSaved')) : '☆ ' + esc(t('detailSave'))}
          </button>
        </div>

        <div class="detail-stats-row">
          <div><div class="detail-stat-val">${formatNum(site.score_week || site.hot_score)}</div><div class="detail-stat-lbl">${zh ? '全网热度' : 'Web buzz'}</div></div>
          <div><div class="detail-stat-val">${formatNum(site.plays_count)}</div><div class="detail-stat-lbl">${zh ? '站内开玩' : 'Plays'}</div></div>
          <div><div class="detail-stat-val">${formatNum(site.saves_count)}</div><div class="detail-stat-lbl">${zh ? '站内收藏' : 'Saves'}</div></div>
          <div><div class="detail-stat-val">${site.avg_session_min}m</div><div class="detail-stat-lbl">${zh ? '均时长' : 'Avg'}</div></div>
        </div>

        <div>
          <p style="margin:0;color:var(--ink-secondary);line-height:1.65;">${esc(siteDesc(site))}</p>
          <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--bg-elevated);border:1px solid var(--border);font-size:0.82rem;color:var(--ink-secondary);">
            <strong style="color:var(--ink);">${esc(t('swipeControls'))}: </strong>${esc(siteControls(site))}
          </div>
        </div>

        <div class="detail-tags">
          ${(site.tech_stack || []).map((x) => `<span class="mini-tag is-tech">${esc(x)}</span>`).join('')}
          ${(site.tags || []).map((tagId) => `<span class="mini-tag">#${esc(tagLabel(tagId, tagFacets))}</span>`).join('')}
        </div>

        <div>
          <h4 style="margin:0 0 8px;font-size:0.9rem;">${esc(t('detailSimilar'))}</h4>
          <div class="similar-grid">
            ${similar
              .map(
                (sim) => `
                <div class="similar-card" data-sim-id="${esc(sim.id)}">
                  <img src="${esc(sim.cover_image)}" alt="${esc(siteTitle(sim))}" onerror="this.src='/images/real/lusion-lab.jpg'" />
                  <div style="min-width:0;">
                    <strong>${esc(siteTitle(sim))}</strong>
                    <span>${esc(sim.tech_stack?.[0] || 'WebGL')} · ${formatNum(sim.plays_count)}</span>
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </div>

        <div>
          <h4 style="margin:0 0 10px;font-size:0.9rem;">${esc(t('detailReviews'))} (${reviews.length})</h4>
          <div>
            ${
              reviews.length
                ? reviews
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
                    .join('')
                : `<p class="muted-text">—</p>`
            }
          </div>

          <form id="detailReviewForm" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
            <div style="display:flex;gap:8px;">
              <input class="input-field" id="revAuthor" placeholder="${esc(t('reviewAuthor'))}" maxlength="24" style="flex:1;" />
              <select class="select-field" id="revRating" style="width:110px;">
                <option value="5">★★★★★ 5</option>
                <option value="4">★★★★ 4</option>
                <option value="3">★★★ 3</option>
              </select>
            </div>
            <div style="display:flex;gap:8px;">
              <input class="input-field" id="revContent" placeholder="${esc(t('reviewPlaceholder'))}" maxlength="260" required style="flex:1;" />
              <button type="submit" class="btn-lime btn-sm">${esc(t('postReview'))}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    this.detailModal.classList.add('is-open');
    this.detailModal.setAttribute('aria-hidden', 'false');

    document.getElementById('closeDetailBtn').onclick = () => this.closeDetail();
    document.getElementById('detailDirectPlay').onclick = () =>
      this.callbacks.onLaunch(site.id, { preferSandbox: false });
    document.getElementById('detailSandboxPlay')?.addEventListener('click', () =>
      this.openSandbox(site)
    );
    document.getElementById('detailLikeBtn').onclick = async () => {
      const updated = await this.callbacks.onToggleLike(site.id);
      if (updated) this.openDetail(site.id, tagFacets);
    };
    document.getElementById('detailSaveBtn').onclick = async () => {
      const updated = await this.callbacks.onToggleSave(site.id);
      if (updated) this.openDetail(site.id, tagFacets);
    };
    this.detailDialog.querySelectorAll('[data-sim-id]').forEach((el) => {
      el.onclick = () => this.openDetail(el.dataset.simId, tagFacets);
    });

    document.getElementById('detailReviewForm').onsubmit = async (e) => {
      e.preventDefault();
      const author = document.getElementById('revAuthor').value.trim() || 'Player';
      const rating = Number(document.getElementById('revRating').value) || 5;
      const content = document.getElementById('revContent').value.trim();
      if (content.length < 2) return;
      try {
        await api.addReview(site.id, { author, rating, content });
        showToast(t('postReview') + ' ✓');
        this.openDetail(site.id, tagFacets);
      } catch (err) {
        showToast(err.message);
      }
    };
  }

  closeDetail() {
    this.detailModal?.classList.remove('is-open');
    this.detailModal?.setAttribute('aria-hidden', 'true');
  }

  openSandbox(site) {
    this.sandboxDialog.innerHTML = `
      <div class="sandbox-bar">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span class="mode-badge is-hybrid">${esc(t('cardHybrid'))}</span>
          <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(siteTitle(site))}</strong>
          <span class="muted-text" style="font-family:var(--font-mono);margin:0;">${esc(site.domain)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <a href="${esc(site.url)}" target="_blank" rel="noopener noreferrer" class="btn-lime btn-sm">
            ${esc(t('swipeDirectCta'))}
          </a>
          <button class="icon-close" id="closeSandboxBtn">✕</button>
        </div>
      </div>
      <div class="sandbox-frame-wrap">
        <iframe
          class="sandbox-frame"
          src="${esc(site.url)}"
          title="${esc(siteTitle(site))}"
          allow="fullscreen; autoplay; gamepad; pointer-lock; accelerometer; gyroscope"
          referrerpolicy="no-referrer"
        ></iframe>
      </div>
      <div class="sandbox-tip">
        <span>${esc(t('swipeControls'))}: ${esc(siteControls(site))}</span>
        <span>${getLang() === 'zh' ? '若目标站拦截嵌套，请点右上角新窗口全屏打开' : 'If blocked by host headers, launch fullscreen via top-right button'}</span>
      </div>
    `;

    this.sandboxModal.classList.add('is-open');
    this.sandboxModal.setAttribute('aria-hidden', 'false');
    document.getElementById('closeSandboxBtn').onclick = () => this.closeSandbox();
  }

  closeSandbox() {
    if (!this.sandboxModal) return;
    this.sandboxModal.classList.remove('is-open');
    this.sandboxModal.setAttribute('aria-hidden', 'true');
    if (this.sandboxDialog) this.sandboxDialog.innerHTML = '';
  }

  async openSavedDrawer(categories = [], cachedSites = [], cachedTaste = null) {
    this.savedBackdrop.classList.add('is-open');
    this.savedBackdrop.setAttribute('aria-hidden', 'false');
    let data = { items: cachedSites.filter((s) => s.saved), taste: cachedTaste };
    try {
      const live = await api.getSites({ savedOnly: 'true' });
      if (live) data = live;
    } catch {
      // use local saved items
    }
    const taste = data.taste;
    const tasteBlock =
      taste?.topCategories?.length > 0
        ? `
          <div style="padding:12px 14px;border-radius:12px;background:var(--bg-elevated);border:1px solid var(--border);margin-bottom:16px;">
            <div style="font-size:0.8rem;font-weight:600;margin-bottom:8px;">${esc(t('tasteActive'))}</div>
            <div class="taste-tags">
              ${taste.topCategories
                .map((c) => {
                  const matched = categories.find((x) => x.id === c.id);
                  return `<span class="taste-chip">${esc(matched ? catLabel(matched) : c.name)} +${c.score}</span>`;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    if (!data.items || data.items.length === 0) {
      this.savedBody.innerHTML = `
        ${tasteBlock}
        <p class="muted-text" style="text-align:center;padding:32px 10px;">${esc(t('savedEmpty'))}</p>
      `;
      return;
    }

    this.savedBody.innerHTML = `
      ${tasteBlock}
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${data.items
          .map(
            (site) => `
            <div class="similar-card" style="padding:10px;" data-saved-detail="${esc(site.id)}">
              <img src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" style="width:64px;height:52px;" onerror="this.src='/images/real/lusion-lab.jpg'" />
              <div style="flex:1;min-width:0;">
                <strong style="font-size:0.88rem;">${esc(siteTitle(site))}</strong>
                <span style="display:block;margin-top:2px;">${esc(site.domain)}</span>
              </div>
              <button class="btn-lime btn-sm" data-saved-play="${esc(site.id)}">↗</button>
            </div>
          `
          )
          .join('')}
      </div>
    `;

    this.savedBody.onclick = (e) => {
      const play = e.target.closest('[data-saved-play]');
      if (play) {
        e.stopPropagation();
        this.callbacks.onLaunch(play.dataset.savedPlay, { preferSandbox: false });
        return;
      }
      const card = e.target.closest('[data-saved-detail]');
      if (card) {
        this.closeSavedDrawer();
        this.callbacks.onOpenDetail(card.dataset.savedDetail);
      }
    };
  }

  closeSavedDrawer() {
    this.savedBackdrop?.classList.remove('is-open');
    this.savedBackdrop?.setAttribute('aria-hidden', 'true');
  }
}
