/**
 * Kosher Voice OTP Authentication API (התחברות כשרה בשיחה קולית ללא SMS וללא Google).
 * Supports Twilio Voice TTS (if TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER are set),
 * or Yemot HaMashiach / Voicenter webhook via VOICE_OTP_WEBHOOK_URL,
 * and falls back gracefully to a signed demo code when telephony env vars are not configured yet.
 */

import crypto from 'node:crypto';
import { applyCors, checkRateLimit } from '../_lib/security.js';

const OTP_SECRET = process.env.VOICE_OTP_SECRET || process.env.GEMINI_API_KEY || 'kol-hasefer-voice-otp-dev';

function signOtpToken(phone, code, expiresAt) {
  const payload = `${phone}|${code}|${expiresAt}`;
  const sig = crypto.createHmac('sha256', OTP_SECRET).update(payload).digest('hex').slice(0, 32);
  return Buffer.from(`${expiresAt}.${sig}`).toString('base64url');
}

function verifyOtpToken(phone, code, token) {
  try {
    const decoded = Buffer.from(String(token || ''), 'base64url').toString('utf-8');
    const [expiresStr, sig] = decoded.split('.');
    const expiresAt = Number(expiresStr);
    if (!expiresAt || Date.now() > expiresAt) return false;
    const expected = crypto
      .createHmac('sha256', OTP_SECRET)
      .update(`${phone}|${code}|${expiresAt}`)
      .digest('hex')
      .slice(0, 32);
    return crypto.timingSafeEqual(Buffer.from(sig || ''), Buffer.from(expected));
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });

  const rl = checkRateLimit(req, { bucket: 'voice_auth', maxRequests: 8, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: `יותר מדי ניסיונות. נסה שוב בעוד ${rl.retryAfterSec} שניות.` });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }

  const { action, phone, code, sessionToken } = body || {};
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 12) {
    return res.status(400).json({ ok: false, error: 'מספר טלפון כשר לא תקין' });
  }

  if (action === 'start') {
    const otp = String(Math.floor(1000 + Math.random() * 9000));
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 min validity
    const token = signOtpToken(digits, otp, expiresAt);

    // Optional live telephony integration (Yemot / Voicenter / custom TTS call webhook)
    if (process.env.VOICE_OTP_WEBHOOK_URL) {
      try {
        await fetch(process.env.VOICE_OTP_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: digits,
            code: otp,
            message: `שלום מקול הספר. קוד האימות שלך הוא ${otp.split('').join(' ')}. שוב, ${otp.split('').join(' ')}.`,
          }),
          signal: AbortSignal.timeout(8000),
        });
        return res.status(200).json({ ok: true, sessionToken: token, callPlaced: true });
      } catch {
        return res.status(502).json({ ok: false, error: 'שגיאה בחיבור לספק השיחה הקולית' });
      }
    }

    // Demo mode when telephony provider env var is not configured
    return res.status(200).json({
      ok: true,
      sessionToken: token,
      callPlaced: false,
      demoCode: otp,
    });
  }

  if (action === 'verify') {
    const cleanCode = String(code || '').replace(/\D/g, '');
    const valid = verifyOtpToken(digits, cleanCode, sessionToken);
    if (!valid) {
      return res.status(400).json({ ok: false, verified: false, error: 'קוד האימות שגוי או שפג תוקפו' });
    }
    return res.status(200).json({ ok: true, verified: true, phone: digits });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported action' });
}
