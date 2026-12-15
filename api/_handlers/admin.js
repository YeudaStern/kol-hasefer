/**
 * Admin Dashboard API (דשבורד מנהל אישי - יהודה שטרן).
 * Protected server-side via ADMIN_PASSWORD env var (defaults to 'yehuda2026').
 * Provides:
 *  - Real-time system health & service connectivity
 *  - Live usage metrics (generations, library items, comments, inquiries)
 *  - Structured contact inquiries table + direct admin reply (emails user + delivers to user's Personal Inbox!)
 *  - Admin moderation (delete library item / comment)
 */

import { normalizeAccountKey } from './accounts.js';
import { applyCors, checkRateLimit, escapeHtml } from '../_lib/security.js';

globalThis.__KH_CONTACT_MESSAGES = globalThis.__KH_CONTACT_MESSAGES || [];
globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS || [];
globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS || [];
globalThis.__KH_ACCOUNTS = globalThis.__KH_ACCOUNTS || {};
globalThis.__KH_SUB_ADMINS = globalThis.__KH_SUB_ADMINS || [];

const ROLE_LABELS = {
  super: 'מנהל-על (גישה מלאה)',
  content: 'מנהל תוכן ואוצר',
  support: 'מנהל תמיכה ומשתמשים',
  billing: 'מנהל כספים וחבילות',
};

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD || 'yehuda2026';
}

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

function resolveAdminSession(req, body) {
  const provided = String(
    req.headers['x-admin-password'] || body?.password || req.query?.password || '',
  ).trim();
  if (!provided) return null;

  if (provided === getAdminPassword()) {
    return {
      isSuper: true,
      role: 'super',
      roleLabel: ROLE_LABELS.super,
      name: 'יהודה שטרן (מנהל-על)',
    };
  }

  const sub = (globalThis.__KH_SUB_ADMINS || []).find((a) => a.password === provided);
  if (sub) {
    return {
      isSuper: sub.role === 'super',
      role: sub.role,
      roleLabel: ROLE_LABELS[sub.role] || sub.role,
      name: sub.name,
      id: sub.id,
    };
  }
  return null;
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'admin', maxRequests: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי ניסיונות. המתן מעט.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const adminSession = resolveAdminSession(req, body);
  if (!adminSession) {
    return res.status(401).json({ ok: false, error: 'סיסמת מנהל שגויה' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    let inquiries = [...globalThis.__KH_CONTACT_MESSAGES];
    let usageLogs = [];
    let aiFeedback = [...(globalThis.__KH_AI_FEEDBACK || [])];
    let sponsoredPools = [...(globalThis.__KH_DONATION_POOLS || [])];
    let libraryCount = globalThis.__KH_LIBRARY_ITEMS.length;
    let commentsCount = globalThis.__KH_LIBRARY_COMMENTS.length;
    let supabaseTablesReady = false;
    let supabaseError = '';

    if (sb) {
      try {
        const [inqRes, logRes, libRes, comRes, fbRes, poolRes] = await Promise.all([
          fetch(`${sb.url}/rest/v1/contact_messages?select=*&order=created_at.desc&limit=100`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/usage_logs?select=task_type,model_used,status,created_at&order=created_at.desc&limit=200`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/library_items?select=id`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/library_comments?select=id`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/ai_feedback?select=*&order=created_at.desc&limit=40`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/sponsored_pools?select=*&order=created_at.desc&limit=20`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
        ]);
        if (inqRes.ok) {
          inquiries = await inqRes.json();
          supabaseTablesReady = true;
        } else {
          supabaseError = `טבלאות Supabase טרם הורצו (${inqRes.status}) — הרץ את supabase-schema.sql`;
        }
        if (logRes.ok) usageLogs = await logRes.json();
        if (libRes.ok) {
          const rows = await libRes.json();
          if (Array.isArray(rows)) libraryCount = rows.length;
        }
        if (comRes.ok) {
          const rows = await comRes.json();
          if (Array.isArray(rows)) commentsCount = rows.length;
        }
        if (fbRes.ok) aiFeedback = await fbRes.json();
        if (poolRes.ok) sponsoredPools = await poolRes.json();
      } catch (e) {
        supabaseError = e.message || 'שגיאת חיבור ל-Supabase';
      }
    }

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayGens = usageLogs.filter((l) => String(l.created_at || '').startsWith(todayPrefix)).length;
    const errorCount = usageLogs.filter((l) => l.status && l.status !== 'ok').length;
    const taskBreakdown = {};
    const uniqueUsers = new Set();
    for (const l of usageLogs) {
      const k = l.task_type || 'other';
      taskBreakdown[k] = (taskBreakdown[k] || 0) + 1;
      if (l.client_id && l.client_id !== 'anonymous') uniqueUsers.add(l.client_id);
    }
    for (const inq of inquiries) {
      if (inq.user_email) uniqueUsers.add(inq.user_email.toLowerCase());
      else if (inq.user_id) uniqueUsers.add(inq.user_id);
    }
    for (const item of globalThis.__KH_LIBRARY_ITEMS || []) {
      if (item.ownerId && item.ownerId !== 'system_seed') uniqueUsers.add(item.ownerId);
    }

    const users = Object.values(globalThis.__KH_ACCOUNTS || {});
    const libraryItems = (globalThis.__KH_LIBRARY_ITEMS || []).slice(0, 80);
    const libraryComments = (globalThis.__KH_LIBRARY_COMMENTS || []).slice(0, 100);
    const subAdmins = adminSession.isSuper
      ? (globalThis.__KH_SUB_ADMINS || []).map((a) => ({
          id: a.id,
          name: a.name,
          role: a.role,
          roleLabel: ROLE_LABELS[a.role] || a.role,
          password: a.password,
          createdAt: a.createdAt,
        }))
      : [];

    return res.status(200).json({
      ok: true,
      serverTime: new Date().toISOString(),
      adminSession,
      services: {
        gemini: Boolean(process.env.GEMINI_API_KEY),
        supabaseEnv: Boolean(sb),
        supabaseTablesReady,
        supabaseError,
        resendEmail: Boolean(process.env.RESEND_API_KEY),
        voiceOtp: Boolean(process.env.VOICE_OTP_WEBHOOK_URL),
        inboundEmail: Boolean(process.env.INBOUND_EMAIL_SECRET),
      },
      metrics: {
        usersCount: Math.max(uniqueUsers.size, users.length, inquiries.length > 0 ? 1 : 0),
        totalGenerations: usageLogs.length,
        todayGenerations: todayGens,
        errorCount,
        libraryCount,
        commentsCount,
        openInquiries: inquiries.filter((i) => i.status === 'open').length,
        totalInquiries: inquiries.length,
        taskBreakdown,
      },
      inquiries,
      aiFeedback,
      sponsoredPools,
      users,
      libraryItems,
      libraryComments,
      subAdmins,
    });
  }

  if (req.method === 'POST') {
    const { action } = body || {};

    if (action === 'reply') {
      const id = String(body.id || '').trim();
      const replyText = String(body.replyText || '').trim().slice(0, 2000);
      if (!id || !replyText) {
        return res.status(400).json({ ok: false, error: 'אנא כתוב תגובה לפני השליחה' });
      }

      const repliedAt = new Date().toISOString();
      let targetEmail = '';
      let targetSubject = 'תשובה לפנייתך';
      let targetName = '';

      const memMsg = globalThis.__KH_CONTACT_MESSAGES.find((m) => m.id === id);
      if (memMsg) {
        memMsg.admin_reply = replyText;
        memMsg.status = 'replied';
        memMsg.replied_at = repliedAt;
        memMsg.reply_read_by_user = false;
        targetEmail = memMsg.user_email || '';
        targetSubject = memMsg.subject || targetSubject;
        targetName = memMsg.user_name || '';
      }

      if (sb) {
        try {
          const getR = await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}&select=*&limit=1`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(3000),
          });
          if (getR.ok) {
            const rows = await getR.json();
            if (rows?.[0]) {
              targetEmail = rows[0].user_email || targetEmail;
              targetSubject = rows[0].subject || targetSubject;
              targetName = rows[0].user_name || targetName;
            }
          }
          await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: {
              apikey: sb.key,
              Authorization: `Bearer ${sb.key}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              admin_reply: replyText,
              status: 'replied',
              replied_at: repliedAt,
              reply_read_by_user: false,
            }),
            signal: AbortSignal.timeout(4000),
          });
        } catch {
          // Already updated in memory
        }
      }

      // Send email copy to user if Resend is configured and user provided an email
      let emailSent = false;
      if (targetEmail && process.env.RESEND_API_KEY) {
        try {
          const mailResp = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>',
              to: [targetEmail],
              subject: `תגובה לפנייתך: ${targetSubject} | קול הספר AI`,
              text: `שלום ${targetName},\n\nלהלן תגובת צוות קול הספר AI:\n${replyText}\n\nניתן לצפות בתגובה גם באזור האישי שלך באתר.`,
              html: `<div dir="rtl" style="font-family:David,Arial,sans-serif;line-height:1.8;max-width:640px;margin:0 auto;padding:24px;border:1px solid #EED9A9;border-radius:14px;">
                <h2 style="color:#0B132B;">שלום ${escapeHtml(targetName || 'משתמש יקר')},</h2>
                <p>התקבלה תגובה חדשה מהמערכת לפנייתך בנושא <strong>${escapeHtml(targetSubject)}</strong>:</p>
                <div style="background:#FDF8EE;padding:14px;border-right:4px solid #C6922E;white-space:pre-wrap;">${escapeHtml(replyText)}</div>
                <p style="font-size:12px;color:#64748B;margin-top:16px;">תגובה זו זמינה גם בתיבת ההודעות באזור האישי שלך באתר.</p>
              </div>`,
            }),
            signal: AbortSignal.timeout(8000),
          });
          emailSent = mailResp.ok;
        } catch {
          emailSent = false;
        }
      }

      return res.status(200).json({ ok: true, emailSent, repliedAt });
    }

    if (action === 'close') {
      const id = String(body.id || '').trim();
      const memMsg = globalThis.__KH_CONTACT_MESSAGES.find((m) => m.id === id);
      if (memMsg) memMsg.status = 'closed';
      if (sb && id) {
        await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'closed' }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    // AI Learned Rules Full Admin CRUD (Add / Edit / Delete)
    if (action === 'add_ai_rule') {
      const note = String(body.note || '').trim().slice(0, 500);
      if (!note) return res.status(400).json({ ok: false, error: 'הזן כלל ללימוד המודל' });
      const entry = {
        id: `fb_${Date.now().toString(36)}`,
        user_name: 'מנהל המערכת',
        task_type: 'global_rule',
        note,
        created_at: new Date().toISOString(),
      };
      globalThis.__KH_AI_FEEDBACK = [entry, ...(globalThis.__KH_AI_FEEDBACK || [])];
      if (sb) {
        await fetch(`${sb.url}/rest/v1/ai_feedback`, {
          method: 'POST',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify(entry),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true, entry });
    }

    if (action === 'update_ai_rule') {
      const id = String(body.id || '').trim();
      const note = String(body.note || '').trim().slice(0, 500);
      if (!id || !note) return res.status(400).json({ ok: false, error: 'חסר מזהה או טקסט לכלל' });
      const target = (globalThis.__KH_AI_FEEDBACK || []).find((f) => f.id === id);
      if (target) target.note = note;
      if (sb) {
        await fetch(`${sb.url}/rest/v1/ai_feedback?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ note }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    if (action === 'delete_ai_rule') {
      const id = String(body.id || '').trim();
      if (!id) return res.status(400).json({ ok: false, error: 'חסר מזהה' });
      globalThis.__KH_AI_FEEDBACK = (globalThis.__KH_AI_FEEDBACK || []).filter((f) => f.id !== id);
      if (sb) {
        await fetch(`${sb.url}/rest/v1/ai_feedback?id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== FULL USER MANAGEMENT (ADD / UPDATE / BAN / DELETE) ====================
    if (action === 'admin_add_user') {
      const name = String(body.name || '').trim().slice(0, 80);
      const email = String(body.email || '').trim().slice(0, 120);
      const phone = String(body.phone || '').trim().slice(0, 40);
      const identifier = email || phone;
      if (!name || !identifier) {
        return res.status(400).json({ ok: false, error: 'יש להזין שם מלא ואימייל או טלפון' });
      }
      const key = normalizeAccountKey(identifier);
      const acc = {
        accountKey: key,
        name,
        email,
        phone,
        cardLast4: '0000',
        paymentMethodConnected: true,
        minutes: Math.max(0, Number(body.minutes) || 60),
        pages: Math.max(0, Number(body.pages) || 15),
        alonCredits: Math.max(0, Number(body.alonCredits) || 1),
        totalPaidIls: Math.max(0, Number(body.totalPaidIls) || 0),
        totalGenerations: 0,
        estimatedSavedIls: 0,
        history: [],
        purchaseHistory: [],
        notifications: [],
        banned: false,
        restrictedFromPublishing: false,
        createdAt: new Date().toISOString(),
      };
      globalThis.__KH_ACCOUNTS[key] = acc;
      return res.status(200).json({ ok: true, user: acc });
    }

    if (action === 'admin_update_user') {
      const key = String(body.accountKey || '').trim();
      const acc = globalThis.__KH_ACCOUNTS[key];
      if (!acc) return res.status(404).json({ ok: false, error: 'משתמש לא נמצא' });
      if (body.minutes !== undefined) acc.minutes = Math.max(0, Number(body.minutes) || 0);
      if (body.pages !== undefined) acc.pages = Math.max(0, Number(body.pages) || 0);
      if (body.alonCredits !== undefined) acc.alonCredits = Math.max(0, Number(body.alonCredits) || 0);
      if (body.totalPaidIls !== undefined) acc.totalPaidIls = Math.max(0, Number(body.totalPaidIls) || 0);
      if (body.banned !== undefined) acc.banned = Boolean(body.banned);
      if (body.restrictedFromPublishing !== undefined) acc.restrictedFromPublishing = Boolean(body.restrictedFromPublishing);
      return res.status(200).json({ ok: true, user: acc });
    }

    if (action === 'admin_delete_user') {
      const key = String(body.accountKey || '').trim();
      if (key && globalThis.__KH_ACCOUNTS[key]) {
        delete globalThis.__KH_ACCOUNTS[key];
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== LIBRARY & COMMENTS MODERATION ====================
    if (action === 'admin_delete_library_item') {
      const id = String(body.id || '').trim();
      globalThis.__KH_LIBRARY_ITEMS = (globalThis.__KH_LIBRARY_ITEMS || []).filter((i) => i.id !== id);
      globalThis.__KH_LIBRARY_COMMENTS = (globalThis.__KH_LIBRARY_COMMENTS || []).filter((c) => c.item_id !== id);
      if (sb && id) {
        await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    if (action === 'admin_delete_library_comment') {
      const commentId = String(body.commentId || '').trim();
      globalThis.__KH_LIBRARY_COMMENTS = (globalThis.__KH_LIBRARY_COMMENTS || []).filter((c) => c.id !== commentId);
      if (sb && commentId) {
        await fetch(`${sb.url}/rest/v1/library_comments?id=eq.${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== SUB-ADMIN ROLES & PASSWORD ASSIGNMENT (SUPER-ADMIN ONLY) ====================
    if (action === 'admin_add_subadmin') {
      if (!adminSession.isSuper) {
        return res.status(403).json({ ok: false, error: 'רק מנהל-על רשאי להקצות דרגות מנהל וסיסמאות' });
      }
      const name = String(body.name || '').trim().slice(0, 60);
      const role = ROLE_LABELS[body.role] ? body.role : 'support';
      const password = String(body.subPassword || '').trim().slice(0, 40);
      if (!name || password.length < 4) {
        return res.status(400).json({ ok: false, error: 'יש להזין שם מנהל וסיסמה (לפחות 4 תווים)' });
      }
      const entry = {
        id: `adm_${Date.now().toString(36)}`,
        name,
        role,
        roleLabel: ROLE_LABELS[role],
        password,
        createdAt: new Date().toISOString(),
      };
      globalThis.__KH_SUB_ADMINS.unshift(entry);
      return res.status(200).json({ ok: true, subAdmin: entry });
    }

    if (action === 'admin_delete_subadmin') {
      if (!adminSession.isSuper) {
        return res.status(403).json({ ok: false, error: 'רק מנהל-על רשאי להסיר מנהלים' });
      }
      const id = String(body.id || '').trim();
      globalThis.__KH_SUB_ADMINS = (globalThis.__KH_SUB_ADMINS || []).filter((a) => a.id !== id);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: 'Unsupported admin action' });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
