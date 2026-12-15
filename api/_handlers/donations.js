/**
 * Sponsored Minutes & Pages Donations API (תרומת דקות/דפים לעילוי נשמת / זיווג הגון).
 * - GET: Returns active donation pools with remaining balance & per-user claim cap.
 * - POST { action: 'donate', ... }: Creates a new sponsored pool.
 * - POST { action: 'claim', poolId, userId }: Claims a capped share for a user & decrements pool atomically.
 */

import { applyCors, checkRateLimit } from '../_lib/security.js';

const SEED_POOLS = [
  {
    id: 'pool_seed_1',
    donorName: 'נדבן מאלמוני',
    dedicationType: 'לעילוי נשמת',
    dedicationText: 'הרב משה בן אברהם זצ"ל',
    resourceType: 'minutes', // 'minutes' | 'pages'
    topic: 'תמלול שיעורי תורה',
    targetTab: 'audio',
    totalAmount: 500,
    remainingAmount: 380,
    maxPerUser: 20,
    costIls: 35,
    claimedBy: [],
    createdAt: new Date().toISOString(),
  },
];

if (!globalThis.__KH_DONATION_POOLS || globalThis.__KH_DONATION_POOLS.length === 0) {
  globalThis.__KH_DONATION_POOLS = [...SEED_POOLS];
}

if (!globalThis.__KH_SITE_DEDICATIONS) {
  globalThis.__KH_SITE_DEDICATIONS = [];
}

function getActiveSiteDedications() {
  const now = Date.now();
  globalThis.__KH_SITE_DEDICATIONS = (globalThis.__KH_SITE_DEDICATIONS || []).filter(
    (d) => !d.cancelled && new Date(d.expiresAt).getTime() > now,
  );
  return globalThis.__KH_SITE_DEDICATIONS;
}

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'donations', maxRequests: 40, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן רגע.' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    let pools = globalThis.__KH_DONATION_POOLS.filter((p) => p.remainingAmount > 0);
    if (sb) {
      try {
        const r = await fetch(`${sb.url}/rest/v1/sponsored_pools?remaining_amount=gt.0&order=created_at.desc&limit=20`, {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) {
          const rows = await r.json();
          if (Array.isArray(rows) && rows.length > 0) {
            pools = rows.map((row) => ({
              id: row.id,
              donorName: row.donor_name,
              dedicationType: row.dedication_type,
              dedicationText: row.dedication_text,
              resourceType: row.resource_type,
              topic: row.topic,
              targetTab: row.target_tab || 'audio',
              totalAmount: row.total_amount,
              remainingAmount: row.remaining_amount,
              maxPerUser: row.max_per_user,
              costIls: row.cost_ils,
              claimedBy: Array.isArray(row.claimed_by) ? row.claimed_by : [],
              createdAt: row.created_at,
            }));
          }
        }
      } catch {
        // use memory fallback
      }
    }
    const dedications = getActiveSiteDedications();
    return res.status(200).json({ ok: true, pools, dedications });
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

  if (action === 'donate') {
    const donorName = String(body.donorName || 'נדבן').trim().slice(0, 80);
    const dedicationType = String(body.dedicationType || 'לעילוי נשמת').trim().slice(0, 40);
    const dedicationText = String(body.dedicationText || '').trim().slice(0, 140);
    const resourceType = body.resourceType === 'pages' ? 'pages' : 'minutes';
    const topic = String(body.topic || 'תמלול שיעורי תורה').trim().slice(0, 80);
    const targetTab = String(body.targetTab || (resourceType === 'pages' ? 'ocr' : 'audio')).slice(0, 30);
    const totalAmount = Math.min(10000, Math.max(20, Number(body.totalAmount) || 500));
    const maxPerUser = Math.min(totalAmount, Math.max(5, Number(body.maxPerUser) || 25));
    const unitCost = resourceType === 'pages' ? 0.15 : 0.07;
    const costIls = Math.max(5, Math.round(totalAmount * unitCost));

    const newPool = {
      id: `pool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      donorName,
      dedicationType,
      dedicationText: dedicationText || 'כלל ישראל',
      resourceType,
      topic,
      targetTab,
      totalAmount,
      remainingAmount: totalAmount,
      maxPerUser,
      costIls,
      claimedBy: [],
      createdAt: new Date().toISOString(),
    };

    globalThis.__KH_DONATION_POOLS.unshift(newPool);

    if (sb) {
      await fetch(`${sb.url}/rest/v1/sponsored_pools`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          id: newPool.id,
          donor_name: newPool.donorName,
          dedication_type: newPool.dedicationType,
          dedication_text: newPool.dedicationText,
          resource_type: newPool.resourceType,
          topic: newPool.topic,
          target_tab: newPool.targetTab,
          total_amount: newPool.totalAmount,
          remaining_amount: newPool.remainingAmount,
          max_per_user: newPool.maxPerUser,
          cost_ils: newPool.costIls,
          claimed_by: [],
          created_at: newPool.createdAt,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }

    return res.status(200).json({ ok: true, pool: newPool });
  }

  if (action === 'claim') {
    const poolId = String(body.poolId || '').trim();
    const userId = String(body.userId || 'anon').trim().slice(0, 80);
    const pool = globalThis.__KH_DONATION_POOLS.find((p) => p.id === poolId);
    if (!pool || pool.remainingAmount <= 0) {
      return res.status(404).json({ ok: false, error: 'המכסה לתרומה זו כבר הסתיימה' });
    }
    if (pool.claimedBy.includes(userId)) {
      return res.status(400).json({ ok: false, error: 'כבר ניצלת את המכסה שלך מתרומה זו כדי שיישאר גם לאחרים!' });
    }

    const granted = Math.min(pool.maxPerUser, pool.remainingAmount);
    pool.remainingAmount -= granted;
    pool.claimedBy.push(userId);

    if (sb) {
      await fetch(`${sb.url}/rest/v1/sponsored_pools?id=eq.${encodeURIComponent(poolId)}`, {
        method: 'PATCH',
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remaining_amount: pool.remainingAmount,
          claimed_by: pool.claimedBy,
        }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
    }

    return res.status(200).json({
      ok: true,
      granted,
      resourceType: pool.resourceType,
      targetTab: pool.targetTab,
      remainingAmount: pool.remainingAmount,
      pool,
    });
  }

  if (action === 'dedicate') {
    const ownerId = String(body.ownerId || 'anon').trim().slice(0, 80);
    const donorName = String(body.donorName || 'נדבן').trim().slice(0, 80);
    const dedicationType = String(body.dedicationType || 'לעילוי נשמת').trim().slice(0, 50);
    const dedicationText = String(body.dedicationText || '').trim().slice(0, 160);
    const durationHours = Math.min(24 * 30, Math.max(1, Number(body.durationHours) || 24));
    const durationLabel = String(body.durationLabel || `${durationHours} שעות`).trim().slice(0, 40);
    const priceIls = Math.max(1, Math.round(Number(body.priceIls) || 45));

    if (!dedicationText) {
      return res.status(400).json({ ok: false, error: 'יש להזין את פרטי ההקדשה' });
    }

    const now = Date.now();
    const newDed = {
      id: `ded_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      ownerId,
      donorName,
      type: dedicationType,
      text: dedicationText,
      durationHours,
      durationLabel,
      priceIls,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + durationHours * 3600 * 1000).toISOString(),
      cancelled: false,
    };

    getActiveSiteDedications();
    globalThis.__KH_SITE_DEDICATIONS.unshift(newDed);

    return res.status(200).json({
      ok: true,
      dedication: newDed,
      dedications: getActiveSiteDedications(),
    });
  }

  if (action === 'cancel_dedication') {
    const dedicationId = String(body.dedicationId || '').trim();
    const ownerId = String(body.ownerId || '').trim();
    const list = globalThis.__KH_SITE_DEDICATIONS || [];
    const target = list.find((d) => d.id === dedicationId && (!ownerId || d.ownerId === ownerId));
    if (target) {
      target.cancelled = true;
    }
    return res.status(200).json({
      ok: true,
      cancelledId: dedicationId,
      dedications: getActiveSiteDedications(),
    });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported action' });
}
