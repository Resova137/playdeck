import { CATEGORIES } from './seedData.js';
import { hydrateSiteRow } from './db.js';

const CATEGORY_MAP = new Map(CATEGORIES.map((c) => [c.id, c.name]));

const ACTION_WEIGHTS = {
  save: 4.0,
  play_click: 3.2,
  like: 2.2,
  swipe_dwell: 1.5,
  view: 0.6,
  swipe_skip: -1.2
};

export function getActionWeight(action) {
  return ACTION_WEIGHTS[action] ?? 0.5;
}

/**
 * Compute composite hotness score combining high-intent outbound plays,
 * saves, likes, 24h velocity, rating quality, and gentle time decay.
 */
export function computeHotScore(site) {
  const ageHours = Math.max(
    1,
    (Date.now() - new Date(site.created_at).getTime()) / (3600 * 1000)
  );
  const liveEngagement =
    (site.plays_count || 0) * 650 +
    (site.saves_count || 0) * 520 +
    (site.likes_count || 0) * 320;
  const communityBuzz = (site.score_week || 20000) * 1.15;
  const gravity = Math.pow(ageHours + 24, 0.25);
  const momentumBoost = (site.trend_24h || 0) * 1450;
  const qualityMultiplier = 0.78 + ((site.rating_avg || 4.5) / 5) * 0.32;
  const featuredBonus = site.is_featured ? 9000 : 0;

  return Math.round((((communityBuzz + liveEngagement) / gravity) * qualityMultiplier + momentumBoost + featuredBonus) / 10);
}

/**
 * Aggregate a session's recent interactions into category & tag affinity weights.
 */
export function getUserTasteProfile(db, sessionId) {
  const categoryScores = new Map();
  const tagScores = new Map();
  const interactedIds = new Set();
  const likedIds = new Set();
  const savedIds = new Set();

  if (!sessionId) {
    return { categoryScores, tagScores, interactedIds, likedIds, savedIds, totalSignals: 0 };
  }

  const rows = db
    .prepare(
      `SELECT i.site_id, i.action, i.weight, s.category, s.tags
       FROM interactions i
       JOIN sites s ON s.id = i.site_id
       WHERE i.session_id = ?
       ORDER BY i.id DESC
       LIMIT 250`
    )
    .all(sessionId);

  for (const row of rows) {
    interactedIds.add(row.site_id);
    if (row.action === 'like') likedIds.add(row.site_id);
    if (row.action === 'unlike') likedIds.delete(row.site_id);
    if (row.action === 'save') savedIds.add(row.site_id);
    if (row.action === 'unsave') savedIds.delete(row.site_id);

    const w = Number(row.weight) || 0;
    if (w !== 0) {
      categoryScores.set(row.category, (categoryScores.get(row.category) || 0) + w);
      let tags = [];
      try {
        tags = JSON.parse(row.tags || '[]');
      } catch {
        tags = [];
      }
      for (const tag of tags) {
        tagScores.set(tag, (tagScores.get(tag) || 0) + w * 0.6);
      }
    }
  }

  return {
    categoryScores,
    tagScores,
    interactedIds,
    likedIds,
    savedIds,
    totalSignals: rows.length
  };
}

/**
 * Score a site for a specific user session and attach transparent match explanation.
 */
export function scoreForUser(site, profile) {
  const hotScore = computeHotScore(site);
  const catAffinity = profile.categoryScores.get(site.category) || 0;
  let tagAffinity = 0;
  let matchedTag = '';
  for (const tag of site.tags) {
    const t = profile.tagScores.get(tag) || 0;
    if (t > tagAffinity) {
      tagAffinity = t;
      matchedTag = tag;
    }
  }

  const personalBoost = Math.max(-3500, Math.min(28000, catAffinity * 2600 + tagAffinity * 1900));
  const rawScore = hotScore + personalBoost;

  let matchPercent = 82 + Math.min(16, Math.round((hotScore / 45000) * 12));
  let matchReason = '全站口碑精选';

  if (catAffinity >= 2.0) {
    matchPercent = Math.min(99, 88 + Math.round(Math.min(11, catAffinity * 1.4)));
    matchReason = `契合你偏好的「${CATEGORY_MAP.get(site.category) || site.category}」`;
  } else if (tagAffinity >= 1.5 && matchedTag) {
    matchPercent = Math.min(98, 86 + Math.round(Math.min(12, tagAffinity * 1.8)));
    matchReason = `匹配你的兴趣标签 #${matchedTag}`;
  } else if (site.trend_24h >= 40) {
    matchPercent = Math.min(97, 89 + Math.round((site.trend_24h - 35) / 6));
    matchReason = `24h 飙升 +${site.trend_24h.toFixed(0)}% · 玩家热推`;
  } else if (site.category === 'ai-native') {
    matchPercent = 94;
    matchReason = 'AI 原生独立开发爆款';
  } else if (site.is_featured) {
    matchPercent = 95;
    matchReason = '编辑部今日严选 · 高帧率体验';
  }

  return {
    ...site,
    hot_score: hotScore,
    personal_score: Math.round(rawScore),
    match_percent: matchPercent,
    match_reason: matchReason,
    liked: profile.likedIds.has(site.id),
    saved: profile.savedIds.has(site.id)
  };
}

/**
 * Build the Douyin-style vertical swipe deck:
 * personalized ranking + diversity spacing so consecutive cards vary in category.
 */
export function buildSwipeFeed(db, { sessionId = '', category = 'all', excludeIds = [] } = {}) {
  const profile = getUserTasteProfile(db, sessionId);
  const excludeSet = new Set(excludeIds);

  let sql = `SELECT * FROM sites WHERE status = 'published'`;
  const params = [];
  if (category && category !== 'all') {
    sql += ` AND category = ?`;
    params.push(category);
  }

  const rows = db.prepare(sql).all(...params).map(hydrateSiteRow);
  const scored = rows
    .filter((s) => !excludeSet.has(s.id))
    .map((s) => scoreForUser(s, profile))
    .sort((a, b) => b.personal_score - a.personal_score);

  // Diversity interleaving: avoid two adjacent slides with the exact same category when possible
  const ordered = [];
  const remaining = [...scored];
  while (remaining.length > 0) {
    const lastCat = ordered.length > 0 ? ordered[ordered.length - 1].category : null;
    let pickIndex = remaining.findIndex((item) => item.category !== lastCat);
    if (pickIndex === -1) pickIndex = 0;
    ordered.push(remaining.splice(pickIndex, 1)[0]);
  }

  // Attach active swipe_feed sponsored metadata if applicable
  const swipeSlot = db
    .prepare(`SELECT * FROM ad_slots WHERE placement = 'swipe_feed' AND active = 1 LIMIT 1`)
    .get();

  return {
    items: ordered,
    tasteSummary: buildTasteSummary(profile),
    activeSlot: swipeSlot || null
  };
}

export function buildTasteSummary(profile) {
  const entries = [...profile.categoryScores.entries()]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, score]) => ({
      id,
      name: CATEGORY_MAP.get(id) || id,
      score: Number(score.toFixed(1))
    }));

  return {
    totalSignals: profile.totalSignals,
    topCategories: entries,
    savedCount: profile.savedIds.size,
    likedCount: profile.likedIds.size
  };
}

export function findSimilarSites(db, site, limit = 4) {
  const allRows = db
    .prepare(`SELECT * FROM sites WHERE status = 'published' AND id != ?`)
    .all(site.id)
    .map(hydrateSiteRow);

  const baseTokens = new Set([
    site.category,
    ...site.tags.map((t) => t.toLowerCase()),
    ...site.tech_stack.map((t) => t.toLowerCase())
  ]);

  return allRows
    .map((candidate) => {
      const candTokens = new Set([
        candidate.category,
        ...candidate.tags.map((t) => t.toLowerCase()),
        ...candidate.tech_stack.map((t) => t.toLowerCase())
      ]);
      let overlap = 0;
      for (const tok of candTokens) {
        if (baseTokens.has(tok)) overlap += tok === site.category ? 2.5 : 1.2;
      }
      const union = baseTokens.size + candTokens.size - overlap;
      const similarity = union > 0 ? overlap / union : 0;
      return {
        ...candidate,
        hot_score: computeHotScore(candidate),
        similarity
      };
    })
    .sort((a, b) => b.similarity - a.similarity || b.hot_score - a.hot_score)
    .slice(0, limit);
}

export function buildRankings(db, board = 'hot', sessionId = '') {
  const profile = getUserTasteProfile(db, sessionId);
  const rows = db
    .prepare(`SELECT * FROM sites WHERE status = 'published'`)
    .all()
    .map(hydrateSiteRow)
    .map((s) => scoreForUser(s, profile));

  let filtered = rows;
  if (board === 'rising') {
    filtered = [...rows].sort((a, b) => b.trend_24h - a.trend_24h || b.hot_score - a.hot_score);
  } else if (board === 'ai') {
    filtered = rows
      .filter((s) => s.category === 'ai-native' || s.tech_stack.some((t) => /ai|llm/i.test(t)))
      .sort((a, b) => b.hot_score - a.hot_score);
    if (filtered.length < 6) {
      const existing = new Set(filtered.map((x) => x.id));
      for (const item of [...rows].sort((a, b) => b.hot_score - a.hot_score)) {
        if (!existing.has(item.id)) filtered.push(item);
        if (filtered.length >= 8) break;
      }
    }
  } else if (board === 'indie') {
    filtered = [...rows].sort(
      (a, b) =>
        b.rating_avg * 1000 + b.saves_count - (a.rating_avg * 1000 + a.saves_count)
    );
  } else {
    filtered = [...rows].sort((a, b) => b.hot_score - a.hot_score);
  }

  return filtered.map((item, idx) => ({
    ...item,
    rank: idx + 1
  }));
}
