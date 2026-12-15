/**
 * Alon Shabbat Sponsored Dedications Queue & Credits API.
 * - Donors can dedicate pages or full issues ONLY for registered Alonim in the site directory.
 * - Supports multi-issue forward scheduling (FIFO chronological queue).
 * - Translates paid sponsorships into credits/discounts for the Alon owner.
 * - Enforces mandatory inclusion of waiting dedications before the Alon owner can generate/export.
 */

import { applyCors, checkRateLimit } from '../_lib/security.js';

const SEED_ALONIM = [
  {
    alonId: 'alon_or_hashabbat',
    ownerId: 'system_seed',
    newsletterName: 'אור השבת',
    communityName: 'בית המדרש המרכזי - ירושלים',
    createdAt: '2026-12-01T08:00:00Z',
  },
  {
    alonId: 'alon_kol_hatorah',
    ownerId: 'system_seed',
    newsletterName: 'קול התורה השבועי',
    communityName: 'כולל אברכים חזון איש - בני ברק',
    createdAt: '2026-12-02T08:00:00Z',
  },
  {
    alonId: 'alon_shulchan_shabbat',
    ownerId: 'system_seed',
    newsletterName: 'שולחן שבת',
    communityName: 'קהילת אהבת שלום - אלעד',
    createdAt: '2026-12-03T08:00:00Z',
  },
];

globalThis.__KH_ALON_REGISTRY = globalThis.__KH_ALON_REGISTRY || [...SEED_ALONIM];
globalThis.__KH_ALON_SPONSORS = globalThis.__KH_ALON_SPONSORS || [];

export function calculateAlonSponsorPricing(scope, issuesCountRaw) {
  const issuesCount = Math.min(12, Math.max(1, Math.round(Number(issuesCountRaw) || 1)));
  const rates = {
    '1_page': { label: 'הקדשת עמוד 1 בעלון', unitPrice: 18, creditIlsPerIssue: 12, fullCover: false },
    '2_pages': { label: 'הקדשת 2 עמודים בעלון', unitPrice: 32, creditIlsPerIssue: 19, fullCover: true },
    full_issue: { label: 'הקדשת גיליון שלם', unitPrice: 55, creditIlsPerIssue: 19, fullCover: true },
  };
  const cfg = rates[scope] || rates['1_page'];
  const subtotal = cfg.unitPrice * issuesCount;
  const discountRate = issuesCount >= 4 ? 0.15 : issuesCount >= 2 ? 0.1 : 0;
  const totalPriceIls = Math.max(10, Math.round(subtotal * (1 - discountRate)));
  return {
    scope,
    scopeLabel: cfg.label,
    issuesCount,
    totalPriceIls,
    creditIlsPerIssue: cfg.creditIlsPerIssue,
    fullCover: cfg.fullCover,
    discountPct: Math.round(discountRate * 100),
  };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'alon_sponsors', maxRequests: 60, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן רגע.' });
  }

  if (req.method === 'GET') {
    const alonId = String(req.query?.alonId || '').trim();
    const ownerId = String(req.query?.ownerId || '').trim();
    const alonim = globalThis.__KH_ALON_REGISTRY;

    // Pending sponsors ordered FIFO chronologically (earliest order first, then issueIndex)
    const pending = globalThis.__KH_ALON_SPONSORS
      .filter((s) => !s.consumed)
      .sort((a, b) => {
        if (a.issueIndex !== b.issueIndex) return a.issueIndex - b.issueIndex;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

    const filtered = alonId
      ? pending.filter((s) => s.alonId === alonId)
      : ownerId
        ? pending.filter((s) => s.alonOwnerId === ownerId)
        : pending;

    return res.status(200).json({
      ok: true,
      alonim,
      pendingSponsors: filtered,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }

  const { action } = body || {};

  if (action === 'register_alon') {
    const ownerId = String(body.ownerId || '').trim().slice(0, 80);
    const newsletterName = String(body.newsletterName || '').trim().slice(0, 80);
    const communityName = String(body.communityName || '').trim().slice(0, 100);
    if (!newsletterName) {
      return res.status(400).json({ ok: false, error: 'חסר שם עלון' });
    }
    const alonId =
      String(body.alonId || '').trim() ||
      `alon_${(ownerId || newsletterName).replace(/[^a-zA-Z0-9\u0590-\u05FF]/g, '').slice(0, 24)}_${newsletterName.length}`;

    const existing = globalThis.__KH_ALON_REGISTRY.find((a) => a.alonId === alonId || (ownerId && a.ownerId === ownerId));
    if (existing) {
      existing.newsletterName = newsletterName;
      existing.communityName = communityName || existing.communityName;
      return res.status(200).json({ ok: true, alon: existing, alonim: globalThis.__KH_ALON_REGISTRY });
    }

    const entry = {
      alonId,
      ownerId: ownerId || 'anon',
      newsletterName,
      communityName: communityName || 'קהילה ובית מדרש',
      createdAt: new Date().toISOString(),
    };
    globalThis.__KH_ALON_REGISTRY.unshift(entry);
    return res.status(200).json({ ok: true, alon: entry, alonim: globalThis.__KH_ALON_REGISTRY });
  }

  if (action === 'sponsor') {
    const alonId = String(body.alonId || '').trim();
    const targetAlon = globalThis.__KH_ALON_REGISTRY.find((a) => a.alonId === alonId);
    if (!targetAlon) {
      return res.status(404).json({ ok: false, error: 'ניתן להקדיש רק לעלון מתוך רשימת העלונים הרשומים באתר.' });
    }

    const donorName = String(body.donorName || 'נדבן').trim().slice(0, 80);
    const dedicationType = String(body.dedicationType || 'לעילוי נשמת').trim().slice(0, 50);
    const dedicationText = String(body.dedicationText || '').trim().slice(0, 180);
    if (!dedicationText) {
      return res.status(400).json({ ok: false, error: 'אנא הזן את פרטי ההקדשה לעלון' });
    }

    const pricing = calculateAlonSponsorPricing(body.scope || '1_page', body.issuesCount || 1);
    const orderId = `as_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nowIso = new Date().toISOString();

    const createdSlots = [];
    for (let i = 1; i <= pricing.issuesCount; i++) {
      const slot = {
        id: `${orderId}_iss${i}`,
        orderId,
        alonId: targetAlon.alonId,
        alonName: targetAlon.newsletterName,
        alonOwnerId: targetAlon.ownerId,
        donorName,
        dedicationType,
        dedicationText,
        scope: pricing.scope,
        scopeLabel: pricing.scopeLabel,
        issueIndex: i,
        totalIssues: pricing.issuesCount,
        creditIls: pricing.creditIlsPerIssue,
        fullCover: pricing.fullCover,
        pricePaidTotal: pricing.totalPriceIls,
        consumed: false,
        createdAt: nowIso,
      };
      globalThis.__KH_ALON_SPONSORS.push(slot);
      createdSlots.push(slot);
    }

    return res.status(200).json({
      ok: true,
      orderId,
      pricing,
      slots: createdSlots,
    });
  }

  if (action === 'consume') {
    const ids = Array.isArray(body.sponsorIds) ? body.sponsorIds : [];
    const consumedAt = new Date().toISOString();
    globalThis.__KH_ALON_SPONSORS.forEach((s) => {
      if (ids.includes(s.id)) {
        s.consumed = true;
        s.consumedAt = consumedAt;
      }
    });
    return res.status(200).json({ ok: true, consumedCount: ids.length });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported action' });
}
