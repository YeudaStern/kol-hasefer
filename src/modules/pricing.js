/**
 * Pricing, One-Time Minutes Slider & Low-Balance Quick-Buy Modal.
 * Records every purchase with exact timestamp into store.purchaseHistory.
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getUserTierInfo, isUserLoggedIn, renderAuthNavbarUI, renderPersonalAreaStats, syncAccountToServer } from './auth-billing.js';

let pendingLowBalanceCallback = null;

export function recordPurchase({ name, minutes = 0, pages = 0, alonIssues = 0, price = 0 }) {
  if (minutes > 0) store.minutes += minutes;
  if (pages > 0) store.pages = pages >= 9000 ? 9999 : store.pages + pages;
  if (alonIssues > 0) store.alonCredits += alonIssues;
  store.paymentMethodConnected = true;
  store.totalPaidIls = (Number(store.totalPaidIls) || 0) + (Number(price) || 0);

  const receiptId = `#KS-${Math.floor(100000 + Math.random() * 900000)}`;
  const entry = {
    id: receiptId,
    name,
    minutes,
    pages,
    alonIssues,
    price,
    purchasedAt: new Date().toISOString(),
  };
  store.purchaseHistory = [entry, ...(Array.isArray(store.purchaseHistory) ? store.purchaseHistory : [])].slice(0, 60);

  persistState();
  syncAccountToServer();
  updateBalanceUI();
  renderAuthNavbarUI();
  renderPersonalAreaStats();
  return entry;
}

export function openCheckoutModal(name, minutes, pages, price, alonIssues = 0) {
  // Prevent upgrading/buying the exact tier the user already holds!
  if (isUserLoggedIn()) {
    const cur = getUserTierInfo();
    const isSameGilyon = cur.id === 'gilyon' && name.startsWith('גליון');
    const isSameKuntres = cur.id === 'kuntres' && name.startsWith('קונטרס');
    const isSameSefer = cur.id === 'sefer' && name.startsWith('ספר');
    if (isSameGilyon || isSameKuntres || isSameSefer) {
      showToast(`אתה כבר נמצא בדרגת ${cur.name}! תוכל לשדרג לדרגה גבוהה יותר או לטעון דקות חד-פעמיות.`, 'info');
      return;
    }
  }

  store.activePlan = { name, minutes, pages, price, alonIssues };

  const titleEl = document.getElementById('modal-plan-title');
  const btnEl = document.getElementById('modal-pay-btn-label');
  if (titleEl) titleEl.textContent = `${name} • ₪${price}`;
  if (btnEl) btnEl.textContent = `אשר הפעלת חבילה (₪${price})`;

  document.getElementById('checkout-form-view')?.classList.remove('hidden');
  document.getElementById('checkout-receipt-view')?.classList.add('hidden');
  switchPaymentTab('credit');

  const modal = document.getElementById('checkout-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  if (window.lucide) window.lucide.createIcons();
}

export function closeCheckoutModal() {
  const modal = document.getElementById('checkout-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function switchPaymentTab(tab) {
  document.querySelectorAll('.pay-tab').forEach((btn) => {
    const active = btn.getAttribute('data-pay-tab') === tab;
    btn.className = active
      ? 'pay-tab py-2 rounded-lg text-xs font-bold bg-white text-midnight shadow-sm transition'
      : 'pay-tab py-2 rounded-lg text-xs font-bold text-slate-600 hover:text-midnight transition';
  });
  ['credit', 'bank'].forEach((p) => {
    document.getElementById(`pay-panel-${p}`)?.classList.toggle('hidden', p !== tab);
  });
}

export function completeMockCheckout() {
  if (!store.activePlan) return;
  const { name, minutes = 0, pages = 0, price, alonIssues = 0 } = store.activePlan;
  const entry = recordPurchase({ name, minutes, pages, alonIssues, price });

  document.getElementById('checkout-form-view')?.classList.add('hidden');
  document.getElementById('checkout-receipt-view')?.classList.remove('hidden');

  const sumEl = document.getElementById('receipt-summary-text');
  const idEl = document.getElementById('receipt-id');
  const balEl = document.getElementById('receipt-balance');

  const summaryParts = [];
  if (minutes > 0) summaryParts.push(`${minutes.toLocaleString('he-IL')} דקות תמלול`);
  if (pages > 0) summaryParts.push(pages >= 9000 ? 'כתבי יד (שימוש הוגן)' : `${pages} דפי כתב יד`);
  if (alonIssues > 0) summaryParts.push(`${alonIssues} גיליונות עלון שבת PRO`);

  if (sumEl) {
    sumEl.textContent = `חבילת "${name}" (₪${price}) הופעלה! נוספו לחשבונך: ${summaryParts.join(' + ')}.`;
  }
  if (idEl) idEl.textContent = entry.id;
  if (balEl) {
    balEl.textContent = `${store.minutes.toLocaleString('he-IL')} דקות | ${store.alonCredits} גיליונות עלון`;
  }

  showToast('הרכישה הושלמה והיתרה עודכנה מיד!', 'success');
}

/* ==================== ONE-TIME MINUTES SLIDER (PRICING PAGE + LOW BALANCE MODAL) ==================== */

export function calculateMinutesPackPrice(minutes) {
  const m = Math.max(50, Math.min(2000, Number(minutes) || 200));
  const rate = m >= 1000 ? 0.07 : m >= 500 ? 0.08 : 0.1;
  return Math.max(5, Math.round(m * rate));
}

export function updateOneTimeMinutesSlider(sliderId, minsLabelId, priceLabelId) {
  const val = Number(document.getElementById(sliderId)?.value) || 200;
  const price = calculateMinutesPackPrice(val);
  const mEl = document.getElementById(minsLabelId);
  const pEl = document.getElementById(priceLabelId);
  if (mEl) mEl.textContent = `${val.toLocaleString('he-IL')} דקות`;
  if (pEl) pEl.textContent = `₪${price.toLocaleString('he-IL')}`;
  return { minutes: val, price };
}

export function buyOneTimeMinutesFromSlider(sliderId, { closeLowBalance = false } = {}) {
  const minutes = Number(document.getElementById(sliderId)?.value) || 200;
  const price = calculateMinutesPackPrice(minutes);
  const bonusPages = Math.max(5, Math.round(minutes / 10));
  recordPurchase({
    name: `רכישת דקות חד-פעמית (${minutes} דק׳ + ${bonusPages} דפים)`,
    minutes,
    pages: bonusPages,
    price,
  });
  showToast(`נוספו מיד ${minutes.toLocaleString('he-IL')} דקות + ${bonusPages} דפים (₪${price})!`, 'success');

  if (closeLowBalance) {
    closeLowBalanceModal();
    if (typeof pendingLowBalanceCallback === 'function') {
      const cb = pendingLowBalanceCallback;
      pendingLowBalanceCallback = null;
      cb();
    }
  }
}

export function openLowBalanceModal(onFunded) {
  pendingLowBalanceCallback = typeof onFunded === 'function' ? onFunded : null;
  updateOneTimeMinutesSlider('lb-minutes-slider', 'lb-slider-mins', 'lb-slider-price');
  const modal = document.getElementById('low-balance-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closeLowBalanceModal() {
  const modal = document.getElementById('low-balance-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function buyQuickLowBalancePack(minutes, pages, price, label) {
  recordPurchase({ name: label, minutes, pages, price });
  closeLowBalanceModal();
  showToast(`נטענו מיד ${minutes} דקות ו-${pages} דפים! ממשיך בגינרוט...`, 'success');
  if (typeof pendingLowBalanceCallback === 'function') {
    const cb = pendingLowBalanceCallback;
    pendingLowBalanceCallback = null;
    cb();
  }
}
