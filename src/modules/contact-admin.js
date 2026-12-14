/**
 * Contact Us Form & Personal Admin Dashboard (יהודה שטרן).
 * - Users submit inquiries -> stored in server DB (`api/contact.js`).
 * - Admin logs in with password (`yehuda2026`, verified server-side via `api/admin.js`),
 *   sees real-time system metrics, filters inquiries by username/email, and replies directly
 *   (delivering reply both by email AND into the user's Personal Inbox on the site).
 */

import { store } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getActiveOwnerId } from './auth-billing.js';

let adminSessionPassword = '';
let cachedInquiries = [];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function prefillContactFormFromAuth() {
  const nameEl = document.getElementById('contact-name-input');
  const emailEl = document.getElementById('contact-email-input');
  const phoneEl = document.getElementById('contact-phone-input');
  if (nameEl && !nameEl.value && store.authUser?.name) nameEl.value = store.authUser.name;
  if (emailEl && !emailEl.value && (store.authUser?.email || store.deliveryEmail)) {
    emailEl.value = store.authUser?.email || store.deliveryEmail;
  }
  if (phoneEl && !phoneEl.value && (store.authUser?.phone || store.deliveryPhone)) {
    phoneEl.value = store.authUser?.phone || store.deliveryPhone;
  }
}

export async function submitContactInquiry(ev) {
  ev?.preventDefault();
  const name = document.getElementById('contact-name-input')?.value?.trim();
  const email = document.getElementById('contact-email-input')?.value?.trim();
  const phone = document.getElementById('contact-phone-input')?.value?.trim();
  const subject = document.getElementById('contact-subject-input')?.value?.trim() || 'פנייה כללית';
  const message = document.getElementById('contact-message-input')?.value?.trim();

  if (!name || !message) {
    showToast('אנא מלא שם ותוכן הפנייה', 'error');
    return;
  }
  if (!email && !phone) {
    showToast('אנא הזן כתובת מייל או טלפון כדי שנוכל לחזור אליך', 'error');
    return;
  }

  const btn = document.getElementById('btn-submit-contact');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'שולח פנייה...';
  }

  try {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        email,
        phone,
        subject,
        message,
        userId: getActiveOwnerId(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה בשליחת הפנייה');

    const msgEl = document.getElementById('contact-message-input');
    const subEl = document.getElementById('contact-subject-input');
    if (msgEl) msgEl.value = '';
    if (subEl) subEl.value = '';

    showToast('הפנייה התקבלה בהצלחה! התגובה תישלח למייל שלך ותופיע גם בתיבת ההודעות באזור האישי.', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת הפנייה', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'שלח פנייה למערכת';
    }
  }
}

/* ==================== ADMIN DASHBOARD ==================== */

export function openAdminModal() {
  const modal = document.getElementById('admin-dashboard-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  if (adminSessionPassword) {
    loadAdminDashboardData();
  }
}

export function closeAdminModal() {
  const modal = document.getElementById('admin-dashboard-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export async function loginAdminDashboard(ev) {
  ev?.preventDefault();
  const pwd = document.getElementById('admin-password-input')?.value || '';
  if (!pwd) return showToast('הזן סיסמת מנהל', 'error');

  adminSessionPassword = pwd;
  const ok = await loadAdminDashboardData();
  if (!ok) {
    adminSessionPassword = '';
    showToast('סיסמת מנהל שגויה', 'error');
  }
}

export function logoutAdminDashboard() {
  adminSessionPassword = '';
  document.getElementById('admin-login-box')?.classList.remove('hidden');
  document.getElementById('admin-content-box')?.classList.add('hidden');
  const inp = document.getElementById('admin-password-input');
  if (inp) inp.value = '';
  showToast('נותקת מדשבורד המנהל', 'info');
}

export async function loadAdminDashboardData() {
  if (!adminSessionPassword) return false;
  try {
    const res = await fetch('/api/admin', {
      method: 'GET',
      headers: { 'X-Admin-Password': adminSessionPassword },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return false;

    document.getElementById('admin-login-box')?.classList.add('hidden');
    document.getElementById('admin-content-box')?.classList.remove('hidden');

    const m = data.metrics || {};
    const s = data.services || {};
    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(v);
    };

    setTxt('adm-stat-gens-today', m.todayGenerations ?? 0);
    setTxt('adm-stat-gens-total', m.totalGenerations ?? 0);
    setTxt('adm-stat-lib-count', m.libraryCount ?? 0);
    setTxt('adm-stat-comments-count', m.commentsCount ?? 0);
    setTxt('adm-stat-open-inquiries', m.openInquiries ?? 0);
    setTxt('adm-stat-errors', m.errorCount ?? 0);

    const srvEl = document.getElementById('admin-services-status');
    if (srvEl) {
      const chips = [
        ['Gemini AI', s.gemini],
        ['Supabase DB', s.supabase],
        ['Resend Email', s.resendEmail],
        ['Voice OTP', s.voiceOtp],
        ['Inbound Email', s.inboundEmail],
      ];
      srvEl.innerHTML = chips
        .map(
          ([label, ok]) =>
            `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${
              ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
            }">${ok ? '●' : '○'} ${label}</span>`,
        )
        .join('');
    }

    cachedInquiries = Array.isArray(data.inquiries) ? data.inquiries : [];
    renderAdminInquiriesTable();
    return true;
  } catch {
    return false;
  }
}

export function renderAdminInquiriesTable() {
  const tbody = document.getElementById('admin-inquiries-tbody');
  if (!tbody) return;

  const filter = (document.getElementById('admin-inquiry-filter')?.value || '').trim().toLowerCase();
  const rows = cachedInquiries.filter((i) => {
    if (!filter) return true;
    const hay = `${i.user_name || ''} ${i.user_email || ''} ${i.user_phone || ''} ${i.subject || ''} ${i.message || ''}`.toLowerCase();
    return hay.includes(filter);
  });

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="p-6 text-center text-xs text-slate-400">אין פניות תואמות כרגע.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((i) => {
      const statusBadge =
        i.status === 'replied'
          ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">נענתה</span>'
          : i.status === 'closed'
            ? '<span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">סגורה</span>'
            : '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">חדשה</span>';

      return `<tr class="border-b border-slate-100 align-top">
        <td class="p-3 text-xs">
          <div class="font-bold text-midnight">${escapeHtml(i.user_name)}</div>
          <div class="text-[11px] text-slate-500" dir="ltr">${escapeHtml(i.user_email || '-')}</div>
          <div class="text-[11px] text-slate-500" dir="ltr">${escapeHtml(i.user_phone || '-')}</div>
        </td>
        <td class="p-3 text-xs max-w-xs">
          <div class="font-bold text-midnight">${escapeHtml(i.subject)}</div>
          <div class="text-slate-600 whitespace-pre-wrap mt-0.5">${escapeHtml(i.message)}</div>
          ${i.admin_reply ? `<div class="mt-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900"><strong>התגובה שלך:</strong> ${escapeHtml(i.admin_reply)}</div>` : ''}
        </td>
        <td class="p-3 text-xs">${statusBadge}</td>
        <td class="p-3 text-xs min-w-[220px]">
          <form data-admin-reply-form="${escapeHtml(i.id)}" class="space-y-1.5">
            <textarea name="replyText" rows="2" placeholder="כתוב תגובה (תישלח למייל + לתיבה האישית)..." class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:border-gold focus:outline-none"></textarea>
            <button type="submit" class="px-3 py-1 rounded-lg bg-midnight hover:bg-midnight-700 text-gold-light text-[11px] font-bold transition">שלח תגובה</button>
          </form>
        </td>
      </tr>`;
    })
    .join('');
}

export async function sendAdminReply(id, replyText) {
  const clean = String(replyText || '').trim();
  if (!clean) return showToast('כתוב תגובה לפני השליחה', 'info');

  try {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': adminSessionPassword,
      },
      body: JSON.stringify({ action: 'reply', id, replyText: clean }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה בשליחת התגובה');

    showToast(
      data.emailSent
        ? 'התגובה נשמרה בתיבה האישית של המשתמש ונשלחה גם למייל שלו!'
        : 'התגובה נשמרה ומוצגת בתיבה האישית של המשתמש באתר!',
      'success',
    );
    await loadAdminDashboardData();
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת התגובה', 'error');
  }
}
