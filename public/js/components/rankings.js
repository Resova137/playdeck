import { api, esc, formatNum } from '../api.js?v=4';
import { t, siteTitle, siteSubtitle } from '../i18n.js?v=4';

export class RankingsController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.board = 'hot';
    this.tabsEl = document.getElementById('rankingBoardTabs');
    this.podiumEl = document.getElementById('rankingPodium');
    this.listEl = document.getElementById('rankingList');

    this.tabsEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-board]');
      if (!btn) return;
      this.board = btn.dataset.board;
      this.tabsEl.querySelectorAll('.seg-tab').forEach((tab) =>
        tab.classList.toggle('is-active', tab.dataset.board === this.board)
      );
      this.load();
    });
  }

  async load(cachedSites = []) {
    if (cachedSites.length > 0) {
      this.cachedSites = cachedSites;
    }
    const source = this.cachedSites || [];
    if (source.length > 0) {
      this.renderItems(this.rankLocally(source, this.board));
    }
    try {
      const data = await api.getRankings(this.board);
      if (data?.items?.length) {
        this.renderItems(data.items);
      }
    } catch {
      // local ranked list already displayed
    }
  }

  rankLocally(rows, board) {
    let list = [...rows];
    if (board === 'rising') {
      list.sort((a, b) => (b.trend_24h || 0) - (a.trend_24h || 0));
    } else if (board === 'ai') {
      const ai = list.filter((s) => s.category === 'ai-native' || (s.tech_stack || []).some((x) => /ai|llm/i.test(x)));
      const rest = list.filter((s) => !ai.includes(s)).sort((a, b) => (b.hot_score || 0) - (a.hot_score || 0));
      list = [...ai.sort((a, b) => (b.hot_score || 0) - (a.hot_score || 0)), ...rest].slice(0, 10);
    } else if (board === 'indie') {
      list.sort((a, b) => (b.rating_avg * 1000 + b.saves_count) - (a.rating_avg * 1000 + a.saves_count));
    } else {
      list.sort((a, b) => (b.hot_score || 0) - (a.hot_score || 0));
    }
    return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  renderItems(items) {
    const top3 = items.slice(0, 3);
    const rest = items.slice(3);

    if (this.podiumEl) {
      this.podiumEl.innerHTML = top3
        .map(
          (site) => `
          <article class="podium-card" data-rank-detail="${esc(site.id)}">
            <div class="podium-cover">
              <img src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" onerror="this.src='/images/real/lusion-lab.jpg'" />
              <span class="rank-medal rank-${site.rank}">#${site.rank}</span>
            </div>
            <div class="podium-body">
              <div>
                <h3 class="podium-title">${esc(siteTitle(site))}</h3>
                <p class="xhs-sub" style="margin:4px 0 0;">${esc(siteSubtitle(site))}</p>
              </div>
              <div class="podium-metrics">
                <span>${formatNum(site.score_week || site.hot_score)} ${esc(t('buzzUnit'))}</span>
                <span class="trend-up">+${Number(site.trend_24h || 0).toFixed(1)}%</span>
              </div>
              <div style="display:flex;gap:8px;margin-top:4px;">
                <button class="btn-lime btn-sm" style="flex:1;" data-rank-play="${esc(site.id)}" data-mode="${esc(site.open_mode)}">
                  ${esc(site.open_mode === 'hybrid' ? t('previewOrPlay') : t('playNow'))}
                </button>
                <button class="btn-chrome btn-sm" data-rank-save="${esc(site.id)}">
                  ${site.saved ? '★' : '☆'}
                </button>
              </div>
            </div>
          </article>
        `
        )
        .join('');
    }

    if (this.listEl) {
      this.listEl.innerHTML = rest
        .map(
          (site) => `
          <div class="rank-row" data-rank-detail="${esc(site.id)}">
            <div class="rank-num">${String(site.rank).padStart(2, '0')}</div>
            <img class="rank-thumb" src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" loading="lazy" onerror="this.src='/images/real/lusion-lab.jpg'" />
            <div class="rank-info">
              <h4>${esc(siteTitle(site))}</h4>
              <p>${esc(siteSubtitle(site))}</p>
            </div>
            <div class="rank-stat hide-md">${esc(site.tech_stack?.[0] || 'WebGL')}</div>
            <div class="rank-stat">${formatNum(site.score_week || site.hot_score)} ${esc(t('buzzUnit'))}</div>
            <div class="rank-stat trend-up hide-md">+${Number(site.trend_24h || 0).toFixed(1)}%</div>
            <div style="display:flex;justify-content:flex-end;">
              <button class="btn-chrome btn-sm" data-rank-play="${esc(site.id)}" data-mode="${esc(site.open_mode)}">
                ${esc(site.open_mode === 'hybrid' ? t('cardHybrid') : t('cardDirect'))}
              </button>
            </div>
          </div>
        `
        )
        .join('');
    }

    const handleClick = (e) => {
      const playBtn = e.target.closest('[data-rank-play]');
      if (playBtn) {
        e.stopPropagation();
        this.callbacks.onLaunch(playBtn.dataset.rankPlay, {
          preferSandbox: playBtn.dataset.mode === 'hybrid'
        });
        return;
      }
      const saveBtn = e.target.closest('[data-rank-save]');
      if (saveBtn) {
        e.stopPropagation();
        this.callbacks.onToggleSave(saveBtn.dataset.rankSave).then(() => this.load());
        return;
      }
      const row = e.target.closest('[data-rank-detail]');
      if (row) this.callbacks.onOpenDetail(row.dataset.rankDetail);
    };

    if (this.podiumEl) this.podiumEl.onclick = handleClick;
    if (this.listEl) this.listEl.onclick = handleClick;
  }
}
