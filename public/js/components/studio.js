import { api, esc, formatNum, showToast } from '../api.js?v=6';
import { t, catLabel, getLang, siteTitle } from '../i18n.js?v=6';

const COVER_PRESETS = [
  { label: 'Slow Roads (Live)', url: '/images/real/slow-roads.jpg' },
  { label: 'Fly.pieter.com (Live)', url: '/images/real/fly-pieter.jpg' },
  { label: 'Bruno Simon 3D (Live)', url: '/images/real/bruno-simon.jpg' },
  { label: 'WebGL Fluid (Live)', url: '/images/real/webgl-fluid.jpg' },
  { label: 'PolyTrack (Live)', url: '/images/real/polytrack.jpg' },
  { label: 'Lusion Lab (Live)', url: '/images/real/lusion-lab.jpg' }
];

const SAMPLE_URLS = [
  { label: 'Three.js Examples', url: 'https://threejs.org/examples/' },
  { label: 'Neal.fun Deep Sea', url: 'https://neal.fun/deep-sea/' },
  { label: 'Silk Generative Art', url: 'https://weavesilk.com/' }
];

export class StudioController {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.activeTab = 'radar';
    this.lastProbe = null;
    this.categories = [];
    this.bodyEl = document.getElementById('studioBody');
    this.tabsEl = document.getElementById('studioTabs');

    this.tabsEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-studio-tab]');
      if (!btn) return;
      this.setTab(btn.dataset.studioTab);
    });
  }

  setTab(tab) {
    this.activeTab = tab;
    this.tabsEl?.querySelectorAll('.seg-tab').forEach((el) =>
      el.classList.toggle('is-active', el.dataset.studioTab === tab)
    );
    this.render();
  }

  async load(categories, snapshot = null) {
    if (categories) this.categories = categories.filter((c) => c.id !== 'all');
    if (snapshot) this.snapshot = snapshot;
    await this.render();
  }

  async render() {
    if (!this.bodyEl) return;
    if (this.activeTab === 'radar') {
      await this.renderRadarTab();
    } else if (this.activeTab === 'ingest') {
      this.renderIngestTab();
    } else if (this.activeTab === 'catalog') {
      await this.renderCatalogTab();
    } else {
      await this.renderMonetizationTab();
    }
  }

  renderRadarTab() {
    if (this.snapshot?.crawlerStatus) {
      this.renderRadarMarkup(this.snapshot.crawlerStatus);
    }
    api.getCrawlerStatus()
      .then((live) => {
        if (live?.sources?.length) {
          if (this.snapshot) this.snapshot.crawlerStatus = live;
          if (this.activeTab === 'radar') this.renderRadarMarkup(live);
        }
      })
      .catch(() => {});
  }

  renderRadarMarkup(data) {
    if (!data || !this.bodyEl) return;
    const zh = getLang() === 'zh';
    const h = data.healthSummary || { healthy: 0, degraded: 0, offline: 0, total: 0 };

    this.bodyEl.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-card">
          <div class="kpi-num" style="color:var(--lime);">${data.sources.length}</div>
          <div class="kpi-name">${zh ? '免费开源数据源 ($0)' : 'Free open sources ($0)'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-num">${data.scheduleHours}h</div>
          <div class="kpi-name">${zh ? '自动定时同步周期' : 'Auto-sync cadence'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-num" style="color:var(--mint);">${h.healthy || 0} / ${h.total || 0}</div>
          <div class="kpi-name">${esc(t('healthyLbl'))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-num">${data.recentRuns.length}</div>
          <div class="kpi-name">${zh ? '累计自动抓取次数' : 'Logged crawl runs'}</div>
        </div>
      </div>

      <div class="studio-panel" style="margin-bottom:20px;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <div>
            <h3>${esc(t('radarTitle'))}</h3>
            <p class="muted-text" style="max-width:68ch;">${esc(t('radarDesc'))}</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn-lime" id="runLiveCrawlBtn">${esc(t('syncNowBtn'))}</button>
            <button class="btn-chrome" id="runHealthPatrolBtn">${esc(t('patrolBtn'))}</button>
          </div>
        </div>

        <div class="source-grid">
          ${data.sources
            .map(
              (s) => `
              <div class="source-card">
                <div class="source-card-top">
                  <strong style="font-size:0.92rem;">${esc(zh ? s.name_zh : s.name)}</strong>
                  <span class="source-pill-free">${esc(s.cost)}</span>
                </div>
                <p class="muted-text" style="margin:0;line-height:1.5;">${esc(zh ? s.desc_zh : s.desc)}</p>
                <div style="font-family:var(--font-mono);font-size:0.74rem;color:var(--ink-muted);margin-top:4px;">
                  ${esc(s.cadence)} · ${zh ? '免 Key 公开接口' : 'No API key required'}
                </div>
              </div>
            `
            )
            .join('')}
        </div>

        <div id="liveCrawlOutput" hidden class="probe-report"></div>
      </div>

      <div class="studio-panel" style="overflow-x:auto;">
        <h3>${esc(t('recentRunsTitle'))}</h3>
        ${
          data.recentRuns.length === 0
            ? `<p class="muted-text" style="margin-top:10px;">${esc(t('noRunsYet'))}</p>`
            : `
            <table class="cms-table" style="margin-top:12px;">
              <thead>
                <tr>
                  <th>${zh ? '时间' : 'Timestamp'}</th>
                  <th>${zh ? '触发方式' : 'Trigger'}</th>
                  <th>${zh ? '发现候选' : 'Candidates'}</th>
                  <th>${zh ? '新增入库' : 'Imported'}</th>
                  <th>${zh ? '去重跳过' : 'Skipped'}</th>
                  <th>${zh ? '耗时' : 'Duration'}</th>
                </tr>
              </thead>
              <tbody>
                ${data.recentRuns
                  .map(
                    (r) => `
                    <tr>
                      <td style="font-family:var(--font-mono);font-size:0.78rem;">${esc(new Date(r.created_at).toLocaleString())}</td>
                      <td><span class="mini-tag">${esc(r.trigger_type)}</span></td>
                      <td style="font-family:var(--font-mono);">${r.candidates_found}</td>
                      <td style="font-family:var(--font-mono);color:var(--lime);font-weight:700;">+${r.newly_imported}</td>
                      <td style="font-family:var(--font-mono);">${r.skipped_existing}</td>
                      <td style="font-family:var(--font-mono);">${r.duration_ms}ms</td>
                    </tr>
                  `
                  )
                  .join('')}
              </tbody>
            </table>
          `
        }
      </div>
    `;

    document.getElementById('runLiveCrawlBtn').onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = t('syncingBtn');
      try {
        const res = await api.runCrawler({ maxImport: 5, autoPublish: true });
        const out = document.getElementById('liveCrawlOutput');
        if (out) {
          out.hidden = false;
          out.innerHTML = `
            <div class="probe-report-head">
              <strong>${zh ? '全网免费抓取完成' : 'Live free crawl completed'}</strong>
              <span class="status-pill is-ok">+${res.newlyImported} ${zh ? '个新站点入库' : 'new sites'} · ${res.durationMs}ms</span>
            </div>
            <p class="muted-text" style="margin:0;">
              ${
                zh
                  ? `共扫描到 ${res.candidatesFound} 条候选外链，自动去重跳过 ${res.skippedExisting} 条。`
                  : `Scanned ${res.candidatesFound} external links, deduplicated ${res.skippedExisting} existing sites.`
              }
            </p>
            ${
              res.importedSites?.length
                ? `<div class="header-kv">${res.importedSites
                    .map((x) => `<div>+ ${esc(x.title)} (${esc(x.domain)}) · ${esc(x.source)} · ${esc(x.open_mode)}</div>`)
                    .join('')}</div>`
                : ''
            }
          `;
        }
        showToast(
          zh
            ? `自动抓取完成：新增 ${res.newlyImported} 个热点站点！`
            : `Auto-crawl complete: +${res.newlyImported} new hot sites!`
        );
        await this.callbacks.onCatalogChanged();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = t('syncNowBtn');
      }
    };

    document.getElementById('runHealthPatrolBtn').onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = t('patrollingBtn');
      try {
        const res = await api.runHealthPatrol(16);
        showToast(
          zh
            ? `巡检完成：${res.healthy} 个正常，${res.degraded} 个波动，${res.archived} 个自动下架`
            : `Health patrol: ${res.healthy} healthy, ${res.degraded} degraded, ${res.archived} archived`
        );
        await this.renderRadarTab();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = t('patrolBtn');
      }
    };
  }

  renderIngestTab() {
    const p = this.lastProbe;
    const zh = getLang() === 'zh';

    this.bodyEl.innerHTML = `
      <div class="studio-grid">
        <div class="studio-panel">
          <h3>${esc(t('probeTitle'))}</h3>
          <p class="muted-text">${esc(t('probeDesc'))}</p>

          <div class="probe-bar">
            <input
              type="url"
              id="probeUrlInput"
              class="input-field"
              placeholder="https://weavesilk.com/"
              value="${esc(p?.url || '')}"
            />
            <button class="btn-lime" id="runProbeBtn">${esc(t('probeBtn'))}</button>
          </div>

          <div class="sample-url-row">
            <span>${esc(t('probeSamples'))}</span>
            ${SAMPLE_URLS.map(
              (s) => `<button type="button" class="sample-chip" data-sample-url="${esc(s.url)}">${esc(s.label)}</button>`
            ).join('')}
          </div>

          <div id="probeResultArea">
            ${p ? this.probeReportHTML(p) : ''}
          </div>
        </div>

        <div class="studio-panel">
          <h3>${esc(t('formTitle'))}</h3>
          <form id="ingestCreateForm" class="form-grid" style="margin-top:14px;">
            <div class="form-group is-full">
              <label for="fUrl">URL *</label>
              <input class="input-field" id="fUrl" required placeholder="https://..." value="${esc(p?.url || '')}" />
            </div>
            <div class="form-group">
              <label for="fTitle">${zh ? '标题 *' : 'Title *'}</label>
              <input class="input-field" id="fTitle" required value="${esc(p?.title || '')}" />
            </div>
            <div class="form-group">
              <label for="fCreator">${zh ? '创作者' : 'Creator'}</label>
              <input class="input-field" id="fCreator" value="${esc(p?.creator || '')}" />
            </div>
            <div class="form-group is-full">
              <label for="fSubtitle">${zh ? '一句话介绍 *' : 'Short hook *'}</label>
              <input class="input-field" id="fSubtitle" required value="${esc(p?.subtitle || '')}" />
            </div>
            <div class="form-group">
              <label for="fCategory">${zh ? '分类' : 'Category'}</label>
              <select class="select-field" id="fCategory">
                ${this.categories
                  .map(
                    (c) => `<option value="${esc(c.id)}" ${p?.category === c.id ? 'selected' : ''}>${esc(catLabel(c))}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="fOpenMode">${zh ? '打开模式' : 'Launch mode'}</label>
              <select class="select-field" id="fOpenMode">
                <option value="direct" ${p?.recommended_open_mode !== 'hybrid' ? 'selected' : ''}>${esc(t('modeDirect'))}</option>
                <option value="hybrid" ${p?.recommended_open_mode === 'hybrid' ? 'selected' : ''}>${esc(t('modeHybrid'))}</option>
              </select>
            </div>
            <div class="form-group">
              <label for="fTech">${zh ? '渲染技术栈' : 'Tech stack'}</label>
              <input class="input-field" id="fTech" value="${esc((p?.tech_stack || ['Three.js', 'WebGL']).join(', '))}" />
            </div>
            <div class="form-group">
              <label for="fTags">${zh ? '标签 ID（如 chill, physics）' : 'Tags (e.g. chill, physics)'}</label>
              <input class="input-field" id="fTags" value="quick-play, chill" />
            </div>
            <div class="form-group">
              <label for="fCoverPreset">${zh ? '封面图' : 'Cover artwork'}</label>
              <select class="select-field" id="fCoverPreset">
                ${p?.detected_og_image ? `<option value="${esc(p.detected_og_image)}">OG Image (${esc(p.domain)})</option>` : ''}
                ${COVER_PRESETS.map((c) => `<option value="${esc(c.url)}">${esc(c.label)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="fVideoUrl">${zh ? '演示短视频 URL（选填 MP4/WebM）' : 'Preview clip URL (optional MP4/WebM)'}</label>
              <input class="input-field" id="fVideoUrl" placeholder="https://.../clip.mp4" />
            </div>
            <div class="form-group is-full">
              <label for="fDesc">${zh ? '详细描述' : 'Description'}</label>
              <textarea class="textarea-field" id="fDesc">${esc(p?.description || '')}</textarea>
            </div>
            <div class="form-group is-full" style="flex-direction:row;justify-content:flex-end;">
              <button type="submit" class="btn-lime">${esc(t('publishBtn'))}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-sample-url]').forEach((btn) => {
      btn.onclick = () => {
        document.getElementById('probeUrlInput').value = btn.dataset.sampleUrl;
        this.runProbe();
      };
    });

    document.getElementById('runProbeBtn').onclick = () => this.runProbe();
    document.getElementById('ingestCreateForm').onsubmit = (e) => this.handleCreateSubmit(e);
  }

  probeReportHTML(p) {
    const isHybrid = p.recommended_open_mode === 'hybrid';
    return `
      <div class="probe-report">
        <div class="probe-report-head">
          <strong>${esc(p.domain)}</strong>
          <span class="status-pill ${p.fetchMode === 'live' ? 'is-ok' : 'is-warn'}">
            ${p.fetchMode === 'live' ? `HTTP ${p.httpStatus} · ${p.latencyMs}ms` : `Fallback · ${p.latencyMs}ms`}
          </span>
        </div>
        <p style="margin:0 0 8px;color:var(--ink-secondary);">${esc(p.frame_policy_note)}</p>
        <div class="header-kv">
          <div><strong>X-Frame-Options:</strong> ${esc(p.headers_inspected?.['x-frame-options'] || '-')}</div>
          <div><strong>CSP:</strong> ${esc(p.headers_inspected?.['content-security-policy'] || '-')}</div>
          <div><strong>Stack:</strong> ${esc((p.tech_stack || []).join(' · '))} · <strong>Mode:</strong> ${isHybrid ? 'Hybrid' : 'Direct'}</div>
        </div>
      </div>
    `;
  }

  async runProbe() {
    const input = document.getElementById('probeUrlInput');
    const btn = document.getElementById('runProbeBtn');
    const url = input.value.trim();
    if (!url) return;
    btn.disabled = true;
    btn.textContent = t('probingBtn');
    try {
      this.lastProbe = await api.probeUrl(url);
      this.renderIngestTab();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
      btn.textContent = t('probeBtn');
    }
  }

  async handleCreateSubmit(e) {
    e.preventDefault();
    const payload = {
      url: document.getElementById('fUrl').value.trim(),
      title: document.getElementById('fTitle').value.trim(),
      title_en: document.getElementById('fTitle').value.trim(),
      creator: document.getElementById('fCreator').value.trim(),
      subtitle: document.getElementById('fSubtitle').value.trim(),
      subtitle_en: document.getElementById('fSubtitle').value.trim(),
      category: document.getElementById('fCategory').value,
      open_mode: document.getElementById('fOpenMode').value,
      tech_stack: document.getElementById('fTech').value,
      tags: document.getElementById('fTags').value,
      cover_image: document.getElementById('fCoverPreset').value,
      preview_video_url: document.getElementById('fVideoUrl').value.trim(),
      description: document.getElementById('fDesc').value.trim(),
      description_en: document.getElementById('fDesc').value.trim(),
      frame_policy_note: this.lastProbe?.frame_policy_note || ''
    };

    try {
      const res = await api.createSite(payload);
      this.lastProbe = null;
      showToast(`+ ${siteTitle(res.site)}`);
      await this.callbacks.onCatalogChanged();
      this.setTab('catalog');
    } catch (err) {
      showToast(err.message);
    }
  }

  async renderCatalogTab() {
    let data = null;
    try {
      data = await api.getAdminOverview();
    } catch {
      const sites = this.snapshot?.sites || [];
      data = {
        sites,
        totals: {
          published: sites.filter((s) => s.status === 'published').length,
          pending: sites.filter((s) => s.status === 'pending').length,
          direct: sites.filter((s) => s.open_mode === 'direct').length,
          hybrid: sites.filter((s) => s.open_mode === 'hybrid').length,
          plays: sites.reduce((sum, s) => sum + (s.plays_count || 0), 0)
        }
      };
    }
    const { totals, sites } = data;
    const zh = getLang() === 'zh';

    const sampleBatchJson = JSON.stringify(
      [
        {
          title: 'Patatap 视听合成器',
          title_en: 'Patatap',
          subtitle: '敲击键盘触发极简几何动画与电子节拍',
          subtitle_en: 'Portable animation and sound kit triggered right from your keyboard',
          url: 'https://patatap.com/',
          creator: 'Jono Brandel',
          category: 'physics-art',
          tech_stack: ['WebGL', 'Web Audio'],
          tags: ['audio-visual', 'quick-play'],
          open_mode: 'direct',
          cover_image: '/images/real/webgl-fluid.jpg'
        }
      ],
      null,
      2
    );

    this.bodyEl.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-card"><div class="kpi-num">${totals.published}</div><div class="kpi-name">${zh ? '已上架' : 'Published'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${totals.pending}</div><div class="kpi-name">${zh ? '待审核' : 'Pending'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${totals.direct} / ${totals.hybrid}</div><div class="kpi-name">${zh ? '直链 / 混合' : 'Direct / Hybrid'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${formatNum(totals.plays)}</div><div class="kpi-name">${zh ? '总导流点击' : 'Total plays'}</div></div>
      </div>

      <div class="studio-panel" style="margin-bottom:20px;overflow-x:auto;">
        <h3>${zh ? '全站收录库 (SQLite)' : 'Indexed catalog (SQLite)'}</h3>
        <table class="cms-table" style="margin-top:12px;">
          <thead>
            <tr>
              <th>${zh ? '作品' : 'Site'}</th>
              <th>${zh ? '来源' : 'Source'}</th>
              <th>${zh ? '打开模式' : 'Mode'}</th>
              <th>${zh ? '健康度' : 'Health'}</th>
              <th>${zh ? '管理' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            ${sites
              .map(
                (s) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong>${esc(siteTitle(s))}</strong>
                      ${s.status === 'pending' ? `<span class="status-pill is-warn">${zh ? '待审核' : 'Pending'}</span>` : ''}
                    </div>
                    <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="muted-text" style="font-family:var(--font-mono);font-size:0.74rem;text-decoration:underline;">${esc(s.domain)} ↗</a>
                    ${s.safety_notes ? `<div class="muted-text" style="font-size:0.72rem;margin-top:2px;">🛡️ ${s.safety_score ?? 100}/100 · ${esc(s.safety_notes)}</div>` : ''}
                  </td>
                  <td><span class="mini-tag">${esc(s.source_name || 'Curated')}</span></td>
                  <td>
                    <button class="f-chip ${s.open_mode === 'hybrid' ? 'is-active' : ''}" data-cms-mode="${esc(s.id)}" data-cur="${esc(s.open_mode)}">
                      ${esc(s.open_mode === 'hybrid' ? t('cardHybrid') : t('cardDirect'))}
                    </button>
                  </td>
                  <td>
                    <span class="status-pill ${(s.safety_score ?? 100) >= 75 && s.health_status === 'healthy' ? 'is-ok' : 'is-warn'}">
                      ${s.status === 'pending' ? `🛡️ ${s.safety_score ?? 100}` : esc(s.health_status || 'healthy')}
                    </span>
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button class="f-chip ${s.status === 'pending' ? 'is-active' : ''}" data-cms-status="${esc(s.id)}" data-cur="${esc(s.status)}">
                        ${s.status === 'published' ? (zh ? '下架' : 'Hide') : (zh ? '通过上架' : 'Approve')}
                      </button>
                      <button class="f-chip" data-cms-del="${esc(s.id)}" style="color:var(--coral);">${zh ? '删除' : 'Delete'}</button>
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="studio-panel">
        <h3>${zh ? '批量 JSON 导入' : 'Batch JSON import'}</h3>
        <textarea id="batchJsonInput" class="textarea-field" style="min-height:150px;margin-top:10px;font-family:var(--font-mono);font-size:0.78rem;">${esc(sampleBatchJson)}</textarea>
        <div style="display:flex;justify-content:flex-end;margin-top:10px;">
          <button class="btn-lime btn-sm" id="runBatchImportBtn">${zh ? '执行批量导入' : 'Import batch'}</button>
        </div>
      </div>
    `;

    this.bodyEl.onclick = async (e) => {
      const modeBtn = e.target.closest('[data-cms-mode]');
      if (modeBtn) {
        const nextMode = modeBtn.dataset.cur === 'hybrid' ? 'direct' : 'hybrid';
        await api.updateSite(modeBtn.dataset.cmsMode, { open_mode: nextMode });
        await this.callbacks.onCatalogChanged();
        await this.renderCatalogTab();
        return;
      }
      const statusBtn = e.target.closest('[data-cms-status]');
      if (statusBtn) {
        const nextStatus = statusBtn.dataset.cur === 'published' ? 'pending' : 'published';
        await api.updateSite(statusBtn.dataset.cmsStatus, { status: nextStatus });
        await this.callbacks.onCatalogChanged();
        await this.renderCatalogTab();
        return;
      }
      const delBtn = e.target.closest('[data-cms-del]');
      if (delBtn) {
        await api.deleteSite(delBtn.dataset.cmsDel);
        await this.callbacks.onCatalogChanged();
        await this.renderCatalogTab();
        return;
      }
      if (e.target.id === 'runBatchImportBtn') {
        try {
          const parsed = JSON.parse(document.getElementById('batchJsonInput').value);
          const res = await api.batchImport(parsed);
          showToast(`+${res.importedCount}`);
          await this.callbacks.onCatalogChanged();
          await this.renderCatalogTab();
        } catch (err) {
          showToast(err.message);
        }
      }
    };
  }

  async renderMonetizationTab() {
    let data = null;
    try {
      data = await api.getAdminOverview();
    } catch {
      data = { slots: this.snapshot?.slots || [], sites: this.snapshot?.sites || [], inquiries: [], analytics: null };
    }
    const { slots = [], sites = [], inquiries = [], analytics = null } = data;
    const publishedSites = sites.filter((s) => s.status === 'published');
    const zh = getLang() === 'zh';

    const topChannelsHtml =
      analytics?.topSources?.length
        ? analytics.topSources
            .map((s) => `<span class="mini-tag is-tech">${esc(s.channel)}: ${s.visits}</span>`)
            .join('')
        : `<span class="muted-text">${zh ? '暂无渠道数据（推广链接加上 ?utm_source=xhs 或 ?utm_source=hn 即可自动归因）' : 'No traffic yet — append ?utm_source=hn or ?utm_source=xhs to promo links'}</span>`;

    this.bodyEl.innerHTML = `
      <div class="kpi-strip" style="margin-bottom:20px;">
        <div class="kpi-card"><div class="kpi-num">${formatNum(analytics?.pageviews || 0)}</div><div class="kpi-name">${zh ? '近 7 天访问' : '7d Visits'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${formatNum(analytics?.swipes || 0)}</div><div class="kpi-name">${zh ? '近 7 天卡片滑动' : '7d Swipes'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${formatNum(analytics?.outboundPlays || 0)}</div><div class="kpi-name">${zh ? '近 7 天真实导流开玩' : '7d Outbound Plays'}</div></div>
        <div class="kpi-card"><div class="kpi-num">${inquiries.filter((x) => x.status === 'new').length}</div><div class="kpi-name">${zh ? '新商业合作咨询' : 'New Sponsor Leads'}</div></div>
      </div>

      <div class="studio-panel" style="margin-bottom:20px;">
        <h3 style="margin:0 0 10px;">${zh ? '近 7 天推广来源归因 (UTM / Referrer)' : '7-Day Traffic Sources (UTM & Referrer)'}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">${topChannelsHtml}</div>
      </div>

      <div class="slot-cards" style="margin-bottom:24px;">
        ${slots
          .map(
            (slot) => `
            <div class="slot-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                <div>
                  <strong>${esc(slot.name)}</strong>
                  <div class="muted-text">${esc(slot.pricing_hint)}</div>
                </div>
                <span class="status-pill ${slot.active ? 'is-ok' : 'is-warn'}">${slot.active ? (zh ? '投放中' : 'Active') : (zh ? '已预留/暂停' : 'Reserved (Off)')}</span>
              </div>
              <div class="detail-stats-row" style="grid-template-columns:repeat(3,1fr);">
                <div><div class="detail-stat-val">${formatNum(slot.impressions)}</div><div class="detail-stat-lbl">Impr.</div></div>
                <div><div class="detail-stat-val">${formatNum(slot.clicks)}</div><div class="detail-stat-lbl">Clicks</div></div>
                <div><div class="detail-stat-val">${slot.ctr}%</div><div class="detail-stat-lbl">CTR</div></div>
              </div>
              <div class="form-group">
                <label>${zh ? '绑定推广站点' : 'Target site'}</label>
                <select class="select-field" data-slot-site="${esc(slot.id)}">
                  ${publishedSites
                    .map((s) => `<option value="${esc(s.id)}" ${s.id === slot.site_id ? 'selected' : ''}>${esc(siteTitle(s))}</option>`)
                    .join('')}
                </select>
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn-lime btn-sm" style="flex:1;" data-slot-save="${esc(slot.id)}">${zh ? '保存' : 'Save'}</button>
                <button class="btn-chrome btn-sm" data-slot-toggle="${esc(slot.id)}" data-cur="${slot.active ? '1' : '0'}">${slot.active ? (zh ? '暂停广告位' : 'Pause') : (zh ? '开启投放' : 'Enable')}</button>
              </div>
            </div>
          `
          )
          .join('')}
      </div>

      <div class="studio-panel" style="overflow-x:auto;">
        <h3 style="margin:0 0 12px;">${zh ? '商业赞助意向收件箱 (Sponsor CRM)' : 'Sponsor Inquiry Inbox'}</h3>
        ${
          inquiries.length
            ? `<table class="cms-table">
                <thead>
                  <tr>
                    <th>${zh ? '品牌/游戏' : 'Brand'}</th>
                    <th>${zh ? '联系邮箱' : 'Email'}</th>
                    <th>${zh ? '意向套餐' : 'Package'}</th>
                    <th>${zh ? '状态' : 'Status'}</th>
                    <th>${zh ? '操作' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  ${inquiries
                    .map(
                      (q) => `
                    <tr>
                      <td><strong>${esc(q.company)}</strong>${q.site_url ? `<br/><a href="${esc(q.site_url)}" target="_blank" rel="noopener noreferrer" class="muted-text" style="font-size:0.74rem;">${esc(q.site_url)} ↗</a>` : ''}${q.notes ? `<div class="muted-text" style="font-size:0.75rem;">${esc(q.notes)}</div>` : ''}</td>
                      <td style="font-family:var(--font-mono);font-size:0.78rem;">${esc(q.contact_email)}</td>
                      <td><span class="mini-tag">${esc(q.package_id)}</span></td>
                      <td><span class="status-pill ${q.status === 'new' ? 'is-warn' : 'is-ok'}">${esc(q.status)}</span></td>
                      <td>
                        <button class="f-chip" data-inq-status="${q.id}" data-next="${q.status === 'new' ? 'contacted' : 'closed'}">
                          ${q.status === 'new' ? (zh ? '标记已联系' : 'Mark contacted') : (zh ? '标记完结' : 'Close')}
                        </button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>`
            : `<p class="muted-text" style="margin:0;">${zh ? '暂无赞助咨询。访客点击首页底部「Sponsor / 广告合作」提交的需求会自动出现在这里。' : 'No inquiries yet. Requests submitted via the footer Sponsor modal appear here.'}</p>`
        }
      </div>
    `;

    this.bodyEl.onclick = async (e) => {
      const saveBtn = e.target.closest('[data-slot-save]');
      if (saveBtn) {
        const id = saveBtn.dataset.slotSave;
        const site_id = this.bodyEl.querySelector(`[data-slot-site="${CSS.escape(id)}"]`).value;
        await api.updateSlot(id, { site_id });
        await this.callbacks.onCatalogChanged();
        showToast('Saved ✓');
        await this.renderMonetizationTab();
        return;
      }
      const toggleBtn = e.target.closest('[data-slot-toggle]');
      if (toggleBtn) {
        const id = toggleBtn.dataset.slotToggle;
        await api.updateSlot(id, { active: toggleBtn.dataset.cur !== '1' });
        await this.callbacks.onCatalogChanged();
        await this.renderMonetizationTab();
        return;
      }
      const inqBtn = e.target.closest('[data-inq-status]');
      if (inqBtn) {
        await api.updateInquiryStatus(inqBtn.dataset.inqStatus, inqBtn.dataset.next);
        showToast('Updated ✓');
        await this.renderMonetizationTab();
      }
    };
  }
}
