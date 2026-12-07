const SESSION_KEY = 'playdeck_session_id';

export function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = 'pd_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNum(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

export function showToast(message) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

async function req(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { credentials: 'same-origin', ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  getBootstrap() {
    return req(`/api/bootstrap?sessionId=${encodeURIComponent(getSessionId())}`);
  },
  adminStatus() {
    return req('/api/admin/status');
  },
  adminLogin(password) {
    return req('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password })
    });
  },
  adminLogout() {
    return req('/api/admin/logout', { method: 'POST' });
  },
  submitCommunitySite(payload) {
    return req('/api/submissions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  submitSponsorInquiry(payload) {
    return req('/api/sponsor-inquiries', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  trackEvent(payload) {
    return req('/api/track', {
      method: 'POST',
      body: JSON.stringify(payload)
    }).catch(() => {});
  },
  updateInquiryStatus(id, status) {
    return req(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  },
  getMeta() {
    return req(`/api/meta?sessionId=${encodeURIComponent(getSessionId())}`);
  },
  getTrending(windowName = 'week') {
    return req(`/api/trending?window=${encodeURIComponent(windowName)}&limit=8`);
  },
  getSites(params = {}) {
    const clean = { sessionId: getSessionId() };
    for (const [k, v] of Object.entries(params)) {
      if (Array.isArray(v)) {
        if (v.length) clean[k] = v.join(',');
      } else if (v !== undefined && v !== null && v !== '') {
        clean[k] = String(v);
      }
    }
    return req(`/api/sites?${new URLSearchParams(clean).toString()}`);
  },
  getSwipeFeed(category = 'all') {
    const qs = new URLSearchParams({ sessionId: getSessionId(), category });
    return req(`/api/feed/swipe?${qs.toString()}`);
  },
  getRankings(board = 'hot') {
    const qs = new URLSearchParams({ sessionId: getSessionId(), board });
    return req(`/api/rankings?${qs.toString()}`);
  },
  getSiteDetail(id) {
    return req(`/api/sites/${encodeURIComponent(id)}?sessionId=${encodeURIComponent(getSessionId())}`);
  },
  interact(id, action, slotId = '') {
    return req(`/api/sites/${encodeURIComponent(id)}/interact`, {
      method: 'POST',
      body: JSON.stringify({ action, sessionId: getSessionId(), slotId })
    });
  },
  addReview(id, payload) {
    return req(`/api/sites/${encodeURIComponent(id)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  getCrawlerStatus() {
    return req('/api/crawler/status');
  },
  runCrawler(payload = {}) {
    return req('/api/crawler/run', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  runHealthPatrol(limit = 20) {
    return req('/api/crawler/health-check', {
      method: 'POST',
      body: JSON.stringify({ limit })
    });
  },
  probeUrl(url) {
    return req('/api/ingest/probe', {
      method: 'POST',
      body: JSON.stringify({ url })
    });
  },
  createSite(payload) {
    return req('/api/sites', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  batchImport(items) {
    return req('/api/sites/batch', {
      method: 'POST',
      body: JSON.stringify({ items })
    });
  },
  updateSite(id, payload) {
    return req(`/api/sites/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },
  deleteSite(id) {
    return req(`/api/sites/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },
  getAdminOverview() {
    return req('/api/admin/overview');
  },
  updateSlot(id, payload) {
    return req(`/api/admin/slots/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  }
};
