/**
 * Live WYSIWYG A4 Canva-like Shabbat Alon Editor + AI Design/Content/Layout Advisor.
 * Renders real proportional A4 sheets directly on screen where EVERY block
 * (masthead, dedication, headings, articles, images, Shabbat times, prayer times)
 * can be edited inline, dragged to any page/position, framed, resized, or removed.
 */

import { getHebrewDateInfo } from '../config/constants.js';
import { callGeminiAPI } from '../services/api.js';
import {
  autoBalanceBlocks,
  buildBlocksFromSections,
  createDedicationBlock,
  createHeadingBlock,
  createMastheadBlock,
  createPrayerTimesBlock,
  createShabbatTimesBlock,
  estimatePageFillPercent,
  makeBlockId,
} from '../services/alon-blocks.js';
import { resolveAlonPalette } from '../services/alon-pdf-generator.js';
import { compressImageForOcr } from '../services/doc-parser.js';
import { persistState, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

let draggedBlockId = null;
let activeCanvasPage = 1; // 0 = show all pages, 1..N = focus page

const IMAGE_SIZE_PCT = {
  small: 38,
  medium: 62,
  large: 85,
  full: 100,
};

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

export function ensureCanvasBlocks() {
  const cfg = store.alonConfig;
  if (!Array.isArray(cfg.blocks) || cfg.blocks.length === 0) {
    if (Array.isArray(cfg.generatedSections) && cfg.generatedSections.length > 0) {
      cfg.blocks = buildBlocksFromSections(cfg, cfg.generatedSections);
      persistState();
    }
  }
  return cfg.blocks || [];
}

function getBlockFrameCss(style, palette) {
  if (style === 'thin') return `border: 1.5px solid ${palette.border}; border-radius: 10px; padding: 10px 12px;`;
  if (style === 'double') return `border: 3px double ${palette.accent}; border-radius: 10px; padding: 10px 12px;`;
  if (style === 'filled') return `background: ${palette.accentSoft}; border: 1.5px solid ${palette.accent}; border-radius: 10px; padding: 10px 13px;`;
  return 'padding: 4px 2px;';
}

function getPageFrameCss(frameStyle, palette) {
  if (frameStyle === 'none') return 'border: 1px solid #e2e8f0;';
  if (frameStyle === 'thin') return `border: 1.5px solid ${palette.accent};`;
  if (frameStyle === 'ornate') {
    return `border: 3px double ${palette.accent}; box-shadow: inset 0 0 0 3px #ffffff, inset 0 0 0 4.5px ${palette.border};`;
  }
  return `border: 3px double ${palette.accent};`;
}

function renderBlockToolbar(block, pageCount) {
  const typeNames = {
    masthead: 'כותרת שער',
    dedication: 'מסגרת הקדשה',
    heading: 'כותרת חופשית',
    article: 'מאמר / מדור',
    image: 'תמונה',
    shabbat_times: 'זמני שבת',
    prayer_times: 'זמני תפילות',
  };

  const extraControls =
    block.type === 'article'
      ? `
        <select data-cv-layout="${block.id}" class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-midnight">
          <option value="two-col" ${block.layoutStyle === 'two-col' ? 'selected' : ''}>2 טורים</option>
          <option value="one-col" ${block.layoutStyle === 'one-col' ? 'selected' : ''}>טור אחד</option>
        </select>
        <button type="button" data-cv-ai-improve="${block.id}" title="שפר והרחב מאמר ב-AI" class="px-1.5 py-0.5 rounded bg-gold-soft hover:bg-gold/25 border border-gold-border text-[10px] font-bold text-midnight">שפר ב-AI</button>
      `
      : block.type === 'image'
        ? `
          <select data-cv-img-size="${block.id}" class="px-1.5 py-0.5 rounded bg-gold-soft border border-gold-border text-[10px] font-bold text-midnight">
            <option value="small" ${block.imageSize === 'small' ? 'selected' : ''}>38%</option>
            <option value="medium" ${!block.imageSize || block.imageSize === 'medium' ? 'selected' : ''}>62%</option>
            <option value="large" ${block.imageSize === 'large' ? 'selected' : ''}>85%</option>
            <option value="full" ${block.imageSize === 'full' ? 'selected' : ''}>100%</option>
          </select>
          <select data-cv-img-align="${block.id}" class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold">
            <option value="center" ${!block.imageAlign || block.imageAlign === 'center' ? 'selected' : ''}>מרכז</option>
            <option value="right" ${block.imageAlign === 'right' ? 'selected' : ''}>ימין</option>
            <option value="left" ${block.imageAlign === 'left' ? 'selected' : ''}>שמאל</option>
          </select>
        `
        : '';

  return `
    <div class="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1 bg-slate-100/95 border-b border-slate-200 rounded-t-lg text-[10px] font-sans select-none">
      <div class="flex items-center gap-1.5">
        <span class="cursor-grab text-slate-500 font-bold" title="גרור לכל מקום או עמוד">⠿</span>
        <span class="font-extrabold text-midnight">${typeNames[block.type] || 'אלמנט'}</span>
      </div>
      <div class="flex flex-wrap items-center gap-1">
        <select data-cv-page="${block.id}" aria-label="עמוד" class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-midnight">
          ${Array.from({ length: pageCount }, (_, i) => i + 1)
            .map((p) => `<option value="${p}" ${Number(block.page) === p ? 'selected' : ''}>עמ׳ ${p}</option>`)
            .join('')}
        </select>
        <select data-cv-frame="${block.id}" aria-label="מסגרת" class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
          <option value="none" ${block.frameStyle === 'none' ? 'selected' : ''}>ללא מסגרת</option>
          <option value="thin" ${block.frameStyle === 'thin' ? 'selected' : ''}>מסגרת דקה</option>
          <option value="double" ${block.frameStyle === 'double' ? 'selected' : ''}>מסגרת כפולה</option>
          <option value="filled" ${block.frameStyle === 'filled' ? 'selected' : ''}>רקע מלא</option>
        </select>
        ${extraControls}
        <button type="button" data-cv-move="${block.id}|up" title="הזז למעלה" class="px-1 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-200">▲</button>
        <button type="button" data-cv-move="${block.id}|down" title="הזז למטה" class="px-1 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-200">▼</button>
        <button type="button" data-cv-delete="${block.id}" title="הסר אלמנט זה מהעלון" class="px-1.5 py-0.5 rounded bg-red-50 hover:bg-red-100 text-red-700 font-bold">✕</button>
      </div>
    </div>
  `;
}

function renderLiveBlockBody(block, { config, palette, parasha, hebrewDate, displayCities }) {
  const frameCss = getBlockFrameCss(block.frameStyle, palette);

  if (block.type === 'masthead') {
    return `
      <div class="rounded-xl p-4 text-center flex items-center justify-between gap-3" style="background:${palette.primary}; color:#ffffff; border-bottom: 4px solid ${palette.accent};">
        ${config.logoDataUrl ? `<img src="${config.logoDataUrl}" alt="לוגו" class="w-14 h-14 object-contain bg-white rounded-lg p-1 shrink-0" />` : ''}
        <div class="flex-1">
          <div class="text-[11px] font-sans font-bold text-amber-200 mb-0.5">בס"ד | ${escapeHtml(parasha)} | גיליון מס׳ ${escapeHtml(String(config.issueNumber || 1))} | ${escapeHtml(hebrewDate)}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|title" class="font-torah text-3xl sm:text-4xl font-black leading-tight focus:outline-none focus:ring-2 focus:ring-amber-300 rounded px-1">${escapeHtml(block.title || config.newsletterName)}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|subtitle" class="text-xs font-sans opacity-90 mt-1 focus:outline-none focus:ring-1 focus:ring-amber-300 rounded px-1">${escapeHtml(block.subtitle || '')}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|communityName" class="text-[11px] font-sans font-semibold text-amber-200 mt-0.5 focus:outline-none rounded px-1">${escapeHtml(block.communityName || '')}</div>
        </div>
      </div>
    `;
  }

  if (block.type === 'dedication') {
    return `
      <div class="text-center" style="${frameCss} background:${palette.accentSoft};">
        <div contenteditable="true" data-cv-edit="${block.id}|dedicationType" class="text-xs font-sans font-extrabold focus:outline-none" style="color:${palette.accent}">${escapeHtml(block.dedicationType || 'לעילוי נשמת')}</div>
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="font-torah text-base font-bold mt-0.5 focus:outline-none" style="color:${palette.primary}">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  }

  if (block.type === 'heading') {
    return `
      <div class="text-center" style="${frameCss} background:${palette.accentSoft};">
        <span contenteditable="true" data-cv-edit="${block.id}|tag" class="inline-block px-2.5 py-0.5 rounded text-[10px] font-sans font-bold text-white mb-1 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.tag || 'מדור מיוחד')}</span>
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="font-torah text-xl font-black focus:outline-none" style="color:${palette.primary}">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  }

  if (block.type === 'image') {
    const pct = IMAGE_SIZE_PCT[block.imageSize] || 62;
    const justify = block.imageAlign === 'right' ? 'items-start' : block.imageAlign === 'left' ? 'items-end' : 'items-center';
    return `
      <div class="flex flex-col ${justify}" style="${frameCss}">
        <img src="${block.imageDataUrl}" alt="${escapeHtml(block.title || 'תמונה')}" style="width:${pct}%" class="max-h-72 object-contain rounded-lg border border-slate-200" />
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="text-xs font-sans font-semibold text-slate-600 mt-1.5 text-center focus:outline-none px-2">${escapeHtml(block.title || 'לחץ להוספת כיתוב לתמונה')}</div>
      </div>
    `;
  }

  if (block.type === 'shabbat_times') {
    return `
      <div class="overflow-hidden rounded-xl" style="${frameCss} padding:0;">
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="text-xs font-sans font-extrabold text-white text-center py-1.5 px-3 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.title || 'זמני כניסת ויציאת שבת קודש')} | ${escapeHtml(parasha)}</div>
        <table class="w-full text-xs font-sans text-center border-collapse">
          <thead>
            <tr style="background:${palette.accentSoft}; color:${palette.primary}">
              <th class="py-1.5 px-2 border-b">עיר</th>
              <th class="py-1.5 px-2 border-b">הדלקת נרות</th>
              <th class="py-1.5 px-2 border-b">צאת השבת</th>
            </tr>
          </thead>
          <tbody>
            ${displayCities
              .map(
                (c) => `<tr><td class="py-1.5 px-2 border-b font-bold">${escapeHtml(c.name)}</td><td class="py-1.5 px-2 border-b">${escapeHtml(c.candles || '')}</td><td class="py-1.5 px-2 border-b">${escapeHtml(c.havdalah || '')}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (block.type === 'prayer_times') {
    return `
      <div class="overflow-hidden rounded-xl" style="${frameCss} padding:0;">
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="text-xs font-sans font-extrabold text-white text-center py-1.5 px-3 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.title || 'זמני תפילות ושיעורים')}</div>
        <div contenteditable="true" data-cv-edit="${block.id}|content" class="p-3 text-xs font-sans leading-relaxed whitespace-pre-wrap focus:outline-none">${escapeHtml(block.content || '')}</div>
      </div>
    `;
  }

  // Article block
  const twoColStyle =
    block.layoutStyle === 'two-col'
      ? `column-count: 2; column-gap: 18px; column-rule: 1px solid ${palette.border};`
      : '';

  return `
    <div style="${frameCss}">
      <span contenteditable="true" data-cv-edit="${block.id}|tag" class="inline-block px-2.5 py-0.5 rounded text-[10px] font-sans font-extrabold text-white mb-1 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.tag || 'מדור שבועי')}</span>
      <h3 contenteditable="true" data-cv-edit="${block.id}|title" class="font-torah text-lg sm:text-xl font-black pb-1 mb-2 focus:outline-none" style="color:${palette.primary}; border-bottom: 1.5px solid ${palette.border};">${escapeHtml(block.title || '')}</h3>
      <div contenteditable="true" data-cv-edit="${block.id}|content" class="font-torah text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap text-justify focus:outline-none" style="${twoColStyle}">${escapeHtml(block.content || '')}</div>
    </div>
  `;
}

export function renderLiveA4Canvas() {
  const container = document.getElementById('alon-review-container');
  const exportBar = document.getElementById('alon-export-bar');
  const toolbarBar = document.getElementById('alon-canvas-toolbar');
  const colorBar = document.getElementById('alon-live-color-bar');
  const cfg = store.alonConfig;
  const blocks = ensureCanvasBlocks();
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const palette = resolveAlonPalette(cfg);
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const { hebrewDate } = getHebrewDateInfo();

  if (!container) return;

  if (!blocks || blocks.length === 0) {
    container.innerHTML = `
      <div class="text-center py-12 px-4 bg-alabaster rounded-3xl border border-dashed border-slate-300 space-y-3">
        <i data-lucide="layout-template" class="w-10 h-10 text-gold-amber mx-auto opacity-80"></i>
        <div class="text-base font-bold text-midnight">עורך ה-A4 החי מוכן!</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          לחץ למעלה על <strong>"צור טיוטת עלון ב-AI"</strong> או בחר אחד מ-<strong>עיצובי ההשראה</strong>, והעלון ייפתח כאן בדפי A4 אמיתיים שתוכל לכתוב עליהם, לגרור כל כותרת, מסגרת ותמונה ולהתאים הכל בלייב!
        </p>
      </div>
    `;
    exportBar?.classList.add('hidden');
    toolbarBar?.classList.add('hidden');
    colorBar?.classList.add('hidden');
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  exportBar?.classList.remove('hidden');
  toolbarBar?.classList.remove('hidden');
  colorBar?.classList.remove('hidden');

  // Sync page frame select & color pickers
  const frameSel = document.getElementById('alon-page-frame-select');
  if (frameSel) frameSel.value = cfg.pageFrameStyle || 'double-gold';

  const statusEl = document.getElementById('alon-approval-status');
  if (statusEl) statusEl.textContent = `${pageCount} עמודי A4 | ${blocks.length} אלמנטים (נשמר אוטומטית)`;

  // Render page filter pills (הצג הכל / עמוד 1..N)
  const filterBar = document.getElementById('alon-canvas-page-tabs');
  if (filterBar) {
    const tabs = [
      `<button type="button" data-cv-filter-page="0" class="px-3 py-1 rounded-xl text-xs font-bold transition ${activeCanvasPage === 0 ? 'bg-midnight text-gold-light' : 'bg-white text-slate-600 border border-slate-200'}">כל העמודים (${pageCount})</button>`,
    ];
    for (let p = 1; p <= pageCount; p++) {
      const fill = estimatePageFillPercent(blocks, p);
      tabs.push(
        `<button type="button" data-cv-filter-page="${p}" class="px-3 py-1 rounded-xl text-xs font-bold transition ${activeCanvasPage === p ? 'bg-midnight text-gold-light' : 'bg-white text-slate-600 border border-slate-200'}">עמוד ${p} <span class="opacity-75">(${fill}%)</span></button>`,
      );
    }
    filterBar.innerHTML = tabs.join('');
  }

  const fallbackCities = [
    { name: 'ירושלים', candles: '16:15', havdalah: '17:32' },
    { name: 'בני ברק / ת"א', candles: '16:33', havdalah: '17:34' },
    { name: 'חיפה', candles: '16:22', havdalah: '17:32' },
    { name: 'באר שבע', candles: '16:36', havdalah: '17:35' },
  ];
  const displayCities = store.shabbatCities?.length > 0 ? store.shabbatCities : fallbackCities;
  const pageFrameCss = getPageFrameCss(cfg.pageFrameStyle || 'double-gold', palette);

  const pagesToShow =
    activeCanvasPage >= 1 && activeCanvasPage <= pageCount
      ? [activeCanvasPage]
      : Array.from({ length: pageCount }, (_, i) => i + 1);

  const sheetsHtml = pagesToShow.map((p) => {
    const pageBlocks = blocks.filter((b) => Number(b.page) === p);
    const fillPct = estimatePageFillPercent(blocks, p);
    const fillBadgeClass =
      fillPct >= 65 && fillPct <= 105
        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
        : fillPct > 105
          ? 'bg-red-100 text-red-800 border-red-300'
          : 'bg-amber-100 text-amber-800 border-amber-300';
    const fillStatusText =
      fillPct >= 65 && fillPct <= 105
        ? `מילוי A4: ${fillPct}% (מאוזן מעולה)`
        : fillPct > 105
          ? `מילוי A4: ${fillPct}% (עמוס - כדאי להעביר אלמנט לעמוד אחר)`
          : `מילוי A4: ${fillPct}% (יש מקום לתוכן/תמונה)`;

    const hasMasthead = pageBlocks.some((b) => b.type === 'masthead');

    return `
      <div class="space-y-2">
        <!-- Sheet Meta Bar -->
        <div class="max-w-[820px] mx-auto flex flex-wrap items-center justify-between gap-2 px-2">
          <div class="flex items-center gap-2">
            <span class="px-3 py-1 rounded-xl text-xs font-extrabold text-white" style="background:${palette.primary}">דף A4 - עמוד ${p} מתוך ${pageCount}</span>
            <span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${fillBadgeClass}">${fillStatusText}</span>
          </div>
          <span class="text-[11px] text-slate-500 font-semibold">לחץ על כל טקסט לעריכה ישירה, או גרור כל אלמנט להעברה</span>
        </div>

        <!-- REAL A4 PROPORTIONAL LIVE SHEET -->
        <div
          data-cv-page-zone="${p}"
          class="max-w-[820px] mx-auto bg-white rounded-xl shadow-elevated p-4 sm:p-6 transition"
          style="min-height: 980px; display:flex; flex-direction:column;"
        >
          <div class="flex-1 flex flex-col p-4 sm:p-5 rounded-lg" style="${pageFrameCss}">
            ${
              !hasMasthead
                ? `<div class="flex justify-between text-[11px] font-sans text-slate-500 pb-1.5 mb-3" style="border-bottom: 2px solid ${palette.accent}">
                     <span><strong>${escapeHtml(cfg.newsletterName || 'אור השבת')}</strong> | גיליון ${escapeHtml(String(cfg.issueNumber || 1))}</span>
                     <span>${escapeHtml(parasha)} | ${escapeHtml(hebrewDate)}</span>
                     <span>עמוד ${p}</span>
                   </div>`
                : ''
            }

            <div class="flex-1 space-y-3">
              ${
                pageBlocks.length === 0
                  ? `<div class="h-64 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl text-slate-400 text-xs gap-2">
                       <span>עמוד ${p} ריק כרגע</span>
                       <span>גרור לכאן אלמנט מעמוד אחר או הוסף כותרת / מאמר / תמונה מהסרגל למעלה</span>
                     </div>`
                  : pageBlocks
                      .map(
                        (b) => `
                  <div
                    draggable="true"
                    data-cv-block-id="${b.id}"
                    class="rounded-xl border border-slate-200/90 hover:border-gold bg-white transition group"
                  >
                    ${renderBlockToolbar(b, pageCount)}
                    <div class="p-2.5">
                      ${renderLiveBlockBody(b, { config: cfg, palette, parasha, hebrewDate, displayCities })}
                    </div>
                  </div>
                `,
                      )
                      .join('')
              }
            </div>

            <div class="mt-4 pt-2 flex justify-between text-[10px] font-sans text-slate-500" style="border-top: 1.5px solid ${palette.border}">
              <span><strong>${escapeHtml(cfg.newsletterName || 'אור השבת')}</strong> | ${escapeHtml(parasha)}</span>
              <span>עמוד ${p} מתוך ${pageCount} | קול הספר AI</span>
            </div>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = sheetsHtml.join('\n');
  attachCanvasDragHandlers(container);
  if (window.lucide) window.lucide.createIcons();
}

function attachCanvasDragHandlers(container) {
  container.querySelectorAll('[data-cv-block-id]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      // Allow text selection inside contenteditable without hijacking drag unless dragging the card frame
      if (document.activeElement && card.contains(document.activeElement) && document.activeElement.isContentEditable) {
        return;
      }
      draggedBlockId = card.getAttribute('data-cv-block-id');
      card.classList.add('opacity-50');
      e.dataTransfer.effectAllowed = 'move';
    });

    card.addEventListener('dragend', () => {
      draggedBlockId = null;
      card.classList.remove('opacity-50');
      container.querySelectorAll('[data-cv-page-zone]').forEach((z) => z.classList.remove('ring-4', 'ring-gold/50'));
    });

    card.addEventListener('dragover', (e) => e.preventDefault());

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetId = card.getAttribute('data-cv-block-id');
      if (!draggedBlockId || draggedBlockId === targetId) return;

      const list = store.alonConfig.blocks;
      const fromIdx = list.findIndex((b) => b.id === draggedBlockId);
      const toIdx = list.findIndex((b) => b.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return;

      const targetPage = list[toIdx].page;
      const [moved] = list.splice(fromIdx, 1);
      moved.page = targetPage;
      const newToIdx = list.findIndex((b) => b.id === targetId);
      list.splice(newToIdx, 0, moved);

      persistState();
      renderLiveA4Canvas();
      showToast(`האלמנט הוזז בהצלחה לעמוד ${moved.page}!`, 'info');
    });
  });

  container.querySelectorAll('[data-cv-page-zone]').forEach((zone) => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('ring-4', 'ring-gold/50');
    });
    zone.addEventListener('dragleave', () => {
      zone.classList.remove('ring-4', 'ring-gold/50');
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('ring-4', 'ring-gold/50');
      if (!draggedBlockId) return;
      const targetPage = Number(zone.getAttribute('data-cv-page-zone'));
      const blk = store.alonConfig.blocks.find((b) => b.id === draggedBlockId);
      if (blk && targetPage >= 1) {
        blk.page = targetPage;
        persistState();
        renderLiveA4Canvas();
        showToast(`האלמנט הועבר לעמוד ${targetPage}!`, 'info');
      }
    });
  });
}

// === CANVAS TOOLBAR ACTIONS ===
export function setCanvasFilterPage(pageNum) {
  activeCanvasPage = Number(pageNum) || 0;
  renderLiveA4Canvas();
}

export function addCanvasPage() {
  const cur = Math.max(1, Math.min(6, Number(store.alonConfig.pageCount) || 4));
  if (cur >= 6) return showToast('ניתן להגדיר עד 6 עמודים בגיליון', 'info');
  store.alonConfig.pageCount = cur + 1;
  activeCanvasPage = cur + 1;
  persistState();
  renderLiveA4Canvas();
  showToast(`נוסף עמוד ${cur + 1}!`, 'success');
}

export function removeCanvasLastPage() {
  const cur = Math.max(1, Math.min(6, Number(store.alonConfig.pageCount) || 4));
  if (cur <= 1) return showToast('חייב להישאר לפחות עמוד 1 בעלון', 'error');
  const next = cur - 1;
  store.alonConfig.pageCount = next;
  (store.alonConfig.blocks || []).forEach((b) => {
    if (b.page > next) b.page = next;
  });
  if (activeCanvasPage > next) activeCanvasPage = next;
  persistState();
  renderLiveA4Canvas();
  showToast(`עמוד ${cur} הוסר (אלמנטים שהיו בו הועברו לעמוד ${next})`, 'info');
}

export function addBlockToActivePage(kind) {
  const targetPage =
    activeCanvasPage >= 1 && activeCanvasPage <= store.alonConfig.pageCount
      ? activeCanvasPage
      : 1;
  const cfg = store.alonConfig;
  if (!Array.isArray(cfg.blocks)) cfg.blocks = [];

  if (kind === 'heading') {
    cfg.blocks.push(createHeadingBlock(targetPage, 'כותרת חדשה - לחץ לעריכה'));
  } else if (kind === 'article') {
    cfg.blocks.push({
      id: makeBlockId('art'),
      type: 'article',
      page: targetPage,
      tag: 'מדור חדש',
      title: 'כותרת המאמר החדש',
      content: 'לחץ כאן כדי לכתוב או להדביק את הטקסט שלך, או לחץ על "שפר ב-AI" כדי שהבינה המלאכותית תפתח את הרעיון!',
      layoutStyle: 'two-col',
      frameStyle: 'none',
      approved: true,
      isManual: true,
    });
  } else if (kind === 'dedication') {
    cfg.blocks.push(createDedicationBlock(cfg, targetPage));
  } else if (kind === 'masthead') {
    cfg.blocks.unshift(createMastheadBlock(cfg));
  } else if (kind === 'shabbat_times') {
    cfg.blocks.push(createShabbatTimesBlock(targetPage));
  } else if (kind === 'prayer_times') {
    cfg.blocks.push(createPrayerTimesBlock(cfg, targetPage));
  }

  persistState();
  renderLiveA4Canvas();
  showToast(`האלמנט נוסף לעמוד ${targetPage}!`, 'success');
}

export async function addQuickImageToActivePage(file) {
  if (!file) return;
  try {
    const compressed = await compressImageForOcr(file, 960, 0.82);
    const targetPage =
      activeCanvasPage >= 1 && activeCanvasPage <= store.alonConfig.pageCount
        ? activeCanvasPage
        : 1;
    store.alonConfig.blocks.push({
      id: makeBlockId('img'),
      type: 'image',
      page: targetPage,
      title: 'כיתוב לתמונה (לחץ לעריכה)',
      imageDataUrl: compressed.dataUrl,
      imageSize: 'medium',
      imageAlign: 'center',
      frameStyle: 'thin',
      approved: true,
      isManual: true,
    });
    persistState();
    renderLiveA4Canvas();
    showToast(`התמונה נוספה לעמוד ${targetPage}!`, 'success');
  } catch (err) {
    showToast(`שגיאה בטעינת התמונה: ${err.message}`, 'error');
  }
}

export function handleCanvasBlockAction(type, blockId, value) {
  const list = store.alonConfig.blocks || [];
  const idx = list.findIndex((b) => b.id === blockId);
  if (idx === -1) return;
  const blk = list[idx];

  if (type === 'delete') {
    list.splice(idx, 1);
    persistState();
    renderLiveA4Canvas();
    showToast('האלמנט הוסר מהעלון', 'info');
  } else if (type === 'page') {
    blk.page = Number(value) || 1;
    persistState();
    renderLiveA4Canvas();
  } else if (type === 'frame') {
    blk.frameStyle = value;
    persistState();
    renderLiveA4Canvas();
  } else if (type === 'layout') {
    blk.layoutStyle = value;
    persistState();
    renderLiveA4Canvas();
  } else if (type === 'img-size') {
    blk.imageSize = value;
    persistState();
    renderLiveA4Canvas();
  } else if (type === 'img-align') {
    blk.imageAlign = value;
    persistState();
    renderLiveA4Canvas();
  } else if (type === 'move') {
    const swapIdx = value === 'up' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < list.length) {
      const tmp = list[idx];
      list[idx] = list[swapIdx];
      list[swapIdx] = tmp;
      persistState();
      renderLiveA4Canvas();
    }
  }
}

export function handleCanvasInlineEdit(blockId, field, newText) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (!blk) return;
  blk[field] = newText;
  if (blk.type === 'masthead' && field === 'title') {
    store.alonConfig.newsletterName = newText;
  }
  persistState();
}

export async function improveCanvasBlockWithAI(blockId) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (!blk) return;

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  showToast(`משפר ומרחיב את "${blk.title || blk.tag}" ב-AI...`, 'info');

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    const { text } = await callGeminiAPI(
      {
        systemInstruction: {
          parts: [{ text: `אתה עורך עלון שבת בכיר. החזר JSON תקין בלבד ללא מקפים ארוכים.${profileCtx}` }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `שפר, העמק והרחב את המדור הבא עבור עלון שבת A4 ל${parasha} כך שייראה עשיר, קריא ומרשים (כ-260-350 מילים).\nכותרת נוכחית: ${blk.title}\nתוכן נוכחי:\n${blk.content}\n\nהחזר JSON בלבד: { "title": "כותרת משופרת", "content": "תוכן משופר ומלא" }`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048 },
      },
      { taskType: 'alon' },
    );

    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const obj = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
    blk.title = stripLongDashes(obj.title || blk.title);
    blk.content = stripLongDashes(obj.content || blk.content);
    persistState();
    renderLiveA4Canvas();
    showToast('המדור שופר והורחב בהצלחה!', 'success');
  } catch (err) {
    showToast(`שגיאה בשיפור המדור: ${err.message}`, 'error');
  }
}

// === AI DESIGN, CONTENT & LAYOUT ADVISOR ===
export async function runAiAlonAdvisor(advisorMode) {
  const panel = document.getElementById('alon-ai-advisor-results');
  if (!panel) return;

  const cfg = store.alonConfig;
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const blocks = ensureCanvasBlocks();
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));

  panel.classList.remove('hidden');
  panel.innerHTML = `<div class="p-4 text-xs font-bold text-midnight flex items-center gap-2"><span class="w-4 h-4 rounded-full border-2 border-gold-border border-t-gold animate-spin"></span> יועץ ה-AI מנתח את העלון שלך...</div>`;

  // Local + smart Layout Advisor (instant + actionable!)
  if (advisorMode === 'layout') {
    const report = [];
    for (let p = 1; p <= pageCount; p++) {
      const pct = estimatePageFillPercent(blocks, p);
      const msg =
        pct < 55
          ? `עמוד ${p} מלא רק ב-${pct}% (כדאי להוסיף תמונה, מדור קצר או לאזן עמודים).`
          : pct > 105
            ? `עמוד ${p} עמוס מדי (${pct}%) ועלול לגלוש בהדפסת A4. מומלץ להעביר מאמר אחד לעמוד סמוך.`
            : `עמוד ${p} מאוזן היטב להדפסת A4 (${pct}%).`;
      report.push(`<li class="text-xs text-slate-700">• ${msg}</li>`);
    }

    panel.innerHTML = `
      <div class="p-4 bg-gold-soft/70 border border-gold-border rounded-2xl space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-extrabold text-midnight">ניתוח עימוד A4 והמלצות איזון:</div>
          <button type="button" id="btn-ai-auto-balance" class="px-3.5 py-1.5 rounded-xl bg-midnight text-gold-light text-xs font-extrabold hover:bg-midnight-700 transition">אזן את כל עמודי ה-A4 אוטומטית</button>
        </div>
        <ul class="space-y-1">${report.join('')}</ul>
      </div>
    `;
    document.getElementById('btn-ai-auto-balance')?.addEventListener('click', () => {
      autoBalanceBlocks(store.alonConfig.blocks, pageCount);
      persistState();
      renderLiveA4Canvas();
      showToast('כל האלמנטים אוזנו אוטומטית על פני דפי ה-A4!', 'success');
    });
    return;
  }

  if (advisorMode === 'design') {
    try {
      const { text } = await callGeminiAPI(
        {
          systemInstruction: { parts: [{ text: 'אתה מעצב גרפי מומחה לעלוני שבת חרדיים. החזר מערך JSON תקין בלבד.' }] },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `הצע 3 סטים מרהיבים ומכובדים של צבעים ומסגרת עמוד לעלון השבת "${cfg.newsletterName}" עבור ${parasha}.\nהחזר מערך JSON של 3 אובייקטים בדיוק:\n[{ "name": "שם הסגנון", "reason": "למה מתאים לפרשה", "primary": "#HEX", "accent": "#HEX", "accentSoft": "#HEX", "pageFrameStyle": "double-gold" | "ornate" | "thin" }]`,
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1024 },
        },
        { taskType: 'fast' },
      );

      const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
      const designs = JSON.parse(cleaned.slice(cleaned.indexOf('['), cleaned.lastIndexOf(']') + 1));

      panel.innerHTML = `
        <div class="p-4 bg-white border border-gold-border rounded-2xl space-y-3">
          <div class="text-xs font-extrabold text-midnight">הצעות AI לעיצוב וצבעים עבור ${escapeHtml(parasha)}:</div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            ${designs
              .map(
                (d, i) => `
              <div class="p-3 rounded-xl border border-slate-200 bg-alabaster space-y-2 flex flex-col justify-between">
                <div>
                  <div class="flex items-center gap-1.5 mb-1.5">
                    <span class="w-4 h-4 rounded-full border" style="background:${escapeHtml(d.primary)}"></span>
                    <span class="w-4 h-4 rounded-full border" style="background:${escapeHtml(d.accent)}"></span>
                    <span class="w-4 h-4 rounded-full border" style="background:${escapeHtml(d.accentSoft)}"></span>
                    <span class="text-xs font-extrabold text-midnight mr-1">${escapeHtml(d.name)}</span>
                  </div>
                  <p class="text-[11px] text-slate-600">${escapeHtml(stripLongDashes(d.reason))}</p>
                </div>
                <button type="button" data-apply-ai-design="${i}" class="w-full py-1.5 rounded-lg bg-midnight text-gold-light text-[11px] font-bold hover:bg-midnight-700 transition">החל עיצוב זה</button>
              </div>
            `,
              )
              .join('')}
          </div>
        </div>
      `;

      panel.querySelectorAll('[data-apply-ai-design]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = designs[Number(btn.getAttribute('data-apply-ai-design'))];
          if (!d) return;
          store.alonConfig.customColors = {
            primary: d.primary,
            accent: d.accent,
            accentSoft: d.accentSoft,
          };
          if (d.pageFrameStyle) store.alonConfig.pageFrameStyle = d.pageFrameStyle;
          persistState();
          renderLiveA4Canvas();
          showToast(`העיצוב "${d.name}" הוחל על כל עמודי העלון!`, 'success');
        });
      });
    } catch (err) {
      panel.innerHTML = `<div class="p-3 text-xs text-red-600">שגיאה בקבלת הצעות עיצוב: ${escapeHtml(err.message)}</div>`;
    }
    return;
  }

  // advisorMode === 'content'
  try {
    const existingTitles = blocks.filter((b) => b.type === 'article').map((b) => b.title).join(', ');
    const { text } = await callGeminiAPI(
      {
        systemInstruction: { parts: [{ text: 'אתה עורך תוכן תורני לעלוני שבת. החזר מערך JSON תקין בלבד ללא מקפים ארוכים.' }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `הצע 3 רעיונות חדשים למדורים או מאמרים קצרים ומרתקים ל${parasha} שישלימו את העלון "${cfg.newsletterName}" (מדורים קיימים: ${existingTitles || 'עדיין אין'}).\nהחזר מערך JSON של 3 אובייקטים:\n[{ "tag": "שם המדור", "title": "כותרת מושכת", "summary": "תיאור קצר בשורה", "content": "תוכן מוכן ומלא (כ-180 מילים) ללא מקפים ארוכים" }]`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2500 },
      },
      { taskType: 'alon' },
    );

    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const ideas = JSON.parse(cleaned.slice(cleaned.indexOf('['), cleaned.lastIndexOf(']') + 1));

    panel.innerHTML = `
      <div class="p-4 bg-white border border-gold-border rounded-2xl space-y-3">
        <div class="text-xs font-extrabold text-midnight">הצעות AI לתוכן ומדורים חדשים ל${escapeHtml(parasha)}:</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${ideas
            .map(
              (item, i) => `
            <div class="p-3 rounded-xl border border-slate-200 bg-alabaster space-y-2 flex flex-col justify-between">
              <div>
                <span class="inline-block px-2 py-0.5 rounded bg-gold-soft text-gold-amber text-[10px] font-bold mb-1">${escapeHtml(item.tag)}</span>
                <div class="text-xs font-extrabold text-midnight">${escapeHtml(stripLongDashes(item.title))}</div>
                <p class="text-[11px] text-slate-600 mt-1">${escapeHtml(stripLongDashes(item.summary))}</p>
              </div>
              <button type="button" data-add-ai-idea="${i}" class="w-full py-1.5 rounded-lg bg-gold hover:bg-gold-amber text-white text-[11px] font-bold transition">הוסף מדור זה לעלון</button>
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
    `;

    panel.querySelectorAll('[data-add-ai-idea]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idea = ideas[Number(btn.getAttribute('data-add-ai-idea'))];
        if (!idea) return;
        const targetPage =
          activeCanvasPage >= 1 && activeCanvasPage <= pageCount ? activeCanvasPage : pageCount;
        store.alonConfig.blocks.push({
          id: makeBlockId('art'),
          type: 'article',
          page: targetPage,
          tag: stripLongDashes(idea.tag || 'מדור מיוחד'),
          title: stripLongDashes(idea.title || ''),
          content: stripLongDashes(idea.content || ''),
          layoutStyle: 'two-col',
          frameStyle: 'thin',
          approved: true,
        });
        persistState();
        renderLiveA4Canvas();
        showToast(`המדור "${idea.title}" נוסף לעמוד ${targetPage}!`, 'success');
      });
    });
  } catch (err) {
    panel.innerHTML = `<div class="p-3 text-xs text-red-600">שגיאה בקבלת הצעות תוכן: ${escapeHtml(err.message)}</div>`;
  }
}
