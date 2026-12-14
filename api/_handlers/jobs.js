/**
 * Delayed Pickup & Batch Tracking Code API (משיכה מאוחרת עם מספר מעקב קצר KH-XXXX).
 * Uses Supabase `pickup_jobs` table if SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY are set,
 * otherwise uses warm serverless memory fallback (and client localStorage backup).
 */

import { applyCors, checkRateLimit, sanitizeEmail } from '../_lib/security.js';

const memoryJobs = new Map();

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

function generateShortCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `KH-${num}`;
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'jobs', maxRequests: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. נסה שוב בעוד רגע.' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    const code = String(req.query?.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ ok: false, error: 'Missing code' });

    if (sb) {
      try {
        const r = await fetch(
          `${sb.url}/rest/v1/pickup_jobs?code=eq.${encodeURIComponent(code)}&select=code,title,text,created_at&limit=1`,
          {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (r.ok) {
          const rows = await r.json();
          if (Array.isArray(rows) && rows.length > 0) {
            return res.status(200).json({ ok: true, found: true, job: rows[0] });
          }
        }
      } catch {
        // Fallback to memory
      }
    }

    const mem = memoryJobs.get(code);
    if (mem) return res.status(200).json({ ok: true, found: true, job: mem });
    return res.status(200).json({ ok: true, found: false });
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid JSON' });
      }
    }
    const title = String(body?.title || 'מסמך תורני').trim().slice(0, 160);
    const text = String(body?.text || '').trim().slice(0, 150_000);
    const email = sanitizeEmail(body?.email || '');
    const phone = String(body?.phone || '').slice(0, 30);

    if (!text) return res.status(400).json({ ok: false, error: 'תוכן ריק' });

    const code = generateShortCode();
    const record = { code, title, text, email: email || '', phone, created_at: new Date().toISOString() };
    memoryJobs.set(code, record);

    if (sb) {
      try {
        await fetch(`${sb.url}/rest/v1/pickup_jobs`, {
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

    return res.status(200).json({ ok: true, code });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
