/**
 * Real Persistent User Accounts, Password + OTP Auth (Brevo Email / Resend / Brevo SMS / Green API WhatsApp / Twilio / Voice),
 * Forgot-Password Reset Flow, Presence Heartbeat (Online/Offline tracking),
 * Broadcast Popups (with Custom Background, Header, Image & Reward), and Admin Impersonation.
 * 100% backed by Supabase via db-store.js.
 */

import crypto from 'node:crypto';
import { dbDelete, dbGet, dbList, dbSet } from '../_lib/db-store.js';
import { applyCors, checkRateLimit, escapeHtml } from '../_lib/security.js';

export function normalizeAccountKey(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return '';
  if (/^(email|phone|id):/i.test(raw)) return raw.toLowerCase();
  if (raw.includes('@')) return `email:${raw.toLowerCase()}`;
  const digits = raw.replace(/\D/g, '');
  return digits ? `phone:${digits}` : `id:${raw.toLowerCase()}`;
}

function hashPassword(password, saltHex = '') {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 32);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeAccount(acc) {
  if (!acc) return null;
  const copy = { ...acc };
  delete copy.passwordHash;
  return copy;
}

export async function pushUserNotification(ownerIdOrKey, notif) {
  const accounts = await dbList('account', 300);
  const entry = {
    id: `ntf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    read: false,
    createdAt: new Date().toISOString(),
    ...notif,
  };
  const cleanTarget = String(ownerIdOrKey || '').toLowerCase();
  for (const acc of accounts) {
    const keys = [
      acc.accountKey,
      acc.email ? `u:${acc.email.toLowerCase()}` : '',
      acc.phone ? `p:${acc.phone.replace(/\D/g, '')}` : '',
    ].map((k) => String(k || '').toLowerCase());
    if (keys.includes(cleanTarget)) {
      acc.notifications = [entry, ...(acc.notifications || [])].slice(0, 50);
      await dbSet('account', acc.accountKey, acc);
    }
  }
}

async function sendRealOtp({ identifier, channel, code, purpose = 'התחברות' }) {
  const htmlBody = `<div dir="rtl" style="font-family:Arial,sans-serif;padding:24px;max-width:480px;margin:0 auto;border:1px solid #EED9A9;border-radius:14px;">
    <h2 style="color:#0B132B;">קוד ${escapeHtml(purpose)} | קול הספר AI</h2>
    <p>קוד האימות החד-פעמי שלך:</p>
    <div style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#C6922E;background:#0B132B;padding:14px;border-radius:10px;text-align:center;">${escapeHtml(code)}</div>
    <p style="font-size:12px;color:#64748B;margin-top:12px;">הקוד תקף ל-10 דקות.</p>
  </div>`;

  // 1A. Real Email via Brevo (BREVO_API_KEY)
  if (channel === 'email' && identifier.includes('@') && process.env.BREVO_API_KEY) {
    try {
      const senderEmail = process.env.BREVO_SENDER_EMAIL || process.env.EMAIL_FROM || 'no-reply@kol-hasefer.app';
      const senderName = process.env.BREVO_SENDER_NAME || 'קול הספר AI';
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail.replace(/.*<([^>]+)>.*/, '$1').trim() },
          to: [{ email: identifier }],
          subject: `קוד ${purpose} לקול הספר AI: ${code}`,
          htmlContent: htmlBody,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) return { delivered: true, provider: 'brevo_email' };
    } catch {
      // fall through
    }
  }

  // 1B. Real Email via Resend (RESEND_API_KEY)
  if (channel === 'email' && identifier.includes('@') && process.env.RESEND_API_KEY) {
    try {
      const mailResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>',
          to: [identifier],
          subject: `קוד ${purpose} לקול הספר AI: ${code}`,
          html: htmlBody,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (mailResp.ok) return { delivered: true, provider: 'resend' };
    } catch {
      // fall through
    }
  }

  // 2. Real WhatsApp via Green API
  if (channel === 'whatsapp' && !identifier.includes('@') && process.env.GREEN_API_ID && process.env.GREEN_API_TOKEN) {
    try {
      let digits = identifier.replace(/\D/g, '');
      if (digits.startsWith('0')) digits = '972' + digits.slice(1);
      const r = await fetch(
        `https://api.green-api.com/waInstance${process.env.GREEN_API_ID}/sendMessage/${process.env.GREEN_API_TOKEN}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: `${digits}@c.us`,
            message: `קול הספר AI\nקוד ${purpose} שלך: *${code}*\n(תקף ל-10 דקות)`,
          }),
          signal: AbortSignal.timeout(7000),
        },
      );
      if (r.ok) return { delivered: true, provider: 'whatsapp' };
    } catch {
      // fall through
    }
  }

  // 3A. Real SMS via Brevo Transactional SMS (uses the same BREVO_API_KEY!)
  if (channel === 'sms' && !identifier.includes('@') && process.env.BREVO_API_KEY && process.env.BREVO_SMS_ENABLED === 'true') {
    try {
      let digits = identifier.replace(/\D/g, '');
      if (digits.startsWith('0')) digits = '972' + digits.slice(1);
      const r = await fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: (process.env.BREVO_SMS_SENDER || 'KolHaSefer').slice(0, 11),
          recipient: digits,
          content: `Kol HaSefer AI code: ${code}`,
          type: 'transactional',
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (r.ok) return { delivered: true, provider: 'brevo_sms' };
    } catch {
      // fall through
    }
  }

  // 3B. Real SMS via Twilio
  if (channel === 'sms' && !identifier.includes('@') && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    try {
      let digits = identifier.replace(/\D/g, '');
      if (digits.startsWith('0')) digits = '+972' + digits.slice(1);
      else if (!digits.startsWith('+')) digits = '+' + digits;
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const form = new URLSearchParams({
        To: digits,
        From: process.env.TWILIO_FROM_NUMBER,
        Body: `קול הספר AI - קוד ${purpose}: ${code}`,
      });
      const r = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
          signal: AbortSignal.timeout(7000),
        },
      );
      if (r.ok) return { delivered: true, provider: 'twilio' };
    } catch {
      // fall through
    }
  }

  // 4. Real Voice Call OTP via Webhook
  if (channel === 'call' && !identifier.includes('@') && process.env.VOICE_OTP_WEBHOOK_URL) {
    try {
      const vr = await fetch(process.env.VOICE_OTP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: identifier.replace(/\D/g, ''), code }),
        signal: AbortSignal.timeout(7000),
      });
      if (vr.ok) return { delivered: true, provider: 'voice_webhook' };
    } catch {
      // fall through
    }
  }

  return { delivered: false, provider: 'none' };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'accounts', maxRequests: 80, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן מעט.' });
  }

  if (req.method === 'GET') {
    if (req.query?.action === 'broadcasts') {
      const accountKey = normalizeAccountKey(req.query?.accountKey || '');
      const all = await dbList('broadcast', 40);
      const active = all.filter((b) => b && b.active !== false);
      return res.status(200).json({
        ok: true,
        broadcasts: active.map((b) => ({
          ...b,
          claimedByMe: Boolean(accountKey && Array.isArray(b.claimedBy) && b.claimedBy.includes(accountKey)),
        })),
      });
    }
    const accountKey = normalizeAccountKey(req.query?.accountKey || req.query?.identifier || '');
    const acc = accountKey ? await dbGet('account', accountKey) : null;
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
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

  // 1. Register New User (Name + Email + Phone + Password)
  if (action === 'register') {
    const name = String(body.name || '').trim().slice(0, 80);
    const email = String(body.email || '').trim().slice(0, 120);
    const phone = String(body.phone || '').trim().slice(0, 40);
    const password = String(body.password || '');
    const identifier = email || phone;

    if (!name) return res.status(400).json({ ok: false, error: 'יש להזין שם מלא להרשמה' });
    if (!identifier) return res.status(400).json({ ok: false, error: 'יש להזין מייל או טלפון' });
    if (password.length < 4) return res.status(400).json({ ok: false, error: 'הסיסמה חייבת להכיל לפחות 4 תווים' });

    const key = normalizeAccountKey(identifier);
    const existing = await dbGet('account', key);
    if (existing) {
      return res.status(409).json({ ok: false, error: 'משתמש עם מייל/טלפון זה כבר רשום במערכת. עבור ללשונית "התחברות משתמש קיים".' });
    }

    const nowIso = new Date().toISOString();
    const acc = {
      accountKey: key,
      name,
      email,
      phone,
      passwordHash: hashPassword(password),
      cardLast4: '4242',
      paymentMethodConnected: true,
      minutes: 60,
      pages: 15,
      alonCredits: 2,
      totalPaidIls: 0,
      totalGenerations: 0,
      estimatedSavedIls: 0,
      tierOverride: '',
      history: [],
      purchaseHistory: [],
      notifications: [],
      banned: false,
      restrictedFromPublishing: false,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastSeenAt: nowIso,
      isOnline: true,
    };
    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
  }

  // 2. Existing User Password Login (Email/Phone + Password - NO name needed!)
  if (action === 'login_password') {
    const identifier = String(body.identifier || '').trim();
    const password = String(body.password || '');
    const key = normalizeAccountKey(identifier);
    if (!key || !password) {
      return res.status(400).json({ ok: false, error: 'יש להזין מייל או טלפון וסיסמה' });
    }

    const acc = await dbGet('account', key);
    if (!acc) {
      return res.status(404).json({ ok: false, error: 'לא נמצא חשבון עם פרטים אלו. עבור ללשונית "הרשמה חדשה".' });
    }
    if (acc.banned) {
      return res.status(403).json({ ok: false, error: 'חשבון זה הושעה ע״י הנהלת המערכת. פנה לתמיכה.' });
    }
    if (!acc.passwordHash) {
      return res.status(400).json({ ok: false, error: 'לחשבון זה טרם הוגדרה סיסמה. התחבר עם קוד אימות או לחץ "שכחתי סיסמה" להגדרת סיסמה.' });
    }
    if (!verifyPassword(password, acc.passwordHash)) {
      return res.status(401).json({ ok: false, error: 'סיסמה שגויה. נסה שוב או לחץ על "שכחתי סיסמה".' });
    }

    acc.lastLoginAt = new Date().toISOString();
    acc.lastSeenAt = acc.lastLoginAt;
    acc.isOnline = true;
    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
  }

  // 3. Send Verification Code (Login OR Forgot Password Reset)
  if (action === 'send_code') {
    const identifier = String(body.identifier || '').trim();
    const purpose = body.purpose === 'reset' ? 'איפוס סיסמה' : 'התחברות';
    const channel = ['email', 'sms', 'whatsapp', 'call'].includes(body.channel)
      ? body.channel
      : identifier.includes('@')
        ? 'email'
        : 'sms';
    const key = normalizeAccountKey(identifier);
    if (!key) {
      return res.status(400).json({ ok: false, error: 'אנא הזן כתובת אימייל או מספר טלפון תקין' });
    }

    const existing = await dbGet('account', key);
    if (body.purpose === 'reset' && !existing) {
      return res.status(404).json({ ok: false, error: 'לא נמצא חשבון רשום עם מייל/טלפון זה' });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    await dbSet('otp', key, {
      code,
      channel,
      purpose: body.purpose || 'login',
      expiresAt: Date.now() + 10 * 60 * 1000,
      createdAt: new Date().toISOString(),
    });

    const delivery = await sendRealOtp({ identifier, channel, code, purpose });

    return res.status(200).json({
      ok: true,
      channel,
      existingUser: Boolean(existing),
      existingName: existing?.name || '',
      deliveredExternally: delivery.delivered,
      provider: delivery.provider,
      devFallback: !delivery.delivered,
      demoCode: delivery.delivered ? undefined : code,
    });
  }

  // 4. Reset Password after OTP Verification
  if (action === 'reset_password') {
    const identifier = String(body.identifier || '').trim();
    const code = String(body.code || '').trim();
    const newPassword = String(body.newPassword || '');
    const key = normalizeAccountKey(identifier);

    if (!key || !code || newPassword.length < 4) {
      return res.status(400).json({ ok: false, error: 'הזן קוד אימות וסיסמה חדשה (לפחות 4 תווים)' });
    }
    const saved = await dbGet('otp', key);
    if (!saved || saved.expiresAt < Date.now() || saved.code !== code) {
      return res.status(401).json({ ok: false, error: 'קוד האימות שגוי או פג תוקף' });
    }
    const acc = await dbGet('account', key);
    if (!acc) return res.status(404).json({ ok: false, error: 'החשבון לא נמצא' });

    await dbDelete('otp', key);
    acc.passwordHash = hashPassword(newPassword);
    acc.lastLoginAt = new Date().toISOString();
    acc.lastSeenAt = acc.lastLoginAt;
    acc.isOnline = true;
    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
  }

  // 5. Verify OTP Code Login
  if (action === 'verify_code') {
    const identifier = String(body.identifier || '').trim();
    const code = String(body.code || '').trim();
    const key = normalizeAccountKey(identifier);
    const saved = await dbGet('otp', key);

    if (!saved || saved.expiresAt < Date.now() || saved.code !== code) {
      return res.status(401).json({ ok: false, error: 'קוד האימות שגוי או שפג תוקפו. שלח קוד חדש ונסה שוב.' });
    }
    await dbDelete('otp', key);

    let acc = await dbGet('account', key);
    if (!acc) {
      const isEmail = identifier.includes('@');
      const cleanName = String(body.name || '').trim();
      if (!cleanName) {
        return res.status(400).json({ ok: false, error: 'משתמש חדש: עבור ללשונית "הרשמה חדשה" והזן שם מלא.' });
      }
      const nowIso = new Date().toISOString();
      acc = {
        accountKey: key,
        name: cleanName,
        email: String(body.email || (isEmail ? identifier : '')).trim(),
        phone: String(body.phone || (!isEmail ? identifier : '')).trim(),
        passwordHash: body.password ? hashPassword(body.password) : '',
        cardLast4: '4242',
        paymentMethodConnected: true,
        minutes: 60,
        pages: 15,
        alonCredits: 2,
        totalPaidIls: 0,
        totalGenerations: 0,
        estimatedSavedIls: 0,
        tierOverride: '',
        history: [],
        purchaseHistory: [],
        notifications: [],
        banned: false,
        restrictedFromPublishing: false,
        createdAt: nowIso,
        lastLoginAt: nowIso,
        lastSeenAt: nowIso,
      };
    } else {
      if (acc.banned) {
        return res.status(403).json({ ok: false, error: 'חשבון זה הושעה ע״י הנהלת המערכת. פנה לתמיכה.' });
      }
      acc.lastLoginAt = new Date().toISOString();
      acc.lastSeenAt = acc.lastLoginAt;
    }

    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
  }

  // 6. Presence Heartbeat (tracks online vs offline users in Dashboard!)
  if (action === 'heartbeat') {
    const key = normalizeAccountKey(body.accountKey || '');
    if (key) {
      const acc = await dbGet('account', key);
      if (acc) {
        acc.lastSeenAt = new Date().toISOString();
        await dbSet('account', key, acc);
      }
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'sync_state') {
    const key = normalizeAccountKey(body.accountKey || body.identifier || '');
    if (!key) return res.status(400).json({ ok: false, error: 'Missing accountKey' });

    const prev = (await dbGet('account', key)) || {
      accountKey: key,
      createdAt: new Date().toISOString(),
      notifications: [],
    };
    const patch = body.state || {};
    const updated = {
      ...prev,
      name: patch.name ?? prev.name ?? 'משתמש',
      email: patch.email ?? prev.email ?? '',
      phone: patch.phone ?? prev.phone ?? '',
      cardLast4: patch.cardLast4 ?? prev.cardLast4 ?? '4242',
      paymentMethodConnected: patch.paymentMethodConnected ?? prev.paymentMethodConnected ?? false,
      minutes: typeof patch.minutes === 'number' ? patch.minutes : prev.minutes ?? 60,
      pages: typeof patch.pages === 'number' ? patch.pages : prev.pages ?? 15,
      alonCredits: typeof patch.alonCredits === 'number' ? patch.alonCredits : prev.alonCredits ?? 0,
      totalPaidIls: typeof patch.totalPaidIls === 'number' ? patch.totalPaidIls : prev.totalPaidIls ?? 0,
      totalGenerations: typeof patch.totalGenerations === 'number' ? patch.totalGenerations : prev.totalGenerations ?? 0,
      estimatedSavedIls: typeof patch.estimatedSavedIls === 'number' ? patch.estimatedSavedIls : prev.estimatedSavedIls ?? 0,
      history: Array.isArray(patch.history) ? patch.history.slice(0, 60) : prev.history || [],
      purchaseHistory: Array.isArray(patch.purchaseHistory) ? patch.purchaseHistory.slice(0, 60) : prev.purchaseHistory || [],
      dailyDedication: patch.dailyDedication !== undefined ? patch.dailyDedication : prev.dailyDedication || null,
      lastSeenAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dbSet('account', key, updated);
    return res.status(200).json({ ok: true, account: sanitizeAccount(updated) });
  }

  if (action === 'mark_notifications_read') {
    const key = normalizeAccountKey(body.accountKey || '');
    const acc = key ? await dbGet('account', key) : null;
    if (acc && Array.isArray(acc.notifications)) {
      acc.notifications.forEach((n) => {
        n.read = true;
      });
      await dbSet('account', key, acc);
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'claim_broadcast') {
    const broadcastId = String(body.broadcastId || '').trim();
    const accountKey = normalizeAccountKey(body.accountKey || body.clientId || '');
    const b = broadcastId ? await dbGet('broadcast', broadcastId) : null;
    if (!b || b.active === false) return res.status(404).json({ ok: false, error: 'ההודעה אינה פעילה עוד' });

    const rewardType = b.rewardType || (b.giftMinutes > 0 ? 'minutes' : 'none');
    const rewardAmount = Number(b.rewardAmount ?? b.giftMinutes ?? 0);
    if (rewardType === 'none' || rewardAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'הודעה זו אינה כוללת תגמול' });
    }

    b.claimedBy = Array.isArray(b.claimedBy) ? b.claimedBy : [];
    if (accountKey && b.claimedBy.includes(accountKey)) {
      return res.status(400).json({ ok: false, error: 'כבר אספת את התגמול מהודעה זו!' });
    }
    if (accountKey) b.claimedBy.push(accountKey);
    await dbSet('broadcast', broadcastId, b);

    const acc = accountKey ? await dbGet('account', accountKey) : null;
    if (acc) {
      if (rewardType === 'pages') acc.pages = (Number(acc.pages) || 0) + rewardAmount;
      else if (rewardType === 'alon') acc.alonCredits = (Number(acc.alonCredits) || 0) + rewardAmount;
      else acc.minutes = (Number(acc.minutes) || 0) + rewardAmount;
      await dbSet('account', accountKey, acc);
    }

    return res.status(200).json({
      ok: true,
      rewardType,
      rewardAmount,
      grantedMinutes: rewardType === 'minutes' ? rewardAmount : 0,
    });
  }

  if (action === 'impersonate_login') {
    const token = String(body.token || '').trim();
    const entry = token ? await dbGet('impersonate', token) : null;
    if (!entry || entry.expiresAt < Date.now()) {
      return res.status(401).json({ ok: false, error: 'קישור הכניסה פג תוקף או אינו תקין' });
    }
    await dbDelete('impersonate', token);
    const acc = await dbGet('account', entry.accountKey);
    if (!acc) return res.status(404).json({ ok: false, error: 'החשבון לא נמצא' });
    return res.status(200).json({ ok: true, account: sanitizeAccount(acc) });
  }

  if (action === 'logout') {
    const key = normalizeAccountKey(body.accountKey || body.identifier || '');
    if (key) {
      const acc = await dbGet('account', key);
      if (acc) {
        acc.isOnline = false;
        acc.lastSeenAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        await dbSet('account', key, acc);
      }
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'change_password') {
    const key = normalizeAccountKey(body.accountKey || body.identifier || '');
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!key || newPassword.length < 4) {
      return res.status(400).json({ ok: false, error: 'הסיסמה החדשה חייבת להכיל לפחות 4 תווים' });
    }
    const acc = await dbGet('account', key);
    if (!acc) return res.status(404).json({ ok: false, error: 'החשבון לא נמצא' });
    if (acc.passwordHash && !verifyPassword(currentPassword, acc.passwordHash)) {
      return res.status(401).json({ ok: false, error: 'הסיסמה הנוכחית שגויה' });
    }
    acc.passwordHash = hashPassword(newPassword);
    acc.updatedAt = new Date().toISOString();
    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, message: 'הסיסמה עודכנה בהצלחה!' });
  }

  if (action === 'delete_account') {
    const key = normalizeAccountKey(body.accountKey || '');
    if (key) await dbDelete('account', key);
    return res.status(200).json({ ok: true, deleted: true });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported account action' });
}
