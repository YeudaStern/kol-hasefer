/**
 * Security utilities for Kol HaSefer AI serverless endpoints.
 * Provides CORS enforcement, sliding-window rate limiting, payload validation, and IP extraction.
 */

const rateStore = new Map();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanup = Date.now();

export function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

export function applyCors(req, res) {
  const origin = req.headers.origin || '';
  const allowedRaw = process.env.ALLOWED_ORIGINS || '';
  const allowedList = allowedRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Allow same-origin / localhost in dev, or explicit allowlist in production
  const isLocal =
    !origin ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    origin.endsWith('.vercel.app');

  if (allowedList.length === 0 || allowedList.includes(origin) || isLocal) {
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Client-Id, X-Webhook-Secret');
    return true;
  }

  return false;
}

/**
 * In-memory sliding window rate limiter per IP + endpoint bucket.
 * For multi-region scale, swap or back with Upstash Redis / Supabase.
 */
export function checkRateLimit(req, { bucket = 'default', maxRequests = 30, windowMs = 60_000 } = {}) {
  const now = Date.now();
  if (now - lastCleanup > CLEANUP_INTERVAL_MS) {
    for (const [k, timestamps] of rateStore.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) rateStore.delete(k);
      else rateStore.set(k, fresh);
    }
    lastCleanup = now;
  }

  const ip = getClientIp(req);
  const key = `${bucket}:${ip}`;
  const history = (rateStore.get(key) || []).filter((t) => now - t < windowMs);

  if (history.length >= maxRequests) {
    const oldest = history[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  history.push(now);
  rateStore.set(key, history);
  return { allowed: true, remaining: maxRequests - history.length, retryAfterSec: 0 };
}

const ALLOWED_INLINE_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/x-m4a',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
]);

/**
 * Validates Gemini request body structure, MIME types, and size boundaries.
 */
export function validateGeminiPayload(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'גוף בקשה לא תקין' };
  }

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return { valid: false, error: 'חסר תוכן לעיבוד (contents)' };
  }

  if (body.contents.length > 20) {
    return { valid: false, error: 'יותר מדי הודעות בבקשה אחת' };
  }

  let totalTextChars = 0;
  let totalInlineBytes = 0;

  for (const item of body.contents) {
    if (!item || !Array.isArray(item.parts)) {
      return { valid: false, error: 'מבנה parts לא תקין' };
    }
    for (const part of item.parts) {
      if (typeof part.text === 'string') {
        totalTextChars += part.text.length;
      }
      if (part.inlineData) {
        const mime = String(part.inlineData.mimeType || '').split(';')[0].trim().toLowerCase();
        if (!ALLOWED_INLINE_MIMES.has(mime)) {
          return { valid: false, error: `סוג קובץ לא מורשה: ${mime}` };
        }
        const b64Len = String(part.inlineData.data || '').length;
        totalInlineBytes += Math.floor((b64Len * 3) / 4);
      }
    }
  }

  if (totalTextChars > 180_000) {
    return { valid: false, error: 'הטקסט ארוך מדי לבקשה אחת (מקסימום 180,000 תווים)' };
  }

  // Keep safely under Vercel 4.5MB JSON request limit
  if (totalInlineBytes > 3.5 * 1024 * 1024) {
    return { valid: false, error: 'הקובץ גדול מדי לשליחה ישירה - יש להשתמש בחלוקה אוטומטית' };
  }

  return { valid: true, totalTextChars, totalInlineBytes };
}

export function sanitizeEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return re.test(clean) ? clean : null;
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
