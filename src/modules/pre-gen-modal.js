/**
 * Smart Pre-Generation Modal:
 * - Enforces Auth + Mock Billing before ANY AI generation
 * - Auto-detects Masechet / Torah topic from title & editor text and asks user to confirm/edit
 * - Style selector (Yeshivish, Litai, Sefardi, Chasidi, Halachic, Gemara style, etc. or Direct / No Style)
 * - Live searchable & filterable selector across 2,000+ authentic Rabbis (RABBIS_DB)
 * - Length selector (Short / Medium / Long) with live estimated cost calculation
 */

import { getRabbisCount, searchRabbis, TORAH_GENERATION_STYLES } from '../data/rabbis-db.js';
import { store } from '../state/store.js';
import { ensureCanGenerate } from './auth-billing.js';

const MASECHTOT = [
  'ברכות', 'שבת', 'עירובין', 'פסחים', 'שקלים', 'יומא', 'סוכה', 'ביצה', 'ראש השנה', 'תענית',
  'מגילה', 'מועד קטן', 'חגיגה', 'יבמות', 'כתובות', 'נדרים', 'נזיר', 'סוטה', 'גיטין', 'קידושין',
  'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'מכות', 'שבועות', 'עבודה זרה', 'הוריות',
  'זבחים', 'מנחות', 'חולין', 'בכורות', 'ערכין', 'תמורה', 'כריתות', 'מעילה', 'נדה',
  'הלכות שבת', 'הלכות כשרות', 'הלכות תפילה', 'הלכות ברכות', 'הלכות פסח', 'פרשת השבוע',
];

export const LENGTH_OPTIONS = {
  short: { id: 'short', label: 'קצר (~250 מילים)', words: 250, costIls: 0.15, prompt: 'כתוב באופן תמציתי וממוקד באורך של כ-200 עד 300 מילים.' },
  medium: { id: 'medium', label: 'בינוני (~600 מילים)', words: 600, costIls: 0.35, prompt: 'כתוב באופן מסודר ומאוזן באורך של כ-550 עד 700 מילים.' },
  long: { id: 'long', label: 'ארוך ומעמיק (~1,200 מילים)', words: 1200, costIls: 0.65, prompt: 'כתוב מאמר מעמיק ומקיף באורך של כ-1,000 עד 1,350 מילים עם הרחבת המקורות והסברות.' },
};

let activeState = {
  onConfirm: null,
  selectedStyle: 'none',
  selectedRabbi: null,
  selectedLength: 'medium',
  baseMultiplier: 1,
  simpleMode: false,
};

export function detectMasechetOrTopic(title, text) {
  const combined = `${title || ''} ${String(text || '').slice(0, 600)}`;
  for (const m of MASECHTOT) {
    if (combined.includes(m)) return m;
  }
  const cleanTitle = String(title || '').trim();
  if (cleanTitle && cleanTitle !== 'מסמך תורני חדש') return cleanTitle;
  return store.parashaLabel || 'נושא תורני כללי';
}

function updateEstimatedCostDisplay() {
  const costEl = document.getElementById('pregen-cost-estimate');
  if (!costEl) return;
  const lenCfg = LENGTH_OPTIONS[activeState.selectedLength] || LENGTH_OPTIONS.medium;
  const qualityMult = store.qualityMode === 'high' ? 1.8 : 1.0;
  const ils = (lenCfg.costIls * qualityMult * (activeState.baseMultiplier || 1)).toFixed(2);
  costEl.textContent = `עלות משוערת לגינרוט זה: ~₪${ils} (${store.qualityMode === 'high' ? 'מנוע Pro' : 'מנוע מהיר'} • ${lenCfg.label})`;
}

export function renderPreGenRabbisList() {
  const listEl = document.getElementById('pregen-rabbis-list');
  const countBadge = document.getElementById('pregen-rabbis-count');
  const searchVal = document.getElementById('pregen-rabbi-search')?.value || '';
  if (!listEl) return;

  if (countBadge) {
    countBadge.textContent = `מאגר של ${getRabbisCount().toLocaleString('he-IL')} רבנים וגדולי תורה`;
  }

  const matches = searchRabbis({
    query: searchVal,
    style: activeState.selectedStyle === 'none' ? 'all' : activeState.selectedStyle,
    limit: 40,
  });

  if (matches.length === 0) {
    listEl.innerHTML = '<div class="text-[11px] text-slate-400 p-3 text-center">לא נמצאו רבנים התואמים לסינון. נסה חיפוש אחר או שנה סגנון.</div>';
    return;
  }

  listEl.innerHTML = matches
    .map((r) => {
      const selected = activeState.selectedRabbi?.id === r.id;
      return `<button type="button" data-pick-rabbi="${r.id}" class="w-full text-right px-3 py-2 rounded-xl border text-xs transition flex items-center justify-between gap-2 ${
        selected
          ? 'bg-midnight text-gold-light border-gold font-extrabold'
          : 'bg-white hover:bg-gold-soft border-slate-200 text-midnight'
      }">
        <span class="truncate"><strong>${r.name}</strong>${r.desc ? ` <span class="opacity-75 font-normal">• ${r.desc}</span>` : ''}</span>
        <span class="text-[10px] shrink-0 px-1.5 py-0.5 rounded ${selected ? 'bg-white/15 text-gold-light' : 'bg-slate-100 text-slate-500'}">${r.styleLabel}</span>
      </button>`;
    })
    .join('');
}

function renderSelectedRabbiChip() {
  const chip = document.getElementById('pregen-selected-rabbi-chip');
  if (!chip) return;
  if (!activeState.selectedRabbi) {
    chip.classList.add('hidden');
    return;
  }
  chip.classList.remove('hidden');
  chip.innerHTML = `<span>רב נבחר להשראה סגנונית: <strong>${activeState.selectedRabbi.name}</strong></span>
    <button type="button" id="btn-clear-selected-rabbi" class="text-red-600 font-bold hover:underline mr-2">הסר</button>`;
  document.getElementById('btn-clear-selected-rabbi')?.addEventListener('click', () => {
    activeState.selectedRabbi = null;
    renderSelectedRabbiChip();
    renderPreGenRabbisList();
  });
}

const MODE_SUGGESTIONS = {
  vort: {
    title: 'הצעות לפרשת השבוע (לחץ לבחירה או כתוב חופשי):',
    chips: (parasha) => [
      `${parasha} - וורט קצר לשולחן שבת`,
      `${parasha} - קושיה ותירוץ מרכזי בפרשה`,
      `${parasha} - מסר מוסרי לחיים מהפרשה`,
      `${parasha} - קשר להלכה למעשה`,
    ],
  },
  sugya_summary: {
    title: 'סוגיות נפוצות בש״ס (לחץ לבחירה או כתוב סוגיה משלך):',
    chips: () => [
      'בבא מציעא - ייאוש שלא מדעת',
      'כתובות - מיגו להוציא ולטעון',
      'בבא קמא - קים ליה בדרבה מיניה',
      'ביצה - יש ברירה ואין ברירה',
      'חולין - רוב וקרוב',
      'שבת - מוקצה וטלטול לצורך גופו',
      'בבא מציעא - תוקפו כהן',
      'ספק דאורייתא לחומרא',
    ],
  },
  chabura: {
    title: 'נושאים נפוצים לחבורה ישיבתית:',
    chips: () => [
      'ייאוש שלא מדעת (בבא מציעא כא:)',
      'גדר קניין סודר וחליפין',
      'חיוב שומרים ופשיעה בבעלים',
      'מצוות צריכות כוונה',
      'שליחות בדבר עבירה',
      'דינא דגרמי וגרמא בנזיקין',
    ],
  },
  chiddushim: {
    title: 'נושאים נפוצים לחידושי תורה:',
    chips: () => [
      'ייאוש שלא מדעת',
      'גדר מלאכת בורר בשבת',
      'מצוות עשה שהזמן גרמא',
      'גדרי ברכת המצוות',
      'עיקר וטפל בברכות',
      'שליח עושה שליח',
    ],
  },
  psak_halacha: {
    title: 'נושאי הלכה נפוצים לפסיקה למעשה:',
    chips: () => [
      'הלכות בורר בסעודת שבת',
      'מוקצה מחמת גופו וכלי שמלאכתו לאיסור',
      'בשר בחלב והמתנה בין בשר לחלב',
      'ברכות הנהנין ועיקר וטפל',
      'נטילת ידיים לסעודה',
      'דיני קדימה בברכות',
      'הלכות ריבית בהלוואות',
    ],
  },
  drasha: {
    title: 'נושאים מבוקשים לדרשה וחיזוק:',
    chips: () => [
      'שמחה בעבודת ה׳',
      'הכרת הטוב ובין אדם לחברו',
      'כוחה של מילה טובה ושמירת הלשון',
      'אמונה וביטחון בזמנים מאתגרים',
      'שלום בית וחינוך ילדים',
      'כיבוד הורים',
    ],
  },
  custom_topic: {
    title: 'בחר הצעה מהירה או כתוב כל נושא שתרצה למעלה:',
    chips: (parasha) => [
      parasha,
      'סיכום סוגיה בגמרא',
      'הלכה למעשה בשבת',
      'שיחת מוסר וחיזוק',
      'דף מקורות לחברותא',
    ],
  },
};

export function openPreGenerationModal({
  actionLabel = 'עריכה אוטומטית',
  detectedTopic = '',
  mode = 'custom_topic',
  simpleMode = false,
  baseMultiplier = 1,
  onConfirm,
}) {
  if (!ensureCanGenerate(actionLabel, () => openPreGenerationModal({ actionLabel, detectedTopic, mode, simpleMode, baseMultiplier, onConfirm }))) {
    return;
  }

  activeState = {
    onConfirm,
    selectedStyle: 'none',
    selectedRabbi: null,
    selectedLength: 'medium',
    baseMultiplier,
    simpleMode,
  };

  const modal = document.getElementById('pregen-modal');
  const titleEl = document.getElementById('pregen-action-title');
  const topicInput = document.getElementById('pregen-topic-input');
  const styleBlock = document.getElementById('pregen-style-section');
  const styleSelect = document.getElementById('pregen-style-select');
  const rabbiSearch = document.getElementById('pregen-rabbi-search');
  const suggWrap = document.getElementById('pregen-topic-suggestions-wrap');
  const suggTitle = document.getElementById('pregen-topic-suggestions-title');
  const suggChips = document.getElementById('pregen-topic-suggestions-chips');

  if (titleEl) titleEl.textContent = actionLabel;
  if (topicInput) topicInput.value = detectedTopic || '';
  if (rabbiSearch) rabbiSearch.value = '';
  styleBlock?.classList.toggle('hidden', Boolean(simpleMode));

  // Populate contextual suggestions for the selected mode
  if (suggWrap && suggChips) {
    const cfg = !simpleMode ? (MODE_SUGGESTIONS[mode] || MODE_SUGGESTIONS.custom_topic) : null;
    if (cfg) {
      suggWrap.classList.remove('hidden');
      if (suggTitle) suggTitle.textContent = cfg.title;
      const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
      suggChips.innerHTML = cfg
        .chips(parasha)
        .map(
          (chip) =>
            `<button type="button" data-pick-topic="${chip.replace(/"/g, '&quot;')}" class="px-2.5 py-1 rounded-lg bg-white hover:bg-midnight hover:text-gold-light border border-gold-border text-[11px] font-bold text-midnight transition">${chip}</button>`,
        )
        .join('');
    } else {
      suggWrap.classList.add('hidden');
    }
  }

  if (styleSelect && styleSelect.options.length === 0) {
    styleSelect.innerHTML = TORAH_GENERATION_STYLES.map(
      (s) => `<option value="${s.id}">${s.labelHe}</option>`,
    ).join('');
  }
  if (styleSelect) styleSelect.value = 'none';

  document.querySelectorAll('[data-pregen-len]').forEach((btn) => {
    const active = btn.getAttribute('data-pregen-len') === 'medium';
    btn.className = active
      ? 'flex-1 py-2 px-2 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold transition'
      : 'flex-1 py-2 px-2 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });

  renderSelectedRabbiChip();
  renderPreGenRabbisList();
  updateEstimatedCostDisplay();

  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closePreGenerationModal() {
  const modal = document.getElementById('pregen-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function bindPreGenModalEvents() {
  document.getElementById('btn-close-pregen')?.addEventListener('click', closePreGenerationModal);
  document.getElementById('btn-cancel-pregen')?.addEventListener('click', closePreGenerationModal);

  document.getElementById('pregen-topic-suggestions-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-topic]');
    if (!btn) return;
    const inp = document.getElementById('pregen-topic-input');
    if (inp) {
      inp.value = btn.getAttribute('data-pick-topic') || '';
      inp.focus();
    }
  });

  document.getElementById('pregen-style-select')?.addEventListener('change', (e) => {
    activeState.selectedStyle = e.target.value;
    renderPreGenRabbisList();
  });

  document.getElementById('pregen-rabbi-search')?.addEventListener('input', () => {
    renderPreGenRabbisList();
  });

  document.getElementById('pregen-rabbis-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-rabbi]');
    if (!btn) return;
    const id = btn.getAttribute('data-pick-rabbi');
    const found = searchRabbis({ query: '', style: 'all', limit: 3000 }).find((r) => r.id === id);
    if (found) {
      activeState.selectedRabbi = found;
      renderSelectedRabbiChip();
      renderPreGenRabbisList();
    }
  });

  document.querySelectorAll('[data-pregen-len]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeState.selectedLength = btn.getAttribute('data-pregen-len') || 'medium';
      document.querySelectorAll('[data-pregen-len]').forEach((b) => {
        const active = b.getAttribute('data-pregen-len') === activeState.selectedLength;
        b.className = active
          ? 'flex-1 py-2 px-2 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold transition'
          : 'flex-1 py-2 px-2 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
      });
      updateEstimatedCostDisplay();
    });
  });

  const execute = (skipStyle = false) => {
    const confirmedTopic = document.getElementById('pregen-topic-input')?.value?.trim() || '';
    const styleObj = skipStyle
      ? TORAH_GENERATION_STYLES[0]
      : TORAH_GENERATION_STYLES.find((s) => s.id === activeState.selectedStyle) || TORAH_GENERATION_STYLES[0];
    const lenCfg = LENGTH_OPTIONS[activeState.selectedLength] || LENGTH_OPTIONS.medium;
    const rabbi = skipStyle ? null : activeState.selectedRabbi;
    const cb = activeState.onConfirm;
    closePreGenerationModal();
    if (typeof cb === 'function') {
      cb({
        confirmedTopic,
        styleObj,
        rabbi,
        lengthCfg: lenCfg,
      });
    }
  };

  document.getElementById('btn-confirm-pregen')?.addEventListener('click', () => execute(false));
  document.getElementById('btn-direct-pregen')?.addEventListener('click', () => execute(true));
}
