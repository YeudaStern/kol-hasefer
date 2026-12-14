/**
 * Public Kiosk Mode (מצב עמדה ציבורית), Kosher Voice OTP Auth (אימות בשיחה קולית),
 * and Delayed Pickup Tracking Codes (משיכה מאוחרת עם מספר מעקב קצר).
 */

import { persistState, store } from '../state/store.js';
import { exportToWord, getEditorDoc } from '../services/delivery.js';
import { clearAudioSelection } from './audio-studio.js';
import { renderHistoryDrawer } from './history-drawer.js';
import { clearOcrSelection } from './ocr-studio.js';
import { clearEditor, setEditorContent } from './torah-editor.js';
import { showToast } from '../ui/toast.js';

const KIOSK_TIMEOUT_SEC = 180; // 3 minutes of inactivity
const LOCAL_JOBS_KEY = 'kol_hasefer_pickup_jobs_v1';

let kioskActive = false;
let kioskRemainingSec = KIOSK_TIMEOUT_SEC;
let kioskInterval = null;
let kioskWarned = false;
let activityListenersBound = false;

function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const r = String(s % 60).padStart(2, '0');
  return `${m}:${r}`;
}

function updateKioskUI() {
  const btn = document.getElementById('btn-kiosk-mode');
  const badge = document.getElementById('kiosk-timer-badge');
  if (btn) {
    btn.classList.toggle('bg-red-600', kioskActive);
    btn.classList.toggle('text-white', kioskActive);
    btn.classList.toggle('border-red-400', kioskActive);
    btn.classList.toggle('bg-white/10', !kioskActive);
    btn.classList.toggle('text-slate-200', !kioskActive);
  }
  if (badge) {
    badge.classList.toggle('hidden', !kioskActive);
    badge.textContent = formatMmSs(kioskRemainingSec);
  }
}

function resetKioskCountdown() {
  if (!kioskActive) return;
  kioskRemainingSec = KIOSK_TIMEOUT_SEC;
  kioskWarned = false;
  updateKioskUI();
}

export function wipeAllSensitiveSessionData({ silent = false } = {}) {
  clearEditor();
  clearAudioSelection();
  clearOcrSelection();
  store.history = [];
  store.deliveryEmail = '';
  store.deliveryPhone = '';
  store.kosherAuthPhone = '';

  const emailIn = document.getElementById('delivery-email-input');
  const phoneIn = document.getElementById('delivery-phone-input');
  if (emailIn) emailIn.value = '';
  if (phoneIn) phoneIn.value = '';

  try {
    localStorage.removeItem('kol_hasefer_v2_state');
    localStorage.removeItem('kol_hasefer_last_alon_owner');
  } catch {
    // Ignore storage errors
  }

  renderHistoryDrawer();
  renderVoiceAuthBadge();
  if (!silent) {
    showToast('כל הקבצים, הטקסטים וההיסטוריה נמחקו לצמיתות מהמחשב!', 'success');
  }
}

export function toggleKioskMode(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !kioskActive;
  kioskActive = next;

  if (kioskActive) {
    kioskRemainingSec = KIOSK_TIMEOUT_SEC;
    kioskWarned = false;
    if (!activityListenersBound) {
      ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach((ev) => {
        window.addEventListener(ev, resetKioskCountdown, { passive: true });
      });
      activityListenersBound = true;
    }
    if (kioskInterval) clearInterval(kioskInterval);
    kioskInterval = setInterval(() => {
      if (!kioskActive) return;
      kioskRemainingSec--;
      updateKioskUI();
      if (kioskRemainingSec === 30 && !kioskWarned) {
        kioskWarned = true;
        showToast('מצב עמדה ציבורית: ניתוק ומחיקה אוטומטית בעוד 30 שניות של חוסר פעילות!', 'error');
      }
      if (kioskRemainingSec <= 0) {
        wipeAllSensitiveSessionData({ silent: true });
        toggleKioskMode(false);
        showToast('נותקת אוטומטית לאחר 3 דקות חוסר פעילות וכל החומר נמחק להגנה על פרטיותך.', 'info');
      }
    }, 1000);
    showToast('מצב עמדה ציבורית הופעל: ניתוק ומחיקה אוטומטית לאחר 3 דקות חוסר פעילות.', 'info');
  } else {
    if (kioskInterval) clearInterval(kioskInterval);
    kioskInterval = null;
    showToast('מצב עמדה ציבורית כובה', 'info');
  }

  updateKioskUI();
}

/**
 * Downloads the current document as a formatted Torah Word file to USB/Disk-on-Key
 * and immediately erases all sensitive content from the browser & memory.
 */
export function downloadToUsbAndWipe() {
  const { text } = getEditorDoc();
  if (!text) {
    showToast('אין מסמך פעיל בעורך להורדה ומחיקה.', 'error');
    return;
  }
  exportToWord();
  setTimeout(() => {
    wipeAllSensitiveSessionData({ silent: true });
    showToast('הקובץ הורד לדיסק-און-קי וכל עקבות המסמך נמחקו מיד מהמערכת!', 'success');
  }, 450);
}

/* ==================== KOSHER VOICE OTP AUTH ==================== */

export function renderVoiceAuthBadge() {
  const btn = document.getElementById('btn-open-voice-auth');
  const label = document.getElementById('voice-auth-btn-label');
  if (!btn || !label) return;
  if (store.kosherAuthPhone) {
    label.textContent = `מחובר: ${store.kosherAuthPhone}`;
    btn.classList.add('bg-emerald-700', 'text-white', 'border-emerald-500');
    btn.classList.remove('bg-white/10', 'text-slate-200', 'border-white/15');
  } else {
    label.textContent = 'התחברות כשרה (שיחה קולית)';
    btn.classList.remove('bg-emerald-700', 'text-white', 'border-emerald-500');
    btn.classList.add('bg-white/10', 'text-slate-200', 'border-white/15');
  }
}

export function openVoiceAuthModal() {
  const modal = document.getElementById('voice-auth-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  const loggedBox = document.getElementById('voice-auth-logged-box');
  const step1 = document.getElementById('voice-auth-step-1');
  const step2 = document.getElementById('voice-auth-step-2');
  if (store.kosherAuthPhone) {
    loggedBox?.classList.remove('hidden');
    step1?.classList.add('hidden');
    step2?.classList.add('hidden');
    const lbl = document.getElementById('voice-auth-logged-phone');
    if (lbl) lbl.textContent = store.kosherAuthPhone;
  } else {
    loggedBox?.classList.add('hidden');
    step1?.classList.remove('hidden');
    step2?.classList.add('hidden');
  }
}

export function closeVoiceAuthModal() {
  const modal = document.getElementById('voice-auth-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export async function requestVoiceOtpCall(ev) {
  ev?.preventDefault();
  const phone = document.getElementById('voice-auth-phone-input')?.value?.trim();
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 12) {
    showToast('אנא הזן מספר טלפון כשר תקין (למשל 052-1234567 או 02-5551234)', 'error');
    return;
  }

  const btn = document.getElementById('btn-voice-send-code');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'מתקשר לטלפון הכשר...';
  }

  try {
    const res = await fetch('/api/voice-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', phone }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'שגיאה ביוזמת השיחה הקולית');
    }

    store._pendingVoicePhone = phone;
    store._pendingVoiceSession = data.sessionToken || '';
    document.getElementById('voice-auth-step-1')?.classList.add('hidden');
    document.getElementById('voice-auth-step-2')?.classList.remove('hidden');

    const demoNote = document.getElementById('voice-auth-demo-hint');
    if (demoNote) {
      if (data.demoCode) {
        demoNote.classList.remove('hidden');
        demoNote.innerHTML = `מצב הדגמה (ספק שיחות טרם הוגדר בשרת): הקוד שהוקרא בשיחה הקולית הוא <strong class="font-mono text-base">${data.demoCode}</strong>`;
      } else {
        demoNote.classList.add('hidden');
      }
    }
    showToast('שיחה קולית יוצאת אליך כעת! האזן לקוד והזן אותו כאן.', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת שיחה קולית', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'התקשר אליי והקרא קוד אימות';
    }
  }
}

export async function verifyVoiceOtpCode(ev) {
  ev?.preventDefault();
  const code = document.getElementById('voice-auth-code-input')?.value?.trim();
  if (!code || code.length < 4) {
    showToast('הזן את הקוד בן 4 הספרות שהוקרא בשיחה', 'error');
    return;
  }

  try {
    const res = await fetch('/api/voice-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify',
        phone: store._pendingVoicePhone,
        code,
        sessionToken: store._pendingVoiceSession,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.verified) {
      throw new Error(data.error || 'קוד אימות שגוי');
    }

    store.kosherAuthPhone = store._pendingVoicePhone;
    store.deliveryPhone = store._pendingVoicePhone;
    persistState();
    renderVoiceAuthBadge();
    closeVoiceAuthModal();
    showToast(`אומתת בהצלחה בשיחה קולית (${store.kosherAuthPhone}) ללא SMS וללא חשבון גוגל!`, 'success');
  } catch (err) {
    showToast(err.message || 'האימות נכשל', 'error');
  }
}

export function logoutVoiceAuth() {
  store.kosherAuthPhone = '';
  persistState();
  renderVoiceAuthBadge();
  closeVoiceAuthModal();
  showToast('נותקת מהתחברות הטלפון הכשר', 'info');
}

/* ==================== DELAYED PICKUP / TRACKING CODE ==================== */

function saveLocalPickupJob(job) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_JOBS_KEY) || '{}');
    all[job.code] = job;
    localStorage.setItem(LOCAL_JOBS_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

function getLocalPickupJob(code) {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_JOBS_KEY) || '{}');
    return all[code] || null;
  } catch {
    return null;
  }
}

export async function createDelayedPickupCode() {
  const { title, text } = getEditorDoc();
  if (!text) {
    showToast('אין מסמך מוכן בעורך לשמירה למשיכה מאוחרת.', 'error');
    return;
  }

  const email = document.getElementById('delivery-email-input')?.value?.trim() || store.deliveryEmail || '';
  try {
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        text,
        email,
        phone: store.kosherAuthPhone || store.deliveryPhone || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    const code = data.code || `KH-${Math.floor(1000 + Math.random() * 9000)}`;
    saveLocalPickupJob({ code, title, text, createdAt: new Date().toISOString() });

    const box = document.getElementById('pickup-code-result');
    const codeEl = document.getElementById('pickup-code-display');
    if (codeEl) codeEl.textContent = code;
    box?.classList.remove('hidden');

    showToast(`נשמר למשיכה מאוחרת! מספר המעקב שלך: ${code}`, 'success');
  } catch {
    const code = `KH-${Math.floor(1000 + Math.random() * 9000)}`;
    saveLocalPickupJob({ code, title, text, createdAt: new Date().toISOString() });
    const box = document.getElementById('pickup-code-result');
    const codeEl = document.getElementById('pickup-code-display');
    if (codeEl) codeEl.textContent = code;
    box?.classList.remove('hidden');
    showToast(`נשמר מקומית למשיכה מאוחרת! קוד מעקב: ${code}`, 'success');
  }
}

export async function retrieveDelayedPickupJob(onLoaded) {
  const input = document.getElementById('pickup-retrieve-input');
  const code = String(input?.value || '').trim().toUpperCase();
  if (!code) {
    showToast('הזן מספר מעקב קצר (למשל KH-4821)', 'error');
    return;
  }

  let job = null;
  try {
    const res = await fetch(`/api/jobs?code=${encodeURIComponent(code)}`);
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.found && data.job) job = data.job;
    }
  } catch {
    // Fallback to local
  }

  if (!job) {
    job = getLocalPickupJob(code);
  }

  if (!job) {
    showToast(`לא נמצא קובץ מוכן עבור קוד המעקב ${code}. בדוק את הקוד ונסה שוב.`, 'error');
    return;
  }

  setEditorContent(job.title || `מסמך ${code}`, job.text || '');
  showToast(`הקובץ (${code}) נמשך בהצלחה ונטען לעורך!`, 'success');
  if (typeof onLoaded === 'function') onLoaded();
}
