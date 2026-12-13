/**
 * Kosher Phone (קו טלפון כשר) Module:
 * Registration, Webhook documentation for Yemot HaMashiach/Voicenter, and live demo simulation.
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { setEditorContent } from './torah-editor.js';

export function registerKosherPhone(ev) {
  ev.preventDefault();
  const phone = document.getElementById('kosher-phone-input')?.value?.trim();
  const email = document.getElementById('kosher-email-input')?.value?.trim();
  if (!phone || !email) {
    showToast('אנא מלא מספר טלפון כשר וכתובת מייל לקבלת התמלול', 'error');
    return;
  }

  const pin = String(Math.floor(1000 + Math.random() * 9000));
  store.kosherPhone = { phone, email, pin };
  store.deliveryEmail = email;
  persistState();
  renderKosherUI();
  showToast(`המספר הכשר חובר! קוד ה-PIN האישי שלך: ${pin}`, 'success');
}

export function disconnectKosherPhone() {
  store.kosherPhone = null;
  persistState();
  renderKosherUI();
  showToast('המספר הכשר נותק', 'info');
}

export function renderKosherUI() {
  const form = document.getElementById('kosher-form');
  const box = document.getElementById('kosher-linked-box');
  if (!form || !box) return;

  if (store.kosherPhone) {
    form.classList.add('hidden');
    box.classList.remove('hidden');
    const pEl = document.getElementById('kosher-linked-phone');
    const eEl = document.getElementById('kosher-linked-email');
    const pinEl = document.getElementById('kosher-linked-pin');
    if (pEl) pEl.textContent = store.kosherPhone.phone;
    if (eEl) eEl.textContent = store.kosherPhone.email;
    if (pinEl) pinEl.textContent = store.kosherPhone.pin;
  } else {
    form.classList.remove('hidden');
    box.classList.add('hidden');
  }
}

export function simulateIncomingKosherRecording(onOpenStudio) {
  if (!store.kosherPhone) return;
  const title = `הקלטה מהקו הכשר (${store.kosherPhone.phone}) – הלכות שבת`;
  const text = `בס"ד. שלום וברכה לכל הלומדים. נקודה קצרה בהלכות מוקצה בשבת: מרן בשולחן ערוך (אורח חיים סימן ש"ח סעיף ג') מבאר שכלי שמלאכתו לאיסור מותר לטלטלו לצורך גופו או לצורך מקומו.\n\nלכן, אם נשאר חפץ שמלאכתו לאיסור על כיסא שצריכים לשבת עליו בשבת, מותר להזיזו למקום סמוך כדי לפנות את המקום לישיבה. שבת שלום ומבורך!`;

  if (store.minutes >= 2) store.minutes -= 2;
  setEditorContent(title, text);
  addToHistory(title, text, 'קו טלפון כשר');
  persistState();
  updateBalanceUI();

  showToast(`הקלטה מהקו הכשר תומללה ונשלחה ל-${store.kosherPhone.email}!`, 'success');
  if (typeof onOpenStudio === 'function') onOpenStudio();
}
