/**
 * Real Persistent User Accounts, Multi-Channel OTP Auth (Email / SMS / WhatsApp / Voice),
 * Broadcast Popups (with optional Reward + Image), and One-Time Admin Impersonation.
 * 100% backed by Supabase via db-store.js so state survives across all Vercel serverless lambdas!
 */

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

async function sendRealOtp({ identifier, channel, code }) {
  // 1. Real Email via Resend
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
          subject: `קוד התחברות לקול הספר AI: ${code}`,
          text: `שלום,\nקוד האימות שלך להתחברות לקול הספר AI הוא: ${code}\nהקוד תקף ל-10 דקות.`,
          html: `<div dir="rtl" style="font-family:Arial,sans-serif;padding:24px;max-width:480px;margin:0 auto;border:1px solid #EED9A9;border-radius:14px;">
            <h2 style="color:#0B132B;">קוד התחברות — קול הספר AI</h2>
            <p>קוד האימות החד-פעמי שלך:</p>
            <div style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#C6922E;background:#0B132B;padding:14px;border-radius:10px;text-align:center;">${escapeHtml(code)}</div>
            <p style="font-size:12px;color:#64748B;margin-top:12px;">הקוד תקף ל-10 דקות.</p>
          </div>`,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (mailResp.ok) return { delivered: true, provider: 'resend' };
    } catch {
      // fall through
    }
  }

  // 2. Real WhatsApp via Green API (if configured)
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
            message: `קול הספר AI\nקוד האימות שלך להתחברות: *${code}*\n(תקף ל-10 דקות)`,
          }),
          signal: AbortSignal.timeout(7000),
        },
      );
      if (r.ok) return { delivered: true, provider: 'whatsapp' };
    } catch {
      // fall through
    }
  }

  // 3. Real SMS via Twilio (if configured)
  if (channel === 'sms' && !identifier.includes('@') && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    try {
      let digits = identifier.replace(/\D/g, '');
      if (digits.startsWith('0')) digits = '+972' + digits.slice(1);
      else if (!digits.startsWith('+')) digits = '+' + digits;
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const form = new URLSearchParams({
        To: digits,
        From: process.env.TWILIO_FROM_NUMBER,
        Body: `קול הספר AI - קוד האימות שלך: ${code}`,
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

  const rl = checkRateLimit(req, { bucket: 'accounts', maxRequests: 60, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן מעט.' });
  }

  if (req.method === 'GET') {
    if (req.query?.action === 'broadcasts') {
      const accountKey = normalizeAccountKey(req.query?.accountKey || '');
      const all = await dbList('broadcast', 30);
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
    return res.status(200).json({ ok: true, account: acc });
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

  if (action === 'send_code') {
    const identifier = String(body.identifier || '').trim();
    const channel = ['email', 'sms', 'whatsapp', 'call'].includes(body.channel)
      ? body.channel
      : identifier.includes('@')
        ? 'email'
        : 'sms';
    const key = normalizeAccountKey(identifier);
    if (!key) {
      return res.status(400).json({ ok: false, error: 'אנא הזן כתובת אימייל או מספר טלפון תקין' });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    await dbSet('otp', key, {
      code,
      channel,
      expiresAt: Date.now() + 10 * 60 * 1000,
      createdAt: new Date().toISOString(),
    });

    const delivery = await sendRealOtp({ identifier, channel, code });
    const existing = await dbGet('account', key);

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
        return res.status(400).json({ ok: false, error: 'משתמש חדש — אנא הזן שם מלא להשלמת ההרשמה.' });
      }
      acc = {
        accountKey: key,
        name: cleanName,
        email: String(body.email || (isEmail ? identifier : '')).trim(),
        phone: String(body.phone || (!isEmail ? identifier : '')).trim(),
        cardLast4: String(body.cardLast4 || '4242').replace(/\D/g, '').slice(-4) || '4242',
        paymentMethodConnected: Boolean(body.activatePayment ?? true),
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
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
    } else {
      if (acc.banned) {
        return res.status(403).json({ ok: false, error: 'חשבון זה הושעה ע״י הנהלת המערכת. פנה לתמיכה.' });
      }
      if (body.email && String(body.email).trim() && !acc.email) acc.email = String(body.email).trim();
      if (body.phone && String(body.phone).trim() && !acc.phone) acc.phone = String(body.phone).trim();
      acc.lastLoginAt = new Date().toISOString();
    }

    await dbSet('account', key, acc);
    return res.status(200).json({ ok: true, account: acc });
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
      updatedAt: new Date().toISOString(),
    };

    await dbSet('account', key, updated);
    return res.status(200).json({ ok: true, account: updated });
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
    return res.status(200).json({ ok: true, account: acc });
  }

  if (action === 'delete_account') {
    const key = normalizeAccountKey(body.accountKey || '');
    if (key) await dbDelete('account', key);
    return res.status(200).json({ ok: true, deleted: true });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported account action' });
}
