import { esc, formatNum } from '../api.js?v=6';
import { t, siteTitle, siteSubtitle, catLabel, tagLabel, getLang } from '../i18n.js?v=6';

const RATIO_HEIGHT_WEIGHT = {
  '3:4': 0.92,
  '1:1': 0.88,
  '4:3': 0.86,
  '16:9': 0.74
};

function getColumnCount(width) {
  if (width >= 1180) return 4;
  if (width >= 820) return 3;
  if (width >= 480) return 2;
  return 1;
}

export function renderTrendingPanel(items, { onOpenDetail, onLaunch }) {
  const preview = document.getElementById('trendingTopPreview');
  if (preview && items && items.length > 0) {
    preview.textContent = `#1 ${siteTitle(items[0])}`;
  }

  const grid = document.getElementById('trendingGrid');
  if (!grid) return;

  grid.innerHTML = (items || [])
    .map((site) => {
      const rankClass =
        site.rank === 1 ? 'is-top1' : site.rank === 2 ? 'is-top2' : site.rank === 3 ? 'is-top3' : '';
      let badgeHtml = '';
      if (site.heat_badge === 'hot') {
        badgeHtml = `<span class="heat-tag is-hot">${esc(t('badgeHot'))}</span>`;
      } else if (site.heat_badge === 'rising') {
        badgeHtml = `<span class="heat-tag is-rising">${esc(t('badgeRising'))}</span>`;
      } else if (site.heat_badge === 'new') {
        badgeHtml = `<span class="heat-tag is-new">${esc(t('badgeNew'))}</span>`;
      }

      return `
        <div class="trend-item" data-trend-detail="${esc(site.id)}" role="button" tabindex="0">
          <div class="trend-left">
            <span class="trend-rank ${rankClass}">${String(site.rank).padStart(2, '0')}</span>
            <span class="trend-name">${esc(siteTitle(site))}</span>
            ${badgeHtml}
          </div>
          <div class="trend-right">
            <span class="trend-metric">${formatNum(site.window_score || site.score_week)} ${esc(t('buzzUnit'))}</span>
            <button class="trend-go" data-trend-play="${esc(site.id)}" title="${esc(t('playNow'))}">↗</button>
          </div>
        </div>
      `;
    })
    .join('');

  grid.onclick = (e) => {
    const play = e.target.closest('[data-trend-play]');
    if (play) {
      e.stopPropagation();
      onLaunch(play.dataset.trendPlay, { preferSandbox: false });
      return;
    }
    const row = e.target.closest('[data-trend-detail]');
    if (row) onOpenDetail(row.dataset.trendDetail);
  };
}

export function renderCategoryRail(categories, activeCategory, onSelect) {
  const rail = document.getElementById('categoryRail');
  if (!rail) return;

  rail.innerHTML = (categories || [])
    .map(
      (c) => `
      <button
        class="cat-pill ${c.id === activeCategory ? 'is-active' : ''}"
        role="tab"
        aria-selected="${c.id === activeCategory}"
        data-category="${esc(c.id)}"
      >
        ${esc(catLabel(c))}
      </button>
    `
    )
    .join('');

  rail.onclick = (e) => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    onSelect(btn.dataset.category);
  };
}

export function renderCustomFilterDrawer(meta, filters, totalMatched, callbacks) {
  const tagWrap = document.getElementById('customTagChips');
  const techWrap = document.getElementById('techChips');
  const summary = document.getElementById('filterMatchSummary');
  const activeCountEl = document.getElementById('activeFilterCount');
  const activeStrip = document.getElementById('activeFiltersStrip');

  if (tagWrap && meta?.tagFacets) {
    tagWrap.innerHTML = meta.tagFacets
      .map((tf) => {
        const active = filters.tags.includes(tf.id);
        return `
          <button type="button" class="f-chip ${active ? 'is-active' : ''}" data-toggle-tag="${esc(tf.id)}">
            <span>#${esc(getLang() === 'zh' ? tf.zh : tf.en)}</span>
            <span class="f-chip-cnt">${tf.count}</span>
          </button>
        `;
      })
      .join('');
    tagWrap.onclick = (e) => {
      const btn = e.target.closest('[data-toggle-tag]');
      if (btn) callbacks.onToggleTag(btn.dataset.toggleTag);
    };
  }

  if (techWrap && meta?.techFacets) {
    techWrap.innerHTML = meta.techFacets
      .map((tf) => {
        const active = filters.tech === tf.name;
        return `
          <button type="button" class="f-chip ${active ? 'is-active' : ''}" data-toggle-tech="${esc(tf.name)}">
            <span>${esc(tf.name)}</span>
          </button>
        `;
      })
      .join('');
    techWrap.onclick = (e) => {
      const btn = e.target.closest('[data-toggle-tech]');
      if (btn) callbacks.onToggleTech(btn.dataset.toggleTech);
    };
  }

  document.querySelectorAll('#modeChips [data-open-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.openMode === filters.openMode);
  });
  document.querySelectorAll('#sourceChips [data-source]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.source === filters.source);
  });
  document.querySelectorAll('#tagModeToggle [data-tag-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tagMode === filters.tagMode);
  });

  if (summary) {
    summary.textContent =
      getLang() === 'zh' ? `当前筛选命中 ${totalMatched} 个作品` : `${totalMatched} playable sites match`;
  }

  // Count active custom filters
  const pills = [];
  for (const tagId of filters.tags) {
    pills.push({ type: 'tag', val: tagId, label: `#${tagLabel(tagId, meta?.tagFacets)}` });
  }
  if (filters.tech) pills.push({ type: 'tech', val: filters.tech, label: filters.tech });
  if (filters.openMode !== 'all') {
    pills.push({
      type: 'openMode',
      val: filters.openMode,
      label: filters.openMode === 'hybrid' ? t('modeHybrid') : t('modeDirect')
    });
  }
  if (filters.source !== 'all') {
    pills.push({ type: 'source', val: filters.source, label: filters.source });
  }

  if (activeCountEl) {
    activeCountEl.hidden = pills.length === 0;
    activeCountEl.textContent = String(pills.length);
  }

  if (activeStrip) {
    activeStrip.hidden = pills.length === 0;
    activeStrip.innerHTML = pills
      .map(
        (p) => `
        <button type="button" class="active-pill" data-remove-type="${esc(p.type)}" data-remove-val="${esc(p.val)}">
          <span>${esc(p.label)}</span>
          <span aria-hidden="true">×</span>
        </button>
      `
      )
      .join('');
    activeStrip.onclick = (e) => {
      const btn = e.target.closest('[data-remove-type]');
      if (btn) callbacks.onRemoveFilter(btn.dataset.removeType, btn.dataset.removeVal);
    };
  }
}

export function renderTasteStrip(taste, activeSort, categories = []) {
  const strip = document.getElementById('tasteStrip');
  if (!strip) return;
  if (!taste || taste.topCategories.length === 0 || activeSort !== 'recommended') {
    strip.hidden = true;
    return;
  }
  strip.hidden = false;
  strip.innerHTML = `
    <div class="taste-tags">
      <span><strong>${esc(t('tasteActive'))}</strong></span>
      ${taste.topCategories
        .map((c) => {
          const matchedCat = categories.find((x) => x.id === c.id);
          return `<span class="taste-chip">${esc(matchedCat ? catLabel(matchedCat) : c.name)} +${c.score}</span>`;
        })
        .join('')}
    </div>
    <span class="muted-text">${taste.totalSignals} ${esc(t('tasteSignals'))}</span>
  `;
}

export function renderMasonryBoard(items, callbacks, { activeFeedSlot = null } = {}) {
  const board = document.getElementById('masonryBoard');
  const emptyEl = document.getElementById('exploreEmpty');
  if (!board) return;

  if (!items || items.length === 0) {
    board.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  // Optionally inject an active native sponsor card cleanly at slot #3 when owner enables it
  const feedItems = [...items];
  if (activeFeedSlot) {
    const existingIdx = feedItems.findIndex((x) => x.id === activeFeedSlot.site_id);
    if (existingIdx >= 0) {
      const [promoted] = feedItems.splice(existingIdx, 1);
      const tagged = { ...promoted, _sponsorSlot: activeFeedSlot };
      feedItems.splice(Math.min(2, feedItems.length), 0, tagged);
    }
  }

  const colCount = getColumnCount(board.clientWidth || window.innerWidth);
  const cols = Array.from({ length: colCount }, () => ({ height: 0, cards: [] }));

  for (const item of feedItems) {
    let best = cols[0];
    for (let i = 1; i < cols.length; i++) {
      if (cols[i].height < best.height) best = cols[i];
    }
    best.cards.push(item);
    best.height += (RATIO_HEIGHT_WEIGHT[item.aspect_ratio] || 1.0) + 0.44;
  }

  board.innerHTML = cols
    .map(
      (col) => `
      <div class="masonry-col">
        ${col.cards.map((site) => renderCardHTML(site)).join('')}
      </div>
    `
    )
    .join('');

  board.onclick = (e) => {
    const playBtn = e.target.closest('[data-quick-play]');
    if (playBtn) {
      e.stopPropagation();
      callbacks.onLaunch(playBtn.dataset.quickPlay, {
        preferSandbox: playBtn.dataset.mode === 'hybrid',
        slotId: playBtn.dataset.slotId || ''
      });
      return;
    }
    const saveBtn = e.target.closest('[data-quick-save]');
    if (saveBtn) {
      e.stopPropagation();
      callbacks.onToggleSave(saveBtn.dataset.quickSave);
      return;
    }
    const likeBtn = e.target.closest('[data-quick-like]');
    if (likeBtn) {
      e.stopPropagation();
      callbacks.onToggleLike(likeBtn.dataset.quickLike);
      return;
    }
    const card = e.target.closest('[data-site-id]');
    if (card) callbacks.onOpenDetail(card.dataset.siteId);
  };
}

function renderCardHTML(site) {
  const isHybrid = site.open_mode === 'hybrid';
  const modeLabel = isHybrid ? t('cardHybrid') : t('cardDirect');
  const initial = (site.creator || 'P').slice(0, 1).toUpperCase();
  const slot = site._sponsorSlot || null;

  return `
    <article class="xhs-card ${slot ? 'is-sponsored' : ''}" data-site-id="${esc(site.id)}" tabindex="0">
      <div class="xhs-media" data-ratio="${esc(site.aspect_ratio || '3:4')}">
        <img src="${esc(site.cover_image)}" alt="${esc(siteTitle(site))}" loading="lazy" onerror="this.src='/images/real/lusion-lab.jpg'" />
        <div class="card-badges">
          <span class="mode-badge ${isHybrid ? 'is-hybrid' : 'is-direct'}">${esc(modeLabel)}</span>
          ${slot ? `<span class="mode-badge is-sponsor">${esc(slot.badge_text || 'Sponsored')}</span>` : ''}
        </div>
        <div class="card-hover-launch">
          <button class="quick-play-btn" data-quick-play="${esc(site.id)}" data-mode="${esc(site.open_mode)}" data-slot-id="${esc(slot?.id || '')}">
            ${esc(isHybrid ? t('previewOrPlay') : t('playNow'))}
          </button>
          <button
            class="quick-save-btn ${site.saved ? 'is-saved' : ''}"
            data-quick-save="${esc(site.id)}"
            aria-label="Save"
          >
            ${site.saved ? '★' : '☆'}
          </button>
        </div>
      </div>

      <div class="xhs-body">
        <h3 class="xhs-title">${esc(siteTitle(site))}</h3>
        <p class="xhs-sub">${esc(slot?.headline || siteSubtitle(site))}</p>
        <div class="xhs-footer">
          <span class="creator-chip">
            <span class="creator-avatar">${esc(initial)}</span>
            <span class="creator-name">${esc(site.creator)}</span>
          </span>
          <button class="like-inline ${site.liked ? 'is-liked' : ''}" data-quick-like="${esc(site.id)}" aria-label="Like">
            <span>${site.liked ? '♥' : '♡'}</span>
            ${site.likes_count > 0 ? `<span>${formatNum(site.likes_count)}</span>` : ''}
          </button>
        </div>
      </div>
    </article>
  `;
}
