/**
 * Pricing & Demo Checkout Module (Nedarim Plus / Credit / Bank Transfer).
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';

export function openCheckoutModal(name, minutes, pages, price) {
  store.activePlan = { name, minutes, pages, price };

  const titleEl = document.getElementById('modal-plan-title');
  const btnEl = document.getElementById('modal-pay-btn-label');
  if (titleEl) titleEl.textContent = `חבילת ${name} • ₪${price}`;
  if (btnEl) btnEl.textContent = `אשר הפעלת חבילה (₪${price})`;

  document.getElementById('checkout-form-view')?.classList.remove('hidden');
  document.getElementById('checkout-receipt-view')?.classList.add('hidden');
  switchPaymentTab('nedarim');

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
  ['nedarim', 'credit', 'bank'].forEach((p) => {
    document.getElementById(`pay-panel-${p}`)?.classList.toggle('hidden', p !== tab);
  });
}

export function completeMockCheckout() {
  if (!store.activePlan) return;
  const { name, minutes, pages, price } = store.activePlan;

  store.minutes += minutes;
  store.pages = pages >= 9000 ? 9999 : store.pages + pages;
  persistState();
  updateBalanceUI();

  const pagesLabel = pages >= 9000 ? 'כתבי יד (שימוש הוגן)' : `${pages} דפי כתב יד`;
  document.getElementById('checkout-form-view')?.classList.add('hidden');
  document.getElementById('checkout-receipt-view')?.classList.remove('hidden');

  const sumEl = document.getElementById('receipt-summary-text');
  const idEl = document.getElementById('receipt-id');
  const balEl = document.getElementById('receipt-balance');

  if (sumEl) {
    sumEl.textContent = `חבילת "${name}" (₪${price}) הופעלה! נוספו לחשבונך ${minutes.toLocaleString('he-IL')} דקות תמלול ו-${pagesLabel}.`;
  }
  if (idEl) idEl.textContent = `#KS-${Math.floor(100000 + Math.random() * 900000)}`;
  if (balEl) {
    balEl.textContent = `${store.minutes.toLocaleString('he-IL')} דקות | ${store.pages >= 9000 ? 'ללא הגבלה' : store.pages} דפים`;
  }

  showToast(`היתרה עודכנה בהצלחה (+${minutes.toLocaleString('he-IL')} דקות)!`, 'success');
}
