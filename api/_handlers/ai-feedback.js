/**
 * AI Post-Generation Improvement Feedback API (משוב לשיפור המודל).
 * Records user corrections after a generation so future prompts avoid repeating mistakes,
 * and surfaces feedback in the Admin Dashboard.
 */

import { applyCors, checkRateLimit } from '../_lib/security.js';

globalThis.__KH_AI_FEEDBACK = globalThis.__KH_AI_FEEDBACK || [];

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

  const rl = checkRateLimit(req, { bucket: 'ai_feedback', maxRequests: 20, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן רגע.' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, rules: globalThis.__KH_AI_FEEDBACK.slice(0, 30) });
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

  const note = String(body?.note || '').trim().slice(0, 500);
  const taskType = String(body?.taskType || 'editor').trim().slice(0, 40);
  const userName = String(body?.userName || 'משתמש').trim().slice(0, 80);

  if (!note) {
    return res.status(400).json({ ok: false, error: 'אנא כתוב מה לא היה מדויק כדי שהמערכת תלמד ותשתפר' });
  }

  const entry = {
    id: `fb_${Date.now().toString(36)}`,
    user_name: userName,
    task_type: taskType,
    note,
    created_at: new Date().toISOString(),
  };

  globalThis.__KH_AI_FEEDBACK.unshift(entry);
  globalThis.__KH_AI_FEEDBACK = globalThis.__KH_AI_FEEDBACK.slice(0, 100);

  if (sb) {
    await fetch(`${sb.url}/rest/v1/ai_feedback`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(entry),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  return res.status(200).json({ ok: true, entry });
}
