/**
 * Shabbat Alon PRO Builder Module (Paid Add-on).
 * Remembers weekly newsletter branding, template, logo, prayer times, and issue number.
 * Automatically updates real Parashat HaShavua and 4-city Shabbat times every week.
 * Generates 3-4 full pages with per-section review, editing, approval, and single-section regeneration.
 */

import { callGeminiAPI } from '../services/api.js';
import { ALON_TEMPLATES, openAlonPdfWindow } from '../services/alon-pdf-generator.js';
import { compressImageForOcr } from '../services/doc-parser.js';
import { persistState, store, updateBalanceUI } from '../state/store.js';
import { renderAlonCitiesPreview } from '../ui/parasha-bar.js';
import { showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { openCheckoutModal } from './pricing.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

export const ALON_SECTION_CATALOG = [
  {
    id: 'main_parasha',
    tag: 'מאמר השבוע',
    label: 'מאמר מרכזי לפרשת השבוע',
    promptGuide: 'מאמר מרכזי מעמיק ומרתק (כ-380 מילים, 4 פסקאות) על פרשת השבוע הנוכחית עם מקורות מחז"ל ומהמפרשים.',
  },
  {
    id: 'halacha',
    tag: 'הלכה למעשה',
    label: 'הלכה למעשה לשבת',
    promptGuide: 'מדור הלכה למעשה בהיר ומעשי לשבת או לפרשה (כ-220 מילים) עם ציוני מקורות (שולחן ערוך, משנה ברורה, ילקוט יוסף).',
  },
  {
    id: 'story',
    tag: 'סיפור לשבת',
    label: 'סיפור צדיקים וחיזוק',
    promptGuide: 'סיפור מרגש ומחזק מגדולי ישראל או מסיפורי צדיקים (כ-240 מילים) המתקשר למסר של הפרשה.',
  },
  {
    id: 'vort_table',
    tag: 'פנינה לשולחן שבת',
    label: 'וורט קצר לשולחן שבת',
    promptGuide: 'וורט קצר, חד ומפתיע (כ-160 מילים) שכל אב משפחה יכול לומר בסעודת שבת.',
  },
  {
    id: 'shut',
    tag: 'קושיה ותירוץ',
    label: 'שו"ת / חידוש לבית המדרש',
    promptGuide: 'שאלה חזקה מהפרשה או מהלכה ותשובה בהירה ומחודדת (כ-200 מילים) בסגנון בית המדרש.',
  },
  {
    id: 'kids_quiz',
    tag: 'פינת הילדים',
    label: 'חידון לילדים על הפרשה',
    promptGuide: '5 שאלות חידון מרתקות לילדים על פרשת השבוע הנוכחית (עם תשובות קצרות בסוף המדור), כל שאלה בשורה המתחילה ב-•.',
  },
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripLongDashes(str) {
  return String(str || '').replace(/\s*[\u2014\u2013]\s*/g, ', ');
}

function extractJsonArray(rawText) {
  const cleaned = String(rawText || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function renderAlonBuilderUI() {
  const cfg = store.alonConfig;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };

  setVal('alon-name-input', cfg.newsletterName);
  setVal('alon-subtitle-input', cfg.subtitle);
  setVal('alon-community-input', cfg.communityName);
  setVal('alon-issue-input', cfg.issueNumber);
  setVal('alon-dedication-type', cfg.dedicationType);
  setVal('alon-dedication-text', cfg.dedicationText);
  setVal('alon-weekly-direction', cfg.weeklyDirection);
  setVal('alon-prayer-times', cfg.prayerTimes);

  const prayerCheck = document.getElementById('alon-include-prayers');
  if (prayerCheck) prayerCheck.checked = Boolean(cfg.includePrayerTimes);

  // Logo preview
  const logoPreview = document.getElementById('alon-logo-preview');
  const clearLogoBtn = document.getElementById('btn-alon-clear-logo');
  if (logoPreview) {
    if (cfg.logoDataUrl) {
      logoPreview.src = cfg.logoDataUrl;
      logoPreview.classList.remove('hidden');
      clearLogoBtn?.classList.remove('hidden');
    } else {
      logoPreview.classList.add('hidden');
      clearLogoBtn?.classList.add('hidden');
    }
  }

  // Page count pills
  document.querySelectorAll('[data-alon-pages]').forEach((btn) => {
    const active = Number(btn.getAttribute('data-alon-pages')) === Number(cfg.pageCount);
    btn.className = active
      ? 'px-3.5 py-2 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold/50 transition'
      : 'px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });

  // Template cards
  const tplGrid = document.getElementById('alon-templates-grid');
  if (tplGrid) {
    tplGrid.innerHTML = Object.values(ALON_TEMPLATES)
      .map((tpl) => {
        const active = tpl.id === cfg.templateId;
        return `
        <button type="button" data-alon-template="${tpl.id}" class="text-right p-3.5 rounded-2xl border-2 transition ${
          active
            ? 'border-gold bg-gold-soft/70 shadow-sm'
            : 'border-slate-200 bg-white hover:border-gold/60'
        }">
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="text-xs font-extrabold text-midnight">${escapeHtml(tpl.name)}</span>
            <span class="flex items-center gap-1">
              ${tpl.swatch.map((hex) => `<span class="w-3.5 h-3.5 rounded-full border border-slate-300" style="background:${hex}"></span>`).join('')}
            </span>
          </div>
          <div class="text-[11px] text-slate-500 leading-snug">${escapeHtml(tpl.desc)}</div>
        </button>
      `;
      })
      .join('');
  }

  // Section checkboxes
  const secGrid = document.getElementById('alon-sections-picker');
  if (secGrid) {
    secGrid.innerHTML = ALON_SECTION_CATALOG.map((sec) => {
      const checked = cfg.selectedSections.includes(sec.id);
      return `
        <label class="flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
          checked ? 'bg-gold-soft/60 border-gold-border' : 'bg-white border-slate-200 hover:border-slate-300'
        }">
          <input type="checkbox" data-alon-section-toggle="${sec.id}" ${checked ? 'checked' : ''} class="accent-amber-600" />
          <span class="text-xs font-bold text-midnight">${escapeHtml(sec.label)}</span>
        </label>
      `;
    }).join('');
  }

  renderAlonCitiesPreview();
  renderGeneratedAlonSections();
  updateBalanceUI();
}

export function renderGeneratedAlonSections() {
  const container = document.getElementById('alon-review-container');
  const exportBar = document.getElementById('alon-export-bar');
  const sections = store.alonConfig.generatedSections || [];

  if (!container) return;

  if (sections.length === 0) {
    container.innerHTML = `
      <div class="text-center py-12 px-4 bg-alabaster rounded-3xl border border-dashed border-slate-300 space-y-2">
        <i data-lucide="newspaper" class="w-9 h-9 text-gold-amber mx-auto opacity-75"></i>
        <div class="text-sm font-bold text-midnight">עדיין לא נוצרה טיוטת עלון לשבוע זה</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          בחר את המדורים למעלה, הזן כיוון או חידוש שבועי (אופציונלי), ולחץ על <strong>"צור טיוטת עלון שבת ב-AI"</strong>. תוכל לערוך ולאשר כל מדור לפני ייצוא ה-PDF.
        </p>
      </div>
    `;
    exportBar?.classList.add('hidden');
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  exportBar?.classList.remove('hidden');
  const approvedCount = sections.filter((s) => s.approved).length;
  const statusEl = document.getElementById('alon-approval-status');
  if (statusEl) {
    statusEl.textContent = `אושרו ${approvedCount} מתוך ${sections.length} מדורים`;
  }

  container.innerHTML = sections
    .map(
      (sec, idx) => `
      <div class="bg-white rounded-2xl border-2 ${sec.approved ? 'border-emerald-400' : 'border-slate-200'} p-4 shadow-soft space-y-3" data-alon-card-idx="${idx}">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-1 min-w-[200px]">
            <span class="px-2.5 py-0.5 rounded-lg bg-midnight text-gold-light text-[11px] font-bold shrink-0">${escapeHtml(sec.tag)}</span>
            <input
              type="text"
              data-alon-edit-title="${idx}"
              value="${escapeHtml(sec.title)}"
              class="font-torah text-lg font-bold text-midnight bg-transparent border-b border-transparent focus:border-gold focus:outline-none flex-1 min-w-0"
            />
          </div>
          <button
            type="button"
            data-alon-approve="${idx}"
            class="px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 ${
              sec.approved
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 hover:bg-emerald-50 text-slate-700 border border-slate-200'
            }"
          >
            <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
            ${sec.approved ? 'מאושר להדפסה' : 'אשר מדור'}
          </button>
        </div>

        <textarea
          rows="6"
          data-alon-edit-body="${idx}"
          class="w-full p-3.5 rounded-xl bg-alabaster border border-slate-200 font-torah text-base leading-relaxed text-midnight focus:border-gold focus:outline-none"
        >${escapeHtml(sec.content)}</textarea>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="text"
            id="alon-regen-note-${idx}"
            placeholder="הוראה לשיפור מדור זה (למשל: קצר יותר, הוסף מקור מהגמרא, סגנון חסידי יותר...)"
            class="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-gold focus:outline-none"
          />
          <button
            type="button"
            data-alon-regen="${idx}"
            class="px-3.5 py-1.5 rounded-xl bg-gold-soft hover:bg-gold/20 border border-gold-border text-xs font-bold text-midnight shrink-0 flex items-center justify-center gap-1 transition"
          >
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-gold-amber"></i> צור מחדש מדור זה
          </button>
        </div>
      </div>
    `,
    )
    .join('');

  if (window.lucide) window.lucide.createIcons();
}

export function syncAlonFormToStore() {
  const cfg = store.alonConfig;
  const getVal = (id, fallback) => document.getElementById(id)?.value?.trim() ?? fallback;

  cfg.newsletterName = getVal('alon-name-input', cfg.newsletterName) || 'אור השבת';
  cfg.subtitle = getVal('alon-subtitle-input', cfg.subtitle);
  cfg.communityName = getVal('alon-community-input', cfg.communityName);
  cfg.issueNumber = Math.max(1, Number(document.getElementById('alon-issue-input')?.value) || 1);
  cfg.dedicationType = document.getElementById('alon-dedication-type')?.value || 'לעילוי נשמת';
  cfg.dedicationText = getVal('alon-dedication-text', '');
  cfg.weeklyDirection = getVal('alon-weekly-direction', '');
  cfg.prayerTimes = document.getElementById('alon-prayer-times')?.value || '';
  cfg.includePrayerTimes = document.getElementById('alon-include-prayers')?.checked ?? true;
  persistState();
}

export async function handleAlonLogoUpload(file) {
  if (!file) return;
  try {
    const compressed = await compressImageForOcr(file, 320, 0.85);
    store.alonConfig.logoDataUrl = compressed.dataUrl;
    persistState();
    renderAlonBuilderUI();
    showToast('לוגו הקהילה נשמר ויופיע אוטומטית בשער כל גיליון!', 'success');
  } catch {
    showToast('לא ניתן לטעון את תמונת הלוגו', 'error');
  }
}

export function clearAlonLogo() {
  store.alonConfig.logoDataUrl = '';
  persistState();
  renderAlonBuilderUI();
}

export async function generateFullAlonDraft() {
  syncAlonFormToStore();
  const cfg = store.alonConfig;

  if (!cfg.selectedSections || cfg.selectedSections.length < 3) {
    showToast('בחר לפחות 3 מדורים כדי להפיק עלון שבת מלא של 3-4 עמודים', 'error');
    return;
  }

  const btn = document.getElementById('btn-generate-alon');
  const overlay = document.getElementById('alon-loading-box');
  if (btn) btn.disabled = true;
  overlay?.classList.remove('hidden');

  try {
    const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
    const profileCtx = getStyleAndGlossaryPromptContext();
    const chosenCatalog = ALON_SECTION_CATALOG.filter((s) => cfg.selectedSections.includes(s.id));

    const sectionsSpec = chosenCatalog
      .map((s, i) => `${i + 1}. id="${s.id}", tag="${s.tag}": ${s.promptGuide}`)
      .join('\n');

    const prompt = `צור טיוטה מלאה ומושקעת לעלון שבת חרדי בן ${cfg.pageCount} עמודים בשם "${cfg.newsletterName}" עבור ${parasha}.
${cfg.weeklyDirection ? `כיוון, רעיון או חידוש מרכזי שביקש העורך לשלב השבוע: "${cfg.weeklyDirection}".` : ''}

המדורים הנדרשים:
${sectionsSpec}

הנחיות קריטיות:
- כתוב בעברית תורנית עשירה, בהירה ומכובדת ללא מקפים ארוכים כלל.
- החזר אך ורק מערך JSON תקין (ללא טקסט לפני או אחרי) במבנה הבא:
[
  { "id": "main_parasha", "tag": "מאמר השבוע", "title": "כותרת מושכת", "content": "טקסט מלא מחולק לפסקאות עם \\n\\n" }
]`;

    const payload = {
      systemInstruction: {
        parts: [
          {
            text: `אתה עורך ראשי של עלוני שבת תורניים וחרדיים מהשורה הראשונה. החזר JSON תקין בלבד ללא מקפים ארוכים.${profileCtx}`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    };

    const { text } = await callGeminiAPI(payload, { taskType: 'sefer', qualityMode: 'balanced' });
    const parsed = extractJsonArray(text);

    if (!parsed || parsed.length === 0) {
      throw new Error('לא הצלחנו לפענח את מבנה המדורים מה-AI. נסה שוב.');
    }

    cfg.generatedSections = parsed.map((item, idx) => {
      const meta = chosenCatalog[idx] || chosenCatalog.find((c) => c.id === item.id) || {};
      return {
        id: item.id || meta.id || `sec_${idx}`,
        tag: stripLongDashes(item.tag || meta.tag || 'מדור שבועי'),
        title: stripLongDashes(item.title || meta.label || parasha),
        content: stripLongDashes(item.content || ''),
        approved: false,
      };
    });

    persistState();
    renderGeneratedAlonSections();
    document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
    showToast(`טיוטת העלון ל${parasha} מוכנה! עבור על המדורים, אשר וייצא ל-PDF.`, 'success');
  } catch (err) {
    showToast(`שגיאה ביצירת העלון: ${err.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
    overlay?.classList.add('hidden');
  }
}

export async function regenerateSingleAlonSection(idx) {
  const sec = store.alonConfig.generatedSections?.[idx];
  if (!sec) return;

  const note = document.getElementById(`alon-regen-note-${idx}`)?.value?.trim() || '';
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const meta = ALON_SECTION_CATALOG.find((s) => s.id === sec.id);

  showToast(`מייצר מחדש את המדור "${sec.tag}"...`, 'info');

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    const prompt = `שכתב וצור מחדש את המדור "${sec.tag}" (${meta?.promptGuide || ''}) עבור עלון שבת ל${parasha}.
${store.alonConfig.weeklyDirection ? `נושא שבועי של העלון: "${store.alonConfig.weeklyDirection}".` : ''}
${note ? `הוראת שיפור מהעורך: "${note}".` : 'שפר את האיכות, העומק והקריאות.'}

החזר JSON בודד בלבד במבנה:
{ "title": "כותרת חדשה ומושכת", "content": "טקסט המדור המחודש ללא מקפים ארוכים" }`;

    const { text } = await callGeminiAPI(
      {
        systemInstruction: {
          parts: [{ text: `אתה עורך עלון שבת תורני בכיר. החזר JSON תקין בלבד ללא מקפים ארוכים.${profileCtx}` }],
        },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      },
      { taskType: 'alon' },
    );

    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const obj = JSON.parse(cleaned.slice(start, end + 1));
      sec.title = stripLongDashes(obj.title || sec.title);
      sec.content = stripLongDashes(obj.content || sec.content);
      sec.approved = false;
    } else {
      sec.content = stripLongDashes(cleaned);
      sec.approved = false;
    }

    persistState();
    renderGeneratedAlonSections();
    showToast(`המדור "${sec.tag}" נוצר מחדש!`, 'success');
  } catch (err) {
    showToast(`שגיאה ברענון המדור: ${err.message}`, 'error');
  }
}

export function exportApprovedAlonPdf() {
  syncAlonFormToStore();
  const cfg = store.alonConfig;
  if (!cfg.generatedSections || cfg.generatedSections.length === 0) {
    showToast('צור תחילה טיוטת עלון שבת', 'error');
    return;
  }

  if (store.alonCredits < 1) {
    showToast('יתרת גיליונות עלון שבת PRO הסתיימה. ניתן לרכוש גיליון בודד או מנוי חודשי!', 'error');
    openCheckoutModal('תוסף עלון שבת PRO (4 גיליונות בחודש)', 0, 0, 49, 4);
    return;
  }

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';

  // Deduct 1 Alon credit
  store.alonCredits = Math.max(0, store.alonCredits - 1);
  persistState();
  updateBalanceUI();

  // Save full Alon text snapshot to history
  const summaryText = cfg.generatedSections
    .map((s) => `## ${s.tag}: ${s.title}\n${s.content}`)
    .join('\n\n');
  addToHistory(`${cfg.newsletterName} | גיליון ${cfg.issueNumber} (${parasha})`, summaryText, 'עלון שבת PRO');

  openAlonPdfWindow({
    config: cfg,
    parasha,
    cities: store.shabbatCities,
  });

  showToast(`עלון "${cfg.newsletterName}" (${cfg.pageCount} עמודים) מוכן להדפסה ולשמירה כ-PDF!`, 'success');
}

export function advanceAlonToNextWeek() {
  syncAlonFormToStore();
  store.alonConfig.issueNumber = (Number(store.alonConfig.issueNumber) || 1) + 1;
  store.alonConfig.weeklyDirection = '';
  store.alonConfig.dedicationText = '';
  store.alonConfig.generatedSections = [];
  persistState();
  renderAlonBuilderUI();
  showToast(`מוכן לשבוע הבא! גיליון מס׳ ${store.alonConfig.issueNumber} (כל המיתוג והזמנים נשמרו).`, 'success');
}
