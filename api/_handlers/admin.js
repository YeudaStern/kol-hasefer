/**
 * Admin Dashboard API (דשבורד מנהל אישי - יהודה שטרן).
 * Protected server-side via ADMIN_PASSWORD env var (defaults to 'yehuda2026').
 * Provides:
 *  - Real-time system health & service connectivity
 *  - Live usage metrics (generations, library items, comments, inquiries)
 *  - Structured contact inquiries table + direct admin reply (emails user + delivers to user's Personal Inbox!)
 *  - Admin moderation (delete library item / comment)
 */

import { applyCors, checkRateLimit, escapeHtml } from '../_lib/security.js';

globalThis.__KH_CONTACT_MESSAGES = globalThis.__KH_CONTACT_MESSAGES || [];
globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS || [];
globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS || [];

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD || 'yehuda2026';
}

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

function isAuthorized(req, body) {
  const provided =
    req.headers['x-admin-password'] ||
    body?.password ||
    req.query?.password ||
    '';
  return String(provided) === getAdminPassword();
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

  if (!isAuthorized(req, body)) {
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
    for (const l of usageLogs) {
      const k = l.task_type || 'other';
      taskBreakdown[k] = (taskBreakdown[k] || 0) + 1;
    }

    return res.status(200).json({
      ok: true,
      serverTime: new Date().toISOString(),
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

    return res.status(400).json({ ok: false, error: 'Unsupported admin action' });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
