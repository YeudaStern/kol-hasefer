/**
 * Shabbat Alon PRO - Canva-like Interactive Layout Studio.
 * Features:
 * - 1 to 6 pages per issue
 * - Visual miniature preview inside every template card
 * - Ready-made Inspiration Presets
 * - Custom free-text AI sections + Add your own ready-made article
 * - Drag-and-drop reordering & moving articles between pages (1..N)
 * - Per-article layout style (2 columns / 1 column / Highlight box)
 * - Live Color Customizer (Primary, Accent, Soft Background)
 * - Instant Live Multi-Page Visual Preview Modal + Print-Ready PDF Export
 */

import { callGeminiAPI } from '../services/api.js';
import { buildBlocksFromSections, makeBlockId } from '../services/alon-blocks.js';
import {
  ALON_INSPIRATION_PRESETS,
  ALON_TEMPLATES,
  buildInspirationSampleSections,
  buildMultiPageAlonHtml,
  openAlonPdfWindow,
  renderTemplateMiniPreviewHtml,
  resolveAlonPalette,
} from '../services/alon-pdf-generator.js';
import { renderLiveA4Canvas } from './alon-canvas-editor.js';
import { compressImageForOcr } from '../services/doc-parser.js';
import { persistState, store, updateBalanceUI } from '../state/store.js';
import { renderAlonCitiesPreview } from '../ui/parasha-bar.js';
import { getActiveOwnerId, isUserLoggedIn } from './auth-billing.js';
import { renderLoadingDedicationSlot } from './community-features.js';
import { showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { openCheckoutModal } from './pricing.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

export const ALON_SECTION_CATALOG = [
  {
    id: 'main_parasha',
    tag: 'מאמר השבוע',
    label: 'מאמר מרכזי לפרשת השבוע',
    promptGuide: 'מאמר מרכזי מעמיק ומרתק (כ-360 מילים, 4 פסקאות) על פרשת השבוע הנוכחית עם מקורות מחז"ל ומהמפרשים.',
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
    promptGuide: 'סיפור מרגש ומחזק מגדולי ישראל או מסיפורי צדיקים (כ-230 מילים) המתקשר למסר של הפרשה.',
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

let draggedSectionIdx = null;
let activeInspirationPreset = null;
let activeInspirationPage = 1;
let activeInspirationSamples = [];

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

export function getAllAvailableSections() {
  return [...ALON_SECTION_CATALOG, ...(store.alonConfig.customSections || [])];
}

export function openInspirationModal(presetId) {
  const preset = ALON_INSPIRATION_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  activeInspirationPreset = preset;
  activeInspirationPage = 1;
  activeInspirationSamples = buildInspirationSampleSections(preset, parasha);

  const modal = document.getElementById('alon-inspiration-modal');
  const titleEl = document.getElementById('inspo-modal-title');
  const descEl = document.getElementById('inspo-modal-desc');
  if (titleEl) titleEl.textContent = preset.name;
  if (descEl) descEl.textContent = preset.desc;

  renderInspirationModalPage();
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  if (window.lucide) window.lucide.createIcons();
}

export function closeInspirationModal() {
  const modal = document.getElementById('alon-inspiration-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function renderInspirationModalPage() {
  if (!activeInspirationPreset) return;
  const pageCount = Math.max(1, Math.min(6, Number(activeInspirationPreset.pageCount) || 4));
  activeInspirationPage = Math.max(1, Math.min(pageCount, activeInspirationPage));

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const mockConfig = {
    ...store.alonConfig,
    templateId: activeInspirationPreset.templateId,
    pageCount,
    newsletterName: activeInspirationPreset.newsletterName,
    subtitle: activeInspirationPreset.subtitle,
    customColors: { ...activeInspirationPreset.customColors },
    dedicationType: 'לעילוי נשמת',
    dedicationText: 'הרב ישראל בן הרב אברהם זצ"ל (דוגמת הקדשה)',
    generatedSections: activeInspirationSamples,
  };

  const html = buildMultiPageAlonHtml({
    config: mockConfig,
    parasha,
    cities: store.shabbatCities,
    isPreview: true,
    singlePageOnly: activeInspirationPage,
  });

  const iframe = document.getElementById('inspo-modal-iframe');
  if (iframe) iframe.srcdoc = html;

  const counterEl = document.getElementById('inspo-page-counter');
  if (counterEl) counterEl.textContent = `עמוד ${activeInspirationPage} מתוך ${pageCount}`;

  const pillsEl = document.getElementById('inspo-page-pills');
  if (pillsEl) {
    pillsEl.innerHTML = Array.from({ length: pageCount }, (_, i) => i + 1)
      .map(
        (num) => `
        <button type="button" data-inspo-goto="${num}" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${
          num === activeInspirationPage
            ? 'bg-gold text-white'
            : 'bg-white/15 text-slate-200 hover:bg-white/25'
        }">עמוד ${num}</button>
      `,
      )
      .join('');
  }
}

export function stepInspirationModalPage(delta) {
  if (!activeInspirationPreset) return;
  const pageCount = Math.max(1, Math.min(6, Number(activeInspirationPreset.pageCount) || 4));
  activeInspirationPage = Math.max(1, Math.min(pageCount, activeInspirationPage + delta));
  renderInspirationModalPage();
}

export function gotoInspirationModalPage(pageNum) {
  activeInspirationPage = Number(pageNum) || 1;
  renderInspirationModalPage();
}

export function applyInspirationPreset(presetId, { includeSampleContent = false } = {}) {
  const preset = presetId
    ? ALON_INSPIRATION_PRESETS.find((p) => p.id === presetId)
    : activeInspirationPreset;
  if (!preset) return;

  const cfg = store.alonConfig;
  cfg.templateId = preset.templateId;
  cfg.pageCount = preset.pageCount;
  cfg.newsletterName = preset.newsletterName;
  cfg.subtitle = preset.subtitle;
  cfg.selectedSections = [...preset.selectedSections];
  cfg.customColors = { ...preset.customColors };

  if (includeSampleContent) {
    const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
    const sampleSecs = buildInspirationSampleSections(preset, parasha);
    cfg.generatedSections = sampleSecs;
    cfg.pageFrameStyle = preset.pageFrameStyle || 'double-gold';
    cfg.blocks = buildBlocksFromSections(cfg, sampleSecs);
  } else {
    (cfg.blocks || []).forEach((b) => {
      if (b.page > cfg.pageCount) b.page = cfg.pageCount;
    });
  }

  persistState();
  closeInspirationModal();
  renderAlonBuilderUI();

  if (includeSampleContent) {
    document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
    showToast(`העיצוב "${preset.name}" נטען עם דוגמת עמודים מלאה! כעת אפשר לגרור, לשנות צבעים ולערוך הכל.`, 'success');
  } else {
    showToast(`נבחר העיצוב "${preset.name}"!`, 'success');
  }
}

export async function addAlonImageBlock({ file, title, page, imageSize = 'medium', imageAlign = 'center' }) {
  if (!file) return showToast('אנא בחר תמונה להעלאה לעלון', 'error');
  try {
    const compressed = await compressImageForOcr(file, 960, 0.82);
    const pageCount = Math.max(1, Math.min(6, Number(store.alonConfig.pageCount) || 4));
    const targetPage = Math.max(1, Math.min(pageCount, Number(page) || 1));

    const newImgBlock = {
      id: makeBlockId('img'),
      type: 'image',
      tag: 'תמונה בעלון',
      title: stripLongDashes(String(title || '').trim()),
      content: '',
      imageDataUrl: compressed.dataUrl,
      imageSize,
      imageAlign,
      page: targetPage,
      layoutStyle: 'one-col',
      frameStyle: 'thin',
      approved: true,
      isManual: true,
    };

    if (!Array.isArray(store.alonConfig.blocks) || store.alonConfig.blocks.length === 0) {
      store.alonConfig.blocks = buildBlocksFromSections(store.alonConfig, [newImgBlock]);
    } else {
      store.alonConfig.blocks.push(newImgBlock);
    }

    persistState();
    renderLiveA4Canvas();

    const fileIn = document.getElementById('alon-img-block-file');
    const capIn = document.getElementById('alon-img-block-caption');
    if (fileIn) fileIn.value = '';
    if (capIn) capIn.value = '';
    document.getElementById('alon-image-block-box')?.classList.add('hidden');
    document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
    showToast(`התמונה נוספה לעמוד ${targetPage}! אפשר לגרור אותה לכל מקום ולשנות גודל.`, 'success');
  } catch (err) {
    showToast(`שגיאה בטעינת התמונה: ${err.message}`, 'error');
  }
}

export function addCustomAiSection(name, guide = '') {
  const cleanName = String(name || '').trim();
  if (!cleanName) return showToast('הזן שם למדור החדש', 'error');

  const id = 'custom_' + Date.now().toString(36);
  const item = {
    id,
    tag: cleanName,
    label: cleanName,
    promptGuide: guide.trim() || `מדור "${cleanName}" (כ-200 מילים) מותאם לפרשת השבוע הנוכחית.`,
    isCustom: true,
  };

  store.alonConfig.customSections = [...(store.alonConfig.customSections || []), item];
  if (!store.alonConfig.selectedSections.includes(id)) {
    store.alonConfig.selectedSections.push(id);
  }
  persistState();
  renderAlonBuilderUI();

  const nameInput = document.getElementById('alon-custom-sec-name');
  const guideInput = document.getElementById('alon-custom-sec-guide');
  if (nameInput) nameInput.value = '';
  if (guideInput) guideInput.value = '';
  showToast(`המדור "${cleanName}" נוסף ונבחר לעלון!`, 'success');
}

export function removeCustomAiSection(id) {
  store.alonConfig.customSections = (store.alonConfig.customSections || []).filter((s) => s.id !== id);
  store.alonConfig.selectedSections = (store.alonConfig.selectedSections || []).filter((sid) => sid !== id);
  persistState();
  renderAlonBuilderUI();
}

export function addManualReadyArticle({ tag, title, content, page, layoutStyle = 'two-col' }) {
  const cleanTitle = String(title || '').trim();
  const cleanContent = String(content || '').trim();
  if (!cleanTitle || !cleanContent) {
    return showToast('אנא מלא כותרת ותוכן למאמר המוכן', 'error');
  }

  const pageCount = Math.max(1, Math.min(6, Number(store.alonConfig.pageCount) || 4));
  const targetPage = Math.max(1, Math.min(pageCount, Number(page) || 1));

  const newArticleBlock = {
    id: makeBlockId('manual'),
    type: 'article',
    tag: String(tag || 'מאמר מוכן').trim() || 'מאמר מוכן',
    title: stripLongDashes(cleanTitle),
    content: stripLongDashes(cleanContent),
    page: targetPage,
    layoutStyle,
    frameStyle: 'thin',
    approved: true,
    isManual: true,
  };

  if (!Array.isArray(store.alonConfig.blocks) || store.alonConfig.blocks.length === 0) {
    store.alonConfig.blocks = buildBlocksFromSections(store.alonConfig, [newArticleBlock]);
  } else {
    store.alonConfig.blocks.push(newArticleBlock);
  }

  persistState();
  renderLiveA4Canvas();

  const tIn = document.getElementById('manual-art-title');
  const bIn = document.getElementById('manual-art-body');
  if (tIn) tIn.value = '';
  if (bIn) bIn.value = '';
  document.getElementById('alon-manual-article-box')?.classList.add('hidden');
  document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
  showToast(`המאמר "${cleanTitle}" נוסף ישירות לעמוד ${targetPage}!`, 'success');
}

let pendingAlonSponsors = [];
let registeredAlonim = [];

function getAlonSponsorPricingClient(targetPageRaw, issuesRaw) {
  const issues = Math.min(12, Math.max(1, Math.round(Number(issuesRaw) || 1)));
  const isFull = String(targetPageRaw) === 'full_issue';
  const pageNum = isFull ? 0 : Math.max(1, Math.min(8, Math.round(Number(targetPageRaw) || 1)));
  const unit = isFull ? 55 : pageNum === 1 ? 35 : pageNum === 2 ? 25 : pageNum === 3 ? 20 : 15;
  const label = isFull ? 'גיליון שלם' : pageNum === 1 ? 'עמוד 1 (שער ראשי)' : `עמוד ${pageNum}`;
  const fullCover = isFull || pageNum <= 2;
  const disc = issues >= 4 ? 0.15 : issues >= 2 ? 0.1 : 0;
  const total = Math.max(10, Math.round(unit * issues * (1 - disc)));
  const credit = Math.round((total * 0.98) / issues);
  return { label, unit, targetPage: isFull ? 'full_issue' : pageNum, fullCover, issues, total, credit, discPct: Math.round(disc * 100) };
}

export function filterAlonSponsorSelectOptions() {
  const q = (document.getElementById('alon-sponsor-search')?.value || '').trim().toLowerCase();
  const sel = document.getElementById('alon-sponsor-target-select');
  if (!sel) return;
  const filtered = registeredAlonim.filter(
    (a) => !q || `${a.newsletterName} ${a.authorName || ''} ${a.communityName || ''}`.toLowerCase().includes(q),
  );
  if (filtered.length === 0) {
    sel.innerHTML = '<option value="">לא נמצאו עלונים רשומים התואמים לחיפוש</option>';
  } else {
    const prev = sel.value;
    sel.innerHTML = filtered
      .map(
        (a) =>
          `<option value="${a.alonId}">${escapeHtml(a.newsletterName)} | מחבר: ${escapeHtml(a.authorName || 'עורך העלון')} (${escapeHtml(a.communityName || '')})</option>`,
      )
      .join('');
    if (prev && filtered.some((a) => a.alonId === prev)) sel.value = prev;
  }
  updateAlonSponsorPricePreview();
}

export function embedSponsorBlockIntoAlon(sponsorId) {
  const sp = pendingAlonSponsors.find((s) => s.id === sponsorId) || pendingAlonSponsors[0];
  if (!sp) return showToast('לא נמצאה הקדשה ממתינה להטמעה', 'error');

  const cfg = store.alonConfig;
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const targetPage = sp.requiredPlacement === 'last_page_center' ? pageCount : 1;
  const yPct = sp.requiredPlacement === 'page1_bottom' ? 82 : sp.requiredPlacement === 'last_page_center' ? 42 : 12;

  cfg.blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
  // Remove previous copy of this same sponsor block if re-embedding
  cfg.blocks = cfg.blocks.filter((b) => !(b.type === 'locked_dedication' && b.sponsorId === sp.id));

  cfg.blocks.unshift({
    id: makeBlockId('ded'),
    type: 'locked_dedication',
    sponsorId: sp.id,
    requiredPlacement: sp.requiredPlacement || 'page1_top',
    requiredPlacementLabel: sp.requiredPlacementLabel || 'ראש עמוד 1',
    dedStyle: sp.slotStyle || cfg.dedicationStyle || 'royal-gold',
    tag: sp.dedicationType || 'לעילוי נשמת',
    title: 'הקדשה מאומתת',
    content: sp.formattedLine || `${sp.dedicationType} ${sp.dedicationText}`,
    page: targetPage,
    xPct: 5,
    yPct,
    wPct: 90,
    hPct: 14,
    fontSize: 15,
    layoutStyle: 'one-col',
    frameStyle: 'filled',
    approved: true,
    isManual: true,
    isLockedDedication: true,
  });

  cfg.dedicationType = sp.dedicationType || 'לעילוי נשמת';
  cfg.dedicationText = sp.dedicationText || '';
  persistState();
  renderLiveA4Canvas();
  loadAlonSponsorsQueue();
  document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
  showToast(`ההקדשה הוטמעה כבלוק נעול ב${sp.requiredPlacementLabel || `עמוד ${targetPage}`}! ניתן לשנות רק צבע וגודל.`, 'success');
}

export async function loadAlonSponsorsQueue() {
  const ownerId = getActiveOwnerId();
  const cfg = store.alonConfig;
  const placement = document.getElementById('alon-ded-placement')?.value || cfg.dedicationPlacement || 'page1_top';
  const style = document.getElementById('alon-ded-style')?.value || cfg.dedicationStyle || 'royal-gold';
  const maxPerPage = Number(document.getElementById('alon-max-per-page')?.value) || cfg.maxPerPage || 2;
  cfg.dedicationPlacement = placement;
  cfg.dedicationStyle = style;
  cfg.maxPerPage = maxPerPage;

  // Register ONLY logged-in user's real Alon + dedication slot & maxPerPage so donors see real Alonim with author names!
  if (isUserLoggedIn() && cfg?.newsletterName?.trim()) {
    fetch('/api/alon-sponsors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register_alon',
        ownerId,
        authorName: store.authUser?.name || 'עורך העלון',
        newsletterName: cfg.newsletterName,
        communityName: cfg.communityName,
        pageCount: cfg.pageCount || 4,
        maxPerPage,
        placement,
        style,
      }),
    }).catch(() => {});
  }

  try {
    const res = await fetch(`/api/alon-sponsors?ownerId=${encodeURIComponent(ownerId)}`);
    const data = await res.json().catch(() => ({}));
    registeredAlonim = Array.isArray(data.alonim) ? data.alonim : [];
    pendingAlonSponsors = Array.isArray(data.pendingSponsors) ? data.pendingSponsors : [];
  } catch {
    // offline fallback
  }

  // Populate donor modal Alon dropdown (ONLY real user-owned Alonim with author name + search filter!)
  filterAlonSponsorSelectOptions();

  // Render owner's waiting paid dedications queue (FIFO order) with 1-click Embed into Studio!
  const queueBox = document.getElementById('alon-pending-sponsors-box');
  if (queueBox) {
    if (pendingAlonSponsors.length === 0) {
      queueBox.classList.add('hidden');
    } else {
      const next = pendingAlonSponsors[0];
      const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
      const isEmbedded = blocks.some((b) => b.type === 'locked_dedication' && b.sponsorId === next.id);

      queueBox.classList.remove('hidden');
      queueBox.innerHTML = `
        <div class="rounded-2xl bg-midnight text-white border-2 border-gold p-4 space-y-2.5 text-xs shadow-elevated">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-extrabold text-gold-light">🕯️ מחכות לך ${pendingAlonSponsors.length} הקדשות בתשלום לעלון שלך!</div>
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-extrabold">
              ${next.fullCover ? 'מכסה 100% מעלות העלון (בניכוי 10% עמלת מערכת)' : `זיכוי ₪${next.creditIls} להפקת העלון`}
            </span>
          </div>
          <div class="space-y-1.5">
            ${pendingAlonSponsors
              .slice(0, 5)
              .map((s, idx) => {
                const embeddedThis = blocks.some((b) => b.type === 'locked_dedication' && b.sponsorId === s.id);
                return `<div class="p-2.5 rounded-xl ${idx === 0 ? 'bg-gold/20 border border-gold/60' : 'bg-white/5 border border-white/10'} flex flex-wrap items-center justify-between gap-2">
                  <div class="min-w-0">
                    <span class="font-mono text-gold-light font-extrabold ml-1">#${idx + 1}</span>
                    <strong>${escapeHtml(s.dedicationType)} ${escapeHtml(s.dedicationText)}</strong>
                    <div class="text-[10px] text-slate-300 mt-0.5">מיקום נדרש: ${escapeHtml(s.requiredPlacementLabel || 'ראש עמוד 1')} • ${escapeHtml(s.scopeLabel)}</div>
                  </div>
                  <button type="button" data-embed-sponsor="${escapeHtml(s.id)}" class="px-3 py-1.5 rounded-xl ${embeddedThis ? 'bg-emerald-600 text-white' : 'bg-gold hover:bg-gold-amber text-midnight'} text-[11px] font-extrabold shrink-0 transition">
                    ${embeddedThis ? '✓ הוטמע בעלון (מאומת)' : '📌 הטמע בעלון'}
                  </button>
                </div>`;
              })
              .join('')}
          </div>
          <p class="text-[11px] ${isEmbedded ? 'text-emerald-300' : 'text-amber-200'}">
            ${
              isEmbedded
                ? '✓ מעולה! ההקדשה #1 הוטמעה בעלון במיקום הנדרש. עם ייצוא העלון ההקדשה תנוצל ותימחק אוטומטית מהאתר.'
                : 'חובה להטמיע את ההקדשה #1 בעלון במיקום שהמקדיש בחר לפני הפקת ה-PDF. הטקסט והפריסה נעולים (ניתן לשנות צבע וגודל בלבד).'
            }
          </p>
        </div>`;
    }
  }
}

function enforcePendingAlonDedication() {
  if (pendingAlonSponsors.length === 0) return true;
  const next = pendingAlonSponsors[0];
  const cfg = store.alonConfig;
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const expectedPage = next.requiredPlacement === 'last_page_center' ? pageCount : 1;
  const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
  const dedBlock = blocks.find((b) => b.type === 'locked_dedication' && b.sponsorId === next.id);

  if (!dedBlock) {
    embedSponsorBlockIntoAlon(next.id);
    showToast(
      `זוהתה הקדשה משולמת שלא הוטמעה! הטמענו אותה כעת אוטומטית ב${next.requiredPlacementLabel || `עמוד ${expectedPage}`}. בדוק את הצבע/גודל ולחץ שוב לייצוא.`,
      'error',
    );
    return false;
  }

  if (Number(dedBlock.page) !== expectedPage) {
    dedBlock.page = expectedPage;
    persistState();
    renderLiveA4Canvas();
    showToast(
      `המקדיש בחר במיקום "${next.requiredPlacementLabel}" (עמוד ${expectedPage}). החזרנו את בלוק ההקדשה לעמוד ${expectedPage} לאימות תקין!`,
      'error',
    );
    return false;
  }

  return true;
}

export function openSponsorAlonModal() {
  loadAlonSponsorsQueue().then(() => updateAlonSponsorPricePreview());
  updateAlonSponsorPricePreview();
  const modal = document.getElementById('alon-sponsor-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closeSponsorAlonModal() {
  const modal = document.getElementById('alon-sponsor-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function updateAlonSponsorPricePreview() {
  const targetPage = document.getElementById('alon-sponsor-scope')?.value || '1';
  const weekOffset = Number(document.getElementById('alon-sponsor-week')?.value) || 0;
  const issues = Number(document.getElementById('alon-sponsor-issues')?.value) || 1;
  const alonId = document.getElementById('alon-sponsor-target-select')?.value || '';
  const dedType = document.getElementById('alon-sponsor-ded-type')?.value || 'לעילוי נשמת';
  const dedText = document.getElementById('alon-sponsor-ded-text')?.value?.trim() || 'ר׳ ישראל בן אברהם ז״ל (דוגמה)';
  const donor = document.getElementById('alon-sponsor-donor')?.value?.trim() || '';
  const p = getAlonSponsorPricingClient(targetPage, issues);
  const alon = registeredAlonim.find((a) => a.alonId === alonId);
  const slot = alon?.dedicationSlot || { placement: 'page1_top', style: 'royal-gold', label: 'ראש עמוד 1 (מתחת לכותרת העלון)' };

  // Render live page availability & queue position!
  const availBox = document.getElementById('alon-sponsor-availability-box');
  let queueNote = `מקומך המשוער בתור: #${(alon?.pendingCount || 0) + 1}`;
  if (availBox) {
    if (alon && Array.isArray(alon.pageAvailability)) {
      availBox.classList.remove('hidden');
      const freeThisWeek = alon.pageAvailability.filter((x) => x.remainingThisWeek > 0);
      const selectedPgInfo = p.targetPage !== 'full_issue' ? alon.pageAvailability.find((x) => x.page === p.targetPage) : null;
      const isSelectedFullThisWeek = Boolean(selectedPgInfo && weekOffset === 0 && selectedPgInfo.remainingThisWeek <= 0);
      queueNote = isSelectedFullThisWeek
        ? `עמוד ${p.targetPage} מלא השבוע! ייכנס אוטומטית לתור של שבוע הבא (#${selectedPgInfo.usedNextWeek + 1})`
        : `מקומך בתור ל${weekOffset === 1 ? 'שבוע הבא' : 'שבוע זה'}: #${(alon.pendingCount || 0) + 1}`;

      availBox.innerHTML = `
        <div class="font-extrabold text-midnight flex flex-wrap items-center justify-between gap-1">
          <span>📅 זמינות עמודים ב"${escapeHtml(alon.newsletterName)}" (מאת ${escapeHtml(alon.authorName || 'העורך')}):</span>
          <span class="text-gold-amber">${queueNote}</span>
        </div>
        <div class="flex flex-wrap gap-1.5 pt-1">
          ${alon.pageAvailability
            .map(
              (pg) => `<span class="px-2 py-0.5 rounded-lg border font-bold ${
                pg.remainingThisWeek > 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
              }">עמ׳ ${pg.page} (₪${pg.price}): ${pg.remainingThisWeek > 0 ? `פנויים ${pg.remainingThisWeek}/${pg.maxPerPage}` : 'מלא השבוע (פנוי לשבוע הבא)'}</span>`,
            )
            .join('')}
        </div>
        ${
          isSelectedFullThisWeek && freeThisWeek.length > 0
            ? `<div class="text-amber-800 font-bold">💡 עמודים שעדיין פנויים לשבוע הזה: ${freeThisWeek.map((x) => `עמוד ${x.page} (₪${x.price})`).join(', ')}</div>`
            : ''
        }`;
    } else {
      availBox.classList.add('hidden');
    }
  }

  const previewEl = document.getElementById('alon-sponsor-visual-preview');
  if (previewEl) {
    const themeCls =
      slot.style === 'classic-frame'
        ? 'bg-[#FDF8EE] text-midnight border-2 border-double border-gold'
        : slot.style === 'torah-blue'
          ? 'bg-blue-50 text-blue-950 border-2 border-blue-400'
          : 'bg-midnight text-gold-light border-2 border-gold';
    previewEl.innerHTML = `
      <div class="text-[11px] font-bold text-slate-500 mb-1">👁️ הצצה מקדימה בעלון "${escapeHtml(alon?.newsletterName || 'הנבחר')}" (${p.label}):</div>
      <div class="rounded-2xl p-3 text-center space-y-1 ${themeCls}">
        <div class="text-[10px] font-extrabold opacity-80">🕯️ ${escapeHtml(dedType)}</div>
        <div class="font-torah text-base font-bold">${escapeHtml(dedText)}${donor ? ` • נתרם ע״י ${escapeHtml(donor)}` : ''}</div>
      </div>`;
  }

  // Clean price summary WITHOUT displaying platform commission to donor, WITH queue position!
  const el = document.getElementById('alon-sponsor-price-preview');
  if (el) {
    el.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div class="space-y-0.5">
          <div class="font-bold text-midnight">${p.label} × ${p.issues} ${p.issues === 1 ? 'גיליון' : 'גיליונות'}${p.discPct ? ` (כולל ${p.discPct}% הנחה)` : ''}</div>
          <div class="text-[11px] text-emerald-700 font-semibold">${queueNote}</div>
        </div>
        <div class="text-2xl font-extrabold text-midnight">₪${p.total}</div>
      </div>`;
  }
}

export async function submitAlonSponsorship(ev) {
  ev?.preventDefault();
  const alonId = document.getElementById('alon-sponsor-target-select')?.value || '';
  const donorName = document.getElementById('alon-sponsor-donor')?.value?.trim() || store.authUser?.name || 'נדבן';
  const dedicationType = document.getElementById('alon-sponsor-ded-type')?.value || 'לעילוי נשמת';
  const dedicationText = document.getElementById('alon-sponsor-ded-text')?.value?.trim() || '';
  const targetPage = document.getElementById('alon-sponsor-scope')?.value || '1';
  const weekOffset = Number(document.getElementById('alon-sponsor-week')?.value) || 0;
  const issuesCount = Number(document.getElementById('alon-sponsor-issues')?.value) || 1;

  if (!alonId || !dedicationText) {
    showToast('בחר עלון אמיתי מהרשימה והזן את פרטי ההקדשה', 'error');
    return;
  }

  try {
    const res = await fetch('/api/alon-sponsors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sponsor',
        alonId,
        donorName,
        dedicationType,
        dedicationText,
        targetPage,
        weekOffset,
        issuesCount,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה ביצירת ההקדשה לעלון');

    closeSponsorAlonModal();
    await loadAlonSponsorsQueue();
    showToast(
      `תזכו למצוות! ההקדשה לעלון נרשמה בתור ל-${issuesCount} ${issuesCount === 1 ? 'גיליון' : 'גיליונות'} (₪${data.pricing?.totalPriceIls || ''}) ותוטמע אוטומטית בגיליון הבא!`,
      'success',
    );
  } catch (err) {
    showToast(err.message || 'שגיאה בשמירת הקדשת העלון', 'error');
  }
}

export function openAlonPostDraftModal() {
  const modal = document.getElementById('alon-post-draft-modal');
  const infoEl = document.getElementById('alon-post-draft-cost-info');
  if (!modal) return;

  const hasFullSponsorCover = pendingAlonSponsors.length > 0 && pendingAlonSponsors[0].fullCover;
  const partialCredit = pendingAlonSponsors.length > 0 ? pendingAlonSponsors[0].creditIls : 0;
  const credits = Number(store.alonCredits) || 0;
  const remainingAfter = hasFullSponsorCover ? credits : Math.max(0, credits - 1);

  if (infoEl) {
    infoEl.innerHTML = `
      <div class="grid grid-cols-2 gap-2.5 text-center">
        <div class="p-3 rounded-2xl bg-gold-soft border border-gold-border">
          <div class="text-[11px] text-slate-600 font-bold">עלות ייצוא הגיליון</div>
          <div class="text-lg font-extrabold text-midnight mt-0.5">${
            hasFullSponsorCover
              ? '₪0 (מכוסה ע״י הקדשה!)'
              : credits > 0
                ? '1 קרדיט גיליון'
                : partialCredit > 0
                  ? `₪${Math.max(0, 19 - partialCredit)} (אחרי זיכוי הקדשה)`
                  : '₪19 (גיליון בודד)'
          }</div>
        </div>
        <div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
          <div class="text-[11px] text-emerald-800 font-bold">יתרה לאחר הייצוא</div>
          <div class="text-lg font-extrabold text-emerald-700 mt-0.5">${remainingAfter} גיליונות</div>
        </div>
      </div>`;
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeAlonPostDraftModal() {
  const modal = document.getElementById('alon-post-draft-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function renderAlonBuilderUI() {
  const cfg = store.alonConfig;
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const palette = resolveAlonPalette(cfg);

  // Security: Auto-bind Alon weekly owner ID ONLY when actually logged in! Never leak old emails when logged out!
  if (isUserLoggedIn() && (store.authUser.email || store.authUser.phone)) {
    cfg.ownerContact = store.authUser.email || store.authUser.phone;
  } else {
    cfg.ownerContact = '';
  }
  const autoBadge = document.getElementById('alon-auto-owner-badge');
  if (autoBadge) {
    autoBadge.textContent = cfg.ownerContact
      ? `✓ מזוהה אוטומטית מהחשבון שלך: ${cfg.ownerContact}`
      : 'התחבר לחשבון שלך כדי לשמור את העלון השבועי אוטומטית';
  }
  const saveBadge = document.getElementById('alon-save-mode-badge');
  if (saveBadge) {
    saveBadge.classList.add('hidden');
    saveBadge.textContent = '';
  }
  document.getElementById('alon-returning-owner-banner')?.classList.add('hidden');

  loadAlonSponsorsQueue();

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };

  setVal('alon-owner-contact-input', cfg.ownerContact);
  setVal('alon-name-input', cfg.newsletterName);
  setVal('alon-subtitle-input', cfg.subtitle);
  setVal('alon-community-input', cfg.communityName);
  setVal('alon-issue-input', cfg.issueNumber);
  setVal('alon-dedication-type', cfg.dedicationType);
  setVal('alon-dedication-text', cfg.dedicationText);
  setVal('alon-weekly-direction', cfg.weeklyDirection);
  setVal('alon-prayer-times', cfg.prayerTimes);

  // Page size pills (A4, A5, B5, A3)
  document.querySelectorAll('[data-alon-size]').forEach((btn) => {
    const active = btn.getAttribute('data-alon-size') === (cfg.pageSize || 'A4');
    btn.className = active
      ? 'px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold/50 transition'
      : 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });

  // Sync live color pickers
  setVal('alon-color-primary', palette.primary);
  setVal('alon-color-accent', palette.accent);
  setVal('alon-color-soft', palette.accentSoft);

  // Sync manual article & image block page dropdowns
  const pageOptionsHtml = Array.from({ length: pageCount }, (_, i) => i + 1)
    .map((p) => `<option value="${p}">עמוד ${p}${p === 1 ? ' (שער)' : p === pageCount && pageCount > 1 ? ' (גב)' : ''}</option>`)
    .join('');
  const manualPageSel = document.getElementById('manual-art-page');
  if (manualPageSel) manualPageSel.innerHTML = pageOptionsHtml;
  const imgPageSel = document.getElementById('alon-img-block-page');
  if (imgPageSel) imgPageSel.innerHTML = pageOptionsHtml;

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

  // Inspiration Presets Strip
  const inspoGrid = document.getElementById('alon-inspiration-grid');
  if (inspoGrid) {
    inspoGrid.innerHTML = ALON_INSPIRATION_PRESETS.map((p) => {
      const tpl = ALON_TEMPLATES[p.templateId] || ALON_TEMPLATES['classic-gold'];
      return `
        <button type="button" data-alon-preset="${p.id}" class="text-right p-3.5 rounded-2xl bg-white hover:bg-gold-soft/50 border border-slate-200 hover:border-gold transition flex flex-col justify-between gap-2 shadow-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-midnight">${escapeHtml(p.name)}</span>
            <span class="w-3 h-3 rounded-full shrink-0" style="background:${tpl.primary}"></span>
          </div>
          <div class="text-[11px] text-slate-500 leading-snug">${escapeHtml(p.desc)}</div>
          <span class="text-[11px] font-bold text-gold-amber inline-flex items-center gap-1">לחץ להגדלה ודפדוף בהדמיה ←</span>
        </button>
      `;
    }).join('');
  }

  // Page count pills (1 to 6)
  document.querySelectorAll('[data-alon-pages]').forEach((btn) => {
    const active = Number(btn.getAttribute('data-alon-pages')) === pageCount;
    btn.className = active
      ? 'px-3 py-1.5 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold/50 transition'
      : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });

  // Template cards WITH live mini visual preview!
  const tplGrid = document.getElementById('alon-templates-grid');
  if (tplGrid) {
    tplGrid.innerHTML = Object.values(ALON_TEMPLATES)
      .map((tpl) => {
        const active = tpl.id === cfg.templateId;
        return `
        <button type="button" data-alon-template="${tpl.id}" class="text-right p-3 rounded-2xl border-2 transition space-y-2 ${
          active
            ? 'border-gold bg-gold-soft/70 shadow-sm'
            : 'border-slate-200 bg-white hover:border-gold/60'
        }">
          ${renderTemplateMiniPreviewHtml(tpl)}
          <div class="flex items-center justify-between gap-1">
            <span class="text-xs font-extrabold text-midnight">${escapeHtml(tpl.name)}</span>
            ${active ? '<span class="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">נבחר</span>' : ''}
          </div>
          <div class="text-[11px] text-slate-500 leading-snug">${escapeHtml(tpl.desc)}</div>
        </button>
      `;
      })
      .join('');
  }

  // Section checkboxes (built-in + custom free-text sections)
  const secGrid = document.getElementById('alon-sections-picker');
  if (secGrid) {
    secGrid.innerHTML = getAllAvailableSections()
      .map((sec) => {
        const checked = cfg.selectedSections.includes(sec.id);
        return `
        <div class="flex items-center justify-between gap-1.5 p-2.5 rounded-xl border transition ${
          checked ? 'bg-gold-soft/60 border-gold-border' : 'bg-white border-slate-200 hover:border-slate-300'
        }">
          <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
            <input type="checkbox" data-alon-section-toggle="${sec.id}" ${checked ? 'checked' : ''} class="accent-amber-600 shrink-0" />
            <span class="text-xs font-bold text-midnight truncate">${escapeHtml(sec.label)}</span>
          </label>
          ${
            sec.isCustom
              ? `<button type="button" data-remove-custom-sec="${sec.id}" class="text-slate-400 hover:text-red-600 text-xs font-bold px-1" title="הסר מדור">&times;</button>`
              : ''
          }
        </div>
      `;
      })
      .join('');
  }

  renderAlonCitiesPreview();
  renderLiveA4Canvas();
  updateBalanceUI();
}

/**
 * Renders the Canva-like Interactive Page Board (Pages 1..N) with Drag & Drop!
 */
export function renderGeneratedAlonSections() {
  const container = document.getElementById('alon-review-container');
  const exportBar = document.getElementById('alon-export-bar');
  const colorBar = document.getElementById('alon-live-color-bar');
  const cfg = store.alonConfig;
  const sections = cfg.generatedSections || [];
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const palette = resolveAlonPalette(cfg);

  if (!container) return;

  if (sections.length === 0) {
    container.innerHTML = `
      <div class="text-center py-12 px-4 bg-alabaster rounded-3xl border border-dashed border-slate-300 space-y-2">
        <i data-lucide="layout-template" class="w-9 h-9 text-gold-amber mx-auto opacity-75"></i>
        <div class="text-sm font-bold text-midnight">סטודיו העימוד מוכן ליצירה</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          לחץ על <strong>"צור טיוטת עלון ב-AI"</strong> או הוסף <strong>מאמר מוכן משלך</strong>. לאחר היצירה תוכל לגרור כל מאמר לכל עמוד, לשנות צבעים, לבחור טורים ולצפות בתצוגה מקדימה חיה!
        </p>
      </div>
    `;
    exportBar?.classList.add('hidden');
    colorBar?.classList.add('hidden');
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  exportBar?.classList.remove('hidden');
  colorBar?.classList.remove('hidden');

  const approvedCount = sections.filter((s) => s.approved).length;
  const statusEl = document.getElementById('alon-approval-status');
  if (statusEl) {
    statusEl.textContent = `${pageCount} עמודים | ${sections.length} מדורים (${approvedCount} מאושרים)`;
  }

  // Ensure every section has valid page (1..pageCount) and layoutStyle
  sections.forEach((sec, idx) => {
    if (!sec.page || sec.page < 1 || sec.page > pageCount) {
      sec.page = Math.min(pageCount, Math.max(1, Math.ceil(((idx + 1) / sections.length) * pageCount)));
    }
    if (!sec.layoutStyle) {
      sec.layoutStyle = sec.id === 'kids_quiz' || sec.id === 'vort_table' ? 'boxed' : 'two-col';
    }
  });

  // Render Page Drop Zones (1..pageCount)
  const pageBoardsHtml = [];
  for (let p = 1; p <= pageCount; p++) {
    const pageItems = sections
      .map((sec, globalIdx) => ({ sec, globalIdx }))
      .filter((item) => Number(item.sec.page) === p);

    const pageLabel =
      p === 1
        ? `עמוד 1 (שער העלון + כותרת והקדשה)`
        : p === pageCount
          ? `עמוד ${p} (גב העלון + זמני שבת ותפילות)`
          : `עמוד ${p} (עמוד פנים)`;

    pageBoardsHtml.push(`
      <div
        data-alon-page-zone="${p}"
        class="rounded-3xl border-2 border-dashed p-4 space-y-3 transition bg-slate-50/70"
        style="border-color: ${palette.accent}66"
      >
        <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded-xl text-xs font-extrabold text-white" style="background:${palette.primary}">עמוד ${p}</span>
            <span class="text-xs font-bold text-slate-600">${pageLabel}</span>
          </div>
          <span class="text-[11px] text-slate-400 font-semibold">${pageItems.length} מדורים (גרור לכאן להעברה)</span>
        </div>

        <div class="space-y-3 min-h-[64px]">
          ${
            pageItems.length === 0
              ? `<div class="text-center py-6 text-xs text-slate-400 bg-white/70 rounded-2xl border border-dashed border-slate-200">גרור לכאן מדור מעמוד אחר או שנה את מספר העמוד בכרטיס המדור</div>`
              : pageItems
                  .map(({ sec, globalIdx }) => {
                    if (sec.type === 'image') {
                      return `
            <div
              draggable="true"
              data-alon-drag-idx="${globalIdx}"
              class="bg-white rounded-2xl border-2 border-gold-border p-4 shadow-soft space-y-3 cursor-grab active:cursor-grabbing transition hover:shadow-md"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-1 min-w-[160px]">
                  <span title="גרור להזזה" class="text-slate-400 hover:text-midnight cursor-grab"><i data-lucide="grip-vertical" class="w-4 h-4"></i></span>
                  <span class="px-2 py-0.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold shrink-0">תמונה</span>
                  <input
                    type="text"
                    data-alon-edit-title="${globalIdx}"
                    value="${escapeHtml(sec.title || '')}"
                    placeholder="כיתוב מתחת לתמונה (אופציונלי)"
                    class="text-xs font-bold text-midnight bg-transparent border-b border-slate-200 focus:border-gold focus:outline-none flex-1 min-w-0"
                  />
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <select data-alon-move-page="${globalIdx}" aria-label="בחר עמוד לתמונה" class="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-midnight">
                    ${Array.from({ length: pageCount }, (_, i) => i + 1)
                      .map((num) => `<option value="${num}" ${Number(sec.page) === num ? 'selected' : ''}>עמוד ${num}</option>`)
                      .join('')}
                  </select>
                  <select data-alon-img-size="${globalIdx}" aria-label="גודל תמונה" class="px-2 py-1 rounded-lg bg-gold-soft border border-gold-border text-[11px] font-bold text-midnight">
                    <option value="small" ${sec.imageSize === 'small' ? 'selected' : ''}>גודל קטן (38%)</option>
                    <option value="medium" ${sec.imageSize === 'medium' || !sec.imageSize ? 'selected' : ''}>גודל בינוני (62%)</option>
                    <option value="large" ${sec.imageSize === 'large' ? 'selected' : ''}>גודל רחב (85%)</option>
                    <option value="full" ${sec.imageSize === 'full' ? 'selected' : ''}>רוחב מלא (100%)</option>
                  </select>
                  <select data-alon-img-align="${globalIdx}" aria-label="יישור תמונה" class="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                    <option value="center" ${sec.imageAlign === 'center' || !sec.imageAlign ? 'selected' : ''}>מרכז</option>
                    <option value="right" ${sec.imageAlign === 'right' ? 'selected' : ''}>ימין</option>
                    <option value="left" ${sec.imageAlign === 'left' ? 'selected' : ''}>שמאל</option>
                  </select>
                  <button type="button" data-alon-reorder="${globalIdx}|up" title="הזז למעלה" class="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"><i data-lucide="arrow-up" class="w-3.5 h-3.5"></i></button>
                  <button type="button" data-alon-reorder="${globalIdx}|down" title="הזז למטה" class="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"><i data-lucide="arrow-down" class="w-3.5 h-3.5"></i></button>
                  <button type="button" data-alon-delete="${globalIdx}" title="מחק תמונה" class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                </div>
              </div>
              <div class="bg-alabaster rounded-xl p-2 border border-slate-200 flex justify-center">
                <img src="${sec.imageDataUrl}" alt="${escapeHtml(sec.title || 'תמונה')}" class="max-h-36 object-contain rounded-lg" />
              </div>
            </div>
          `;
                    }
                    return `
            <div
              draggable="true"
              data-alon-drag-idx="${globalIdx}"
              class="bg-white rounded-2xl border-2 ${sec.approved ? 'border-emerald-400' : 'border-slate-200'} p-4 shadow-soft space-y-2.5 cursor-grab active:cursor-grabbing transition hover:shadow-md"
            >
              <!-- Card Top Controls -->
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-1 min-w-[180px]">
                  <span title="גרור להזזה" class="text-slate-400 hover:text-midnight cursor-grab"><i data-lucide="grip-vertical" class="w-4 h-4"></i></span>
                  <span class="px-2 py-0.5 rounded-lg text-white text-[11px] font-bold shrink-0" style="background:${palette.primary}">${escapeHtml(sec.tag)}</span>
                  <input
                    type="text"
                    data-alon-edit-title="${globalIdx}"
                    value="${escapeHtml(sec.title)}"
                    class="font-torah text-lg font-bold text-midnight bg-transparent border-b border-transparent focus:border-gold focus:outline-none flex-1 min-w-0"
                  />
                </div>

                <!-- Page & Layout Controls -->
                <div class="flex flex-wrap items-center gap-1.5">
                  <select data-alon-move-page="${globalIdx}" aria-label="בחר עמוד למאמר" class="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-midnight">
                    ${Array.from({ length: pageCount }, (_, i) => i + 1)
                      .map((num) => `<option value="${num}" ${Number(sec.page) === num ? 'selected' : ''}>עמוד ${num}</option>`)
                      .join('')}
                  </select>

                  <select data-alon-layout-style="${globalIdx}" aria-label="סגנון פריסה" class="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                    <option value="two-col" ${sec.layoutStyle === 'two-col' ? 'selected' : ''}>2 טורים</option>
                    <option value="one-col" ${sec.layoutStyle === 'one-col' ? 'selected' : ''}>טור אחד רחב</option>
                    <option value="boxed" ${sec.layoutStyle === 'boxed' ? 'selected' : ''}>תיבה מודגשת</option>
                  </select>

                  <button type="button" data-alon-reorder="${globalIdx}|up" title="הזז למעלה" class="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"><i data-lucide="arrow-up" class="w-3.5 h-3.5"></i></button>
                  <button type="button" data-alon-reorder="${globalIdx}|down" title="הזז למטה" class="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"><i data-lucide="arrow-down" class="w-3.5 h-3.5"></i></button>

                  <button
                    type="button"
                    data-alon-approve="${globalIdx}"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 ${
                      sec.approved ? 'bg-emerald-600 text-white' : 'bg-slate-100 hover:bg-emerald-50 text-slate-700 border border-slate-200'
                    }"
                  >
                    <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> ${sec.approved ? 'מאושר' : 'אשר'}
                  </button>

                  <button type="button" data-alon-delete="${globalIdx}" title="מחק מדור" class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                </div>
              </div>

              <!-- Editable Body -->
              <textarea
                rows="5"
                data-alon-edit-body="${globalIdx}"
                class="w-full p-3 rounded-xl border border-slate-200 font-torah text-base leading-relaxed text-midnight focus:border-gold focus:outline-none"
                style="background:${sec.layoutStyle === 'boxed' ? palette.accentSoft : '#FCFBF9'}"
              >${escapeHtml(sec.content)}</textarea>

              <!-- AI Single-Section Regenerate Bar -->
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  id="alon-regen-note-${globalIdx}"
                  placeholder="הוראה לשיפור מדור זה (למשל: קצר יותר, הוסף מקור, סגנון חסידי...)"
                  class="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-gold focus:outline-none"
                />
                <button
                  type="button"
                  data-alon-regen="${globalIdx}"
                  class="px-3 py-1.5 rounded-xl bg-gold-soft hover:bg-gold/20 border border-gold-border text-xs font-bold text-midnight shrink-0 flex items-center justify-center gap-1 transition"
                >
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-gold-amber"></i> שפר / צור מחדש ב-AI
                </button>
              </div>
            </div>
          `;
                  })
                  .join('')
          }
        </div>
      </div>
    `);
  }

  container.innerHTML = pageBoardsHtml.join('\n');
  attachDragAndDropHandlers(container);
  if (window.lucide) window.lucide.createIcons();
}

function attachDragAndDropHandlers(container) {
  container.querySelectorAll('[data-alon-drag-idx]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      draggedSectionIdx = Number(card.getAttribute('data-alon-drag-idx'));
      card.classList.add('opacity-50');
      e.dataTransfer.effectAllowed = 'move';
    });

    card.addEventListener('dragend', () => {
      draggedSectionIdx = null;
      card.classList.remove('opacity-50');
      container.querySelectorAll('[data-alon-page-zone]').forEach((z) => z.classList.remove('bg-gold-soft/50'));
    });

    card.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetIdx = Number(card.getAttribute('data-alon-drag-idx'));
      if (draggedSectionIdx === null || draggedSectionIdx === targetIdx) return;

      const list = store.alonConfig.generatedSections;
      const [moved] = list.splice(draggedSectionIdx, 1);
      const targetSec = list[targetIdx > draggedSectionIdx ? targetIdx - 1 : targetIdx];
      moved.page = targetSec ? targetSec.page : moved.page;
      const insertAt = targetIdx > draggedSectionIdx ? targetIdx : targetIdx;
      list.splice(insertAt, 0, moved);

      persistState();
      renderGeneratedAlonSections();
      showToast(`המדור הועבר לעמוד ${moved.page}!`, 'info');
    });
  });

  container.querySelectorAll('[data-alon-page-zone]').forEach((zone) => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('bg-gold-soft/50');
    });
    zone.addEventListener('dragleave', () => {
      zone.classList.remove('bg-gold-soft/50');
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('bg-gold-soft/50');
      if (draggedSectionIdx === null) return;
      const targetPage = Number(zone.getAttribute('data-alon-page-zone'));
      const sec = store.alonConfig.generatedSections?.[draggedSectionIdx];
      if (sec && targetPage >= 1) {
        sec.page = targetPage;
        persistState();
        renderGeneratedAlonSections();
        showToast(`המדור הועבר לעמוד ${targetPage}!`, 'info');
      }
    });
  });
}

export function reorderAlonSection(idx, dir) {
  const list = store.alonConfig.generatedSections || [];
  const swapWith = dir === 'up' ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= list.length) return;
  const tmp = list[idx];
  list[idx] = list[swapWith];
  list[swapWith] = tmp;
  persistState();
  renderGeneratedAlonSections();
}

export function updateAlonCustomColor(key, value) {
  store.alonConfig.customColors = {
    ...(store.alonConfig.customColors || {}),
    [key]: value,
  };
  persistState();
  renderLiveA4Canvas();
}

export function resetAlonColorsToTemplate() {
  store.alonConfig.customColors = { primary: '', accent: '', accentSoft: '' };
  persistState();
  renderAlonBuilderUI();
  showToast('הצבעים אופסו לצבעי התבנית המקורית', 'info');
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
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const allSections = getAllAvailableSections();
  const chosenCatalog = allSections.filter((s) => cfg.selectedSections.includes(s.id));

  if (chosenCatalog.length < 1) {
    showToast('בחר לפחות מדור אחד (או הוסף מדור חופשי) ליצירת העלון', 'error');
    return;
  }

  if (!enforcePendingAlonDedication()) return;

  const btn = document.getElementById('btn-generate-alon');
  const overlay = document.getElementById('alon-loading-box');
  if (btn) btn.disabled = true;
  renderLoadingDedicationSlot('alon-loading-dedication', 'alon-pro');
  overlay?.classList.remove('hidden');

  try {
    const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
    const profileCtx = getStyleAndGlossaryPromptContext();

    const sectionsSpec = chosenCatalog
      .map((s, i) => `${i + 1}. id="${s.id}", tag="${s.tag}": ${s.promptGuide}`)
      .join('\n');

    const prompt = `צור טיוטה מלאה ומושקעת לעלון שבת חרדי בן ${pageCount} עמודים בשם "${cfg.newsletterName}" עבור ${parasha}.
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
            text: `אתה עורך ראשי של עלוני שבת תורניים וחרדיים מהשורה הראשונה. החזר מערך JSON תקין בלבד ללא מקפים ארוכים.${profileCtx}`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 4096,
      },
    };

    const { text } = await callGeminiAPI(payload, { taskType: 'alon', qualityMode: 'balanced' });
    const parsed = extractJsonArray(text);

    if (!parsed || parsed.length === 0) {
      throw new Error('לא הצלחנו לפענח את מבנה המדורים מה-AI. נסה שוב.');
    }

    const existingManual = (cfg.blocks || []).filter((b) => b.isManual);
    const totalCount = parsed.length;
    const generated = parsed.map((item, idx) => {
      const meta = chosenCatalog[idx] || chosenCatalog.find((c) => c.id === item.id) || {};
      const autoPage =
        pageCount === 1
          ? 1
          : idx === 0
            ? 1
            : Math.min(pageCount, Math.max(2, Math.ceil(((idx + 1) / totalCount) * Math.max(2, pageCount - (pageCount >= 4 ? 1 : 0)))));
      return {
        id: item.id || meta.id || makeBlockId('sec'),
        type: 'article',
        tag: stripLongDashes(item.tag || meta.tag || 'מדור שבועי'),
        title: stripLongDashes(item.title || meta.label || parasha),
        content: stripLongDashes(item.content || ''),
        page: autoPage,
        layoutStyle: (item.id || meta.id) === 'kids_quiz' || (item.id || meta.id) === 'vort_table' ? 'one-col' : 'two-col',
        frameStyle: (item.id || meta.id) === 'kids_quiz' || (item.id || meta.id) === 'vort_table' ? 'filled' : 'none',
        approved: true,
        isManual: false,
      };
    });

    cfg.generatedSections = generated;
    cfg.blocks = buildBlocksFromSections(cfg, [...generated, ...existingManual]);
    persistState();
    renderLiveA4Canvas();
    document.querySelector('[data-alon-studio-tab="canvas"]')?.click();
    document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
    showToast(`העלון ל${parasha} נוצר בהצלחה!`, 'success');
    openAlonPostDraftModal();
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
  const meta = getAllAvailableSections().find((s) => s.id === sec.id);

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

export function openAlonLivePreview() {
  syncAlonFormToStore();
  const cfg = store.alonConfig;
  const hasContent = (cfg.blocks && cfg.blocks.length > 0) || (cfg.generatedSections && cfg.generatedSections.length > 0);
  if (!hasContent) {
    showToast('צור תחילה טיוטת עלון או בחר עיצוב השראה', 'error');
    return;
  }

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const html = buildMultiPageAlonHtml({
    config: cfg,
    parasha,
    cities: store.shabbatCities,
    isPreview: true,
  });

  const modal = document.getElementById('alon-preview-modal');
  const iframe = document.getElementById('alon-preview-iframe');
  if (iframe) iframe.srcdoc = html;
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function closeAlonLivePreview() {
  const modal = document.getElementById('alon-preview-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function exportApprovedAlonPdf() {
  syncAlonFormToStore();
  if (!enforcePendingAlonDedication()) return;

  const cfg = store.alonConfig;
  const hasContent = (cfg.blocks && cfg.blocks.length > 0) || (cfg.generatedSections && cfg.generatedSections.length > 0);
  if (!hasContent) {
    showToast('צור תחילה טיוטת עלון שבת או הוסף מאמר', 'error');
    return;
  }

  const activeSponsor = pendingAlonSponsors.length > 0 ? pendingAlonSponsors[0] : null;
  const isCoveredBySponsor = Boolean(activeSponsor?.fullCover);

  if (!isCoveredBySponsor && store.alonCredits < 1 && !store.paymentMethodConnected) {
    showToast('להורדת ה-PDF המוכן להדפסה יש לחבר אמצעי תשלום או לרכוש חבילת גיליונות!', 'error');
    openCheckoutModal('תוסף עלון שבת PRO (4 גיליונות בחודש)', 0, 0, 49, 4);
    return;
  }

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  if (!isCoveredBySponsor && store.alonCredits > 0) {
    store.alonCredits = Math.max(0, store.alonCredits - 1);
  }
  if (activeSponsor) {
    fetch('/api/alon-sponsors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'consume', sponsorIds: [activeSponsor.id], ownerId: getActiveOwnerId() }),
    }).catch(() => {});
    pendingAlonSponsors = pendingAlonSponsors.filter((s) => s.id !== activeSponsor.id);
  }
  closeAlonPostDraftModal();
  persistState();
  updateBalanceUI();

  const summaryText = (cfg.blocks || cfg.generatedSections || [])
    .filter((b) => b.content || b.title)
    .map((s) => `## [עמוד ${s.page}] ${s.tag || s.type}: ${s.title || ''}\n${s.content || ''}`)
    .join('\n\n');
  addToHistory(`${cfg.newsletterName} | גיליון ${cfg.issueNumber} (${parasha})`, summaryText, 'עלון שבת PRO');

  closeAlonLivePreview();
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
  store.alonConfig.blocks = [];
  persistState();
  renderAlonBuilderUI();
  showToast(`מוכן לשבוע הבא! גיליון מס׳ ${store.alonConfig.issueNumber} (כל המיתוג והזמנים נשמרו).`, 'success');
}
