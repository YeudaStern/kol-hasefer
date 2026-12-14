/**
 * Pricing & Demo Checkout Module (Nedarim Plus / Credit / Bank Transfer).
 * Supports both core transcription packages and separate Shabbat Alon PRO add-on packages.
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';

export function openCheckoutModal(name, minutes, pages, price, alonIssues = 0) {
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

  if (minutes > 0) store.minutes += minutes;
  if (pages > 0) store.pages = pages >= 9000 ? 9999 : store.pages + pages;
  if (alonIssues > 0) store.alonCredits += alonIssues;
  store.paymentMethodConnected = true;
  store.totalPaidIls = (Number(store.totalPaidIls) || 0) + (Number(price) || 0);

  persistState();
  updateBalanceUI();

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
  if (idEl) idEl.textContent = `#KS-${Math.floor(100000 + Math.random() * 900000)}`;
  if (balEl) {
    balEl.textContent = `${store.minutes.toLocaleString('he-IL')} דקות | ${store.alonCredits} גיליונות עלון`;
  }

  showToast(`החבילה הופעלה בהצלחה!`, 'success');
}
