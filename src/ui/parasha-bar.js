/**
 * Live Torah Calendar, Real Current Parashat HaShavua & Shabbat Countdown Bar.
 * Fetches real Israeli Parasha & candle-lighting times via /api/parasha (NetFree-safe server proxy),
 * with automatic offline fallback.
 */

import { getHebrewDateInfo, getShabbatCountdown } from '../config/constants.js';
import { persistState, store } from '../state/store.js';

function formatCountdownFromIso(isoStr) {
  if (!isoStr) return null;
  const target = new Date(isoStr);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  if (now.getDay() === 6) {
    return { isShabbat: true, label: 'שבת שלום ומבורך!' };
  }
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) {
    return { isShabbat: true, label: 'שבת שלום! כניסת שבת' };
  }

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const timeStr = target.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });

  if (days === 0) {
    return {
      isShabbat: false,
      urgent: true,
      label: `הדלקת נרות ${timeStr} (עוד ${hours} שעות לשבת)`,
    };
  }
  return {
    isShabbat: false,
    urgent: days <= 1,
    label: `עוד ${days} ימים ו-${hours} שעות לשבת (הדלקת נרות ${timeStr})`,
  };
}

export function syncParashaInputs(parashaName) {
  const topInput = document.getElementById('parasha-quick-input');
  const studioBadge = document.getElementById('studio-current-parasha');
  const pdfInput = document.getElementById('pdf-parasha-input');

  if (topInput) topInput.value = parashaName;
  if (studioBadge) studioBadge.textContent = parashaName;
  if (pdfInput) pdfInput.value = parashaName;
}

export async function renderParashaBar() {
  const dateEl = document.getElementById('hebrew-date-label');
  const shabbatEl = document.getElementById('shabbat-countdown-label');

  const { hebrewDate, weekday } = getHebrewDateInfo();
  const fallbackShabbat = getShabbatCountdown();

  if (dateEl) {
    dateEl.textContent = weekday ? `${weekday}, ${hebrewDate}` : hebrewDate;
  }
  if (shabbatEl) {
    shabbatEl.textContent = fallbackShabbat.label;
    if (fallbackShabbat.urgent) shabbatEl.classList.add('text-amber-300', 'font-bold');
  }

  syncParashaInputs(store.parashaLabel || 'פרשת השבוע');

  // Fetch real current Israeli Parashat HaShavua & candle-lighting from server
  try {
    const res = await fetch('/api/parasha');
    if (!res.ok) return;
    const data = await res.json();

    if (data?.parasha && data.parasha !== 'פרשת השבוע') {
      store.currentRealParasha = data.parasha;
      // Always update to the real current Parasha on load
      store.parashaLabel = data.parasha;
      persistState();
      syncParashaInputs(data.parasha);
    }

    if (data?.candleLightingIso && shabbatEl) {
      const liveCountdown = formatCountdownFromIso(data.candleLightingIso);
      if (liveCountdown) {
        shabbatEl.textContent = liveCountdown.label;
        if (liveCountdown.urgent) shabbatEl.classList.add('text-amber-300', 'font-bold');
      }
    }
  } catch {
    // Keep offline fallback silently
  }
}

export function updateParashaLabel(val) {
  const clean = String(val || '').trim() || store.currentRealParasha || 'פרשת השבוע';
  store.parashaLabel = clean;
  persistState();
  syncParashaInputs(clean);
}
