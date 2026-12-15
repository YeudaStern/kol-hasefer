/**
 * Alon Shabbat Sponsored Dedications Queue, Placement Preview, & 10% Platform Fee API.
 * - Persists registered Alonim & paid sponsorships via db-store.js (Supabase KV).
 * - Alon editors define where dedications appear (`dedicationSlot`) so donors preview BEFORE paying.
 * - Automatically deducts 10% platform commission into the Finance Ledger (`fin_tx`).
 * - Once an Alon is generated/exported using a sponsorship, `consume_sponsor` deletes it from active queue.
 */

import { dbDelete, dbGet, dbList, dbSet } from '../_lib/db-store.js';
import { applyCors, checkRateLimit } from '../_lib/security.js';

const PLATFORM_FEE_RATE = 0.1; // 10% fair platform commission for Kol HaSefer AI

const SEED_ALONIM = [
  {
    alonId: 'alon_or_hashabbat',
    ownerId: 'system_seed',
    newsletterName: 'אור השבת',
    communityName: 'בית המדרש המרכזי - ירושלים',
    dedicationSlot: { placement: 'page1_top', style: 'royal-gold', label: 'ראש עמוד 1 (מתחת לכותרת העלון)' },
    createdAt: '2026-12-01T08:00:00Z',
  },
  {
    alonId: 'alon_kol_hatorah',
    ownerId: 'system_seed',
    newsletterName: 'קול התורה השבועי',
    communityName: 'כולל אברכים חזון איש - בני ברק',
    dedicationSlot: { placement: 'page1_bottom', style: 'classic-frame', label: 'תחתית עמוד 1 (מסגרת מהודרת)' },
    createdAt: '2026-12-02T08:00:00Z',
  },
  {
    alonId: 'alon_shulchan_shabbat',
    ownerId: 'system_seed',
    newsletterName: 'שולחן שבת',
    communityName: 'קהילת אהבת שלום - אלעד',
    dedicationSlot: { placement: 'last_page_center', style: 'torah-blue', label: 'עמוד אחרון - משבצת מרכזית בולטת' },
    createdAt: '2026-12-03T08:00:00Z',
  },
];

const PLACEMENT_LABELS = {
  page1_top: 'ראש עמוד 1 (מתחת לכותרת העלון)',
  page1_bottom: 'תחתית עמוד 1 (מסגרת מהודרת)',
  last_page_center: 'עמוד אחרון - משבצת מרכזית בולטת',
  all_pages_header: 'כותרת הקדשה בראש כל עמודי העלון',
};

export function calculateAlonSponsorPricing(scope, issuesCountRaw) {
  const issuesCount = Math.min(12, Math.max(1, Math.round(Number(issuesCountRaw) || 1)));
  const rates = {
    '1_page': { label: 'הקדשת עמוד 1 בעלון', unitPrice: 18, fullCover: false },
    '2_pages': { label: 'הקדשת 2 עמודים בעלון', unitPrice: 32, fullCover: true },
    full_issue: { label: 'הקדשת גיליון שלם', unitPrice: 55, fullCover: true },
  };
  const cfg = rates[scope] || rates['1_page'];
  const subtotal = cfg.unitPrice * issuesCount;
  const discountRate = issuesCount >= 4 ? 0.15 : issuesCount >= 2 ? 0.1 : 0;
  const totalPriceIls = Math.max(10, Math.round(subtotal * (1 - discountRate)));
  const platformFeeIls = Math.max(1, Math.round(totalPriceIls * PLATFORM_FEE_RATE));
  const ownerNetIls = Math.max(0, totalPriceIls - platformFeeIls);
  const creditIlsPerIssue = Math.round(ownerNetIls / issuesCount);

  return {
    scope,
    scopeLabel: cfg.label,
    issuesCount,
    totalPriceIls,
    platformFeePct: Math.round(PLATFORM_FEE_RATE * 100),
    platformFeeIls,
    ownerNetIls,
    creditIlsPerIssue,
    fullCover: cfg.fullCover,
    discountPct: Math.round(discountRate * 100),
  };
}

async function getAllAlonim() {
  const saved = await dbList('alon_reg', 100);
  const map = new Map();
  for (const a of [...SEED_ALONIM, ...saved]) {
    if (a && a.alonId) map.set(a.alonId, a);
  }
  return Array.from(map.values());
}

async function getPendingSponsors() {
  const saved = await dbList('alon_spn', 200);
  return saved
    .filter((s) => s && !s.consumed)
    .sort((a, b) => {
      if ((a.issueIndex || 1) !== (b.issueIndex || 1)) return (a.issueIndex || 1) - (b.issueIndex || 1);
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });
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
    const [alonim, pending] = await Promise.all([getAllAlonim(), getPendingSponsors()]);

    const filtered = alonId
      ? pending.filter((s) => s.alonId === alonId)
      : ownerId
        ? pending.filter((s) => s.alonOwnerId === ownerId)
        : pending;

    return res.status(200).json({
      ok: true,
      alonim,
      pendingSponsors: filtered,
      platformFeePct: Math.round(PLATFORM_FEE_RATE * 100),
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
    const placement = PLACEMENT_LABELS[body.placement] ? body.placement : 'page1_top';
    const style = ['royal-gold', 'classic-frame', 'torah-blue'].includes(body.style) ? body.style : 'royal-gold';

    if (!newsletterName) {
      return res.status(400).json({ ok: false, error: 'חסר שם עלון' });
    }

    const alonim = await getAllAlonim();
    // Prevent duplicate Alon name by another owner
    const nameDup = alonim.find(
      (a) =>
        a.newsletterName.trim().toLowerCase() === newsletterName.toLowerCase() &&
        a.ownerId !== ownerId &&
        a.ownerId !== 'system_seed',
    );
    if (nameDup) {
      return res.status(409).json({ ok: false, error: `העלון "${newsletterName}" כבר רשום ע״י עורך אחר באתר. בחר שם ייחודי.` });
    }

    const existing = alonim.find((a) => (body.alonId && a.alonId === body.alonId) || (ownerId && a.ownerId === ownerId));
    const alonId =
      existing?.alonId ||
      String(body.alonId || '').trim() ||
      `alon_${(ownerId || newsletterName).replace(/[^a-zA-Z0-9\u0590-\u05FF]/g, '').slice(0, 24)}_${Date.now().toString(36).slice(-4)}`;

    const entry = {
      alonId,
      ownerId: ownerId || existing?.ownerId || 'anon',
      newsletterName,
      communityName: communityName || existing?.communityName || 'קהילה ובית מדרש',
      dedicationSlot: {
        placement,
        style,
        label: PLACEMENT_LABELS[placement],
      },
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await dbSet('alon_reg', alonId, entry);
    return res.status(200).json({ ok: true, alon: entry, alonim: await getAllAlonim() });
  }

  if (action === 'sponsor') {
    const alonId = String(body.alonId || '').trim();
    const alonim = await getAllAlonim();
    const targetAlon = alonim.find((a) => a.alonId === alonId);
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
    const slot = targetAlon.dedicationSlot || { placement: 'page1_top', style: 'royal-gold', label: PLACEMENT_LABELS.page1_top };

    const createdSlots = [];
    for (let i = 1; i <= pricing.issuesCount; i++) {
      const sp = {
        id: `${orderId}_i${i}`,
        orderId,
        alonId: targetAlon.alonId,
        alonName: targetAlon.newsletterName,
        alonOwnerId: targetAlon.ownerId,
        donorName,
        dedicationType,
        dedicationText,
        formattedLine: `${dedicationType} ${dedicationText}${donorName && donorName !== 'נדבן' ? ` (נתרם ע״י ${donorName})` : ''}`,
        scope: pricing.scope,
        scopeLabel: pricing.scopeLabel,
        requiredPlacement: slot.placement,
        requiredPlacementLabel: slot.label,
        slotStyle: slot.style,
        issueIndex: i,
        totalIssuesInOrder: pricing.issuesCount,
        creditIls: pricing.creditIlsPerIssue,
        fullCover: pricing.fullCover,
        paidTotalIls: pricing.totalPriceIls,
        platformFeeIls: pricing.platformFeeIls,
        consumed: false,
        createdAt: nowIso,
      };
      await dbSet('alon_spn', sp.id, sp);
      createdSlots.push(sp);
    }

    // Automatically record 10% platform commission into the Finance Ledger!
    const txId = `tx_fee_${Date.now().toString(36)}`;
    await dbSet('fin_tx', txId, {
      id: txId,
      type: 'commission',
      category: 'עמלת הקדשת עלון (10%)',
      description: `עמלת מערכת מהקדשת "${targetAlon.newsletterName}" (${pricing.scopeLabel}, ₪${pricing.totalPriceIls})`,
      amount: pricing.platformFeeIls,
      userName: donorName,
      date: nowIso,
    });

    return res.status(200).json({
      ok: true,
      orderId,
      pricing,
      slotsCreated: createdSlots.length,
      firstSlot: createdSlots[0],
    });
  }

  if (action === 'consume_sponsor') {
    const sponsorId = String(body.sponsorId || '').trim();
    const sp = sponsorId ? await dbGet('alon_spn', sponsorId) : null;
    if (!sp) return res.status(404).json({ ok: false, error: 'ההקדשה לא נמצאה או שכבר נוצלה' });
    // Delete consumed sponsorship so it is removed from the site queue immediately!
    await dbDelete('alon_spn', sponsorId);
    return res.status(200).json({ ok: true, consumedId: sponsorId });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported alon sponsor action' });
}
