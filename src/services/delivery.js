/**
 * Frictionless Delivery Hub (NO Google login required!).
 * Users can export to:
 *  - Real Torah PDF (via modal layout picker)
 *  - WhatsApp (phone number -> formatted Hebrew message via wa.me)
 *  - Email (via /api/send-email with safe Gmail compose fallback - never crashes!)
 *  - Word (.doc RTL)
 *  - TXT
 *  - Clipboard Copy
 */

import { persistState, store } from '../state/store.js';
import { callGeminiAPI, sendEmailAPI } from './api.js';
import { generateRealTorahPdf } from './pdf-generator.js';
import { showToast } from '../ui/toast.js';

function sanitizeFileName(name) {
  return String(name || 'מסמך_תורני').replace(/[^\u0590-\u05FFa-zA-Z0-9_-]/g, '_');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Safely opens an external URL in a new tab without triggering false popup-blocker fallbacks.
 */
function openExternalTab(url) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Normalizes Israeli mobile numbers (e.g., 052-1234567 -> 972521234567).
 */
export function normalizeIsraeliWhatsApp(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('05') && digits.length === 10) {
    return '972' + digits.slice(1);
  }
  if (digits.startsWith('9725') && digits.length === 12) {
    return digits;
  }
  if (digits.length >= 9 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function getEditorDoc() {
  const title =
    document.getElementById('editor-doc-title')?.value?.trim() || 'מסמך תורני | קול הספר AI';
  const text = document.getElementById('torah-editor')?.innerText?.trim() || '';
  return { title, text };
}

export async function copyEditorText() {
  const { text } = getEditorDoc();
  if (!text) return showToast('אין טקסט להעתקה', 'error');

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast('הטקסט הועתק ללוח!', 'success');
  } catch {
    showToast('לא ניתן להעתיק בדפדפן זה', 'error');
  }
}

export function exportToTxt() {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('אין טקסט להורדה', 'error');

  const full = `בס"ד\n${title}\n${'='.repeat(36)}\n\n${text}\n\n---\nהופק באמצעות קול הספר AI`;
  const blob = new Blob(['\ufeff', full], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFileName(title)}.txt`);
  showToast('קובץ TXT ירד למחשב!', 'success');
}

export function exportToWord() {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('אין טקסט להורדה', 'error');

  const paragraphsHtml = text
    .split(/\n+/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');

  const docHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='rtl' lang='he'>
    <head>
      <meta charset='utf-8'>
      <title>${escapeHtml(title)}</title>
      <style>
        body { font-family: 'Frank Ruhl Libre', 'David', Arial, sans-serif; direction: rtl; text-align: right; line-height: 1.8; color: #0B132B; }
        .bsd { font-size: 11pt; color: #C6922E; font-weight: bold; }
        h1 { color: #0B132B; border-bottom: 2px solid #C6922E; padding-bottom: 6px; font-size: 20pt; }
        p { font-size: 13pt; margin-bottom: 8pt; }
        .footer { font-size: 9pt; color: #64748B; margin-top: 24pt; border-top: 1px solid #E2E8F0; padding-top: 6pt; }
      </style>
    </head>
    <body>
      <div class="bsd">בס"ד • ${escapeHtml(store.parashaLabel || '')}</div>
      <h1>${escapeHtml(title)}</h1>
      ${paragraphsHtml}
      <div class="footer">הופק ונערך באמצעות קול הספר AI</div>
    </body>
    </html>`;

  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFileName(title)}.doc`);
  showToast('קובץ Word (.doc) מיושר לימין ירד למחשב!', 'success');
}

export function openPdfModal() {
  const { text } = getEditorDoc();
  if (!text) return showToast('העורך ריק. תמלל שמע, פענח כתב יד או צור וורט תחילה.', 'error');

  const modal = document.getElementById('pdf-modal');
  const parashaInput = document.getElementById('pdf-parasha-input');
  if (parashaInput) parashaInput.value = store.parashaLabel || 'פרשת השבוע';
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closePdfModal() {
  const modal = document.getElementById('pdf-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function confirmGeneratePdf(layout) {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('אין טקסט להפקת PDF', 'error');

  const parasha = document.getElementById('pdf-parasha-input')?.value?.trim() || store.parashaLabel;
  const author = document.getElementById('pdf-author-input')?.value?.trim() || '';
  if (parasha) {
    store.parashaLabel = parasha;
    persistState();
  }

  closePdfModal();
  generateRealTorahPdf({ title, text, layout, parasha, author });
  showToast('נפתח מסמך ה-PDF התורני. בחר "שמור כ-PDF" להורדה!', 'success');
}

export async function sendViaEmail(customEmail) {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('אין טקסט לשליחה במייל', 'error');

  const email = (
    customEmail ??
    document.getElementById('delivery-email-input')?.value ??
    store.deliveryEmail ??
    ''
  ).trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  if (!emailRegex.test(email)) {
    showToast('אנא הזן כתובת מייל תקינה', 'error');
    document.getElementById('delivery-email-input')?.focus();
    return;
  }

  store.deliveryEmail = email;
  persistState();

  const btn = document.getElementById('btn-send-email');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'שולח...';
  }

  try {
    const res = await sendEmailAPI({
      to: email,
      subject: `${title} | קול הספר AI`,
      text,
      parasha: store.parashaLabel,
    });
    if (res && res.sent) {
      showToast(`המסמך נשלח בהצלחה ל-${email}!`, 'success');
      return;
    }
  } catch {
    // Fallback cleanly to Gmail compose below
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      if (window.lucide) window.lucide.createIcons();
    }
  }

  // Clean Gmail compose fallback (never calls mailto: after window.open!)
  const maxBody = 1750;
  let body = text;
  let truncated = false;
  if (body.length > maxBody) {
    body = body.slice(0, maxBody) + '\n\n[הטקסט המלא הועתק ללוח. הדבק כאן עם Ctrl+V]';
    truncated = true;
    try {
      await navigator.clipboard?.writeText(text);
    } catch {}
  }

  const subject = `${title} | קול הספר AI`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  openExternalTab(gmailUrl);

  showToast(
    truncated
      ? `נפתח Gmail לשליחה ל-${email} (הטקסט המלא הועתק גם ללוח)`
      : `נפתח חלון Gmail מוכן לשליחה ל-${email}!`,
    'info',
  );
}

export async function sendViaWhatsApp(customPhone) {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('אין טקסט לשליחה לווצאפ', 'error');

  const rawPhone = (
    customPhone ??
    document.getElementById('delivery-phone-input')?.value ??
    store.deliveryPhone ??
    ''
  ).trim();
  const normalized = normalizeIsraeliWhatsApp(rawPhone);

  if (!normalized) {
    showToast('אנא הזן מספר טלפון תקין (למשל 052-1234567)', 'error');
    document.getElementById('delivery-phone-input')?.focus();
    return;
  }

  store.deliveryPhone = rawPhone;
  persistState();

  const header = `*בס"ד | ${title}*\n_${store.parashaLabel || 'קול הספר AI'}_\n\n`;
  const maxWaChars = 2800;
  let waMessage = header + text + '\n\n_הופק באמצעות קול הספר AI_';
  let truncated = false;

  if (waMessage.length > maxWaChars) {
    waMessage =
      header +
      text.slice(0, maxWaChars - 220) +
      '\n\n...[הטקסט המלא הועתק ללוח. הדבק בווצאפ]';
    truncated = true;
    try {
      await navigator.clipboard?.writeText(header + text);
    } catch {}
  }

  const url = `https://wa.me/${normalized}?text=${encodeURIComponent(waMessage)}`;
  openExternalTab(url);
  showToast(
    truncated
      ? 'נפתח ווצאפ עם ההודעה (הטקסט המלא הועתק גם ללוח)!'
      : 'נפתח ווצאפ עם המסמך המוכן לשליחה!',
    'success',
  );
}

/**
 * Generates a crisp, WhatsApp-formatted Torah summary (bold title, 4 key takeaways, sources)
 * and opens WhatsApp directly to share to a Kollel / community group (or typed phone number).
 */
export async function sendKollelWhatsAppSummary() {
  const { title, text } = getEditorDoc();
  if (!text) return showToast('העורך ריק! תמלל שיעור או פענח דף לפני שיתוף לקבוצת הכולל.', 'error');

  const btn = document.getElementById('btn-send-wa-kollel');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'מכין הודעה לקבוצה...';
  }

  try {
    const parasha = store.parashaLabel || 'פרשת השבוע';
    const payload = {
      systemInstruction: {
        parts: [
          {
            text: 'אתה עורך תורני המנסח הודעת ווצאפ קצרה, מזמינה ומכובדת לשיתוף בקבוצת הכולל או בית המדרש. השתמש בהדגשות ווצאפ (*כוכביות*), אימוג׳ים עדינים (📖, ✨, 📌), כותרת ברורה, 4 נקודות מרכזיות קצרות ומראי מקומות עיקריים. אורך כולל עד 900 תווים. ללא מקפים ארוכים. החזר אך ורק את נוסח ההודעה.',
          },
        ],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `כותרת: ${title}\nפרשה: ${parasha}\n\nטקסט השיעור לסיכום עבור קבוצת הכולל:\n${text.slice(0, 12000)}`,
            },
          ],
        },
      ],
    };

    const { text: aiSummary } = await callGeminiAPI(payload, { taskType: 'summary' });
    const cleanSummary = aiSummary.replace(/\s*[\u2014\u2013]\s*/g, ', ').trim();
    const waMsg = `בס"ד\n${cleanSummary}\n\n_הופק באמצעות קול הספר AI_`;

    try {
      await navigator.clipboard?.writeText(waMsg);
    } catch {}

    const rawPhone = document.getElementById('delivery-phone-input')?.value?.trim();
    const normalized = rawPhone ? normalizeIsraeliWhatsApp(rawPhone) : null;
    const url = normalized
      ? `https://wa.me/${normalized}?text=${encodeURIComponent(waMsg)}`
      : `https://wa.me/?text=${encodeURIComponent(waMsg)}`;

    openExternalTab(url);
    showToast('הודעת הסיכום לקבוצת הכולל מוכנה בווצאפ (והועתקה גם ללוח)!', 'success');
  } catch (err) {
    showToast(`שגיאה ביצירת סיכום לווצאפ: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      if (window.lucide) window.lucide.createIcons();
    }
  }
}
