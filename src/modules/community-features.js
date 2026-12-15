/**
 * Community & Spiritual Enhancements Module:
 * 1. 3D Metallic Gold Rotating Dedication Bar (12s interval + flickering candle + live preview)
 * 2. Paid Timed Site Dedications (hours/days pricing, live countdown, cancel button, API sync)
 * 3. Sponsored Minutes/Pages Donations + Centered Claimable Modal Popup (backdrop click dismiss)
 * 4. Contextual AI-Loading Dedication Banner (matches chosen topic + lists active donors)
 * 5. Upcoming Jewish Holiday / Moed Gift & Discounted Bundle Offers
 * 6. Post-Generation AI Improvement Feedback
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import {
  ensureCanGenerate,
  getActiveOwnerId,
  renderAuthNavbarUI,
  renderPersonalAreaStats,
} from './auth-billing.js';

const DEDICATION_ICONS = {
  'לעילוי נשמת': '🕯️',
  'לזיווג הגון': '💍',
  'לרפואה שלמה': '💚',
  'להצלחה וברכה בכל': '✨',
  'להצלחה וברכה': '✨',
  'לזרע של קיימא': '🌿',
  'לפרנסה בשפע': '🌾',
  'לשמירה והגנה': '🛡️',
  'להודאה לה׳': '☀️',
  'לזכות כלל ישראל': '📖',
};

export const CURATED_DEDICATION_TOPICS = [
  'לעילוי נשמת',
  'לזיווג הגון',
  'לרפואה שלמה',
  'להצלחה וברכה בכל',
  'לזרע של קיימא',
  'לפרנסה בשפע',
  'לשמירה והגנה',
  'להודאה לה׳',
  'לזכות כלל ישראל',
];

const CONTEXT_PHRASES = {
  vort: 'הוורט לפרשת השבוע שנוצר ברגעים אלו הוא',
  sugya_summary: 'סיכום הסוגיה והשיעור שנוצר ברגעים אלו הוא',
  summary: 'הסיכום שנוצר ברגעים אלו הוא',
  chiddushim: 'חידוש התורה שנוצר ברגעים אלו הוא',
  chabura: 'החבורה הישיבתית שנוצרת ברגעים אלו היא',
  psak_halacha: 'הבירור ההלכתי שנוצר ברגעים אלו הוא',
  drasha: 'הדרשה שנוצרת ברגעים אלו היא',
  sefer: 'מאמר הספר התורני שנוצר ברגעים אלו הוא',
  alon: 'עלון השבת שנוצר ברגעים אלו הוא',
  'alon-pro': 'עלון השבת המלא שנוצר ברגעים אלו הוא',
  kashiyot: 'קובץ הקושיות והתירוצים שנוצר ברגעים אלו הוא',
  citations: 'מפתח המקורות שנוצר ברגעים אלו הוא',
  nikud: 'ניקוד הפסוקים שמתבצע ברגעים אלו הוא',
  abbreviations: 'עריכת ראשי התיבות שמתבצעת ברגעים אלו היא',
  audio: 'תמלול השיעור שמתבצע ברגעים אלו הוא',
  ocr: 'פענוח כתב היד שמתבצע ברגעים אלו הוא',
  custom_topic: 'המאמר התורני שנוצר ברגעים אלו הוא',
};

let activePools = [];
let activeServerDedications = [];
let dedicationSlides = [];
let currentSlideIdx = 0;
let rotationTimer = null;
let isBarHovered = false;
let countdownTimer = null;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getMiniCandleSvg() {
  return `
    <span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow"></span>
      <svg viewBox="0 0 24 26" class="w-5 h-6 relative z-10" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="khFlameGrad" cx="50%" cy="68%" r="60%">
            <stop offset="0%" stop-color="#FFFDF2"/>
            <stop offset="38%" stop-color="#FFE066"/>
            <stop offset="78%" stop-color="#F59E0B"/>
            <stop offset="100%" stop-color="#EA580C" stop-opacity="0.1"/>
          </radialGradient>
          <linearGradient id="khWaxGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#D4AF37"/>
            <stop offset="45%" stop-color="#FFF5D6"/>
            <stop offset="100%" stop-color="#B8860B"/>
          </linearGradient>
        </defs>
        <path class="kh-candle-flame" d="M12 1.8C12 1.8 16.4 6.6 16.4 9.8C16.4 12.2 14.4 14 12 14C9.6 14 7.6 12.2 7.6 9.8C7.6 6.6 12 1.8 12 1.8Z" fill="url(#khFlameGrad)"/>
        <path class="kh-candle-flame" d="M12 5.2C12 5.2 14.1 8 14.1 10C14.1 11.2 13.1 12.1 12 12.1C10.9 12.1 9.9 11.2 9.9 10C9.9 8 12 5.2 12 5.2Z" fill="#FFFDF5" opacity="0.9"/>
        <rect x="11.4" y="13.2" width="1.2" height="2.4" rx="0.6" fill="#451A03"/>
        <rect x="8.3" y="15.2" width="7.4" height="8.8" rx="1.6" fill="url(#khWaxGrad)"/>
        <ellipse cx="12" cy="24.2" rx="6.2" ry="1.3" fill="#C6922E" opacity="0.7"/>
      </svg>
    </span>`;
}

/**
 * Returns a tailored animated SVG icon matching the exact dedication topic
 * (Flickering candle ONLY for לעילוי נשמת; rings for זיווג הגון; healing heart for רפואה שלמה; etc.)
 */
export function getTopicAnimatedIconSvg(type = 'לעילוי נשמת') {
  if (type === 'לעילוי נשמת') return getMiniCandleSvg();

  if (type === 'לזיווג הגון') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow" style="background:radial-gradient(circle, rgba(251,191,36,0.65), transparent 72%)"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 kh-float" fill="none">
        <circle cx="9.2" cy="13.2" r="5" stroke="#F6D587" stroke-width="2.1"/>
        <circle cx="14.8" cy="13.2" r="5" stroke="#D4A034" stroke-width="2.1"/>
        <path d="M12 4.2L13.4 6.8L12 8.2L10.6 6.8L12 4.2Z" fill="#FFF7D6" class="animate-pulse"/>
      </svg>
    </span>`;
  }

  if (type === 'לרפואה שלמה') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow" style="background:radial-gradient(circle, rgba(52,211,153,0.6), transparent 72%)"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 animate-pulse" fill="none">
        <path d="M12 20.5C12 20.5 4.5 15.6 4.5 9.6C4.5 6.8 6.7 4.8 9.2 4.8C10.7 4.8 11.7 5.6 12 6.4C12.3 5.6 13.3 4.8 14.8 4.8C17.3 4.8 19.5 6.8 19.5 9.6C19.5 15.6 12 20.5 12 20.5Z" fill="#10B981" stroke="#A7F3D0" stroke-width="1.5"/>
        <path d="M12 8.8V14.2M9.3 11.5H14.7" stroke="#FFFDF5" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    </span>`;
  }

  if (type === 'לזרע של קיימא') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow" style="background:radial-gradient(circle, rgba(134,239,172,0.55), transparent 72%)"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 kh-float" fill="none">
        <path d="M12 21V10" stroke="#86EFAC" stroke-width="2" stroke-linecap="round"/>
        <path d="M12 13C12 9 15.5 6 19 6C19 9.8 16 13 12 13Z" fill="#34D399" stroke="#D1FAE5" stroke-width="1.2"/>
        <path d="M12 11C12 7.5 8.8 5 5.5 5C5.5 8.5 8.2 11 12 11Z" fill="#10B981" stroke="#D1FAE5" stroke-width="1.2"/>
      </svg>
    </span>`;
  }

  if (type === 'לפרנסה בשפע') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 kh-float" fill="none">
        <ellipse cx="12" cy="7.5" rx="6.5" ry="2.8" fill="#F6D587" stroke="#B8821C" stroke-width="1.4"/>
        <path d="M5.5 7.5V12C5.5 13.6 8.4 14.8 12 14.8C15.6 14.8 18.5 13.6 18.5 12V7.5" stroke="#F6D587" stroke-width="1.6"/>
        <path d="M5.5 12V16.5C5.5 18.1 8.4 19.3 12 19.3C15.6 19.3 18.5 18.1 18.5 16.5V12" stroke="#D4A034" stroke-width="1.6"/>
      </svg>
    </span>`;
  }

  if (type === 'לשמירה והגנה') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow" style="background:radial-gradient(circle, rgba(96,165,250,0.55), transparent 72%)"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 animate-pulse" fill="none">
        <path d="M12 3L19 6V11.8C19 16.2 16 19.8 12 21C8 19.8 5 16.2 5 11.8V6L12 3Z" fill="#1E3A8A" stroke="#F6D587" stroke-width="1.8"/>
        <path d="M9.5 12L11.2 13.8L14.8 10" stroke="#F6D587" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </span>`;
  }

  if (type === 'להודאה לה׳') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 animate-pulse" fill="none">
        <circle cx="12" cy="12" r="4.5" fill="#FDE68A" stroke="#F59E0B" stroke-width="1.5"/>
        <path d="M12 2.5V5M12 19V21.5M2.5 12H5M19 12H21.5M5.3 5.3L7.1 7.1M16.9 16.9L18.7 18.7M18.7 5.3L16.9 7.1M7.1 16.9L5.3 18.7" stroke="#F6D587" stroke-width="1.7" stroke-linecap="round"/>
      </svg>
    </span>`;
  }

  if (type === 'לזכות כלל ישראל') {
    return `<span class="kh-candle-wrap" aria-hidden="true">
      <span class="kh-candle-glow"></span>
      <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 kh-float" fill="none">
        <path d="M3.5 6.5C6.5 5.5 9.8 6 12 7.8C14.2 6 17.5 5.5 20.5 6.5V18.2C17.5 17.2 14.2 17.7 12 19.5C9.8 17.7 6.5 17.2 3.5 18.2V6.5Z" fill="#1C2541" stroke="#F6D587" stroke-width="1.7"/>
        <path d="M12 7.8V19.5" stroke="#F6D587" stroke-width="1.5"/>
      </svg>
    </span>`;
  }

  // Default: להצלחה וברכה בכל (sparkling golden star)
  return `<span class="kh-candle-wrap" aria-hidden="true">
    <span class="kh-candle-glow"></span>
    <svg viewBox="0 0 24 24" class="w-5 h-5 relative z-10 animate-pulse" fill="none">
      <path d="M12 2.5L14.5 9.2L21.5 11.5L14.5 13.8L12 20.5L9.5 13.8L2.5 11.5L9.5 9.2L12 2.5Z" fill="#F6D587" stroke="#FFF7D6" stroke-width="1.2"/>
    </svg>
  </span>`;
}

/* ==================== PRICING CALCULATOR FOR TIMED DEDICATIONS ==================== */

export function calculateDedicationPrice(unit, value) {
  const qty = Math.max(1, Math.round(Number(value) || 1));
  if (unit === 'days') {
    const hours = qty * 24;
    let price = qty * 45;
    if (qty >= 7) {
      price = Math.round(qty * 31.5); // ~₪220 for 7 days
    } else if (qty >= 3) {
      price = Math.round(qty * 40); // ₪120 for 3 days
    }
    const label = qty === 1 ? 'יום שלם (24 שעות)' : qty === 7 ? 'שבוע שלם (7 ימים)' : `${qty} ימים`;
    return { hours, price, label, qty };
  }
  // hours
  let price = qty * 5;
  if (qty >= 12) {
    price = Math.round(qty * 2.67); // 12h = ₪32
  } else if (qty >= 6) {
    price = Math.round(qty * 3.33); // 6h = ₪20
  } else if (qty >= 3) {
    price = Math.round(qty * 4); // 3h = ₪12
  }
  const label = qty === 1 ? 'שעה אחת' : `${qty} שעות`;
  return { hours: qty, price, label, qty };
}

export function isLocalDedicationActive() {
  const ded = store.dailyDedication;
  if (!ded || !ded.text?.trim() || ded.cancelled) return false;
  if (ded.expiresAt) {
    return new Date(ded.expiresAt).getTime() > Date.now();
  }
  return false; // Legacy free dedications without expiry are no longer active
}

/* ==================== 1. 3D METALLIC GOLD ROTATING DEDICATION BAR ==================== */

function buildActiveDedicationList() {
  const items = [];
  const seen = new Set();

  const addItem = (item) => {
    const key = `${item.type}|${item.text}`.trim();
    if (!item.text?.trim() || seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  // 1. User's own active paid dedication
  if (isLocalDedicationActive()) {
    addItem({
      type: store.dailyDedication.type || 'לעילוי נשמת',
      text: store.dailyDedication.text.trim(),
      donorName: store.dailyDedication.donorName || store.authUser?.name || '',
      expiresAt: store.dailyDedication.expiresAt,
      source: 'paid',
    });
  }

  // 2. Active timed dedications from server
  const now = Date.now();
  (activeServerDedications || []).forEach((d) => {
    if (!d.cancelled && new Date(d.expiresAt).getTime() > now) {
      addItem({
        type: d.type || 'לעילוי נשמת',
        text: d.text,
        donorName: d.donorName || '',
        expiresAt: d.expiresAt,
        source: 'paid',
      });
    }
  });

  // 3. Active sponsored minutes/pages donation pools
  (activePools || []).forEach((p) => {
    if (p.remainingAmount > 0 && p.dedicationText) {
      addItem({
        type: p.dedicationType || 'לעילוי נשמת',
        text: p.dedicationText,
        donorName: p.donorName || '',
        source: 'pool',
      });
    }
  });

  return items;
}

function buildRotationSlides() {
  const active = buildActiveDedicationList();
  const slides = active.map((d) => ({
    tag: d.type,
    main: `הלימוד והגינרוטים היום מוקדשים ${d.type} ${d.text}`,
    sub: d.donorName && d.donorName !== 'נדבן מאלמוני' ? `נתרם ע״י ${d.donorName}` : 'יהי רצון שיעמדו הדברים לזכות ולברכה',
    icon: DEDICATION_ICONS[d.type] || '🕯️',
  }));

  if (slides.length === 0) {
    slides.push(
      {
        tag: 'לזכות כלל ישראל',
        main: 'הלימוד והגינרוטים היום מוקדשים לזכות ולברכת כלל ישראל, להצלחת לומדי התורה ולרפואת כל חולי עמו ישראל',
        sub: 'קול הספר AI - זיכוי הרבים',
        icon: '🕯️',
      },
      {
        tag: 'הקדשת הלימוד',
        main: 'ניתן להקדיש את הגינרוטים והלימוד באתר לעילוי נשמת, לרפואה שלמה או לזיווג הגון - לפי שעות או ימים',
        sub: 'דרך האזור האישי שלך',
        icon: '✨',
      },
    );
  } else if (slides.length === 1) {
    slides.push({
      tag: 'זיכוי הרבים',
      main: 'רוצים להקדיש גם את הלימוד והחידושים באתר? ניתן להוסיף הקדשה יומית או שעתית באזור האישי',
      sub: 'ההקדשה מופיעה בראש האתר ובזמן יצירת חידושי התורה',
      icon: '✨',
    });
  }

  return slides;
}

function renderSlideAt(index, animate = true) {
  const textEl = document.getElementById('dedication-marquee-text');
  const tagEl = document.getElementById('dedication-marquee-tag');
  const dotsEl = document.getElementById('dedication-dots');
  if (!textEl || dedicationSlides.length === 0) return;

  const safeIdx = ((index % dedicationSlides.length) + dedicationSlides.length) % dedicationSlides.length;
  currentSlideIdx = safeIdx;
  const slide = dedicationSlides[safeIdx];

  const applyContent = () => {
    const candleSlot = document.getElementById('dedication-candle-slot');
    if (candleSlot) candleSlot.innerHTML = getTopicAnimatedIconSvg(slide.tag);
    if (tagEl) tagEl.textContent = slide.tag;
    textEl.innerHTML = `<span class="kh-gold-3d-text font-torah text-sm sm:text-[15px] font-bold tracking-wide">${escapeHtml(slide.main)}</span>`;
    textEl.classList.remove('kh-ded-slide-out');
    textEl.classList.add('kh-ded-slide-in');
  };

  if (animate) {
    textEl.classList.remove('kh-ded-slide-in');
    textEl.classList.add('kh-ded-slide-out');
    setTimeout(applyContent, 260);
  } else {
    applyContent();
  }

  if (dotsEl) {
    if (dedicationSlides.length <= 1) {
      dotsEl.innerHTML = '';
    } else {
      dotsEl.innerHTML = dedicationSlides
        .map(
          (_, i) =>
            `<button type="button" data-ded-dot="${i}" aria-label="הקדשה ${i + 1}" class="kh-ded-dot ${i === safeIdx ? 'active' : ''}"></button>`,
        )
        .join('');
    }
  }
}

export function renderDedicationMarquee() {
  const bar = document.getElementById('dedication-marquee-bar');
  if (!bar) return;

  const candleSlot = document.getElementById('dedication-candle-slot');
  if (candleSlot && !candleSlot.innerHTML.trim()) {
    candleSlot.innerHTML = getMiniCandleSvg();
  }

  dedicationSlides = buildRotationSlides();
  if (currentSlideIdx >= dedicationSlides.length) currentSlideIdx = 0;

  bar.classList.remove('hidden');
  renderSlideAt(currentSlideIdx, false);

  if (!bar.dataset.boundHover) {
    bar.dataset.boundHover = '1';
    bar.addEventListener('mouseenter', () => {
      isBarHovered = true;
    });
    bar.addEventListener('mouseleave', () => {
      isBarHovered = false;
    });
    bar.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-ded-dot]');
      if (dot) {
        renderSlideAt(Number(dot.getAttribute('data-ded-dot')) || 0, true);
      }
    });
  }

  if (rotationTimer) clearInterval(rotationTimer);
  rotationTimer = setInterval(() => {
    if (!isBarHovered && dedicationSlides.length > 1) {
      renderSlideAt(currentSlideIdx + 1, true);
    }
  }, 12000); // Smooth rotation every 12 seconds
}

/* ==================== 2. PAID TIMED DEDICATION (PERSONAL AREA) ==================== */

export function updateDedicationPricePreview() {
  const unit = document.getElementById('pa-ded-duration-unit')?.value || 'days';
  const qty = Number(document.getElementById('pa-ded-duration-qty')?.value) || 1;
  const type = document.getElementById('pa-dedication-type')?.value || 'לעילוי נשמת';
  const text = document.getElementById('pa-dedication-text')?.value?.trim() || 'ר׳ משה בן אברהם ז״ל';

  const calc = calculateDedicationPrice(unit, qty);

  const priceEl = document.getElementById('pa-ded-price-preview');
  if (priceEl) {
    priceEl.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-slate-600 font-semibold">משך הצגה: <strong class="text-midnight">${calc.label}</strong></span>
        <span class="text-lg font-extrabold text-emerald-700">₪${calc.price.toLocaleString('he-IL')}</span>
      </div>`;
  }

  const submitBtn = document.getElementById('pa-ded-submit-btn');
  if (submitBtn) {
    submitBtn.textContent = `שלם ₪${calc.price.toLocaleString('he-IL')} והפעל הקדשה ל-${calc.label}`;
  }

  const livePrev = document.getElementById('pa-ded-live-preview');
  if (livePrev) {
    livePrev.innerHTML = `
      <div class="kh-dedication-bar rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5">
        ${getTopicAnimatedIconSvg(type)}
        <span class="kh-gold-3d-text font-torah text-sm font-bold leading-snug">
          הלימוד והגינרוטים היום מוקדשים ${escapeHtml(type)} ${escapeHtml(text)}
        </span>
      </div>`;
  }
}

export function applyDedicationPreset(unit, qty) {
  const unitEl = document.getElementById('pa-ded-duration-unit');
  const qtyEl = document.getElementById('pa-ded-duration-qty');
  if (unitEl) unitEl.value = unit;
  if (qtyEl) qtyEl.value = String(qty);
  document.querySelectorAll('[data-ded-preset]').forEach((btn) => {
    const active = btn.getAttribute('data-ded-preset') === `${unit}|${qty}`;
    btn.classList.toggle('bg-midnight', active);
    btn.classList.toggle('text-gold-light', active);
    btn.classList.toggle('border-gold', active);
    btn.classList.toggle('bg-white', !active);
    btn.classList.toggle('text-midnight', !active);
  });
  updateDedicationPricePreview();
}

function formatRemainingTime(ms) {
  if (ms <= 0) return 'הסתיים';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days} ימים, ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function renderPersonalDedicationStatus() {
  const box = document.getElementById('pa-active-dedication-box');
  if (!box) return;

  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }

  if (!isLocalDedicationActive()) {
    box.classList.add('hidden');
    return;
  }

  const ded = store.dailyDedication;
  const expiresMs = new Date(ded.expiresAt).getTime();

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="rounded-2xl bg-midnight text-white border border-gold/60 p-4 space-y-2.5 shadow-elevated">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          ${getMiniCandleSvg()}
          <div>
            <div class="text-[11px] font-extrabold text-gold-light">הקדשה פעילה כעת באתר</div>
            <div class="font-torah text-base font-bold text-white">${escapeHtml(ded.type)} ${escapeHtml(ded.text)}</div>
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-extrabold">פעיל באוויר</span>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
        <div class="text-xs text-slate-300">
          זמן שנותר עד להסרה:
          <strong id="pa-ded-countdown" class="font-mono text-gold-light text-sm mr-1" dir="ltr">${formatRemainingTime(expiresMs - Date.now())}</strong>
        </div>
        <button id="btn-cancel-active-dedication" type="button" class="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 text-red-200 border border-red-400/40 text-[11px] font-extrabold transition">
          בטל הקדשה והסר מהאתר
        </button>
      </div>
    </div>`;

  document.getElementById('btn-cancel-active-dedication')?.addEventListener('click', cancelActiveDedication);

  countdownTimer = setInterval(() => {
    const rem = expiresMs - Date.now();
    const el = document.getElementById('pa-ded-countdown');
    if (rem <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      store.dailyDedication = null;
      persistState();
      renderPersonalDedicationStatus();
      renderDedicationMarquee();
      return;
    }
    if (el) el.textContent = formatRemainingTime(rem);
  }, 1000);
}

export async function cancelActiveDedication() {
  const ded = store.dailyDedication;
  if (!ded) return;
  if (!window.confirm('האם לבטל את ההקדשה הפעילה ולהסיר אותה מראש האתר?')) return;

  try {
    if (ded.id) {
      await fetch('/api/donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel_dedication',
          dedicationId: ded.id,
          ownerId: getActiveOwnerId(),
        }),
      });
    }
  } catch {
    // proceed with local cancellation
  }

  activeServerDedications = activeServerDedications.filter((d) => d.id !== ded.id);
  store.dailyDedication = null;
  persistState();
  renderPersonalDedicationStatus();
  renderDedicationMarquee();
  showToast('ההקדשה בוטלה והוסרה מראש האתר.', 'info');
}

export async function saveDailyDedication(ev) {
  ev?.preventDefault();
  const type = document.getElementById('pa-dedication-type')?.value || 'לעילוי נשמת';
  const text = document.getElementById('pa-dedication-text')?.value?.trim() || '';
  const unit = document.getElementById('pa-ded-duration-unit')?.value || 'days';
  const qty = Number(document.getElementById('pa-ded-duration-qty')?.value) || 1;
  const guestName = document.getElementById('pa-ded-donor-name')?.value?.trim() || '';

  if (!text) {
    showToast('אנא הזן את פרטי ההקדשה (למשל שם הנפטר או הזכות).', 'error');
    return;
  }

  const calc = calculateDedicationPrice(unit, qty);

  // Guests AND logged-in users can dedicate! (No login wall required for dedications)
  const ownerId = getActiveOwnerId();
  const donorName = guestName || store.authUser?.name || 'נדבן';

  let created = null;
  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'dedicate',
        ownerId,
        donorName,
        dedicationType: type,
        dedicationText: text,
        durationHours: calc.hours,
        durationLabel: calc.label,
        priceIls: calc.price,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      created = data.dedication;
      if (Array.isArray(data.dedications)) {
        activeServerDedications = data.dedications;
      }
    }
  } catch {
    // offline fallback below
  }

  const now = Date.now();
  const dedRecord = created || {
    id: `ded_${now.toString(36)}`,
    ownerId,
    donorName,
    type,
    text,
    durationHours: calc.hours,
    durationLabel: calc.label,
    priceIls: calc.price,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + calc.hours * 3600 * 1000).toISOString(),
    cancelled: false,
  };

  store.dailyDedication = dedRecord;
  store.totalPaidIls = (Number(store.totalPaidIls) || 0) + calc.price;
  store.purchaseHistory = [
    {
      id: `DED-${now.toString(36).toUpperCase().slice(-5)}`,
      name: `הקדשת אתר (${type} ${text}) - ${calc.label}`,
      minutes: 0,
      pages: 0,
      alonIssues: 0,
      price: calc.price,
      purchasedAt: new Date(now).toISOString(),
    },
    ...(store.purchaseHistory || []),
  ].slice(0, 50);

  persistState();
  renderAuthNavbarUI();
  renderPersonalAreaStats();
  renderPersonalDedicationStatus();
  renderDedicationMarquee();

  showToast(
    `תזכו למצוות! ההקדשה (${type} ${text}) שולמה (₪${calc.price}) ועלתה ל-${calc.label} בראש האתר ובמסכי היצירה!`,
    'success',
  );
}

/* ==================== 3. SPONSORED DONATIONS & CENTERED MODAL POPUP ==================== */

export function updateDonationCostPreview() {
  const source = document.getElementById('donate-source-select')?.value || 'pay_new';
  const type = document.getElementById('donate-resource-type')?.value || 'minutes';
  const amount = Math.max(5, Number(document.getElementById('donate-amount-input')?.value) || 500);
  const unitCost = type === 'pages' ? 0.15 : 0.07;
  const cost = Math.max(5, Math.round(amount * unitCost));
  const out = document.getElementById('donate-cost-preview');
  const unitTxt = type === 'pages' ? 'דפי כתב יד' : 'דקות תמלול';

  if (out) {
    if (source === 'from_balance') {
      const avail = type === 'pages' ? Number(store.pages) || 0 : Number(store.minutes) || 0;
      out.innerHTML =
        avail >= amount
          ? `<span class="text-emerald-700">תרומה מתוך היתרה הקיימת שלך - ₪0 לתשלום!</span> (יתרה זמינה: ${avail.toLocaleString('he-IL')} ${unitTxt})`
          : `<span class="text-red-600">אין מספיק יתרה לתרומה זו</span> (יש לך ${avail.toLocaleString('he-IL')} ${unitTxt}, ביקשת ${amount.toLocaleString('he-IL')})`;
    } else {
      out.textContent = `עלות משוערת לתרומה: ₪${cost.toLocaleString('he-IL')} (${amount.toLocaleString('he-IL')} ${unitTxt})`;
    }
  }
}

export async function submitSponsoredDonation(ev) {
  ev?.preventDefault();
  const source = document.getElementById('donate-source-select')?.value || 'pay_new';
  const donorName = document.getElementById('donate-donor-name')?.value?.trim() || store.authUser?.name || 'נדבן';
  const dedicationType = document.getElementById('donate-ded-type')?.value || 'לעילוי נשמת';
  const dedicationText = document.getElementById('donate-ded-text')?.value?.trim() || 'כלל ישראל';
  const resourceType = document.getElementById('donate-resource-type')?.value || 'minutes';
  const topicSel = document.getElementById('donate-topic-select');
  const topic = topicSel?.options?.[topicSel.selectedIndex]?.text || 'תמלול שיעורי תורה';
  const targetTab = topicSel?.value || (resourceType === 'pages' ? 'ocr' : 'audio');
  const totalAmount = Math.max(5, Number(document.getElementById('donate-amount-input')?.value) || 500);
  const maxPerUser = Math.max(5, Math.min(totalAmount, Number(document.getElementById('donate-max-per-user')?.value) || 20));

  if (source === 'from_balance') {
    const avail = resourceType === 'pages' ? Number(store.pages) || 0 : Number(store.minutes) || 0;
    if (avail < totalAmount) {
      showToast('אין מספיק יתרה בחשבון שלך כדי לתרום כמות זו. הקטן את הכמות או בחר תשלום חדש.', 'error');
      return;
    }
  }

  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'donate',
        donorName,
        dedicationType,
        dedicationText,
        resourceType,
        topic,
        targetTab,
        totalAmount,
        maxPerUser,
        fromBalance: source === 'from_balance',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה ביצירת התרומה');

    if (source === 'from_balance') {
      if (resourceType === 'pages') {
        store.pages = Math.max(0, (Number(store.pages) || 0) - totalAmount);
      } else {
        store.minutes = Math.max(0, (Number(store.minutes) || 0) - totalAmount);
      }
      updateBalanceUI();
    } else {
      store.totalPaidIls = (Number(store.totalPaidIls) || 0) + (Number(data.pool?.costIls) || 0);
      store.purchaseHistory = [
        {
          id: `DON-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          name: `תרומת ${totalAmount} ${resourceType === 'pages' ? 'דפים' : 'דקות'} (${dedicationType} ${dedicationText})`,
          minutes: 0,
          pages: 0,
          alonIssues: 0,
          price: Number(data.pool?.costIls) || 0,
          purchasedAt: new Date().toISOString(),
        },
        ...(store.purchaseHistory || []),
      ].slice(0, 50);
    }

    persistState();
    renderAuthNavbarUI();
    renderPersonalAreaStats();
    updateDonationCostPreview();

    await loadAndRenderFloatingDonation();
    showToast(
      source === 'from_balance'
        ? `תזכו למצוות! תרמתם ${totalAmount} ${resourceType === 'pages' ? 'דפים' : 'דקות'} מתוך היתרה שלכם (${dedicationType} ${dedicationText})!`
        : `תזכו למצוות! תרמתם ${totalAmount} ${resourceType === 'pages' ? 'דפים' : 'דקות'} (${dedicationType} ${dedicationText}). ההודעה עלתה לאוויר!`,
      'success',
    );
  } catch (err) {
    showToast(err.message || 'שגיאה בשמירת התרומה', 'error');
  }
}

export function dismissFloatingDonation() {
  const modal = document.getElementById('floating-donation-banner');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

export async function loadAndRenderFloatingDonation() {
  try {
    const res = await fetch('/api/donations');
    const data = await res.json().catch(() => ({}));
    activePools = Array.isArray(data.pools) ? data.pools : [];
    activeServerDedications = Array.isArray(data.dedications) ? data.dedications : [];
  } catch {
    activePools = [];
    activeServerDedications = [];
  }

  // Refresh top dedication bar with newly fetched donors/dedications (do NOT annoy users with recurring popup on every render!)
  renderDedicationMarquee();
  dismissFloatingDonation();
}

export async function claimFloatingDonation(onNavigate) {
  const claimBtn = document.getElementById('btn-claim-floating-donation');
  const poolId = claimBtn?.getAttribute('data-claim-pool-id');
  if (!poolId) return;

  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim', poolId, userId: getActiveOwnerId() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'לא ניתן לממש תרומה זו');

    if (data.resourceType === 'pages') {
      store.pages = (Number(store.pages) || 0) + Number(data.granted || 0);
    } else {
      store.minutes = (Number(store.minutes) || 0) + Number(data.granted || 0);
    }
    persistState();
    updateBalanceUI();

    dismissFloatingDonation();
    showToast(
      `תפסת ${data.granted} ${data.resourceType === 'pages' ? 'דפי כתב יד' : 'דקות תמלול'} בחינם! מועבר ישירות למקום המימוש.`,
      'success',
    );
    if (typeof onNavigate === 'function') {
      onNavigate(data.targetTab || 'audio');
    }
  } catch (err) {
    showToast(err.message || 'שגיאה במימוש התרומה', 'error');
  }
}

/* ==================== 4. CONTEXTUAL AI-LOADING DEDICATION BANNER ==================== */

export function getContextualLoadingDedicationHTML(contextKey = 'chiddushim') {
  const phrase = CONTEXT_PHRASES[contextKey] || CONTEXT_PHRASES.custom_topic;
  const active = buildActiveDedicationList();

  const listItems =
    active.length > 0
      ? active.slice(0, 5)
      : [
          {
            type: 'לזכות ולברכת',
            text: 'כלל ישראל, להצלחת לומדי התורה ולרפואת כל חולי עמו ישראל',
            donorName: '',
          },
        ];

  const chipsHtml = listItems
    .map((d) => {
      const icon = DEDICATION_ICONS[d.type] || '🕯️';
      const donorSuffix =
        d.donorName && d.donorName !== 'נדבן מאלמוני'
          ? ` <span class="text-slate-400 font-normal">(ע״י ${escapeHtml(d.donorName)})</span>`
          : '';
      return `<li class="flex items-center justify-center gap-1.5 text-xs text-slate-100">
        <span>${icon}</span>
        <span class="font-bold text-gold-light">${escapeHtml(d.type)}</span>
        <span class="font-torah text-sm text-white">${escapeHtml(d.text)}</span>${donorSuffix}
      </li>`;
    })
    .join('');

  const firstType = listItems[0]?.type || 'לעילוי נשמת';

  return `
    <div class="kh-gen-dedication-box rounded-2xl px-4 py-3 text-center space-y-2 max-w-lg mx-auto w-full">
      <div class="flex items-center justify-center gap-2">
        ${getTopicAnimatedIconSvg(firstType)}
        <span class="kh-gold-3d-text font-torah text-sm sm:text-base font-bold">${escapeHtml(phrase)}:</span>
      </div>
      <ul class="space-y-1">${chipsHtml}</ul>
    </div>`;
}

export function renderLoadingDedicationSlot(slotId, contextKey) {
  const slot = document.getElementById(slotId);
  if (!slot) return;
  slot.innerHTML = getContextualLoadingDedicationHTML(contextKey);
  slot.classList.remove('hidden');
}

/* ==================== 5. HOLIDAY / MOED GIFT & DISCOUNT BANNER ==================== */

function getUpcomingHolidayOffer() {
  const month = new Date().getMonth() + 1;
  if (month === 12 || month === 1) {
    return {
      id: 'chanukah_2026',
      title: 'מבצע חנוכה ומועדי החורף',
      subtitle: 'קבלו 15 דקות תמלול מתנה לכבוד ימי האורה + 30% הנחה על חבילת חורף לכוללים!',
      giftMinutes: 15,
      bundleName: 'חבילת מועד מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת חנוכה מוזלת - ₪39 בלבד',
    };
  }
  if (month === 2 || month === 3) {
    return {
      id: 'purim_pesach',
      title: 'הטבת פורים והכנות לפסח',
      subtitle: '15 דקות מתנה להכנת דרשות והגדות + חבילה מוזלת לחגים!',
      giftMinutes: 15,
      bundleName: 'חבילת חג מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת פסח מוזלת - ₪39 בלבד',
    };
  }
  if (month === 4 || month === 5) {
    return {
      id: 'shavuot',
      title: 'הטבת מתן תורה - חג השבועות',
      subtitle: '15 דקות מתנה להכנת שיעורי תיקון ליל שבועות + חבילת חג מוזלת!',
      giftMinutes: 15,
      bundleName: 'חבילת שבועות מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת שבועות - ₪39 בלבד',
    };
  }
  return {
    id: 'chagim_special',
    title: 'הטבת מועד מיוחדת ללומדי תורה',
    subtitle: 'קבלו 15 דקות תמלול מתנה + חבילת מועד מוזלת לשיעורים וחידושי תורה!',
    giftMinutes: 15,
    bundleName: 'חבילת מועד מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
    bundleLabel: 'חבילת מועד מוזלת - ₪39 בלבד',
  };
}

let holidayTimer = null;

function getOfferEndTimeMs() {
  // Ends at the upcoming end-of-week / 3-day rolling promo window (consistent per calendar week)
  const now = new Date();
  const end = new Date(now);
  const daysToEnd = (5 - now.getDay() + 7) % 7 || 4;
  end.setDate(now.getDate() + daysToEnd);
  end.setHours(23, 59, 59, 0);
  return end.getTime();
}

export function renderHolidayOfferBanner() {
  const offer = getUpcomingHolidayOffer();
  const titleEl = document.getElementById('holiday-offer-title');
  const subEl = document.getElementById('holiday-offer-sub');
  const giftBtn = document.getElementById('btn-claim-holiday-gift');
  const bundleBtn = document.getElementById('btn-holiday-bundle');

  if (titleEl) titleEl.textContent = offer.title;
  if (subEl) subEl.textContent = offer.subtitle;
  if (bundleBtn) {
    bundleBtn.textContent = offer.bundleLabel;
    bundleBtn.setAttribute('data-checkout', offer.bundleName);
  }
  if (giftBtn) {
    const claimed = store.claimedHolidayGift === offer.id;
    giftBtn.disabled = claimed;
    giftBtn.textContent = claimed ? '✓ דקות המתנה כבר נאספו' : `🎁 קבל ${offer.giftMinutes} דקות מתנה`;
  }

  // Live ticking countdown clock on promo offers
  const endMs = getOfferEndTimeMs();
  const updateOfferClock = () => {
    const rem = Math.max(0, endMs - Date.now());
    const text = formatRemainingTime(rem);
    document.querySelectorAll('[data-offer-countdown]').forEach((el) => {
      el.textContent = text;
    });
  };
  updateOfferClock();
  if (holidayTimer) clearInterval(holidayTimer);
  holidayTimer = setInterval(updateOfferClock, 1000);
}

export function claimHolidayGift() {
  const offer = getUpcomingHolidayOffer();
  if (store.claimedHolidayGift === offer.id) {
    showToast('כבר קיבלת את דקות המתנה למועד זה!', 'info');
    return;
  }
  store.minutes = (Number(store.minutes) || 0) + offer.giftMinutes;
  store.claimedHolidayGift = offer.id;
  persistState();
  updateBalanceUI();
  renderHolidayOfferBanner();
  showToast(`קיבלת ${offer.giftMinutes} דקות תמלול מתנה לכבוד ${offer.title}!`, 'success');
}

/* ==================== 7. GUEST DEDICATION MODAL & ADMIN BROADCAST POPUPS ==================== */

export function openGuestDedicationModal() {
  const modal = document.getElementById('guest-dedication-modal');
  if (!modal) return;
  updateGuestDedicationPreview();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeGuestDedicationModal() {
  const modal = document.getElementById('guest-dedication-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function updateGuestDedicationPreview() {
  const type = document.getElementById('gd-type')?.value || 'לעילוי נשמת';
  const text = document.getElementById('gd-text')?.value?.trim() || 'ר׳ משה בן אברהם ז״ל';
  const unit = document.getElementById('gd-unit')?.value || 'days';
  const qty = Number(document.getElementById('gd-qty')?.value) || 1;
  const calc = calculateDedicationPrice(unit, qty);

  const prevEl = document.getElementById('gd-live-preview');
  if (prevEl) {
    prevEl.innerHTML = `
      <div class="kh-dedication-bar rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5">
        ${getTopicAnimatedIconSvg(type)}
        <span class="kh-gold-3d-text font-torah text-sm font-bold leading-snug">
          הלימוד והגינרוטים היום מוקדשים ${escapeHtml(type)} ${escapeHtml(text)}
        </span>
      </div>`;
  }
  const btn = document.getElementById('gd-submit-btn');
  if (btn) btn.textContent = `שלם ₪${calc.price} והפעל הקדשה ל-${calc.label}`;
}

export async function submitGuestDedication(ev) {
  ev?.preventDefault();
  const type = document.getElementById('gd-type')?.value || 'לעילוי נשמת';
  const text = document.getElementById('gd-text')?.value?.trim() || '';
  const donorName = document.getElementById('gd-donor')?.value?.trim() || 'נדבן';
  const unit = document.getElementById('gd-unit')?.value || 'days';
  const qty = Number(document.getElementById('gd-qty')?.value) || 1;
  if (!text) return showToast('אנא הזן את פרטי ההקדשה', 'error');

  const calc = calculateDedicationPrice(unit, qty);
  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'dedicate',
        ownerId: getActiveOwnerId(),
        donorName,
        dedicationType: type,
        dedicationText: text,
        durationHours: calc.hours,
        durationLabel: calc.label,
        priceIls: calc.price,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && Array.isArray(data.dedications)) {
      activeServerDedications = data.dedications;
    }
  } catch {
    // offline safe
  }

  closeGuestDedicationModal();
  renderDedicationMarquee();
  showToast(`תזכו למצוות! ההקדשה (${type} ${text}) עלתה לאוויר ל-${calc.label}!`, 'success');
}

let activeBroadcastId = null;

export function dismissAdminBroadcast() {
  const modal = document.getElementById('admin-broadcast-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
  if (activeBroadcastId) {
    try {
      const seen = JSON.parse(sessionStorage.getItem('kh_seen_broadcasts') || '[]');
      if (!seen.includes(activeBroadcastId)) {
        seen.push(activeBroadcastId);
        sessionStorage.setItem('kh_seen_broadcasts', JSON.stringify(seen));
      }
    } catch {
      // ignore
    }
  }
}

let broadcastPollTimer = null;

export async function loadAndRenderAdminBroadcast() {
  try {
    const key = store.authUser?.accountKey || store.authUser?.email || store.authUser?.phone || store.clientId;
    const res = await fetch(`/api/accounts?action=broadcasts&accountKey=${encodeURIComponent(key)}`);
    const data = await res.json().catch(() => ({}));
    const list = Array.isArray(data.broadcasts) ? data.broadcasts : [];
    const seen = JSON.parse(sessionStorage.getItem('kh_seen_broadcasts') || '[]');
    const next = list.find((b) => !seen.includes(b.id) && !b.claimedByMe);

    const modal = document.getElementById('admin-broadcast-modal');
    if (!modal) return;
    if (!next) {
      // If active broadcast was recalled/deleted by admin, hide it immediately!
      if (activeBroadcastId && !list.some((b) => b.id === activeBroadcastId)) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        activeBroadcastId = null;
      }
      return;
    }

    if (activeBroadcastId === next.id && !modal.classList.contains('hidden')) return;
    activeBroadcastId = next.id;

    const titleEl = document.getElementById('bc-modal-title');
    const bodyEl = document.getElementById('bc-modal-body');
    const badgeEl = document.getElementById('bc-modal-badge');
    const cardEl = document.getElementById('bc-modal-card');
    const imgEl = document.getElementById('bc-modal-image');
    const giftBtn = document.getElementById('btn-bc-claim-gift');

    const themeClasses = {
      'royal-gold': 'bg-gradient-to-b from-midnight via-midnight-700 to-midnight text-white border-gold',
      emerald: 'bg-gradient-to-b from-emerald-950 via-emerald-900 to-emerald-950 text-white border-emerald-400',
      burgundy: 'bg-gradient-to-b from-rose-950 via-red-950 to-rose-950 text-white border-amber-400',
      indigo: 'bg-gradient-to-b from-indigo-950 via-slate-900 to-indigo-950 text-white border-indigo-400',
      'light-cream': 'bg-gradient-to-b from-[#fffdf7] via-[#fdf6e4] to-white text-midnight border-gold',
    };
    if (cardEl) {
      cardEl.className = `relative w-full max-w-md rounded-3xl border-2 shadow-2xl p-6 space-y-4 text-center kh-fade-up ${themeClasses[next.bgTheme] || themeClasses['royal-gold']}`;
    }
    if (badgeEl) badgeEl.textContent = next.badgeTitle || '📢 הודעה מיוחדת מהנהלת קול הספר AI';
    if (titleEl) titleEl.textContent = next.title || 'הודעה מיוחדת מהנהלת קול הספר AI';
    if (bodyEl) bodyEl.textContent = next.message || '';
    if (imgEl) {
      if (next.imageUrl) {
        imgEl.src = next.imageUrl;
        imgEl.classList.remove('hidden');
      } else {
        imgEl.src = '';
        imgEl.classList.add('hidden');
      }
    }

    const rewardType = next.rewardType || (next.giftMinutes > 0 ? 'minutes' : 'none');
    const rewardAmount = Number(next.rewardAmount ?? next.giftMinutes ?? 0);
    if (giftBtn) {
      if (rewardType !== 'none' && rewardAmount > 0) {
        giftBtn.classList.remove('hidden');
        giftBtn.textContent = next.ctaLabel || `🎁 קבל מתנה עכשיו!`;
        giftBtn.setAttribute('data-bc-id', next.id);
      } else {
        giftBtn.classList.add('hidden');
      }
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  } catch {
    // ignore
  }
}

export function startAdminBroadcastPolling() {
  loadAndRenderAdminBroadcast();
  if (broadcastPollTimer) clearInterval(broadcastPollTimer);
  broadcastPollTimer = setInterval(loadAndRenderAdminBroadcast, 12000);
}

export async function claimAdminBroadcastGift() {
  const btn = document.getElementById('btn-bc-claim-gift');
  const id = btn?.getAttribute('data-bc-id');
  if (!id) return;
  try {
    const key = store.authUser?.accountKey || store.authUser?.email || store.authUser?.phone || store.clientId;
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim_broadcast', broadcastId: id, accountKey: key }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'לא ניתן לאסוף את המתנה');
    const rType = data.rewardType || 'minutes';
    const rAmt = Number(data.rewardAmount ?? data.grantedMinutes ?? 0);
    if (rType === 'pages') store.pages = (Number(store.pages) || 0) + rAmt;
    else if (rType === 'alon') store.alonCredits = (Number(store.alonCredits) || 0) + rAmt;
    else store.minutes = (Number(store.minutes) || 0) + rAmt;

    persistState();
    updateBalanceUI();
    dismissAdminBroadcast();
    const labelMap = { minutes: 'דקות תמלול', pages: 'דפי כתב יד', alon: 'גיליונות עלון שבת' };
    showToast(`🎉 קיבלת ${rAmt} ${labelMap[rType] || 'דקות'} מתנה לחשבונך!`, 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בקבלת המתנה', 'error');
  }
}

/* ==================== 6. POST-GENERATION AI FEEDBACK & LEARNING ==================== */

export function showPostGenerationAssistBar() {
  document.getElementById('post-gen-assist-bar')?.classList.remove('hidden');
}

export async function submitAiImprovementFeedback(ev) {
  ev?.preventDefault();
  const inp = document.getElementById('ai-feedback-input');
  const note = inp?.value?.trim();
  if (!note) {
    showToast('כתוב בקצרה מה לא היה מדויק כדי שה-AI ילמד לפעמים הבאות', 'info');
    return;
  }

  store.aiLearningRules = [note, ...(store.aiLearningRules || [])].slice(0, 12);
  persistState();

  try {
    await fetch('/api/ai-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note,
        taskType: 'editor',
        userName: store.authUser?.name || 'משתמש',
      }),
    });
  } catch {
    // Saved locally in aiLearningRules
  }

  if (inp) inp.value = '';
  showToast('תודה! ההערה נשלחה למערכת והתווספה להנחיות המודל כדי שלא יחזור על הטעות.', 'success');
}
