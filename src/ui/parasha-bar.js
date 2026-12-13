/**
 * Lightweight Torah Calendar & Shabbat Countdown Bar.
 * 100% offline (NetFree-safe) with editable Parashat HaShavua label used automatically in PDFs & Emails.
 */

import { getHebrewDateInfo, getShabbatCountdown } from '../config/constants.js';
import { persistState, store } from '../state/store.js';

export function renderParashaBar() {
  const dateEl = document.getElementById('hebrew-date-label');
  const shabbatEl = document.getElementById('shabbat-countdown-label');
  const parashaInput = document.getElementById('parasha-quick-input');

  const { hebrewDate, weekday } = getHebrewDateInfo();
  const shabbat = getShabbatCountdown();

  if (dateEl) {
    dateEl.textContent = weekday ? `${weekday}, ${hebrewDate}` : hebrewDate;
  }
  if (shabbatEl) {
    shabbatEl.textContent = shabbat.label;
    if (shabbat.urgent) {
      shabbatEl.classList.add('text-amber-300', 'font-bold');
    }
  }
  if (parashaInput) {
    parashaInput.value = store.parashaLabel || 'פרשת השבוע';
  }
}

export function updateParashaLabel(val) {
  store.parashaLabel = String(val || '').trim() || 'פרשת השבוע';
  persistState();
}
