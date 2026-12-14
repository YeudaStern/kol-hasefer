/**
 * Contact Us & Personal Inbox API (צור קשר + תיבת הודעות באזור האישי).
 * - POST: User submits inquiry -> saved to Supabase `contact_messages` (or shared in-memory store).
 * - GET:  Logged-in user fetches their inquiries & admin replies for their Personal Inbox.
 * - PATCH: Marks replies as read by the user.
 */

import { applyCors, checkRateLimit, sanitizeEmail } from '../_lib/security.js';

// Shared in-memory store for warm serverless instances (when Supabase isn't configured yet)
globalThis.__KH_CONTACT_MESSAGES = globalThis.__KH_CONTACT_MESSAGES || [];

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

  const rl = checkRateLimit(req, { bucket: 'contact', maxRequests: 25, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. נסה שוב בעוד רגע.' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    const userId = String(req.query?.userId || '').trim();
    const userEmail = sanitizeEmail(req.query?.userEmail || '') || '';
    if (!userId && !userEmail) {
      return res.status(200).json({ ok: true, messages: [] });
    }

    if (sb) {
      try {
        const filter = userEmail
          ? `or=(user_email.eq.${encodeURIComponent(userEmail)},user_id.eq.${encodeURIComponent(userId || 'none')})`
          : `user_id=eq.${encodeURIComponent(userId)}`;
        const r = await fetch(`${sb.url}/rest/v1/contact_messages?${filter}&order=created_at.desc&limit=50`, {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) {
          const rows = await r.json();
          return res.status(200).json({ ok: true, messages: rows });
        }
      } catch {
        // Fallback to memory
      }
    }

    const mem = globalThis.__KH_CONTACT_MESSAGES.filter(
      (m) => (userEmail && m.user_email === userEmail) || (userId && m.user_id === userId),
    );
    return res.status(200).json({ ok: true, messages: mem });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }

  if (req.method === 'POST') {
    const userName = String(body?.name || '').trim().slice(0, 80);
    const userEmail = sanitizeEmail(body?.email || '') || '';
    const userPhone = String(body?.phone || '').trim().slice(0, 30);
    const subject = String(body?.subject || 'פנייה כללית').trim().slice(0, 120);
    const message = String(body?.message || '').trim().slice(0, 2000);
    const userId = String(body?.userId || '').trim().slice(0, 80);

    if (!userName || !message) {
      return res.status(400).json({ ok: false, error: 'אנא מלא שם ותוכן פנייה' });
    }
    if (!userEmail && !userPhone) {
      return res.status(400).json({ ok: false, error: 'אנא הזן מייל או טלפון כדי שנוכל לחזור אליך' });
    }

    const record = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      user_id: userId,
      user_name: userName,
      user_email: userEmail,
      user_phone: userPhone,
      subject,
      message,
      status: 'open',
      admin_reply: '',
      replied_at: null,
      reply_read_by_user: false,
      created_at: new Date().toISOString(),
    };

    globalThis.__KH_CONTACT_MESSAGES.unshift(record);
    globalThis.__KH_CONTACT_MESSAGES = globalThis.__KH_CONTACT_MESSAGES.slice(0, 300);

    if (sb) {
      try {
        await fetch(`${sb.url}/rest/v1/contact_messages`, {
          method: 'POST',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(record),
          signal: AbortSignal.timeout(4000),
        });
      } catch {
        // Already saved in memory
      }
    }

    return res.status(200).json({ ok: true, id: record.id, record });
  }

  if (req.method === 'PATCH') {
    const id = String(body?.id || '').trim();
    if (!id) return res.status(400).json({ ok: false, error: 'Missing id' });

    const target = globalThis.__KH_CONTACT_MESSAGES.find((m) => m.id === id);
    if (target) target.reply_read_by_user = true;

    if (sb) {
      try {
        await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reply_read_by_user: true }),
          signal: AbortSignal.timeout(3000),
        });
      } catch {
        // ignore
      }
    }
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
