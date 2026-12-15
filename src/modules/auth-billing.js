/**
 * User Authentication, Mock Payment Gate (required ONLY for AI generation),
 * and Personal Area / Admin Replies Inbox.
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';

let pendingGenerationCallback = null;
let loginUsesOtpMode = false;
let presenceHeartbeatTimer = null;

function setBtnLoading(btn, isLoading, loadingText = 'טוען...') {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('opacity-80', 'cursor-wait');
    btn.innerHTML = `<svg class="w-4 h-4 animate-spin inline-block shrink-0" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle><path class="opacity-85" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"></path></svg><span>${loadingText}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove('opacity-80', 'cursor-wait');
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

export function isUserLoggedIn() {
  return Boolean(store.authUser && store.authUser.name);
}

export function isBillingActive() {
  return Boolean(store.paymentMethodConnected);
}

export function getActiveOwnerId() {
  if (store.authUser?.email) return `u:${store.authUser.email.toLowerCase()}`;
  if (store.authUser?.phone) return `p:${store.authUser.phone.replace(/\D/g, '')}`;
  if (store.kosherAuthPhone) return `p:${store.kosherAuthPhone.replace(/\D/g, '')}`;
  return store.clientId;
}

export function getUserTierInfo() {
  const override = store.authUser?.tierOverride || '';
  const paid = Number(store.totalPaidIls) || 0;
  if (override === 'sefer' || (!override && (paid >= 180 || store.pages >= 9000))) {
    return {
      id: 'sefer',
      rank: 3,
      name: 'ספר',
      subtitle: 'רמת מוסדות ומחברים',
      label: 'ספר - רמת מוסדות ומחברים',
      icon: './assets/tiers/tier-sefer-icon.png',
      art: './assets/tiers/tier-sefer-art.png',
      card: './assets/tiers/tier-sefer-card.png',
      cls: 'bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border-amber-300/60',
      nextTierHint: 'הגעת לדרגה הגבוהה ביותר באתר - דרגת ספר!',
    };
  }
  if (override === 'kuntres' || (!override && (paid >= 70 || store.minutes >= 400))) {
    return {
      id: 'kuntres',
      rank: 2,
      name: 'קונטרס',
      subtitle: 'רמת ביניים',
      label: 'קונטרס - רמת ביניים',
      icon: './assets/tiers/tier-kuntres-icon.png',
      art: './assets/tiers/tier-kuntres-art.png',
      card: './assets/tiers/tier-kuntres-card.png',
      cls: 'bg-gold/25 hover:bg-gold/35 text-gold-light border-gold/55',
      nextTierHint: `עוד ₪${Math.max(0, 180 - paid)} ברכישות או שדרוג לחבילת ספר כדי להגיע לדרגת ספר`,
    };
  }
  return {
    id: 'gilyon',
    rank: 1,
    name: 'גליון',
    subtitle: 'רמת בסיס',
    label: 'גליון - רמת בסיס',
    icon: './assets/tiers/tier-gilyon-icon.png',
    art: './assets/tiers/tier-gilyon-art.png',
    card: './assets/tiers/tier-gilyon-card.png',
    cls: 'bg-white/10 hover:bg-white/20 text-amber-100 border-gold/40',
    nextTierHint: `עוד ₪${Math.max(0, 70 - paid)} ברכישות או שדרוג לחבילת קונטרס כדי לעלות לדרגת קונטרס`,
  };
}

export function renderAuthNavbarUI() {
  const loginBtn = document.getElementById('btn-open-auth-gate');
  const userPill = document.getElementById('auth-user-pill');
  const userNameEl = document.getElementById('auth-user-name');
  const billingBadge = document.getElementById('auth-billing-badge');
  const navBalanceBtn = document.getElementById('nav-balance-btn');

  if (isUserLoggedIn()) {
    loginBtn?.classList.add('hidden');
    userPill?.classList.remove('hidden');
    userPill?.classList.add('flex');
    navBalanceBtn?.classList.remove('hidden');
    navBalanceBtn?.classList.add('flex');
    if (userNameEl) userNameEl.textContent = store.authUser.name;
    if (billingBadge) {
      const tier = getUserTierInfo();
      billingBadge.innerHTML = `<img src="${tier.icon}" alt="${tier.name}" class="kh-tier-nav-icon" /><span>${tier.name}</span>`;
      billingBadge.setAttribute('data-tip', `דרגת ${tier.name} (${tier.subtitle}) - לחץ לפרטי החשבון והדרגה`);
      billingBadge.className = `inline-flex items-center gap-1.5 text-[11px] font-extrabold pl-2 pr-1 py-0.5 rounded-lg border cursor-pointer transition ${tier.cls}`;
    }
    refreshPersonalInboxBadge();
  } else {
    loginBtn?.classList.remove('hidden');
    userPill?.classList.add('hidden');
    userPill?.classList.remove('flex');
    // Security & UX: Hide balance button completely when logged out!
    navBalanceBtn?.classList.add('hidden');
    navBalanceBtn?.classList.remove('flex');
  }

  // Update tier upgrade buttons state (prevent buying current tier)
  const curTier = isUserLoggedIn() ? getUserTierInfo() : null;
  document.querySelectorAll('[data-tier-plan]').forEach((btn) => {
    const planId = btn.getAttribute('data-tier-plan');
    const isCurrent = Boolean(curTier && curTier.id === planId);
    btn.disabled = isCurrent;
    btn.classList.toggle('opacity-55', isCurrent);
    btn.classList.toggle('cursor-not-allowed', isCurrent);
    if (isCurrent) {
      if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent;
      btn.textContent = `✓ הדרגה הנוכחית שלך (${curTier.name})`;
    } else if (btn.dataset.origLabel) {
      btn.textContent = btn.dataset.origLabel;
    }
  });
}

export function switchAuthModalTab(tab = 'login') {
  const isReg = tab === 'register';
  const loginTabBtn = document.getElementById('auth-tab-login');
  const regTabBtn = document.getElementById('auth-tab-register');
  const loginPanel = document.getElementById('auth-panel-login');
  const regForm = document.getElementById('auth-register-form');

  loginTabBtn?.classList.toggle('bg-midnight', !isReg);
  loginTabBtn?.classList.toggle('text-gold-light', !isReg);
  loginTabBtn?.classList.toggle('shadow-xs', !isReg);
  loginTabBtn?.classList.toggle('text-slate-600', isReg);

  regTabBtn?.classList.toggle('bg-midnight', isReg);
  regTabBtn?.classList.toggle('text-gold-light', isReg);
  regTabBtn?.classList.toggle('shadow-xs', isReg);
  regTabBtn?.classList.toggle('text-slate-600', !isReg);

  loginPanel?.classList.toggle('hidden', isReg);
  regForm?.classList.toggle('hidden', !isReg);
  closeForgotPassword();
}

export function toggleLoginMethod(forceOtp) {
  loginUsesOtpMode = typeof forceOtp === 'boolean' ? forceOtp : !loginUsesOtpMode;
  const pwdBox = document.getElementById('login-password-box');
  const otpBox = document.getElementById('login-otp-box');
  const toggleBtn = document.getElementById('btn-toggle-login-method');
  pwdBox?.classList.toggle('hidden', loginUsesOtpMode);
  otpBox?.classList.toggle('hidden', !loginUsesOtpMode);
  if (toggleBtn) {
    toggleBtn.textContent = loginUsesOtpMode
      ? 'או התחבר באמצעות סיסמה קבועה'
      : 'או התחבר באמצעות קוד אימות למייל / טלפון';
  }
}

export function openForgotPassword() {
  document.getElementById('auth-login-form')?.classList.add('hidden');
  document.getElementById('auth-forgot-form')?.classList.remove('hidden');
  const idVal = document.getElementById('login-identifier-input')?.value?.trim() || '';
  const fIn = document.getElementById('forgot-identifier-input');
  if (fIn && idVal) fIn.value = idVal;
}

export function closeForgotPassword() {
  document.getElementById('auth-forgot-form')?.classList.add('hidden');
  document.getElementById('auth-login-form')?.classList.remove('hidden');
}

export function openAuthGateModal({ reason = '', onReady = null, tab = 'login' } = {}) {
  pendingGenerationCallback = typeof onReady === 'function' ? onReady : null;
  const modal = document.getElementById('auth-gate-modal');
  const reasonEl = document.getElementById('auth-gate-reason');
  if (reasonEl) {
    if (reason) {
      reasonEl.textContent = reason;
      reasonEl.classList.remove('hidden');
    } else {
      reasonEl.classList.add('hidden');
    }
  }

  // Security: NEVER pre-fill private details when user is logged out!
  if (!isUserLoggedIn()) {
    [
      'login-identifier-input',
      'login-password-input',
      'auth-otp-input',
      'forgot-identifier-input',
      'forgot-otp-input',
      'forgot-new-pwd',
      'reg-name-input',
      'reg-email-input',
      'reg-phone-input',
      'reg-password-input',
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  }
  document.getElementById('auth-code-step')?.classList.add('hidden');
  document.getElementById('auth-code-status')?.classList.add('hidden');
  document.getElementById('forgot-code-status')?.classList.add('hidden');

  toggleLoginMethod(false);
  switchAuthModalTab(tab);

  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closeAuthGateModal() {
  const modal = document.getElementById('auth-gate-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function getAccountKey() {
  if (store.authUser?.accountKey) return store.authUser.accountKey;
  if (store.authUser?.email) return store.authUser.email.toLowerCase();
  if (store.authUser?.phone) return store.authUser.phone.replace(/\D/g, '');
  return '';
}

export async function syncAccountToServer() {
  const key = getAccountKey();
  if (!key || !isUserLoggedIn()) return;
  try {
    await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sync_state',
        accountKey: key,
        state: {
          name: store.authUser.name,
          email: store.authUser.email || '',
          phone: store.authUser.phone || '',
          cardLast4: store.authUser.cardLast4 || '4242',
          paymentMethodConnected: Boolean(store.paymentMethodConnected),
          minutes: Number(store.minutes) || 0,
          pages: Number(store.pages) || 0,
          alonCredits: Number(store.alonCredits) || 0,
          totalPaidIls: Number(store.totalPaidIls) || 0,
          totalGenerations: Number(store.totalGenerations) || 0,
          estimatedSavedIls: Number(store.estimatedSavedIls) || 0,
          history: Array.isArray(store.history) ? store.history.slice(0, 60) : [],
          purchaseHistory: Array.isArray(store.purchaseHistory) ? store.purchaseHistory.slice(0, 60) : [],
          dailyDedication: store.dailyDedication || null,
        },
      }),
    });
  } catch {
    // offline safe
  }
}

export async function requestAuthLoginCode() {
  const identifier = document.getElementById('login-identifier-input')?.value?.trim() || '';
  const channel = document.getElementById('auth-verify-channel')?.value || (identifier.includes('@') ? 'email' : 'sms');

  if (!identifier) {
    showToast('אנא הזן אימייל או מספר טלפון לקבלת קוד התחברות', 'error');
    return;
  }

  const btn = document.getElementById('btn-send-auth-code');
  const statusEl = document.getElementById('auth-code-status');
  setBtnLoading(btn, true, 'שולח...');

  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send_code', identifier, channel, purpose: 'login' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה בשליחת הקוד');

    document.getElementById('auth-code-step')?.classList.remove('hidden');
    const chLabel =
      channel === 'email' ? 'למייל' : channel === 'whatsapp' ? 'לווצאפ' : channel === 'call' ? 'בשיחה קולית' : 'בהודעת SMS';

    if (statusEl) {
      statusEl.classList.remove('hidden');
      if (data.deliveredExternally) {
        statusEl.textContent = data.existingUser
          ? `ברוך שובך ${data.existingName || ''}! קוד אימות אמיתי נשלח אליך ${chLabel}. הזן אותו למטה.`
          : `קוד אימות אמיתי נשלח אליך ${chLabel}! הזן אותו למטה להתחברות.`;
      } else {
        statusEl.textContent = `קוד אימות נשלח ${chLabel} (ספק שרת טרם הוגדר, קוד זמני: ${data.demoCode}).`;
      }
    }
    showToast(`קוד אימות נשלח ${chLabel}!`, 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת קוד אימות', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

export async function requestForgotPasswordCode() {
  const identifier = document.getElementById('forgot-identifier-input')?.value?.trim() || '';
  if (!identifier) {
    showToast('אנא הזן את האימייל או הטלפון של החשבון', 'error');
    return;
  }
  const channel = identifier.includes('@') ? 'email' : 'sms';
  const btn = document.getElementById('btn-send-reset-code');
  const statusEl = document.getElementById('forgot-code-status');
  setBtnLoading(btn, true, 'שולח...');

  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send_code', identifier, channel, purpose: 'reset' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'לא ניתן לשלוח קוד איפוס');

    if (statusEl) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = data.deliveredExternally
        ? 'קוד איפוס נשלח אליך בהצלחה! הזן את הקוד ואת הסיסמה החדשה למטה.'
        : `קוד איפוס נשלח (קוד זמני: ${data.demoCode}). הזן אותו ואת הסיסמה החדשה למטה.`;
    }
    showToast('קוד איפוס סיסמה נשלח!', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת קוד איפוס', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

export async function submitForgotPasswordReset(ev) {
  ev?.preventDefault();
  const identifier = document.getElementById('forgot-identifier-input')?.value?.trim() || '';
  const code = document.getElementById('forgot-otp-input')?.value?.trim() || '';
  const newPassword = document.getElementById('forgot-new-pwd')?.value || '';
  if (!identifier || !code || newPassword.length < 4) {
    showToast('אנא הזן מייל/טלפון, קוד בן 6 ספרות וסיסמה חדשה (לפחות 4 תווים)', 'error');
    return;
  }
  const btn = document.getElementById('btn-reset-pwd-submit');
  setBtnLoading(btn, true, 'מעדכן סיסמה...');
  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset_password', identifier, code, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showToast(data.error || 'קוד אימות שגוי או שפג תוקפו', 'error');
      return;
    }
    applyAuthenticatedAccount(data.account, true);
    closeAuthGateModal();
    showToast('הסיסמה עודכנה והתחברת בהצלחה!', 'success');
    if (pendingGenerationCallback && isUserLoggedIn() && isBillingActive()) {
      const cb = pendingGenerationCallback;
      pendingGenerationCallback = null;
      cb();
    }
  } catch {
    showToast('שגיאת תקשורת בעדכון הסיסמה', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

export async function submitLoginForm(ev) {
  ev?.preventDefault();
  const identifier = document.getElementById('login-identifier-input')?.value?.trim() || '';
  if (!identifier) {
    showToast('אנא הזן אימייל או מספר טלפון', 'error');
    return;
  }

  const btn = document.getElementById('btn-login-submit');
  if (loginUsesOtpMode) {
    const code = document.getElementById('auth-otp-input')?.value?.trim() || '';
    if (!code) {
      await requestAuthLoginCode();
      return;
    }
    setBtnLoading(btn, true, 'מאמת קוד ומתחבר...');
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_code', identifier, code, activatePayment: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'קוד אימות שגוי או שפג תוקפו', 'error');
        return;
      }
      applyAuthenticatedAccount(data.account, true);
      closeAuthGateModal();
      showToast(`ברוך שובך ${store.authUser.name}!`, 'success');
      if (pendingGenerationCallback && isUserLoggedIn() && isBillingActive()) {
        const cb = pendingGenerationCallback;
        pendingGenerationCallback = null;
        cb();
      }
    } catch {
      showToast('שגיאת תקשורת באימות הקוד', 'error');
    } finally {
      setBtnLoading(btn, false);
    }
    return;
  }

  const password = document.getElementById('login-password-input')?.value || '';
  if (!password) {
    showToast('אנא הזן סיסמה (או לחץ למטה להתחברות עם קוד)', 'error');
    return;
  }
  setBtnLoading(btn, true, 'מתחבר...');
  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login_password', identifier, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      if (data.needsReset) {
        showToast(data.error, 'info');
        openForgotPassword();
        return;
      }
      showToast(data.error || 'מייל/טלפון או סיסמה שגויים', 'error');
      return;
    }
    applyAuthenticatedAccount(data.account, true);
    closeAuthGateModal();
    showToast(`שלום ${store.authUser.name}! התחברת בהצלחה.`, 'success');
    if (pendingGenerationCallback && isUserLoggedIn() && isBillingActive()) {
      const cb = pendingGenerationCallback;
      pendingGenerationCallback = null;
      cb();
    }
  } catch {
    showToast('שגיאת תקשורת בהתחברות. נסה שוב.', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

export async function submitRegisterForm(ev) {
  ev?.preventDefault();
  const name = document.getElementById('reg-name-input')?.value?.trim() || '';
  const email = document.getElementById('reg-email-input')?.value?.trim() || '';
  const phone = document.getElementById('reg-phone-input')?.value?.trim() || '';
  const password = document.getElementById('reg-password-input')?.value || '';

  if (!name || (!email && !phone) || password.length < 4) {
    showToast('אנא מלא שם מלא, מייל (או טלפון) וסיסמה בת 4 תווים לפחות', 'error');
    return;
  }

  const btn = document.getElementById('btn-register-submit');
  setBtnLoading(btn, true, 'יוצר חשבון...');
  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', name, email, phone, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showToast(data.error || 'לא ניתן ליצור חשבון', 'error');
      return;
    }
    applyAuthenticatedAccount(data.account, true);
    closeAuthGateModal();
    showToast(`ברוך הבא ${store.authUser.name}! החשבון נוצר בהצלחה וקיבלת 60 דקות חינם.`, 'success');
    if (pendingGenerationCallback && isUserLoggedIn() && isBillingActive()) {
      const cb = pendingGenerationCallback;
      pendingGenerationCallback = null;
      cb();
    }
  } catch {
    showToast('שגיאת תקשורת ביצירת החשבון. נסה שוב.', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

export function submitAuthAndMockBilling(ev) {
  return submitLoginForm(ev);
}

export function startPresenceHeartbeat() {
  const ping = () => {
    const key = getAccountKey();
    if (!key || !isUserLoggedIn()) return;
    fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'heartbeat', accountKey: key }),
    }).catch(() => {});
  };
  ping();
  if (presenceHeartbeatTimer) clearInterval(presenceHeartbeatTimer);
  presenceHeartbeatTimer = setInterval(ping, 60000);
}

export function applyAuthenticatedAccount(acc, activatePayment = true) {
  if (!acc) return;
  store.authUser = {
    accountKey: acc.accountKey,
    name: acc.name || 'לומד',
    email: acc.email || '',
    phone: acc.phone || '',
    cardLast4: acc.cardLast4 || '4242',
    tierOverride: acc.tierOverride || '',
    banned: Boolean(acc.banned),
    restrictedFromPublishing: Boolean(acc.restrictedFromPublishing),
    connectedAt: acc.createdAt || new Date().toISOString(),
  };
  store.paymentMethodConnected = Boolean(acc.paymentMethodConnected || activatePayment);
  store.minutes = Number(acc.minutes) || 0;
  store.pages = Number(acc.pages) || 0;
  store.alonCredits = Number(acc.alonCredits) || 0;
  store.totalPaidIls = Number(acc.totalPaidIls) || 0;
  store.totalGenerations = Number(acc.totalGenerations) || 0;
  store.estimatedSavedIls = Number(acc.estimatedSavedIls) || 0;
  store.history = Array.isArray(acc.history) ? acc.history : [];
  store.purchaseHistory = Array.isArray(acc.purchaseHistory) ? acc.purchaseHistory : [];
  store.dailyDedication = acc.dailyDedication || null;
  if (store.authUser.email) store.deliveryEmail = store.authUser.email;
  if (store.authUser.phone) store.deliveryPhone = store.authUser.phone;
  if (store.alonConfig) {
    store.alonConfig.ownerContact = store.authUser.email || store.authUser.phone || '';
  }
  persistState();
  updateBalanceUI();
  renderAuthNavbarUI();
  startPresenceHeartbeat();
}

export async function checkImpersonateLoginFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('impersonate');
  if (!token) return;
  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'impersonate_login', token }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.account) {
      applyAuthenticatedAccount(data.account, true);
      window.history.replaceState({}, '', window.location.pathname);
      showToast(`נכנסת למערכת כ-${data.account.name} (כניסת מנהל).`, 'info');
    }
  } catch {
    // ignore
  }
}

export async function deleteUserAccountWithConfirm() {
  if (!isUserLoggedIn()) return;
  const ok1 = window.confirm(
    'האם אתה בטוח שברצונך למחוק את החשבון שלך לצמיתות?\nפעולה זו תמחק את כל הפרטים, ההיסטוריה והיתרות שלך ואינה ניתנת לשחזור.',
  );
  if (!ok1) return;

  const key = getAccountKey();
  try {
    await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_account', accountKey: key }),
    });
  } catch {
    // proceed with local wipe
  }

  store.authUser = null;
  store.paymentMethodConnected = false;
  store.kosherAuthPhone = '';
  store.history = [];
  store.purchaseHistory = [];
  store.dailyDedication = null;
  store.minutes = 60;
  store.pages = 15;
  store.alonCredits = 0;
  store.totalPaidIls = 0;
  store.totalGenerations = 0;
  store.estimatedSavedIls = 0;
  persistState();
  updateBalanceUI();
  renderAuthNavbarUI();
  document.dispatchEvent(new CustomEvent('app:navigate-view', { detail: { view: 'home' } }));
  showToast('החשבון נמחק לצמיתות מהמערכת.', 'info');
}

export function openQuickTopUpModal() {
  const modal = document.getElementById('quick-topup-modal');
  if (!modal) return;
  const minEl = document.getElementById('qt-current-minutes');
  const pageEl = document.getElementById('qt-current-pages');
  const tierEl = document.getElementById('qt-current-tier');
  if (minEl) minEl.textContent = (store.minutes || 0).toLocaleString('he-IL');
  if (pageEl) pageEl.textContent = store.pages >= 9000 ? 'ללא הגבלה' : (store.pages || 0).toLocaleString('he-IL');
  if (tierEl) tierEl.textContent = getUserTierInfo().label;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeQuickTopUpModal() {
  const modal = document.getElementById('quick-topup-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function logoutUserAccount() {
  // Notify server immediately so Admin Dashboard switches user to Offline right away!
  const key = getAccountKey();
  if (key) {
    fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout', accountKey: key }),
      keepalive: true,
    }).catch(() => {});
  }
  if (presenceHeartbeatTimer) {
    clearInterval(presenceHeartbeatTimer);
    presenceHeartbeatTimer = null;
  }

  // Security: Wipe ALL private user data from memory & DOM on logout so zero leakage can occur!
  store.authUser = null;
  store.paymentMethodConnected = false;
  store.kosherAuthPhone = '';
  store.deliveryEmail = '';
  store.deliveryPhone = '';
  store.history = [];
  store.purchaseHistory = [];
  store.minutes = 0;
  store.pages = 0;
  store.alonCredits = 0;
  store.totalPaidIls = 0;
  store.totalGenerations = 0;
  store.estimatedSavedIls = 0;
  if (store.alonConfig) store.alonConfig.ownerContact = '';
  try {
    localStorage.removeItem('kol_hasefer_last_alon_owner');
  } catch {
    // ignore
  }
  const alonAuto = document.getElementById('alon-auto-owner-badge');
  if (alonAuto) alonAuto.textContent = 'התחבר לחשבון שלך כדי לשמור את העלון השבועי אוטומטית';
  const alonSaveMode = document.getElementById('alon-save-mode-badge');
  if (alonSaveMode) alonSaveMode.textContent = '';
  document.getElementById('alon-returning-owner-banner')?.classList.add('hidden');

  ['pa-edit-name', 'pa-edit-email', 'pa-edit-phone', 'delivery-email-input', 'delivery-phone-input'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  ['pa-history-list', 'pa-purchases-tbody', 'personal-inbox-list'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });

  persistState();
  updateBalanceUI();
  renderAuthNavbarUI();
  closePersonalInboxModal();
  if (store.activeView === 'personal-area') {
    document.dispatchEvent(new CustomEvent('app:navigate-view', { detail: { view: 'home' } }));
  }
  showToast('התנתקת מהמערכת בהצלחה וכל הפרטים האישיים נוקו מהמסך.', 'info');
}

/**
 * Enforces Login + Mock Payment ONLY when triggering an AI generation.
 * Returns true if allowed immediately, or opens the Auth+Payment modal and returns false.
 */
export function ensureCanGenerate(actionLabel, onContinue) {
  if (isUserLoggedIn() && isBillingActive()) {
    return true;
  }
  const reason = !isUserLoggedIn()
    ? `כדי לבצע "${actionLabel || 'גינרוט AI'}" נדרשת התחברות קצרה למערכת והפעלת תשלום (מצב דמו פיקטיבי).`
    : `כדי לבצע "${actionLabel || 'גינרוט AI'}" יש להפעיל אמצעי תשלום (מצב דמו פיקטיבי).`;
  openAuthGateModal({ reason, onReady: onContinue });
  return false;
}

/* ==================== PERSONAL INBOX (ADMIN REPLIES) ==================== */

export async function refreshPersonalInboxBadge() {
  const badge = document.getElementById('inbox-unread-badge');
  if (!badge || !isUserLoggedIn()) return;

  try {
    const userId = getActiveOwnerId();
    const userEmail = store.authUser?.email || '';
    const res = await fetch(
      `/api/contact?userId=${encodeURIComponent(userId)}&userEmail=${encodeURIComponent(userEmail)}`,
    );
    const data = await res.json().catch(() => ({}));
    const msgs = Array.isArray(data.messages) ? data.messages : [];
    const unread = msgs.filter((m) => m.admin_reply && !m.reply_read_by_user).length;
    badge.textContent = String(unread);
    badge.classList.toggle('hidden', unread === 0);
  } catch {
    // ignore
  }
}

export function switchPersonalAreaTab(tabName) {
  ['profile', 'history', 'billing', 'inbox', 'donate', 'phone-docs'].forEach((t) => {
    document.getElementById(`pa-panel-${t}`)?.classList.toggle('hidden', t !== tabName);
  });
  document.querySelectorAll('[data-pa-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-pa-tab') === tabName;
    btn.className = active
      ? 'px-3 py-1.5 rounded-xl text-xs font-extrabold bg-midnight text-gold-light transition'
      : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
  });
  if (tabName === 'phone-docs') loadPhoneGeneratedDocs();
  if (tabName === 'history') renderPersonalHistoryTab();
}

export function renderPersonalHistoryTab(filterQuery = '') {
  const listEl = document.getElementById('pa-history-list');
  const countEl = document.getElementById('pa-history-count');
  if (!listEl) return;

  const q = String(filterQuery || '').trim().toLowerCase();
  const items = (Array.isArray(store.history) ? store.history : []).filter((h) => {
    if (!q) return true;
    return `${h.title || ''} ${h.text || ''}`.toLowerCase().includes(q);
  });

  if (countEl) countEl.textContent = `${items.length} יצירות שמורות`;

  if (items.length === 0) {
    listEl.innerHTML =
      '<div class="text-xs text-slate-500 text-center py-10 bg-alabaster rounded-2xl border border-slate-200">עדיין אין יצירות שמורות בהיסטוריה האישית שלך. כל תמלול, פענוח או חידוש תורה שתיצור בסטודיו יישמר כאן אוטומטית!</div>';
    return;
  }

  listEl.innerHTML = items
    .map((h) => {
      const safeTitle = String(h.title || 'מסמך תורני').replace(/</g, '&lt;');
      const preview = String(h.text || '').replace(/\s+/g, ' ').slice(0, 140).replace(/</g, '&lt;');
      const dt = h.date || (h.createdAt ? new Date(h.createdAt).toLocaleString('he-IL') : '');
      return `<div class="p-4 rounded-2xl bg-white border border-slate-200 hover:border-gold/70 shadow-soft transition space-y-2.5 text-xs">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="font-torah text-lg font-bold text-midnight">${safeTitle}</div>
            <div class="text-[11px] text-slate-400">${dt}</div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" data-pa-hist-edit="${h.id}" class="px-2.5 py-1.5 rounded-lg bg-midnight hover:bg-midnight-700 text-gold-light font-bold transition">✏️ ערוך בעורך</button>
            <button type="button" data-pa-hist-pdf="${h.id}" class="px-2.5 py-1.5 rounded-lg bg-gold-soft hover:bg-gold/25 border border-gold-border text-midnight font-bold transition">📄 PDF</button>
            <button type="button" data-pa-hist-word="${h.id}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-midnight font-bold transition">📝 Word</button>
            <button type="button" data-pa-hist-share="${h.id}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold transition">📚 שתף לאוצר</button>
            <button type="button" data-pa-hist-del="${h.id}" class="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold transition">🗑 מחק</button>
          </div>
        </div>
        <p class="text-slate-600 leading-relaxed">${preview}${preview.length >= 140 ? '...' : ''}</p>
      </div>`;
    })
    .join('');
}

export function renderPersonalAreaStats() {
  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(v);
  };
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v || '';
  };

  setVal('pa-edit-name', store.authUser?.name || '');
  setVal('pa-edit-email', store.authUser?.email || store.deliveryEmail || '');
  setVal('pa-edit-phone', store.authUser?.phone || store.deliveryPhone || '');
  setVal('pa-dedication-type', store.dailyDedication?.type || 'לעילוי נשמת');
  setVal('pa-dedication-text', store.dailyDedication?.text || '');

  setTxt('pa-stat-minutes', (store.minutes || 0).toLocaleString('he-IL'));
  setTxt('pa-stat-pages', store.pages >= 9000 ? 'ללא הגבלה' : (store.pages || 0).toLocaleString('he-IL'));
  setTxt('pa-stat-paid', `₪${(Number(store.totalPaidIls) || 0).toLocaleString('he-IL')}`);
  setTxt('pa-stat-gens', (Number(store.totalGenerations) || 0).toLocaleString('he-IL'));
  setTxt('pa-stat-saved', `₪${(Number(store.estimatedSavedIls) || 0).toLocaleString('he-IL')}`);
  const tier = getUserTierInfo();
  setTxt(
    'pa-billing-card-label',
    store.paymentMethodConnected
      ? `דרגת ${tier.name} (${tier.subtitle}) • כרטיס דמו ****${store.authUser?.cardLast4 || '4242'}`
      : `דרגת ${tier.name} (${tier.subtitle}) • לא מוגדר אמצעי תשלום`,
  );

  // Render full visual tier card with Hebrew subtitle in Personal Area
  const tierCardWrap = document.getElementById('pa-tier-card-showcase');
  if (tierCardWrap) {
    tierCardWrap.innerHTML = `
      <div class="flex flex-col sm:flex-row items-center gap-5">
        <div class="shrink-0 w-36 sm:w-40 rounded-2xl overflow-hidden border-2 border-gold/60 shadow-elevated bg-[#fcf9f2]">
          <img src="${tier.card}" alt="${tier.label}" class="w-full h-auto block" />
        </div>
        <div class="space-y-2 text-center sm:text-right flex-1">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold/20 text-gold-light border border-gold/45 text-[11px] font-extrabold">
            <img src="${tier.icon}" alt="" class="w-4 h-4 object-contain" />
            הדרגה הנוכחית שלך
          </span>
          <div class="font-torah text-3xl font-bold text-white">דרגת ${tier.name}</div>
          <div class="text-sm font-bold text-gold-light">${tier.subtitle}</div>
          <p class="text-xs text-slate-300 leading-relaxed">${tier.nextTierHint}</p>
        </div>
      </div>`;
  }

  document.dispatchEvent(new CustomEvent('app:pa-rendered'));

  // Render Purchase History Table (count, exact item, price, exact date & time)
  const history = Array.isArray(store.purchaseHistory) ? store.purchaseHistory : [];
  setTxt('pa-purchases-count', String(history.length));
  const histBody = document.getElementById('pa-purchases-tbody');
  if (histBody) {
    if (history.length === 0) {
      histBody.innerHTML =
        '<tr><td colspan="4" class="p-4 text-center text-xs text-slate-400">עדיין לא בוצעו רכישות. כל רכישת חבילה או דקות תופיע כאן עם תאריך ושעה מדויקים.</td></tr>';
    } else {
      histBody.innerHTML = history
        .map((p) => {
          const dt = p.purchasedAt ? new Date(p.purchasedAt) : new Date();
          const dateStr = dt.toLocaleDateString('he-IL');
          const timeStr = dt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
          return `<tr class="border-b border-slate-100 text-xs">
            <td class="p-2.5 font-mono text-[11px] text-slate-500" dir="ltr">${p.id || ''}</td>
            <td class="p-2.5 font-bold text-midnight">${(p.name || '').replace(/</g, '&lt;')}</td>
            <td class="p-2.5 font-extrabold text-emerald-700">₪${Number(p.price || 0).toLocaleString('he-IL')}</td>
            <td class="p-2.5 text-slate-600" dir="ltr">${dateStr} • ${timeStr}</td>
          </tr>`;
        })
        .join('');
    }
  }
}

export function savePersonalProfileEdit(ev) {
  ev?.preventDefault();
  const name = document.getElementById('pa-edit-name')?.value?.trim();
  const email = document.getElementById('pa-edit-email')?.value?.trim() || '';
  const phone = document.getElementById('pa-edit-phone')?.value?.trim() || '';
  if (!name) return showToast('יש להזין שם מלא', 'error');

  store.authUser = {
    ...(store.authUser || {}),
    name,
    email,
    phone,
  };
  if (email) store.deliveryEmail = email;
  if (phone) store.deliveryPhone = phone;
  persistState();
  syncAccountToServer();
  renderAuthNavbarUI();
  renderPersonalAreaStats();
  showToast('פרטי הפרופיל האישי עודכנו ונשמרו בחשבון!', 'success');
}

export async function loadPhoneGeneratedDocs() {
  const listEl = document.getElementById('pa-phone-docs-list');
  if (!listEl) return;
  const phone = (store.authUser?.phone || store.kosherAuthPhone || '').replace(/\D/g, '');
  try {
    const res = await fetch(`/api/ivr-hub?action=my_docs&phone=${encodeURIComponent(phone)}`);
    const data = await res.json().catch(() => ({}));
    const docs = Array.isArray(data.docs) ? data.docs : [];
    if (docs.length === 0) {
      listEl.innerHTML =
        '<div class="text-xs text-slate-500 text-center py-6 bg-alabaster rounded-2xl border border-slate-200">עדיין לא נוצרו חידושים דרך שיחת טלפון. חייג למערכת (שלוחה 1) וכל מה שתגנרט בטלפון יישמר כאן בכתב אוטומטית!</div>';
      return;
    }
    listEl.innerHTML = docs
      .map(
        (d) => `<div class="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-1 text-xs">
          <div class="font-bold text-midnight">${(d.title || 'חידוש מהטלפון').replace(/</g, '&lt;')}</div>
          <p class="text-slate-600 whitespace-pre-wrap">${(d.content || '').replace(/</g, '&lt;')}</p>
        </div>`,
      )
      .join('');
  } catch {
    listEl.innerHTML = '<div class="text-xs text-slate-400 text-center py-4">לא ניתן לטעון מסמכי טלפון כרגע.</div>';
  }
}

export async function openPersonalInboxModal(initialTab = 'profile', onNavigateView = null) {
  if (!isUserLoggedIn()) {
    openAuthGateModal({
      reason: 'התחבר כדי להיכנס לאזור האישי שלך (פרופיל, היסטוריית רכישות, חיסכון, הקדשה ותיבת הודעות).',
      onReady: () => openPersonalInboxModal(initialTab, onNavigateView),
    });
    return;
  }
  const list = document.getElementById('personal-inbox-list');
  const titleEl = document.getElementById('personal-inbox-user-label');
  if (titleEl) titleEl.textContent = `${store.authUser.name} (${store.authUser.email || store.authUser.phone})`;

  renderPersonalAreaStats();
  switchPersonalAreaTab(initialTab);
  if (typeof onNavigateView === 'function') {
    onNavigateView('personal-area');
  } else {
    document.dispatchEvent(new CustomEvent('app:navigate-view', { detail: { view: 'personal-area' } }));
  }

  if (list) list.innerHTML = '<div class="text-xs text-slate-500 text-center py-6">טוען הודעות...</div>';

  try {
    const userId = getActiveOwnerId();
    const userEmail = store.authUser?.email || '';
    const accKey = getAccountKey();

    const [contactRes, accRes] = await Promise.all([
      fetch(`/api/contact?userId=${encodeURIComponent(userId)}&userEmail=${encodeURIComponent(userEmail)}`),
      accKey ? fetch(`/api/accounts?accountKey=${encodeURIComponent(accKey)}`) : Promise.resolve(null),
    ]);

    const data = await contactRes.json().catch(() => ({}));
    const msgs = Array.isArray(data.messages) ? data.messages : [];
    const accData = accRes ? await accRes.json().catch(() => ({})) : {};
    const notifs = Array.isArray(accData?.account?.notifications) ? accData.account.notifications : [];

    if (!list) return;
    if (msgs.length === 0 && notifs.length === 0) {
      list.innerHTML = '<div class="text-xs text-slate-500 text-center py-8 bg-alabaster rounded-2xl border border-slate-200">עדיין אין הודעות או התראות. תגובות על קבצים שהעלית לאוצר ומענה מהנהלת המערכת יופיעו כאן!</div>';
      return;
    }

    const notifsHtml = notifs
      .map(
        (n) => `<div class="rounded-2xl border border-gold bg-gold-soft/60 p-4 space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2">
            <strong class="text-midnight">💬 ${String(n.title || 'תגובה חדשה באוצר').replace(/</g, '&lt;')}</strong>
            <span class="text-[10px] text-slate-500">${n.createdAt ? new Date(n.createdAt).toLocaleString('he-IL') : ''}</span>
          </div>
          <p class="text-slate-700">${String(n.body || '').replace(/</g, '&lt;')}</p>
          ${
            n.libraryItemId
              ? `<button type="button" data-open-lib-reader="${String(n.libraryItemId).replace(/"/g, '&quot;')}" class="px-3.5 py-1.5 rounded-xl bg-midnight hover:bg-midnight-700 text-gold-light text-[11px] font-extrabold transition">
                  כנס לעמוד התגובות ←
                </button>`
              : ''
          }
        </div>`,
      )
      .join('');

    if (accKey && notifs.some((n) => !n.read)) {
      fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_notifications_read', accountKey: accKey }),
      }).catch(() => {});
    }

    const msgsHtml = msgs
      .map((m) => {
        const hasReply = Boolean(m.admin_reply);
        if (hasReply && !m.reply_read_by_user) {
          fetch('/api/contact', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: m.id }),
          }).catch(() => {});
        }
        return `<div class="rounded-2xl border ${hasReply ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white'} p-4 space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2">
            <strong class="text-midnight">${(m.subject || 'פנייה').replace(/</g, '&lt;')}</strong>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${hasReply ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${hasReply ? 'נענתה' : 'בטיפול'}</span>
          </div>
          <p class="text-slate-600 whitespace-pre-wrap">${(m.message || '').replace(/</g, '&lt;')}</p>
          ${
            hasReply
              ? `<div class="mt-2 p-3 rounded-xl bg-white border-r-4 border-gold text-midnight space-y-1">
                  <div class="text-[11px] font-extrabold text-gold-amber">תגובת הנהלת המערכת:</div>
                  <div class="whitespace-pre-wrap">${m.admin_reply.replace(/</g, '&lt;')}</div>
                </div>`
              : ''
          }
        </div>`;
      })
      .join('');

    list.innerHTML = notifsHtml + msgsHtml;

    const badge = document.getElementById('inbox-unread-badge');
    if (badge) badge.classList.add('hidden');
  } catch {
    if (list) list.innerHTML = '<div class="text-xs text-red-600 text-center py-6">שגיאה בטעינת תיבת ההודעות.</div>';
  }
}

export function closePersonalInboxModal() {
  // Personal Area is now a dedicated page view (#view-personal-area)
}

export async function submitChangePasswordFromProfile(ev) {
  ev?.preventDefault();
  if (!isUserLoggedIn()) return;
  const curPwd = document.getElementById('pa-cur-password')?.value || '';
  const newPwd = document.getElementById('pa-new-password')?.value || '';
  const confirmPwd = document.getElementById('pa-confirm-password')?.value || '';
  if (newPwd.length < 4) {
    showToast('הסיסמה החדשה חייבת להכיל לפחות 4 תווים', 'error');
    return;
  }
  if (newPwd !== confirmPwd) {
    showToast('אימות הסיסמה החדשה אינו תואם', 'error');
    return;
  }
  const btn = document.getElementById('btn-pa-change-pwd');
  setBtnLoading(btn, true, 'מעדכן סיסמה...');
  try {
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'change_password',
        accountKey: getAccountKey(),
        currentPassword: curPwd,
        newPassword: newPwd,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה בעדכון הסיסמה');
    document.getElementById('pa-change-password-form')?.reset();
    showToast('הסיסמה שלך עודכנה בהצלחה!', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בעדכון הסיסמה', 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}
