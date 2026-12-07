import { api, showToast } from './api.js?v=6';
import { t, getLang, toggleLang, catLabel } from './i18n.js?v=6';
import {
  renderTrendingPanel,
  renderCategoryRail,
  renderCustomFilterDrawer,
  renderTasteStrip,
  renderMasonryBoard
} from './components/masonry.js?v=6';
import { DiscoveryDeckController } from './components/deck.js?v=6';
import { SwipeController } from './components/swipe.js?v=6';
import { RankingsController } from './components/rankings.js?v=6';
import { OverlayController } from './components/detail.js?v=6';
import { StudioController } from './components/studio.js?v=6';

const state = {
  view: 'explore',
  isAdmin: false,
  adminConfigured: false,
  meta: null,
  allSites: [],
  sitesById: new Map(),
  exploreItems: [],
  trendingWindow: 'week',
  trendingByWindow: { week: [], month: [], year: [] },
  trendingDrawerOpen: false,
  activeSlots: [],
  trackedSlotImpressions: new Set(),
  crawlerStatus: null,
  slots: [],
  taste: null,
  filterDrawerOpen: false,
  filters: {
    q: '',
    category: 'all',
    tags: [],
    tagMode: 'all',
    tech: '',
    openMode: 'all',
    source: 'all',
    sort: 'recommended'
  }
};

let deckCtrl;
let swipeCtrl;
let rankingsCtrl;
let overlayCtrl;
let studioCtrl;
let searchDebounce = null;
let resizeDebounce = null;

function applyStaticI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  const search = document.getElementById('globalSearch');
  if (search) search.placeholder = t('searchPlaceholder');

  const langBtn = document.getElementById('langToggleBtn');
  if (langBtn) langBtn.textContent = getLang() === 'zh' ? '中' : 'EN';
}

function getSharedCallbacks() {
  return {
    onLaunch: handleLaunch,
    onOpenDetail: (id) => overlayCtrl.openDetail(id, state.meta?.tagFacets || [], state.allSites),
    onToggleLike: handleToggleLike,
    onToggleSave: handleToggleSave,
    onCatalogChanged: hydrateFromServer,
    getState: () => state
  };
}

function setTrendingDrawer(open) {
  state.trendingDrawerOpen = Boolean(open);
  const drawer = document.getElementById('trendingDrawer');
  const toggleBtn = document.getElementById('trendingToggleBtn');
  if (drawer) {
    drawer.hidden = !state.trendingDrawerOpen;
    drawer.classList.toggle('is-open', state.trendingDrawerOpen);
  }
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', String(state.trendingDrawerOpen));
  }
}

function syncAdminVisibility() {
  const navStudio = document.getElementById('navStudio');
  if (navStudio) navStudio.hidden = !state.isAdmin;
}

function openSubmitModal() {
  const modal = document.getElementById('submitModal');
  const sel = document.getElementById('pubSubCategory');
  const statusEl = document.getElementById('pubSubStatus');
  if (sel && state.meta?.categories) {
    sel.innerHTML = state.meta.categories
      .filter((c) => c.id !== 'all')
      .map((c) => `<option value="${c.id}">${catLabel(c)}</option>`)
      .join('');
  }
  if (statusEl) statusEl.textContent = '';
  modal?.classList.add('is-open');
  modal?.setAttribute('aria-hidden', 'false');
}

function closeSubmitModal() {
  const modal = document.getElementById('submitModal');
  modal?.classList.remove('is-open');
  modal?.setAttribute('aria-hidden', 'true');
}

function openAdminLoginModal() {
  const modal = document.getElementById('adminLoginModal');
  const errEl = document.getElementById('adminLoginError');
  const input = document.getElementById('adminPasswordInput');
  if (errEl) {
    errEl.textContent = state.adminConfigured
      ? ''
      : getLang() === 'zh'
        ? '服务器尚未配置 ADMIN_PASSWORD，请先在 Render 的 Environment 中添加 ADMIN_PASSWORD 变量。'
        : 'ADMIN_PASSWORD is not configured on this server yet. Add it in your Render Environment tab.';
  }
  if (input) input.value = '';
  modal?.classList.add('is-open');
  modal?.setAttribute('aria-hidden', 'false');
  setTimeout(() => input?.focus(), 60);
}

function closeAdminLoginModal() {
  const modal = document.getElementById('adminLoginModal');
  modal?.classList.remove('is-open');
  modal?.setAttribute('aria-hidden', 'true');
}

function handleAdminRoute() {
  if (state.isAdmin) {
    switchView('studio');
  } else {
    openAdminLoginModal();
  }
}

async function init() {
  applyStaticI18n();
  const cb = getSharedCallbacks();

  deckCtrl = new DiscoveryDeckController(cb);
  swipeCtrl = new SwipeController(cb);
  rankingsCtrl = new RankingsController(cb);
  overlayCtrl = new OverlayController(cb);
  studioCtrl = new StudioController(cb);

  bindNavigation();
  bindExploreControls();
  bindPublicSubmitAndAdmin();

  // Lightweight first-party UTM & referrer tracking (zero cookies)
  try {
    const qs = new URLSearchParams(window.location.search);
    const utmSource = qs.get('utm_source') || '';
    let refHost = '';
    if (document.referrer) {
      try {
        const ru = new URL(document.referrer);
        if (ru.hostname !== window.location.hostname) refHost = ru.hostname.replace(/^www\./, '');
      } catch {
        // ignore
      }
    }
    api.trackEvent({ event_type: 'pageview', path: window.location.pathname, utm_source: utmSource, referrer_host: refHost });
  } catch {
    // ignore tracking errors
  }

  await hydrateFromServer();

  const initialHash = window.location.hash.replace('#', '');
  if (initialHash === 'admin' || initialHash === 'studio') {
    handleAdminRoute();
  } else if (['explore', 'swipe', 'rankings'].includes(initialHash)) {
    switchView(initialHash, { skipHash: true });
  }

  window.addEventListener('hashchange', () => {
    const h = window.location.hash.replace('#', '');
    if (h === 'admin' || h === 'studio') handleAdminRoute();
  });

  window.addEventListener('resize', () => {
    clearTimeout(resizeDebounce);
    resizeDebounce = setTimeout(() => {
      if (state.view === 'explore') {
        const feedSlot = state.activeSlots.find((x) => x.placement === 'explore_feed') || null;
        renderMasonryBoard(state.exploreItems, getSharedCallbacks(), { activeFeedSlot: feedSlot });
      }
    }, 150);
  });
}

async function hydrateFromServer() {
  const boot = await api.getBootstrap();
  state.isAdmin = Boolean(boot.isAdmin);
  state.adminConfigured = Boolean(boot.adminConfigured);
  state.meta = boot.meta;
  state.allSites = boot.sites || [];
  state.sitesById = new Map(state.allSites.map((s) => [s.id, s]));
  state.trendingByWindow = boot.trending || { week: [], month: [], year: [] };
  state.activeSlots = boot.activeSlots || [];
  state.crawlerStatus = boot.crawlerStatus || null;
  state.slots = boot.slots || [];
  state.taste = boot.meta?.taste || null;

  syncAdminVisibility();
  updateSavedCountBadge(state.meta?.savedIds?.length || 0);
  renderCurrentView();
}

function renderHeroSpotlightSlot() {
  const mount = document.getElementById('sponsorSpotlightMount');
  if (!mount) return;
  const heroSlot = state.activeSlots.find((x) => x.placement === 'explore_hero');
  if (!heroSlot) {
    mount.hidden = true;
    mount.innerHTML = '';
    return;
  }
  mount.hidden = false;
  const title = getLang() === 'zh' ? (heroSlot.site_title || heroSlot.site_title_en) : (heroSlot.site_title_en || heroSlot.site_title);
  mount.innerHTML = `
    <div class="sponsor-spotlight-bar" data-hero-slot-play="${heroSlot.site_id}" data-slot-id="${heroSlot.id}" role="button" tabindex="0">
      <span class="sponsor-chip">${heroSlot.badge_text || 'Featured Partner'}</span>
      <strong class="sponsor-title">${title}</strong>
      <span class="sponsor-copy">${heroSlot.headline || ''}</span>
      <span class="sponsor-go">${getLang() === 'zh' ? '立即体验 ↗' : 'Try now ↗'}</span>
    </div>
  `;
  mount.onclick = () => handleLaunch(heroSlot.site_id, { preferSandbox: false, slotId: heroSlot.id });
  if (!state.trackedSlotImpressions.has(heroSlot.id)) {
    state.trackedSlotImpressions.add(heroSlot.id);
    api.trackEvent({ event_type: 'slot_impression', slot_id: heroSlot.id, site_id: heroSlot.site_id });
  }
}

function computeFilteredExploreItems() {
  let list = [...state.allSites];
  const f = state.filters;

  if (f.category && f.category !== 'all') {
    list = list.filter((s) => s.category === f.category);
  }
  if (f.openMode && f.openMode !== 'all') {
    list = list.filter((s) => s.open_mode === f.openMode);
  }
  if (f.source && f.source !== 'all') {
    list = list.filter((s) => String(s.source_name || '').toLowerCase() === f.source.toLowerCase());
  }
  if (f.tech) {
    const tq = f.tech.toLowerCase();
    list = list.filter((s) => (s.tech_stack || []).some((x) => x.toLowerCase().includes(tq)));
  }
  if (f.tags.length > 0) {
    list = list.filter((s) => {
      const set = new Set((s.tags || []).map((x) => x.toLowerCase()));
      return f.tagMode === 'any'
        ? f.tags.some((tag) => set.has(tag.toLowerCase()))
        : f.tags.every((tag) => set.has(tag.toLowerCase()));
    });
  }
  if (f.q) {
    const terms = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    list = list.filter((s) => {
      const hay = [
        s.title, s.title_en, s.subtitle, s.subtitle_en,
        s.description, s.description_en, s.creator, s.domain,
        s.category, s.source_name, ...(s.tags || []), ...(s.tech_stack || [])
      ].join(' ').toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  }

  switch (f.sort) {
    case 'hot':
      list.sort((a, b) => (b.hot_score || 0) - (a.hot_score || 0));
      break;
    case 'rising':
      list.sort((a, b) => (b.trend_24h || 0) - (a.trend_24h || 0));
      break;
    case 'newest':
      list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      break;
    case 'most_saved':
      list.sort((a, b) => (b.saves_count || 0) - (a.saves_count || 0));
      break;
    case 'recommended':
    default:
      list.sort((a, b) => (b.personal_score || b.hot_score || 0) - (a.personal_score || a.hot_score || 0));
      break;
  }

  return list;
}

function renderExploreInstant() {
  const cb = getSharedCallbacks();
  deckCtrl?.setSites(state.allSites);
  renderHeroSpotlightSlot();
  renderTrendingPanel(state.trendingByWindow[state.trendingWindow] || [], {
    onOpenDetail: (id) => {
      setTrendingDrawer(false);
      cb.onOpenDetail(id);
    },
    onLaunch: handleLaunch
  });
  renderCategoryRail(state.meta?.categories || [], state.filters.category, onCategoryChange);
  state.exploreItems = computeFilteredExploreItems();
  renderCustomFilterDrawer(state.meta, state.filters, state.exploreItems.length, filterCallbacks());
  renderTasteStrip(state.taste, state.filters.sort, state.meta?.categories || []);
  const feedSlot = state.activeSlots.find((x) => x.placement === 'explore_feed') || null;
  if (feedSlot && !state.trackedSlotImpressions.has(feedSlot.id)) {
    state.trackedSlotImpressions.add(feedSlot.id);
    api.trackEvent({ event_type: 'slot_impression', slot_id: feedSlot.id, site_id: feedSlot.site_id });
  }
  renderMasonryBoard(state.exploreItems, cb, { activeFeedSlot: feedSlot });
}

function renderCurrentView() {
  // Always keep topbar trending preview synced
  renderTrendingPanel(state.trendingByWindow[state.trendingWindow] || [], {
    onOpenDetail: (id) => {
      setTrendingDrawer(false);
      overlayCtrl.openDetail(id, state.meta?.tagFacets || [], state.allSites);
    },
    onLaunch: handleLaunch
  });

  if (state.view === 'explore') {
    renderExploreInstant();
  } else if (state.view === 'swipe') {
    swipeCtrl.load(state.meta?.categories || [], state.allSites);
  } else if (state.view === 'rankings') {
    rankingsCtrl.load(state.allSites);
  } else if (state.view === 'studio') {
    studioCtrl.load(state.meta?.categories || [], {
      crawlerStatus: state.crawlerStatus,
      sites: state.allSites,
      slots: state.slots
    });
  }
}

function bindNavigation() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTrendingDrawer(false);
      switchView(btn.dataset.nav);
    });
  });

  document.getElementById('brandHome')?.addEventListener('click', (e) => {
    e.preventDefault();
    setTrendingDrawer(false);
    switchView('explore');
  });

  document.getElementById('trendingToggleBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setTrendingDrawer(!state.trendingDrawerOpen);
  });

  document.getElementById('closeTrendingDrawer')?.addEventListener('click', () => {
    setTrendingDrawer(false);
  });

  document.addEventListener('click', (e) => {
    if (!state.trendingDrawerOpen) return;
    const drawer = document.getElementById('trendingDrawer');
    const toggleBtn = document.getElementById('trendingToggleBtn');
    if (drawer && !drawer.contains(e.target) && toggleBtn && !toggleBtn.contains(e.target)) {
      setTrendingDrawer(false);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.trendingDrawerOpen) {
      setTrendingDrawer(false);
    }
  });

  document.getElementById('publicSubmitBtn')?.addEventListener('click', () => {
    setTrendingDrawer(false);
    openSubmitModal();
  });

  document.getElementById('emptySubmitBtn')?.addEventListener('click', () => {
    openSubmitModal();
  });

  document.getElementById('savedDrawerBtn')?.addEventListener('click', () => {
    overlayCtrl.openSavedDrawer(state.meta?.categories || [], state.allSites, state.taste);
  });

  document.getElementById('langToggleBtn')?.addEventListener('click', () => {
    toggleLang();
    applyStaticI18n();
    renderCurrentView();
  });

  const searchInput = document.getElementById('globalSearch');
  searchInput?.addEventListener('input', () => {
    state.filters.q = searchInput.value.trim();
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      if (state.view !== 'explore') switchView('explore');
      else renderExploreInstant();
    }, 100);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
      e.preventDefault();
      handleAdminRoute();
      return;
    }
    if (e.key === 'Escape') {
      closeSubmitModal();
      closeAdminLoginModal();
    }
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      searchInput?.focus();
    }
  });
}

function bindPublicSubmitAndAdmin() {
  const submitModal = document.getElementById('submitModal');
  document.getElementById('closeSubmitModal')?.addEventListener('click', closeSubmitModal);
  submitModal?.addEventListener('click', (e) => {
    if (e.target === submitModal) closeSubmitModal();
  });

  document.getElementById('publicSubmitForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('pubSubStatus');
    const btn = document.getElementById('pubSubSubmitBtn');
    const payload = {
      url: document.getElementById('pubSubUrl').value.trim(),
      title: document.getElementById('pubSubTitle').value.trim(),
      category: document.getElementById('pubSubCategory').value,
      subtitle: document.getElementById('pubSubSubtitle').value.trim(),
      creator: document.getElementById('pubSubCreator').value.trim(),
      website_confirm: document.getElementById('pubSubHoneypot')?.value || ''
    };
    btn.disabled = true;
    if (statusEl) {
      statusEl.style.color = 'var(--ink-secondary)';
      statusEl.textContent = getLang() === 'zh' ? '正在执行自动安全检测…' : 'Running safety check…';
    }
    try {
      await api.submitCommunitySite(payload);
      e.target.reset();
      closeSubmitModal();
      showToast(t('publicSubmitSuccess'));
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = 'var(--coral)';
        statusEl.textContent = err.message;
      }
    } finally {
      btn.disabled = false;
    }
  });

  // Self-serve Sponsor & Ad Slot Inquiry Modal
  const sponsorModal = document.getElementById('sponsorModal');
  const closeSponsor = () => {
    sponsorModal?.classList.remove('is-open');
    sponsorModal?.setAttribute('aria-hidden', 'true');
  };
  document.getElementById('openSponsorModalBtn')?.addEventListener('click', () => {
    const spStatus = document.getElementById('spStatus');
    if (spStatus) spStatus.textContent = '';
    sponsorModal?.classList.add('is-open');
    sponsorModal?.setAttribute('aria-hidden', 'false');
  });
  document.getElementById('closeSponsorModal')?.addEventListener('click', closeSponsor);
  sponsorModal?.addEventListener('click', (e) => {
    if (e.target === sponsorModal) closeSponsor();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSponsor();
  });

  document.getElementById('sponsorInquiryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('spSubmitBtn');
    const st = document.getElementById('spStatus');
    btn.disabled = true;
    if (st) st.textContent = '';
    try {
      await api.submitSponsorInquiry({
        company: document.getElementById('spCompany').value.trim(),
        contact_email: document.getElementById('spEmail').value.trim(),
        site_url: document.getElementById('spUrl').value.trim(),
        package_id: document.getElementById('spPackage').value,
        notes: document.getElementById('spNotes').value.trim(),
        website_confirm: document.getElementById('spHoneypot')?.value || ''
      });
      e.target.reset();
      closeSponsor();
      showToast(getLang() === 'zh' ? '合作意向已收到，站长会尽快联系你 ✓' : 'Inquiry received! We will get back to you shortly ✓');
    } catch (err) {
      if (st) {
        st.style.color = 'var(--coral)';
        st.textContent = err.message;
      }
    } finally {
      btn.disabled = false;
    }
  });

  const adminModal = document.getElementById('adminLoginModal');
  document.getElementById('closeAdminLoginModal')?.addEventListener('click', () => {
    closeAdminLoginModal();
    if (window.location.hash === '#admin' || window.location.hash === '#studio') {
      history.replaceState(null, '', '#explore');
    }
  });
  adminModal?.addEventListener('click', (e) => {
    if (e.target === adminModal) closeAdminLoginModal();
  });

  document.getElementById('adminLoginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = document.getElementById('adminPasswordInput').value;
    const errEl = document.getElementById('adminLoginError');
    if (errEl) errEl.textContent = '';
    try {
      await api.adminLogin(pwd);
      closeAdminLoginModal();
      await hydrateFromServer();
      switchView('studio');
      showToast(getLang() === 'zh' ? '已登录站长后台 ✓' : 'Signed in to Owner Console ✓');
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    }
  });

  document.getElementById('adminLogoutBtn')?.addEventListener('click', async () => {
    await api.adminLogout().catch(() => {});
    state.isAdmin = false;
    state.crawlerStatus = null;
    state.slots = [];
    syncAdminVisibility();
    switchView('explore');
    showToast(getLang() === 'zh' ? '已安全退出站长后台' : 'Signed out of Owner Console');
  });
}

function filterCallbacks() {
  return {
    onToggleTag(tagId) {
      const idx = state.filters.tags.indexOf(tagId);
      if (idx >= 0) state.filters.tags.splice(idx, 1);
      else state.filters.tags.push(tagId);
      renderExploreInstant();
    },
    onToggleTech(techName) {
      state.filters.tech = state.filters.tech === techName ? '' : techName;
      renderExploreInstant();
    },
    onRemoveFilter(type, val) {
      if (type === 'tag') state.filters.tags = state.filters.tags.filter((x) => x !== val);
      if (type === 'tech') state.filters.tech = '';
      if (type === 'openMode') state.filters.openMode = 'all';
      if (type === 'source') state.filters.source = 'all';
      renderExploreInstant();
    }
  };
}

function bindExploreControls() {
  document.getElementById('trendingTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-window]');
    if (!btn) return;
    state.trendingWindow = btn.dataset.window;
    document.querySelectorAll('#trendingTabs .seg-tab').forEach((el) =>
      el.classList.toggle('is-active', el.dataset.window === state.trendingWindow)
    );
    renderTrendingPanel(state.trendingByWindow[state.trendingWindow] || [], {
      onOpenDetail: (id) => overlayCtrl.openDetail(id, state.meta?.tagFacets || [], state.allSites),
      onLaunch: handleLaunch
    });
    // Silent live refresh if network available
    api.getTrending(state.trendingWindow)
      .then((res) => {
        if (res?.items?.length) {
          state.trendingByWindow[state.trendingWindow] = res.items;
          if (state.view === 'explore') {
            renderTrendingPanel(res.items, {
              onOpenDetail: (id) => overlayCtrl.openDetail(id, state.meta?.tagFacets || [], state.allSites),
              onLaunch: handleLaunch
            });
          }
        }
      })
      .catch(() => {});
  });

  document.getElementById('toggleFilterDrawer')?.addEventListener('click', (e) => {
    state.filterDrawerOpen = !state.filterDrawerOpen;
    const drawer = document.getElementById('filterDrawer');
    if (drawer) drawer.hidden = !state.filterDrawerOpen;
    e.currentTarget.setAttribute('aria-expanded', String(state.filterDrawerOpen));
  });

  document.getElementById('tagModeToggle')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tag-mode]');
    if (!btn) return;
    state.filters.tagMode = btn.dataset.tagMode;
    renderExploreInstant();
  });

  document.getElementById('modeChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-mode]');
    if (!btn) return;
    state.filters.openMode = btn.dataset.openMode;
    renderExploreInstant();
  });

  document.getElementById('sourceChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-source]');
    if (!btn) return;
    state.filters.source = btn.dataset.source;
    renderExploreInstant();
  });

  document.getElementById('sortSelect')?.addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    renderExploreInstant();
  });

  const resetAll = () => {
    state.filters = {
      q: '',
      category: 'all',
      tags: [],
      tagMode: 'all',
      tech: '',
      openMode: 'all',
      source: 'all',
      sort: 'recommended'
    };
    const s = document.getElementById('globalSearch');
    if (s) s.value = '';
    const sortEl = document.getElementById('sortSelect');
    if (sortEl) sortEl.value = 'recommended';
    renderExploreInstant();
  };

  document.getElementById('resetFiltersBtn')?.addEventListener('click', resetAll);
  document.getElementById('clearDrawerFilters')?.addEventListener('click', resetAll);
}

function onCategoryChange(categoryId) {
  state.filters.category = categoryId;
  renderExploreInstant();
}

function switchView(nextView, { skipHash = false } = {}) {
  if (nextView === 'studio' && !state.isAdmin) {
    openAdminLoginModal();
    return;
  }
  if (state.view === 'swipe' && nextView !== 'swipe') {
    swipeCtrl.pause();
  }
  state.view = nextView;
  document.body.dataset.view = nextView;
  if (!skipHash) history.replaceState(null, '', `#${nextView}`);

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === nextView);
  });

  document.getElementById('viewExplore')?.classList.toggle('is-active', nextView === 'explore');
  document.getElementById('viewSwipe')?.classList.toggle('is-active', nextView === 'swipe');
  document.getElementById('viewRankings')?.classList.toggle('is-active', nextView === 'rankings');
  document.getElementById('viewStudio')?.classList.toggle('is-active', nextView === 'studio');

  renderCurrentView();
}

async function handleLaunch(siteId, { preferSandbox = false, slotId = '' } = {}) {
  const site = state.sitesById.get(siteId);
  if (!site) return;

  site.plays_count = (site.plays_count || 0) + 1;
  api.trackEvent({ event_type: 'outbound_play', site_id: site.id, slot_id: slotId || '' });
  if (slotId) {
    api.trackEvent({ event_type: 'slot_click', site_id: site.id, slot_id: slotId });
  }
  api.interact(site.id, 'play_click', slotId)
    .then((res) => {
      if (res?.site) syncSiteEverywhere(res.site, res.taste, res.savedIds);
    })
    .catch(() => {});

  if (preferSandbox && site.open_mode === 'hybrid') {
    overlayCtrl.openSandbox(site);
    return;
  }

  let targetUrl = site.url;
  try {
    const u = new URL(site.url);
    if (!u.searchParams.has('ref')) u.searchParams.set('ref', 'playdeck');
    targetUrl = u.toString();
  } catch {
    // keep raw url
  }
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
  showToast(t('toastLaunched'));
}

function syncSiteEverywhere(updatedSite, taste, savedIds) {
  state.sitesById.set(updatedSite.id, updatedSite);
  state.allSites = state.allSites.map((x) => (x.id === updatedSite.id ? { ...x, ...updatedSite } : x));
  if (taste) state.taste = taste;
  if (savedIds) updateSavedCountBadge(savedIds.length);
  swipeCtrl.syncItemState(updatedSite);
}

async function handleToggleLike(siteId) {
  const existing = state.sitesById.get(siteId);
  if (!existing) return null;
  const nextLiked = !existing.liked;
  const optimistic = {
    ...existing,
    liked: nextLiked,
    likes_count: Math.max(0, (existing.likes_count || 0) + (nextLiked ? 1 : -1))
  };
  syncSiteEverywhere(optimistic);
  if (state.view === 'explore') renderExploreInstant();
  if (nextLiked) showToast(t('toastLiked'));

  try {
    const res = await api.interact(siteId, nextLiked ? 'like' : 'unlike');
    if (res?.site) {
      syncSiteEverywhere(res.site, res.taste, res.savedIds);
      if (state.view === 'explore') renderExploreInstant();
      return res.site;
    }
  } catch {
    // keep optimistic local state smoothly
  }
  return optimistic;
}

async function handleToggleSave(siteId) {
  const existing = state.sitesById.get(siteId);
  if (!existing) return null;
  const nextSaved = !existing.saved;
  const optimistic = {
    ...existing,
    saved: nextSaved,
    saves_count: Math.max(0, (existing.saves_count || 0) + (nextSaved ? 1 : -1))
  };
  syncSiteEverywhere(optimistic);
  updateSavedCountBadge(state.allSites.filter((s) => s.saved).length);
  if (state.view === 'explore') renderExploreInstant();
  showToast(nextSaved ? t('toastSaved') : t('toastUnsaved'));

  try {
    const res = await api.interact(siteId, nextSaved ? 'save' : 'unsave');
    if (res?.site) {
      syncSiteEverywhere(res.site, res.taste, res.savedIds);
      if (state.view === 'explore') renderExploreInstant();
      return res.site;
    }
  } catch {
    // keep optimistic local state smoothly
  }
  return optimistic;
}

function updateSavedCountBadge(count) {
  const el = document.getElementById('savedCountBadge');
  if (el) el.textContent = String(count);
}

init().catch((err) => {
  console.error('Init failed:', err);
});
