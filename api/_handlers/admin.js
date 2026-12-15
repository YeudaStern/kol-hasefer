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
import { dbDelete, dbGet, dbList, dbSet, getSupabase } from '../_lib/db-store.js';
import { isEmailConfigured, sendEmail } from '../_lib/email-sender.js';
import { applyCors, checkRateLimit, escapeHtml } from '../_lib/security.js';

globalThis.__KH_CONTACT_MESSAGES = globalThis.__KH_CONTACT_MESSAGES || [];
globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS || [];
globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS || [];

async function pushUndoEntry(label, type, snapshot, adminName) {
  const entry = {
    id: `undo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label,
    type,
    snapshot: JSON.parse(JSON.stringify(snapshot)),
    adminName: adminName || 'מנהל',
    reverted: false,
    createdAt: new Date().toISOString(),
  };
  await dbSet('undo', entry.id, entry);
  return entry;
}

const ROLE_LABELS = {
  super: 'מנהל-על (גישה מלאה)',
  content: 'מנהל תוכן ואוצר',
  support: 'מנהל תמיכה ומשתמשים',
  billing: 'מנהל כספים וחבילות',
};

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD || 'yehuda2026';
}

function getOwnerEmails() {
  const envList = String(process.env.OWNER_EMAIL || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set(['y0584767@gmail.com', 'yeudashtern@gmail.com', ...envList]));
}

function isProtectedOwnerAccount(accOrKey) {
  const owners = getOwnerEmails();
  if (!owners.length) return false;
  if (typeof accOrKey === 'string') {
    const low = accOrKey.toLowerCase();
    return owners.some((em) => low.includes(em));
  }
  const emailLow = String(accOrKey?.email || '').toLowerCase();
  const keyLow = String(accOrKey?.accountKey || '').toLowerCase();
  return owners.some((em) => emailLow === em || keyLow.includes(em));
}

async function resolveAdminSession(req, body) {
  const provided = String(
    req.headers['x-admin-password'] || req.headers['x-admin-key'] || body?.password || req.query?.password || '',
  ).trim();
  if (!provided) return null;

  if (provided === getAdminPassword()) {
    return {
      isOwner: true,
      isSuper: true,
      role: 'owner',
      roleLabel: 'Super Owner (בעלים ראשי)',
      name: 'יהודה שטרן',
    };
  }

  const subAdmins = await dbList('subadmin', 50);
  const sub = subAdmins.find((a) => a.password === provided);
  if (sub) {
    return {
      isOwner: false,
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

  const adminSession = await resolveAdminSession(req, body);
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
          supabaseError = `טבלאות Supabase טרם הורצו (${inqRes.status}) - הרץ את supabase-schema.sql`;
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

    const [rawUsers, kvItems, kvComments, broadcasts, rawSubAdmins, undoEntries, manualFinTxs] = await Promise.all([
      dbList('account', 300),
      dbList('lib_item', 200),
      dbList('cmt', 300),
      dbList('broadcast', 50),
      adminSession.isSuper ? dbList('subadmin', 50) : Promise.resolve([]),
      dbList('undo', 30),
      dbList('fin_tx', 250),
    ]);

    // Super-Owner privacy: non-owner sub-admins NEVER see or access the Super-Owner's personal account!
    const users = adminSession.isOwner
      ? rawUsers
      : rawUsers.filter((u) => !isProtectedOwnerAccount(u));

    // Fetch live library items & comments directly from Supabase + KV + memory so Dashboard NEVER misses files!
    const SEED_DEFAULTS = [
      { id: 'lib_seed_1', shortCode: 1024, title: 'סיכום סוגיית בורר בשבת - שיעור כללי (שיטת הרמב״ם והרשב״א)', category: 'גמרא ועיון', topic: 'שבת, בורר, מוקצה', authorName: 'הרב משה לוי (כולל אברכים)', ownerId: 'system_seed', visibility: 'public', downloads: 42, createdAt: '2026-04-10T10:00:00.000Z' },
      { id: 'lib_seed_2', shortCode: 1025, title: 'עלון שבת "אור התורה" - פרשת השבוע והלכות שבת למשפחה', category: 'עלוני שבת', topic: 'פרשת השבוע, הלכה למעשה', authorName: 'מערכת קול הספר', ownerId: 'system_seed', visibility: 'public', downloads: 89, createdAt: '2026-04-12T08:00:00.000Z' },
      { id: 'lib_seed_3', shortCode: 1026, title: 'מראי מקומות וביאורים בהלכות ברכת הנהנין (סדר קדימה)', category: 'הלכה למעשה', topic: 'ברכות, שולחן ערוך', authorName: 'הרב דוד כהן', ownerId: 'system_seed', visibility: 'public', downloads: 31, createdAt: '2026-04-14T14:00:00.000Z' },
    ];
    const itemMap = new Map();
    for (const it of [...SEED_DEFAULTS, ...(globalThis.__KH_LIBRARY_ITEMS || []), ...kvItems]) {
      if (it && it.id) itemMap.set(it.id, it);
    }
    let liveLibComments = [...kvComments];
    if (sb) {
      try {
        const [liRes, lcRes] = await Promise.all([
          fetch(`${sb.url}/rest/v1/library_items?select=*&order=created_at.desc&limit=150`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
          fetch(`${sb.url}/rest/v1/library_comments?select=*&order=created_at.desc&limit=250`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }),
        ]);
        if (liRes.ok) {
          const rows = await liRes.json();
          if (Array.isArray(rows)) {
            for (const row of rows) {
              itemMap.set(row.id, {
                ...(itemMap.get(row.id) || {}),
                id: row.id,
                shortCode: row.short_code || 1000,
                title: row.title,
                category: row.category,
                topic: row.topic || '',
                authorName: row.author_name || 'לומד תורה',
                ownerId: row.owner_id || '',
                visibility: row.visibility || 'public',
                downloads: Number(row.downloads) || 0,
                commentsCount: Number(row.comments_count) || 0,
                createdAt: row.created_at,
              });
            }
          }
        }
        if (lcRes.ok) {
          const rows = await lcRes.json();
          if (Array.isArray(rows)) {
            const cMap = new Map();
            for (const c of [...rows, ...kvComments]) {
              if (c && c.id) cMap.set(c.id, { ...(cMap.get(c.id) || {}), ...c });
            }
            liveLibComments = Array.from(cMap.values()).sort(
              (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
            );
          }
        }
      } catch {
        // keep kv/memory fallback
      }
    }

    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    const liveLibItems = Array.from(itemMap.values())
      .map((it) => {
        const cmts = liveLibComments.filter((c) => c.item_id === it.id);
        const lastAct = cmts.length
          ? new Date(cmts[0].created_at || 0).getTime()
          : new Date(it.createdAt || 0).getTime();
        return {
          ...it,
          commentsCount: cmts.length,
          coldThread: nowMs - lastAct > SEVEN_DAYS_MS,
          lastActivityAt: new Date(lastAct).toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    // Online vs Offline users (explicit logout sets isOnline=false immediately; otherwise 5-min window)
    const ONLINE_WINDOW_MS = 5 * 60 * 1000;
    const usersWithStatus = users.map((u) => {
      const lastSeen = new Date(u.lastSeenAt || u.lastLoginAt || 0).getTime();
      const online = u.isOnline !== false && nowMs - lastSeen <= ONLINE_WINDOW_MS;
      return { ...u, online };
    });
    const onlineUsersCount = usersWithStatus.filter((u) => u.online).length;
    const offlineUsersCount = Math.max(0, usersWithStatus.length - onlineUsersCount);

    // Tier distribution & Real Company Finance Engine (ZERO fake expenses!)
    const tierDist = { gilyon: 0, kuntres: 0, sefer: 0 };
    const transactions = [];
    let revPlans = 0;
    let revDedications = 0;
    let revMinutes = 0;
    let revCommissions = 0;
    let revManual = 0;
    let totalExpensesIls = 0;
    let payingUsers = 0;

    for (const u of usersWithStatus) {
      const paid = Number(u.totalPaidIls) || 0;
      if (paid > 0) payingUsers++;
      const t = u.tierOverride || (paid >= 180 || (u.pages || 0) >= 9000 ? 'sefer' : paid >= 70 || (u.minutes || 0) >= 400 ? 'kuntres' : 'gilyon');
      if (tierDist[t] !== undefined) tierDist[t]++;

      for (const p of u.purchaseHistory || []) {
        const amt = Number(p.price) || 0;
        if (String(p.name || '').includes('הקדש') || String(p.name || '').includes('תרומ')) revDedications += amt;
        else if (String(p.name || '').includes('חד-פעמי')) revMinutes += amt;
        else revPlans += amt;
        transactions.push({
          id: p.id || `usr_tx_${Math.random().toString(36).slice(2, 7)}`,
          source: 'user',
          type: 'income',
          category: 'רכישת לקוח',
          userName: u.name,
          item: p.name || 'רכישה',
          amount: amt,
          date: p.purchasedAt || u.createdAt,
        });
      }
    }

    for (const tx of manualFinTxs || []) {
      if (!tx || !tx.id) continue;
      const amt = Math.max(0, Number(tx.amount) || 0);
      if (tx.type === 'expense') {
        totalExpensesIls += amt;
      } else if (tx.type === 'commission') {
        revCommissions += amt;
      } else {
        revManual += amt;
      }
      transactions.push({
        id: tx.id,
        source: 'ledger',
        type: tx.type || 'income',
        category: tx.category || (tx.type === 'expense' ? 'הוצאה' : 'הכנסה'),
        userName: tx.userName || tx.paymentMethod || 'מערכת',
        item: tx.description || tx.item || 'תנועה פיננסית',
        amount: amt,
        date: tx.date || tx.createdAt,
      });
    }

    transactions.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    const totalRevenueIls = revPlans + revDedications + revMinutes + revCommissions + revManual;
    const netProfitIls = totalRevenueIls - totalExpensesIls;

    const dailyTrend = [];
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(nowMs - d * 86400 * 1000);
      const isoDay = dt.toISOString().slice(0, 10);
      const label = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const count = usageLogs.filter((l) => String(l.created_at || '').startsWith(isoDay)).length;
      dailyTrend.push({ label, count });
    }
    const peakBuckets = [
      { label: 'לילה (00-06)', count: 0 },
      { label: 'בוקר (06-12)', count: 0 },
      { label: 'צהריים (12-18)', count: 0 },
      { label: 'ערב (18-24)', count: 0 },
    ];
    for (const l of usageLogs) {
      const hr = new Date(l.created_at || 0).getHours();
      peakBuckets[Math.min(3, Math.floor(hr / 6))].count++;
    }

    const subAdmins = adminSession.isSuper
      ? rawSubAdmins.map((a) => ({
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
        brevoEmail: Boolean(process.env.BREVO_API_KEY),
        resendEmail: Boolean(process.env.RESEND_API_KEY),
        whatsappSms: Boolean(process.env.GREEN_API_ID || process.env.TWILIO_ACCOUNT_SID || process.env.BREVO_SMS_ENABLED === 'true'),
        voiceOtp: Boolean(process.env.VOICE_OTP_WEBHOOK_URL),
        inboundEmail: Boolean(process.env.INBOUND_EMAIL_SECRET),
      },
      metrics: {
        usersCount: usersWithStatus.length,
        onlineUsersCount,
        offlineUsersCount,
        payingUsers,
        totalGenerations: usageLogs.length,
        todayGenerations: todayGens,
        errorCount,
        libraryCount: liveLibItems.length,
        commentsCount: liveLibComments.length,
        coldThreadsCount: liveLibItems.filter((i) => i.coldThread).length,
        openInquiries: inquiries.filter((i) => i.status === 'open').length,
        totalInquiries: inquiries.length,
        taskBreakdown,
        tierDist,
        dailyTrend,
        peakBuckets,
      },
      finance: {
        totalRevenueIls,
        revPlans,
        revMinutes,
        revDedications,
        revCommissions,
        revManual,
        totalExpensesIls,
        netProfitIls,
        marginPct: totalRevenueIls > 0 ? Math.round((netProfitIls / totalRevenueIls) * 100) : 0,
        transactions: transactions.slice(0, 120),
      },
      inquiries,
      aiFeedback,
      sponsoredPools,
      users: usersWithStatus,
      libraryItems: liveLibItems.slice(0, 120),
      libraryComments: liveLibComments.slice(0, 200),
      subAdmins,
      broadcasts: broadcasts.slice(0, 40),
      undoLog: undoEntries.slice(0, 25).map((u) => ({
        id: u.id,
        label: u.label,
        type: u.type,
        adminName: u.adminName,
        reverted: u.reverted,
        createdAt: u.createdAt,
      })),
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

      // Send email copy to user via Brevo or Resend
      let emailSent = false;
      if (targetEmail && isEmailConfigured()) {
        const mailRes = await sendEmail({
          to: targetEmail,
          subject: `תגובה לפנייתך: ${targetSubject} | קול הספר AI`,
          text: `שלום ${targetName},\n\nלהלן תגובת צוות קול הספר AI:\n${replyText}\n\nניתן לצפות בתגובה גם באזור האישי שלך באתר.`,
          html: `<div dir="rtl" style="font-family:David,Arial,sans-serif;line-height:1.8;max-width:640px;margin:0 auto;padding:24px;border:1px solid #EED9A9;border-radius:14px;">
            <h2 style="color:#0B132B;">שלום ${escapeHtml(targetName || 'משתמש יקר')},</h2>
            <p>התקבלה תגובה חדשה מהמערכת לפנייתך בנושא <strong>${escapeHtml(targetSubject)}</strong>:</p>
            <div style="background:#FDF8EE;padding:14px;border-right:4px solid #C6922E;white-space:pre-wrap;">${escapeHtml(replyText)}</div>
            <p style="font-size:12px;color:#64748B;margin-top:16px;">תגובה זו זמינה גם בתיבת ההודעות באזור האישי שלך באתר.</p>
          </div>`,
        });
        emailSent = mailRes.ok;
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

    // ==================== FULL USER MANAGEMENT (PERSISTED IN SUPABASE) ====================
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
        minutes: 60,
        pages: 15,
        alonCredits: 1,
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
      };
      await dbSet('account', key, acc);
      return res.status(200).json({ ok: true, user: acc });
    }

    if (action === 'admin_update_user') {
      const key = String(body.accountKey || '').trim();
      if (!adminSession.isOwner && isProtectedOwnerAccount(key)) {
        return res.status(403).json({ ok: false, error: 'אין הרשאה לשנות את הגדרות הבעלים הראשי של האתר.' });
      }
      const acc = await dbGet('account', key);
      if (!acc) return res.status(404).json({ ok: false, error: 'משתמש לא נמצא' });
      if (!adminSession.isOwner && isProtectedOwnerAccount(acc)) {
        return res.status(403).json({ ok: false, error: 'אין הרשאה לשנות את הגדרות הבעלים הראשי של האתר.' });
      }
      await pushUndoEntry(`עדכון פרטי/יתרות משתמש: ${acc.name}`, 'restore_user', acc, adminSession.name);
      if (body.minutes !== undefined) acc.minutes = Math.max(0, Number(body.minutes) || 0);
      if (body.pages !== undefined) acc.pages = Math.max(0, Number(body.pages) || 0);
      if (body.alonCredits !== undefined) acc.alonCredits = Math.max(0, Number(body.alonCredits) || 0);
      if (body.totalPaidIls !== undefined) acc.totalPaidIls = Math.max(0, Number(body.totalPaidIls) || 0);
      if (body.tierOverride !== undefined) acc.tierOverride = String(body.tierOverride || '').trim();
      if (body.paymentMethodConnected !== undefined) acc.paymentMethodConnected = Boolean(body.paymentMethodConnected);
      if (body.banned !== undefined) acc.banned = Boolean(body.banned);
      if (body.restrictedFromPublishing !== undefined) acc.restrictedFromPublishing = Boolean(body.restrictedFromPublishing);
      await dbSet('account', key, acc);
      return res.status(200).json({ ok: true, user: acc });
    }

    if (action === 'admin_delete_user') {
      const key = String(body.accountKey || '').trim();
      if (!adminSession.isOwner && isProtectedOwnerAccount(key)) {
        return res.status(403).json({ ok: false, error: 'לא ניתן למחוק את הבעלים הראשי של האתר!' });
      }
      const snap = key ? await dbGet('account', key) : null;
      if (snap) {
        if (!adminSession.isOwner && isProtectedOwnerAccount(snap)) {
          return res.status(403).json({ ok: false, error: 'לא ניתן למחוק את הבעלים הראשי של האתר!' });
        }
        await pushUndoEntry(`מחיקת משתמש: ${snap.name}`, 'restore_user', snap, adminSession.name);
        await dbDelete('account', key);
      }
      return res.status(200).json({ ok: true });
    }

    if (action === 'admin_impersonate_user') {
      const key = String(body.accountKey || '').trim();
      if (!adminSession.isOwner && isProtectedOwnerAccount(key)) {
        return res.status(403).json({ ok: false, error: 'אין הרשאה להיכנס לחשבון הבעלים הראשי!' });
      }
      const acc = key ? await dbGet('account', key) : null;
      if (!acc) return res.status(404).json({ ok: false, error: 'משתמש לא נמצא' });
      const token = `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      await dbSet('impersonate', token, {
        accountKey: key,
        expiresAt: Date.now() + 10 * 60 * 1000,
        createdAt: new Date().toISOString(),
      });
      return res.status(200).json({ ok: true, token, loginUrl: `/?impersonate=${encodeURIComponent(token)}` });
    }

    // ==================== LIBRARY & COMMENTS MODERATION (PERSISTED + UNDO) ====================
    if (action === 'admin_delete_library_item') {
      const id = String(body.id || '').trim();
      const itemSnap = (globalThis.__KH_LIBRARY_ITEMS || []).find((i) => i.id === id);
      const cmtsSnap = (await dbList('cmt', 300)).filter((c) => c.item_id === id);
      if (itemSnap) {
        await pushUndoEntry(`הסרת קובץ מהאוצר: ${itemSnap.title}`, 'restore_library_item', { item: itemSnap, comments: cmtsSnap }, adminSession.name);
      }
      globalThis.__KH_LIBRARY_ITEMS = (globalThis.__KH_LIBRARY_ITEMS || []).filter((i) => i.id !== id);
      if (id) await dbDelete('lib_item', id);
      for (const c of cmtsSnap) await dbDelete('cmt', c.id);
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
      const cmtSnap = (await dbGet('cmt', commentId)) || (globalThis.__KH_LIBRARY_COMMENTS || []).find((c) => c.id === commentId);
      if (cmtSnap) {
        await pushUndoEntry(`מחיקת תגובה של ${cmtSnap.sender_name || 'לומד'}`, 'restore_library_comment', { ...cmtSnap }, adminSession.name);
        // Soft-delete preserves comment hierarchy for child replies!
        cmtSnap.deleted = true;
        cmtSnap.deleted_at = new Date().toISOString();
        cmtSnap.body_text = '[תגובה זו נמחקה ע״י מנהל]';
        await dbSet('cmt', commentId, cmtSnap);
      }
      const memRef = (globalThis.__KH_LIBRARY_COMMENTS || []).find((c) => c.id === commentId);
      if (memRef) {
        memRef.deleted = true;
        memRef.body_text = '[תגובה זו נמחקה ע״י מנהל]';
      }
      if (sb && commentId) {
        await fetch(`${sb.url}/rest/v1/library_comments?id=eq.${encodeURIComponent(commentId)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ body_text: '[תגובה זו נמחקה ע״י מנהל]' }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true, softDeleted: true });
    }

    // ==================== ACTIVE FINANCE LEDGER ENGINE (ADD / DELETE TRANSACTIONS) ====================
    if (action === 'admin_add_finance_tx') {
      const type = ['income', 'expense', 'commission'].includes(body.type) ? body.type : 'income';
      const amount = Math.max(0, Number(body.amount) || 0);
      const description = String(body.description || '').trim().slice(0, 200);
      const category = String(body.category || (type === 'expense' ? 'הוצאה תפעולית' : 'הכנסה ישירה')).trim().slice(0, 60);
      const userName = String(body.userName || body.paymentMethod || 'ניהול כספים').trim().slice(0, 80);
      const date = body.date ? new Date(body.date).toISOString() : new Date().toISOString();
      if (!amount || !description) {
        return res.status(400).json({ ok: false, error: 'יש להזין סכום ותיאור לעסקה' });
      }
      const entry = {
        id: `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        type,
        category,
        description,
        amount,
        userName,
        date,
        createdBy: adminSession.name,
        createdAt: new Date().toISOString(),
      };
      await dbSet('fin_tx', entry.id, entry);
      await pushUndoEntry(`רישום תנועה פיננסית: ${description} (₪${amount})`, 'delete_fin_tx', { id: entry.id }, adminSession.name);
      return res.status(200).json({ ok: true, transaction: entry });
    }

    if (action === 'admin_delete_finance_tx') {
      const id = String(body.id || '').trim();
      const snap = id ? await dbGet('fin_tx', id) : null;
      if (snap) {
        await pushUndoEntry(`מחיקת תנועה פיננסית: ${snap.description}`, 'restore_fin_tx', snap, adminSession.name);
        await dbDelete('fin_tx', id);
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== INQUIRIES BULK ARCHIVE / DELETE / MARK READ ====================
    if (action === 'admin_archive_inquiries') {
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x).trim()).filter(Boolean) : [];
      for (const id of ids) {
        const m = (globalThis.__KH_CONTACT_MESSAGES || []).find((x) => x.id === id);
        if (m) m.status = 'archived';
        if (sb) {
          await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'archived' }),
            signal: AbortSignal.timeout(3000),
          }).catch(() => {});
        }
      }
      return res.status(200).json({ ok: true, count: ids.length });
    }

    if (action === 'admin_delete_inquiries') {
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x).trim()).filter(Boolean) : [];
      const beforeDate = body.beforeDate ? new Date(body.beforeDate).getTime() : 0;
      let deleted = 0;

      if (beforeDate > 0) {
        const beforeIso = new Date(beforeDate).toISOString();
        const prevLen = (globalThis.__KH_CONTACT_MESSAGES || []).length;
        globalThis.__KH_CONTACT_MESSAGES = (globalThis.__KH_CONTACT_MESSAGES || []).filter(
          (m) => new Date(m.created_at || 0).getTime() >= beforeDate,
        );
        deleted = prevLen - globalThis.__KH_CONTACT_MESSAGES.length;
        if (sb) {
          await fetch(`${sb.url}/rest/v1/contact_messages?created_at=lt.${encodeURIComponent(beforeIso)}`, {
            method: 'DELETE',
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          }).catch(() => {});
        }
      } else {
        for (const id of ids) {
          globalThis.__KH_CONTACT_MESSAGES = (globalThis.__KH_CONTACT_MESSAGES || []).filter((m) => m.id !== id);
          deleted++;
          if (sb) {
            await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
              method: 'DELETE',
              headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
              signal: AbortSignal.timeout(3000),
            }).catch(() => {});
          }
        }
      }
      return res.status(200).json({ ok: true, deleted });
    }

    if (action === 'admin_mark_inquiry_read') {
      const id = String(body.id || '').trim();
      const m = (globalThis.__KH_CONTACT_MESSAGES || []).find((x) => x.id === id);
      if (m && m.status === 'open') m.status = 'read';
      if (sb && id) {
        await fetch(`${sb.url}/rest/v1/contact_messages?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'read' }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== BROADCAST POPUPS FOR ALL USERS (THEME + HEADER + REWARD + IMAGE + HISTORY) ====================
    if (action === 'admin_create_broadcast') {
      const badgeTitle = String(body.badgeTitle || '📢 הודעה מיוחדת מהנהלת קול הספר AI').trim().slice(0, 80);
      const title = String(body.title || '').trim().slice(0, 120);
      const message = String(body.message || '').trim().slice(0, 1200);
      const bgTheme = ['royal-gold', 'emerald', 'burgundy', 'indigo', 'light-cream'].includes(body.bgTheme)
        ? body.bgTheme
        : 'royal-gold';
      const rewardType = ['none', 'minutes', 'pages', 'alon'].includes(body.rewardType) ? body.rewardType : 'none';
      const rewardAmount = rewardType === 'none' ? 0 : Math.max(1, Math.min(5000, Number(body.rewardAmount ?? body.giftMinutes) || 0));
      const imageUrl = String(body.imageUrl || '').trim().slice(0, 180000);
      const ctaLabel = String(body.ctaLabel || '').trim().slice(0, 60);
      if (!title || !message) {
        return res.status(400).json({ ok: false, error: 'יש להזין כותרת ותוכן להודעה הקופצת' });
      }
      const rewardTextMap = {
        minutes: `${rewardAmount} דקות תמלול מתנה`,
        pages: `${rewardAmount} דפי כתב יד מתנה`,
        alon: `${rewardAmount} גיליונות עלון שבת מתנה`,
      };
      const entry = {
        id: `bc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        badgeTitle,
        title,
        message,
        bgTheme,
        imageUrl,
        rewardType,
        rewardAmount,
        giftMinutes: rewardType === 'minutes' ? rewardAmount : 0,
        ctaLabel: rewardType !== 'none' && rewardAmount > 0 ? ctaLabel || `🎁 קבל ${rewardTextMap[rewardType]} עכשיו!` : '',
        active: true,
        claimedBy: [],
        createdBy: adminSession.name,
        createdAt: new Date().toISOString(),
      };
      await dbSet('broadcast', entry.id, entry);
      await pushUndoEntry(`פרסום הודעה קופצת: ${title}`, 'delete_broadcast', { id: entry.id }, adminSession.name);
      return res.status(200).json({ ok: true, broadcast: entry });
    }

    if (action === 'admin_delete_broadcast') {
      const id = String(body.id || '').trim();
      const snap = id ? await dbGet('broadcast', id) : null;
      if (snap) {
        await pushUndoEntry(`הסרת הודעה קופצת: ${snap.title}`, 'restore_broadcast', snap, adminSession.name);
        // Mark inactive so it stops popping for users, while keeping it in Dashboard History for Edit & Resend!
        snap.active = false;
        snap.recalledAt = new Date().toISOString();
        await dbSet('broadcast', id, snap);
      }
      return res.status(200).json({ ok: true });
    }

    // ==================== UNDO / REVERT ADMIN ACTION (PERSISTED) ====================
    if (action === 'admin_undo') {
      const undoId = String(body.undoId || '').trim();
      const entry = undoId ? await dbGet('undo', undoId) : null;
      if (!entry || entry.reverted) return res.status(404).json({ ok: false, error: 'פעולה לביטול לא נמצאה או שכבר שוחזרה' });

      if (entry.type === 'restore_user' && entry.snapshot?.accountKey) {
        await dbSet('account', entry.snapshot.accountKey, entry.snapshot);
      } else if (entry.type === 'restore_library_item' && entry.snapshot?.item) {
        globalThis.__KH_LIBRARY_ITEMS = [entry.snapshot.item, ...(globalThis.__KH_LIBRARY_ITEMS || []).filter((i) => i.id !== entry.snapshot.item.id)];
        if (Array.isArray(entry.snapshot.comments)) {
          for (const c of entry.snapshot.comments) await dbSet('cmt', c.id, c);
        }
      } else if (entry.type === 'restore_library_comment' && entry.snapshot?.id) {
        await dbSet('cmt', entry.snapshot.id, entry.snapshot);
      } else if (entry.type === 'restore_broadcast' && entry.snapshot?.id) {
        await dbSet('broadcast', entry.snapshot.id, entry.snapshot);
      } else if (entry.type === 'delete_broadcast' && entry.snapshot?.id) {
        await dbDelete('broadcast', entry.snapshot.id);
      } else if (entry.type === 'delete_fin_tx' && entry.snapshot?.id) {
        await dbDelete('fin_tx', entry.snapshot.id);
      } else if (entry.type === 'restore_fin_tx' && entry.snapshot?.id) {
        await dbSet('fin_tx', entry.snapshot.id, entry.snapshot);
      }

      entry.reverted = true;
      await dbSet('undo', entry.id, entry);
      return res.status(200).json({ ok: true, undoneLabel: entry.label });
    }

    // ==================== SUB-ADMIN ROLES & PASSWORD ASSIGNMENT ====================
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
      await dbSet('subadmin', entry.id, entry);
      return res.status(200).json({ ok: true, subAdmin: entry });
    }

    if (action === 'admin_delete_subadmin') {
      if (!adminSession.isSuper) {
        return res.status(403).json({ ok: false, error: 'רק מנהל-על רשאי להסיר מנהלים' });
      }
      const id = String(body.id || '').trim();
      if (id) await dbDelete('subadmin', id);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: 'Unsupported admin action' });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
