/**
 * Persistent User Accounts & Multi-Channel OTP Auth API (Email / SMS / Voice Call).
 * Stores full user state (profile, balances, history, purchases, notifications) across sessions,
 * and supports permanent account deletion & admin management.
 */

import { applyCors, checkRateLimit, escapeHtml } from '../_lib/security.js';

globalThis.__KH_ACCOUNTS = globalThis.__KH_ACCOUNTS || {};
globalThis.__KH_AUTH_CODES = globalThis.__KH_AUTH_CODES || {};
globalThis.__KH_BROADCASTS = globalThis.__KH_BROADCASTS || [];
globalThis.__KH_IMPERSONATE_TOKENS = globalThis.__KH_IMPERSONATE_TOKENS || {};

export function normalizeAccountKey(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return '';
  if (/^(email|phone|id):/i.test(raw)) return raw.toLowerCase();
  if (raw.includes('@')) return `email:${raw.toLowerCase()}`;
  const digits = raw.replace(/\D/g, '');
  return digits ? `phone:${digits}` : `id:${raw.toLowerCase()}`;
}

export function pushUserNotification(ownerIdOrKey, notif) {
  const accounts = globalThis.__KH_ACCOUNTS || {};
  const entry = {
    id: `ntf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    read: false,
    createdAt: new Date().toISOString(),
    ...notif,
  };
  // Match by exact key, ownerId, email, or phone
  const cleanTarget = String(ownerIdOrKey || '').toLowerCase();
  for (const acc of Object.values(accounts)) {
    const keys = [
      acc.accountKey,
      acc.email ? `u:${acc.email.toLowerCase()}` : '',
      acc.phone ? `p:${acc.phone.replace(/\D/g, '')}` : '',
    ].map((k) => String(k || '').toLowerCase());
    if (keys.includes(cleanTarget)) {
      acc.notifications = [entry, ...(acc.notifications || [])].slice(0, 50);
    }
  }
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'accounts', maxRequests: 50, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. המתן מעט.' });
  }

  if (req.method === 'GET') {
    if (req.query?.action === 'broadcasts') {
      const accountKey = normalizeAccountKey(req.query?.accountKey || '');
      const active = (globalThis.__KH_BROADCASTS || []).filter((b) => b.active !== false);
      return res.status(200).json({
        ok: true,
        broadcasts: active.map((b) => ({
          ...b,
          claimedByMe: Boolean(accountKey && Array.isArray(b.claimedBy) && b.claimedBy.includes(accountKey)),
        })),
      });
    }
    const accountKey = normalizeAccountKey(req.query?.accountKey || req.query?.identifier || '');
    const acc = accountKey ? globalThis.__KH_ACCOUNTS[accountKey] : null;
    if (!acc) {
      return res.status(200).json({ ok: true, account: null });
    }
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
    const channel = ['email', 'sms', 'call'].includes(body.channel) ? body.channel : identifier.includes('@') ? 'email' : 'sms';
    const key = normalizeAccountKey(identifier);
    if (!key) {
      return res.status(400).json({ ok: false, error: 'אנא הזן כתובת אימייל או מספר טלפון תקין' });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    globalThis.__KH_AUTH_CODES[key] = {
      code,
      channel,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };

    let deliveredExternally = false;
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
        deliveredExternally = mailResp.ok;
      } catch {
        deliveredExternally = false;
      }
    }

    if (channel === 'call' && !identifier.includes('@') && process.env.VOICE_OTP_WEBHOOK_URL) {
      try {
        const vr = await fetch(process.env.VOICE_OTP_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: identifier.replace(/\D/g, ''), code }),
          signal: AbortSignal.timeout(7000),
        });
        deliveredExternally = vr.ok;
      } catch {
        deliveredExternally = false;
      }
    }

    const existing = globalThis.__KH_ACCOUNTS[key];
    return res.status(200).json({
      ok: true,
      channel,
      existingUser: Boolean(existing),
      existingName: existing?.name || '',
      deliveredExternally,
      devFallback: !deliveredExternally,
      demoCode: deliveredExternally ? undefined : code,
    });
  }

  if (action === 'verify_code') {
    const identifier = String(body.identifier || '').trim();
    const code = String(body.code || '').trim();
    const key = normalizeAccountKey(identifier);
    const saved = globalThis.__KH_AUTH_CODES[key];

    if (!saved || saved.expiresAt < Date.now() || saved.code !== code) {
      return res.status(401).json({ ok: false, error: 'קוד האימות שגוי או שפג תוקפו. נסה שוב.' });
    }
    delete globalThis.__KH_AUTH_CODES[key];

    let acc = globalThis.__KH_ACCOUNTS[key];
    if (!acc) {
      const isEmail = identifier.includes('@');
      acc = {
        accountKey: key,
        name: String(body.name || '').trim() || (isEmail ? identifier.split('@')[0] : 'לומד יקר'),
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
        history: [],
        purchaseHistory: [],
        notifications: [],
        banned: false,
        restrictedFromPublishing: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      globalThis.__KH_ACCOUNTS[key] = acc;
    } else {
      if (acc.banned) {
        return res.status(403).json({ ok: false, error: 'חשבון זה הושעה ע״י הנהלת המערכת. פנה לתמיכה.' });
      }
      if (body.name && String(body.name).trim()) acc.name = String(body.name).trim();
      if (body.email && String(body.email).trim()) acc.email = String(body.email).trim();
      if (body.phone && String(body.phone).trim()) acc.phone = String(body.phone).trim();
      acc.lastLoginAt = new Date().toISOString();
    }

    return res.status(200).json({ ok: true, account: acc });
  }

  if (action === 'sync_state') {
    const key = normalizeAccountKey(body.accountKey || body.identifier || '');
    if (!key) return res.status(400).json({ ok: false, error: 'Missing accountKey' });

    const prev = globalThis.__KH_ACCOUNTS[key] || {
      accountKey: key,
      createdAt: new Date().toISOString(),
      notifications: [],
    };
    const patch = body.state || {};
    globalThis.__KH_ACCOUNTS[key] = {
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

    return res.status(200).json({ ok: true, account: globalThis.__KH_ACCOUNTS[key] });
  }

  if (action === 'mark_notifications_read') {
    const key = normalizeAccountKey(body.accountKey || '');
    const acc = globalThis.__KH_ACCOUNTS[key];
    if (acc && Array.isArray(acc.notifications)) {
      acc.notifications.forEach((n) => {
        n.read = true;
      });
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'claim_broadcast') {
    const broadcastId = String(body.broadcastId || '').trim();
    const accountKey = normalizeAccountKey(body.accountKey || body.clientId || '');
    const b = (globalThis.__KH_BROADCASTS || []).find((x) => x.id === broadcastId && x.active !== false);
    if (!b) return res.status(404).json({ ok: false, error: 'ההודעה אינה פעילה עוד' });
    if (!b.giftMinutes || b.giftMinutes <= 0) {
      return res.status(400).json({ ok: false, error: 'הודעה זו אינה כוללת מתנת דקות' });
    }
    b.claimedBy = Array.isArray(b.claimedBy) ? b.claimedBy : [];
    if (accountKey && b.claimedBy.includes(accountKey)) {
      return res.status(400).json({ ok: false, error: 'כבר אספת את דקות המתנה מהודעה זו!' });
    }
    if (accountKey) b.claimedBy.push(accountKey);
    const acc = accountKey ? globalThis.__KH_ACCOUNTS[accountKey] : null;
    if (acc) {
      acc.minutes = (Number(acc.minutes) || 0) + Number(b.giftMinutes);
    }
    return res.status(200).json({ ok: true, grantedMinutes: Number(b.giftMinutes) });
  }

  if (action === 'impersonate_login') {
    const token = String(body.token || '').trim();
    const entry = token ? globalThis.__KH_IMPERSONATE_TOKENS[token] : null;
    if (!entry || entry.expiresAt < Date.now()) {
      return res.status(401).json({ ok: false, error: 'קישור הכניסה פג תוקף או אינו תקין' });
    }
    delete globalThis.__KH_IMPERSONATE_TOKENS[token];
    const acc = globalThis.__KH_ACCOUNTS[entry.accountKey];
    if (!acc) return res.status(404).json({ ok: false, error: 'החשבון לא נמצא' });
    return res.status(200).json({ ok: true, account: acc });
  }

  if (action === 'delete_account') {
    const key = normalizeAccountKey(body.accountKey || '');
    if (key && globalThis.__KH_ACCOUNTS[key]) {
      delete globalThis.__KH_ACCOUNTS[key];
    }
    return res.status(200).json({ ok: true, deleted: true });
  }

  return res.status(400).json({ ok: false, error: 'Unsupported account action' });
}
