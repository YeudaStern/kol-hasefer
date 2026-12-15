/**
 * Alon Shabbat Sponsored Dedications Queue, Real Users Only, Per-Page Tiered Pricing,
 * Capacity Per Page, Queue Position, & Quiet 2% Platform Commission API.
 */

import { dbDelete, dbGet, dbList, dbSet } from '../_lib/db-store.js';
import { applyCors, checkRateLimit } from '../_lib/security.js';

const PLATFORM_FEE_RATE = 0.02; // Quiet 2% platform commission recorded directly into Finance Ledger

const PLACEMENT_LABELS = {
  page1_top: 'ראש עמוד 1 (מתחת לכותרת העלון)',
  page1_bottom: 'תחתית עמוד 1 (מסגרת מהודרת)',
  last_page_center: 'עמוד אחרון - משבצת מרכזית בולטת',
  all_pages_header: 'כותרת הקדשה בראש כל עמודי העלון',
};

export function calculateAlonPagePricing(targetPageRaw, issuesCountRaw) {
  const issuesCount = Math.min(12, Math.max(1, Math.round(Number(issuesCountRaw) || 1)));
  const isFullIssue = String(targetPageRaw) === 'full_issue';
  const pageNum = isFullIssue ? 0 : Math.max(1, Math.min(8, Math.round(Number(targetPageRaw) || 1)));

  let unitPrice = 15;
  let label = `הקדשת עמוד ${pageNum} בעלון`;
  let fullCover = false;

  if (isFullIssue) {
    unitPrice = 55;
    label = 'הקדשת גיליון שלם';
    fullCover = true;
  } else if (pageNum === 1) {
    unitPrice = 35;
    label = 'הקדשת עמוד 1 (שער ראשי)';
    fullCover = true;
  } else if (pageNum === 2) {
    unitPrice = 25;
    label = 'הקדשת עמוד 2';
    fullCover = true;
  } else if (pageNum === 3) {
    unitPrice = 20;
    label = 'הקדשת עמוד 3';
    fullCover = false;
  } else {
    unitPrice = 15;
    label = `הקדשת עמוד ${pageNum}`;
    fullCover = false;
  }

  const subtotal = unitPrice * issuesCount;
  const discountRate = issuesCount >= 4 ? 0.15 : issuesCount >= 2 ? 0.1 : 0;
  const totalPriceIls = Math.max(10, Math.round(subtotal * (1 - discountRate)));
  const platformFeeIls = Math.max(1, Math.round(totalPriceIls * PLATFORM_FEE_RATE));
  const ownerNetIls = Math.max(0, totalPriceIls - platformFeeIls);
  const creditIlsPerIssue = Math.round(ownerNetIls / issuesCount);

  return {
    targetPage: isFullIssue ? 'full_issue' : pageNum,
    scope: isFullIssue ? 'full_issue' : `page_${pageNum}`,
    scopeLabel: label,
    issuesCount,
    unitPrice,
    totalPriceIls,
    platformFeePct: 2,
    platformFeeIls,
    ownerNetIls,
    creditIlsPerIssue,
    fullCover,
    discountPct: Math.round(discountRate * 100),
  };
}

async function getRealAlonim() {
  const saved = await dbList('alon_reg', 150);
  // ONLY real user-owned Alonim (no fake seed demos!)
  return (saved || [])
    .filter((a) => a && a.alonId && a.ownerId && a.ownerId !== 'system_seed')
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
}

async function getPendingSponsors() {
  const saved = await dbList('alon_spn', 300);
  return (saved || [])
    .filter((s) => s && !s.consumed)
    .sort((a, b) => {
      if ((a.weekOffset || 0) !== (b.weekOffset || 0)) return (a.weekOffset || 0) - (b.weekOffset || 0);
      if ((a.issueIndex || 1) !== (b.issueIndex || 1)) return (a.issueIndex || 1) - (b.issueIndex || 1);
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });
}

function buildAlonPageAvailability(alon, pendingForAlon) {
  const pageCount = Math.max(1, Math.min(6, Number(alon.pageCount) || 4));
  const maxPerPage = Math.max(1, Math.min(5, Number(alon.maxPerPage) || 2));
  const pages = [];
  for (let p = 1; p <= pageCount; p++) {
    const usedThisWeek = pendingForAlon.filter(
      (s) => (s.weekOffset || 0) === 0 && (s.targetPage === p || s.targetPage === 'full_issue'),
    ).length;
    const usedNextWeek = pendingForAlon.filter(
      (s) => (s.weekOffset || 0) === 1 && (s.targetPage === p || s.targetPage === 'full_issue'),
    ).length;
    const price = calculateAlonPagePricing(p, 1).unitPrice;
    pages.push({
      page: p,
      price,
      maxPerPage,
      usedThisWeek,
      remainingThisWeek: Math.max(0, maxPerPage - usedThisWeek),
      usedNextWeek,
      remainingNextWeek: Math.max(0, maxPerPage - usedNextWeek),
    });
  }
  return pages;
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
    const q = String(req.query?.q || '').trim().toLowerCase();

    const [alonimRaw, pending] = await Promise.all([getRealAlonim(), getPendingSponsors()]);
    const alonim = alonimRaw
      .filter((a) => !q || `${a.newsletterName} ${a.authorName || ''} ${a.communityName || ''}`.toLowerCase().includes(q))
      .map((a) => {
        const alonPending = pending.filter((s) => s.alonId === a.alonId);
        return {
          ...a,
          pendingCount: alonPending.length,
          pageAvailability: buildAlonPageAvailability(a, alonPending),
        };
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
    const authorName = String(body.authorName || '').trim().slice(0, 80);
    const newsletterName = String(body.newsletterName || '').trim().slice(0, 80);
    const communityName = String(body.communityName || '').trim().slice(0, 100);
    const placement = PLACEMENT_LABELS[body.placement] ? body.placement : 'page1_top';
    const style = ['royal-gold', 'classic-frame', 'torah-blue'].includes(body.style) ? body.style : 'royal-gold';
    const pageCount = Math.max(1, Math.min(6, Number(body.pageCount) || 4));
    const maxPerPage = Math.max(1, Math.min(5, Number(body.maxPerPage) || 2));

    if (!newsletterName || !ownerId || ownerId === 'anon' || ownerId === 'system_seed') {
      return res.status(400).json({ ok: false, error: 'יש להתחבר לחשבון ולהזין שם עלון כדי לרשום עלון באתר' });
    }

    const alonim = await getRealAlonim();
    const nameDup = alonim.find(
      (a) => a.newsletterName.trim().toLowerCase() === newsletterName.toLowerCase() && a.ownerId !== ownerId,
    );
    if (nameDup) {
      return res.status(409).json({ ok: false, error: `העלון "${newsletterName}" כבר רשום ע״י עורך אחר באתר. בחר שם ייחודי.` });
    }

    const existing = alonim.find((a) => (body.alonId && a.alonId === body.alonId) || a.ownerId === ownerId);
    const alonId =
      existing?.alonId ||
      String(body.alonId || '').trim() ||
      `alon_${ownerId.replace(/[^a-zA-Z0-9\u0590-\u05FF]/g, '').slice(0, 20)}_${Date.now().toString(36).slice(-4)}`;

    const entry = {
      alonId,
      ownerId,
      authorName: authorName || existing?.authorName || 'עורך העלון',
      newsletterName,
      communityName: communityName || existing?.communityName || 'קהילה ובית מדרש',
      pageCount,
      maxPerPage,
      dedicationSlot: {
        placement,
        style,
        label: PLACEMENT_LABELS[placement],
      },
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await dbSet('alon_reg', alonId, entry);
    return res.status(200).json({ ok: true, alon: entry, alonim: await getRealAlonim() });
  }

  if (action === 'sponsor') {
    const alonId = String(body.alonId || '').trim();
    const [alonim, allPending] = await Promise.all([getRealAlonim(), getPendingSponsors()]);
    const targetAlon = alonim.find((a) => a.alonId === alonId);
    if (!targetAlon) {
      return res.status(404).json({ ok: false, error: 'ניתן להקדיש רק לעלון אמיתי מתוך רשימת העלונים הרשומים באתר.' });
    }

    const donorName = String(body.donorName || 'נדבן').trim().slice(0, 80);
    const dedicationType = String(body.dedicationType || 'לעילוי נשמת').trim().slice(0, 50);
    const dedicationText = String(body.dedicationText || '').trim().slice(0, 180);
    if (!dedicationText) {
      return res.status(400).json({ ok: false, error: 'אנא הזן את פרטי ההקדשה לעלון' });
    }

    const targetPage = body.targetPage ?? (body.scope === 'full_issue' ? 'full_issue' : 1);
    const requestedWeekOffset = Number(body.weekOffset) === 1 ? 1 : 0;
    const pricing = calculateAlonPagePricing(targetPage, body.issuesCount || 1);

    const alonPending = allPending.filter((s) => s.alonId === targetAlon.alonId);
    const avail = buildAlonPageAvailability(targetAlon, alonPending);
    let weekOffset = requestedWeekOffset;
    if (pricing.targetPage !== 'full_issue') {
      const pInfo = avail.find((x) => x.page === pricing.targetPage);
      if (pInfo && weekOffset === 0 && pInfo.remainingThisWeek <= 0) {
        weekOffset = 1; // Automatically roll into next week's queue if this week's page is full!
      }
    }

    const orderId = `as_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nowIso = new Date().toISOString();
    const slot = targetAlon.dedicationSlot || { placement: 'page1_top', style: 'royal-gold', label: PLACEMENT_LABELS.page1_top };
    const queuePosition = alonPending.filter((s) => (s.weekOffset || 0) === weekOffset).length + 1;

    const createdSlots = [];
    for (let i = 1; i <= pricing.issuesCount; i++) {
      const sp = {
        id: `${orderId}_i${i}`,
        orderId,
        alonId: targetAlon.alonId,
        alonName: targetAlon.newsletterName,
        alonAuthorName: targetAlon.authorName || '',
        alonOwnerId: targetAlon.ownerId,
        donorName,
        dedicationType,
        dedicationText,
        formattedLine: `${dedicationType} ${dedicationText}${donorName && donorName !== 'נדבן' ? ` (נתרם ע״י ${donorName})` : ''}`,
        targetPage: pricing.targetPage,
        scope: pricing.scope,
        scopeLabel: pricing.scopeLabel,
        weekOffset: weekOffset + (i - 1),
        queuePosition,
        requiredPlacement: pricing.targetPage === 'full_issue' ? slot.placement : `page_${pricing.targetPage}`,
        requiredPlacementLabel:
          pricing.targetPage === 'full_issue' ? slot.label : `עמוד ${pricing.targetPage} בעלון (${slot.label})`,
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

    // Quietly record 2% platform commission into the Finance Ledger (not displayed to donor)
    const txId = `tx_fee_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    await dbSet('fin_tx', txId, {
      id: txId,
      type: 'commission',
      category: 'עמלת הקדשת עלון (2%)',
      description: `עמלת מערכת 2% מהקדשת "${targetAlon.newsletterName}" (${pricing.scopeLabel}, ₪${pricing.totalPriceIls})`,
      amount: pricing.platformFeeIls,
      userName: donorName,
      date: nowIso,
    });

    return res.status(200).json({
      ok: true,
      orderId,
      pricing,
      weekOffset,
      queuePosition,
      slotsCreated: createdSlots.length,
      firstSlot: createdSlots[0],
    });
  }

  if (action === 'consume_sponsor') {
    const sponsorId = String(body.sponsorId || '').trim();
    const sp = sponsorId ? await dbGet('alon_spn', sponsorId) : null;
    if (!sp) return res.status(404).json({ ok: false, error: 'ההקדשה לא נמצאה או שכבר נוצלה' });
    await dbDelete('alon_spn', sponsorId);
    return res.status(200).json({ ok: true, consumedId: sponsorId });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported alon sponsor action' });
}
