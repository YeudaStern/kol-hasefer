/**
 * Live Word + Canva Free-Positioning Shabbat Alon Studio.
 * - Free 2D pointer drag (place ANY title, text, frame, or image anywhere on the page)
 * - Side resize handle to shrink/expand text boxes with live reflow
 * - Page Overflow Guard matching the selected page size (A4 / A5 / B5 / A3)
 * - Image foreground/background layer + opacity slider (10%-100%)
 * - Editable & deletable Shabbat times cities
 * - Rich Word-like text formatting bar (Font, Size, B/I/U, Align, Text Color, BG Color)
 * - 12-Frame Visual Palette + 6 Visual Page Layout Presets (zero text changes)
 * - Proactive AI Quality Alert with non-destructive visual alternative preview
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
  DEFAULT_SHABBAT_CITIES,
  detectPageQualityAlerts,
  estimatePageFillPercent,
  makeBlockId,
  normalizeBlockGeometry,
} from '../services/alon-blocks.js';
import {
  applyLayoutPresetToPage,
  FONT_FAMILIES,
  FRAME_PALETTE,
  getFrameCssById,
  PAGE_LAYOUT_PRESETS,
  PAGE_SIZES,
  renderFrameMiniCardHtml,
} from '../services/alon-design-gallery.js';
import { buildMultiPageAlonHtml, resolveAlonPalette } from '../services/alon-pdf-generator.js';
import { compressImageForOcr } from '../services/doc-parser.js';
import { persistState, saveAlonProfileForContact, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

let activeCanvasPage = 1; // 1..N (single focused sheet for crisp free 2D editing!)
let selectedBlockId = null;
let pendingAiAlternative = null;
let savedSelectionRange = null;
let selectionScope = 'selection'; // 'selection' | 'block' | 'page'
let prevPageBgColor = '#FFFFFF';
let prevBlockBgColor = '';

// Full Undo / Redo history stacks (every move, resize, design, text edit)
const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 40;

function captureSnapshot() {
  return JSON.stringify({
    blocks: store.alonConfig.blocks || [],
    customColors: store.alonConfig.customColors || {},
    pageBgColor: store.alonConfig.pageBgColor || '#FFFFFF',
    pageFrameStyle: store.alonConfig.pageFrameStyle || 'double-gold',
    pageCount: store.alonConfig.pageCount || 4,
    footerRight: store.alonConfig.footerRight ?? '',
    footerLeft: store.alonConfig.footerLeft ?? '',
  });
}

function applySnapshot(jsonStr) {
  try {
    const snap = JSON.parse(jsonStr);
    store.alonConfig.blocks = snap.blocks || [];
    store.alonConfig.customColors = snap.customColors || {};
    store.alonConfig.pageBgColor = snap.pageBgColor || '#FFFFFF';
    store.alonConfig.pageFrameStyle = snap.pageFrameStyle || 'double-gold';
    store.alonConfig.pageCount = snap.pageCount || 4;
    store.alonConfig.footerRight = snap.footerRight ?? '';
    store.alonConfig.footerLeft = snap.footerLeft ?? '';
    saveAll();
    renderLiveA4Canvas();
  } catch {
    // Ignore malformed snapshot
  }
}

export function pushUndoSnapshot() {
  const snap = captureSnapshot();
  if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) return;
  undoStack.push(snap);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  updateUndoRedoButtons();
}

export function undoAlonAction() {
  if (undoStack.length === 0) return showToast('אין פעולה קודמת לחזור אליה', 'info');
  redoStack.push(captureSnapshot());
  const prev = undoStack.pop();
  applySnapshot(prev);
  updateUndoRedoButtons();
  showToast('בוטלה הפעולה האחרונה (חזור)', 'info');
}

export function redoAlonAction() {
  if (redoStack.length === 0) return showToast('אין פעולה להתקדם אליה', 'info');
  undoStack.push(captureSnapshot());
  const next = redoStack.pop();
  applySnapshot(next);
  updateUndoRedoButtons();
  showToast('שוחזרה הפעולה (קדימה)', 'info');
}

function updateUndoRedoButtons() {
  const uBtn = document.getElementById('btn-alon-undo');
  const rBtn = document.getElementById('btn-alon-redo');
  if (uBtn) uBtn.disabled = undoStack.length === 0;
  if (rBtn) rBtn.disabled = redoStack.length === 0;
}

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

function saveAll() {
  persistState();
  if (store.alonConfig.ownerContact) {
    saveAlonProfileForContact(store.alonConfig.ownerContact);
  }
}

export function ensureCanvasBlocks() {
  const cfg = store.alonConfig;
  if (!cfg.blocksInitialized && (!Array.isArray(cfg.blocks) || cfg.blocks.length === 0)) {
    if (Array.isArray(cfg.generatedSections) && cfg.generatedSections.length > 0) {
      cfg.blocks = buildBlocksFromSections(cfg, cfg.generatedSections, store.shabbatCities);
      cfg.blocksInitialized = true;
      saveAll();
    }
  }
  (cfg.blocks || []).forEach((b, i) => normalizeBlockGeometry(b, i));
  return cfg.blocks || [];
}

function resolveFontCss(fontId) {
  const f = FONT_FAMILIES.find((x) => x.id === fontId);
  return f ? f.css : FONT_FAMILIES[0].css;
}

function getPageFrameCss(frameStyle, palette, pageBgColor = '#FFFFFF') {
  if (frameStyle === 'none') return 'border: 1px solid #e2e8f0; border-radius: 0;';
  if (frameStyle === 'square') return `border: 2px solid ${palette.primary}; border-radius: 0;`;
  if (frameStyle === 'thin') return `border: 1.5px solid ${palette.accent}; border-radius: 6px;`;
  if (frameStyle === 'ornate') {
    return `border: 3px double ${palette.accent}; border-radius: 6px; box-shadow: inset 0 0 0 3px ${pageBgColor}, inset 0 0 0 4.5px ${palette.border};`;
  }
  return `border: 3px double ${palette.accent}; border-radius: 6px;`;
}

function renderBlockMiniBar(block, pageCount, isSelected) {
  const isBg = block.layer === 'background';
  const imgControls =
    block.type === 'image'
      ? `
        <button type="button" data-cv-layer="${block.id}" class="px-1.5 py-0.5 rounded text-[10px] font-bold ${isBg ? 'bg-amber-600 text-white' : 'bg-white border border-slate-200 text-midnight'}" title="העבר מאחורי הדף או מקדימה">
          ${isBg ? 'מאחורי הדף' : 'מקדימה'}
        </button>
        <label class="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-white px-1.5 py-0.5 rounded border border-slate-200">
          שקיפות
          <input type="range" min="10" max="100" value="${Math.round((block.opacity ?? 1) * 100)}" data-cv-opacity="${block.id}" class="w-12 accent-amber-600" />
        </label>
      `
      : '';

  const artControls =
    block.type === 'article'
      ? `
        <select data-cv-layout="${block.id}" class="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold">
          <option value="one-col" ${block.layoutStyle !== 'two-col' ? 'selected' : ''}>טור 1</option>
          <option value="two-col" ${block.layoutStyle === 'two-col' ? 'selected' : ''}>2 טורים</option>
        </select>
        ${
          !block.title
            ? `<button type="button" data-cv-add-title="${block.id}" class="px-1.5 py-0.5 rounded bg-white/90 hover:bg-white text-[10px] font-bold text-midnight">+ כותרת</button>`
            : ''
        }
        <button type="button" data-cv-ai-improve="${block.id}" class="px-1.5 py-0.5 rounded bg-gold-soft border border-gold-border text-[10px] font-bold text-midnight">שפר AI</button>
      `
      : '';

  // Floats OUTSIDE above the block (bottom-full) so it NEVER shifts text down vs Preview/PDF!
  // Shown ONLY on hover or when selected!
  return `
    <div
      data-cv-drag-handle="${block.id}"
      class="${isSelected ? 'flex' : 'hidden group-hover:flex'} absolute bottom-full right-0 mb-0.5 min-w-[210px] flex-wrap items-center justify-between gap-1 px-2 py-1 bg-slate-900/95 text-white rounded-t-lg shadow-lg text-[10px] font-sans cursor-move select-none z-50"
    >
      <div class="flex items-center gap-1">
        <span class="font-bold text-gold-light">⠿ הזז</span>
        <select data-cv-page="${block.id}" class="px-1 py-0.5 rounded bg-white/15 text-white border border-white/20 text-[10px] font-bold">
          ${Array.from({ length: pageCount }, (_, i) => i + 1)
            .map((p) => `<option value="${p}" class="text-midnight" ${Number(block.page) === p ? 'selected' : ''}>עמ׳ ${p}</option>`)
            .join('')}
        </select>
      </div>
      <div class="flex flex-wrap items-center gap-1 text-midnight">
        ${artControls}
        ${imgControls}
        <button type="button" data-cv-duplicate="${block.id}" title="שכפל תיבה" class="px-1.5 py-0.5 rounded bg-white/95 hover:bg-white text-[10px] font-bold text-midnight">שכפל</button>
        <button type="button" data-cv-open-frames="${block.id}" title="פתח פאנל עיצוב" class="px-1.5 py-0.5 rounded bg-gold hover:bg-gold-amber text-[10px] font-extrabold text-white">עצב</button>
        <button type="button" data-cv-delete="${block.id}" title="מחק" class="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">✕</button>
      </div>
    </div>
  `;
}

function renderLiveBlockInner(block, { config, palette, parasha, hebrewDate }) {
  const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
  const frameCss = getFrameCssById(block.frameStyle || 'none', palette);
  const fontCss = resolveFontCss(block.fontFamily);
  const bgOverride = isTransparent ? 'background: transparent;' : block.bgColor ? `background-color: ${block.bgColor};` : '';
  const extraTextCss = [
    `font-family: ${fontCss};`,
    block.fontSize ? `font-size: ${block.fontSize}px;` : '',
    block.textColor ? `color: ${block.textColor};` : '',
    block.textAlign ? `text-align: ${block.textAlign};` : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (block.type === 'masthead') {
    const mhBg = isTransparent ? 'transparent' : block.bgColor || palette.primary;
    const mhColor = isTransparent ? block.textColor || palette.primary : block.textColor || '#ffffff';
    const mhBorder = isTransparent ? '' : `border-bottom:4px solid ${palette.accent};`;
    const mhAlign = block.textAlign || 'center';
    return `
      <div class="h-full rounded-lg p-3 flex items-center justify-between gap-3" style="${frameCss} background:${mhBg}; color:${mhColor}; ${mhBorder} font-family:${fontCss};">
        ${config.logoDataUrl ? `<img src="${config.logoDataUrl}" alt="לוגו" class="w-12 h-12 object-contain bg-white rounded-lg p-0.5 shrink-0" />` : ''}
        <div class="flex-1" style="text-align:${mhAlign};">
          <div class="text-[10px] font-sans font-bold" style="color:${isTransparent ? palette.accent : '#fde68a'};">בס"ד | ${escapeHtml(parasha)} | גיליון ${escapeHtml(String(config.issueNumber || 1))} | ${escapeHtml(hebrewDate)}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text font-black leading-tight focus:outline-none" style="font-family:${fontCss}; font-size:${block.fontSize ? `${block.fontSize}px` : '28px'}; text-align:${mhAlign};">${escapeHtml(block.title || config.newsletterName)}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|subtitle" class="cursor-text text-xs font-sans opacity-90 mt-0.5 focus:outline-none" style="text-align:${mhAlign};">${escapeHtml(block.subtitle || '')}</div>
          <div contenteditable="true" data-cv-edit="${block.id}|communityName" class="cursor-text text-[10px] font-sans focus:outline-none" style="color:${isTransparent ? palette.accent : '#fde68a'}; text-align:${mhAlign};">${escapeHtml(block.communityName || '')}</div>
        </div>
      </div>
    `;
  }

  if (block.type === 'dedication') {
    return `
      <div class="h-full" style="${frameCss} ${bgOverride} ${extraTextCss} text-align:${block.textAlign || 'center'};">
        <div contenteditable="true" data-cv-edit="${block.id}|dedicationType" class="cursor-text text-xs font-sans font-extrabold focus:outline-none" style="color:${palette.accent}">${escapeHtml(block.dedicationType || 'לעילוי נשמת')}</div>
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text font-bold mt-0.5 focus:outline-none">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  }

  if (block.type === 'heading') {
    return `
      <div class="h-full" style="${frameCss} ${bgOverride} ${extraTextCss} text-align:${block.textAlign || 'center'};">
        ${block.tag ? `<span contenteditable="true" data-cv-edit="${block.id}|tag" class="cursor-text inline-block px-2 py-0.5 rounded text-[10px] font-sans font-bold text-white mb-1 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.tag)}</span>` : ''}
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text font-black focus:outline-none" style="color:${block.textColor || palette.primary}">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  }

  if (block.type === 'image') {
    return `
      <div class="h-full" style="${frameCss} ${bgOverride}">
        <img src="${block.imageDataUrl}" alt="${escapeHtml(block.title || 'תמונה')}" class="w-full h-auto block rounded-md pointer-events-none" />
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text text-[11px] font-sans font-semibold text-slate-600 mt-1 text-center focus:outline-none">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  }

  if (block.type === 'shabbat_times') {
    const cities = Array.isArray(block.cities) ? block.cities : DEFAULT_SHABBAT_CITIES;
    const cardBg = isTransparent ? 'transparent' : block.bgColor || '#ffffff';
    const headStyle = isTransparent
      ? `background:transparent; color:${block.textColor || palette.primary}; border-bottom:1.5px solid ${palette.border};`
      : `background:${palette.primary}; color:#ffffff;`;
    return `
      <div class="h-full overflow-hidden rounded-lg" style="${frameCss} padding:0; background:${cardBg}; font-family:${fontCss};">
        <div class="flex items-center justify-between px-2 py-1 text-[11px] font-sans font-extrabold" style="${headStyle}">
          <span contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text focus:outline-none flex-1" style="text-align:${block.textAlign || 'center'};">${escapeHtml(block.title || 'זמני שבת')} | ${escapeHtml(parasha)}</span>
          <button type="button" data-cv-add-city="${block.id}" class="px-1.5 py-0.5 rounded bg-gold/25 hover:bg-gold/40 text-[10px] font-bold shrink-0">+ עיר</button>
        </div>
        <table class="w-full text-[11px] font-sans text-center border-collapse">
          <thead>
            <tr style="background:${isTransparent ? 'transparent' : palette.accentSoft}; color:${block.textColor || palette.primary}">
              <th class="py-1 px-1 border-b">עיר</th>
              <th class="py-1 px-1 border-b">כניסה</th>
              <th class="py-1 px-1 border-b">צאת</th>
              <th class="py-1 px-1 border-b w-6"></th>
            </tr>
          </thead>
          <tbody>
            ${cities
              .map(
                (c, ci) => `
              <tr>
                <td contenteditable="true" data-cv-city-edit="${block.id}|${ci}|name" class="cursor-text py-1 px-1 border-b font-bold focus:outline-none">${escapeHtml(c.name)}</td>
                <td contenteditable="true" data-cv-city-edit="${block.id}|${ci}|candles" class="cursor-text py-1 px-1 border-b focus:outline-none">${escapeHtml(c.candles)}</td>
                <td contenteditable="true" data-cv-city-edit="${block.id}|${ci}|havdalah" class="cursor-text py-1 px-1 border-b focus:outline-none">${escapeHtml(c.havdalah)}</td>
                <td class="py-1 px-1 border-b"><button type="button" data-cv-del-city="${block.id}|${ci}" class="text-red-500 hover:text-red-700 font-bold text-[10px]" title="מחק עיר">✕</button></td>
              </tr>
            `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (block.type === 'prayer_times') {
    const cardBg = isTransparent ? 'transparent' : block.bgColor || '#ffffff';
    const headStyle = isTransparent
      ? `background:transparent; color:${block.textColor || palette.primary}; border-bottom:1.5px solid ${palette.border};`
      : `background:${palette.primary}; color:#ffffff;`;
    const bodyContent = block.richHtml && block.richHtml.trim() ? block.richHtml : escapeHtml(block.content || '');
    return `
      <div class="h-full overflow-hidden rounded-lg" style="${frameCss} padding:0; background:${cardBg}; font-family:${fontCss};">
        <div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text text-[11px] font-sans font-extrabold py-1 px-2 focus:outline-none" style="${headStyle} text-align:${block.textAlign || 'center'};">${escapeHtml(block.title || 'זמני תפילות ושיעורים')}</div>
        <div contenteditable="true" data-cv-edit="${block.id}|rich" class="cursor-text p-2.5 leading-relaxed whitespace-pre-wrap focus:outline-none" style="${extraTextCss} text-align:${block.textAlign || 'right'};">${bodyContent}</div>
      </div>
    `;
  }

  if (block.type === 'shape') {
    const bg = block.bgColor || palette.accentSoft;
    const stroke = block.textColor || palette.accent;
    if (block.shapeKind === 'circle') {
      return `<div class="w-full h-full rounded-full flex items-center justify-center font-bold text-xs" style="background:${bg}; border:2.5px solid ${stroke}; color:${palette.primary};">
        <span contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text focus:outline-none text-center px-2">${escapeHtml(block.title || '')}</span>
      </div>`;
    }
    if (block.shapeKind === 'ribbon') {
      return `<div class="w-full h-full flex items-center justify-center rounded-xl shadow-sm px-3" style="background:linear-gradient(135deg,${palette.primary},${stroke}); color:#fff;">
        <span contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text focus:outline-none font-torah font-extrabold text-base text-center">${escapeHtml(block.title || 'כותרת מדור מעוצבת')}</span>
      </div>`;
    }
    if (block.shapeKind === 'divider') {
      return `<div class="w-full h-full flex items-center justify-center gap-2 px-2" style="color:${stroke};">
        <span class="flex-1 h-0.5 rounded-full" style="background:${stroke};"></span>
        <span class="text-sm font-bold">❖</span>
        <span class="flex-1 h-0.5 rounded-full" style="background:${stroke};"></span>
      </div>`;
    }
    return `<div class="w-full h-full rounded-2xl p-2 flex items-center justify-center" style="background:${bg}; border:2px solid ${stroke}; color:${palette.primary};">
      <span contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text focus:outline-none text-xs font-bold text-center">${escapeHtml(block.title || '')}</span>
    </div>`;
  }

  if (block.type === 'icon') {
    const sz = Math.max(24, Math.min(96, Number(block.fontSize) || 44));
    return `<div class="w-full h-full flex items-center justify-center select-none" style="font-size:${sz}px; line-height:1;">${escapeHtml(block.content || '🕯️')}</div>`;
  }

  if (block.type === 'locked_dedication') {
    const styleMap = {
      'royal-gold': `background: linear-gradient(135deg, #0B132B, #1C2541); color: ${block.textColor || '#F6D587'}; border: 2px solid #C6922E;`,
      'classic-frame': `background: #FDF8EE; color: ${block.textColor || '#0B132B'}; border: 3px double #C6922E;`,
      'torah-blue': `background: #EFF6FF; color: ${block.textColor || '#1E3A8A'}; border: 2px solid #3B82F6;`,
    };
    const boxStyle = styleMap[block.dedStyle] || styleMap['royal-gold'];
    const fs = Math.max(12, Math.min(28, Number(block.fontSize) || 15));
    return `
      <div class="h-full rounded-xl p-3 flex flex-col justify-center items-center text-center select-none" style="${boxStyle} font-family:${fontCss};">
        <div class="text-[10px] font-sans font-extrabold opacity-80 mb-1">🔒 הקדשה מאומתת בתשלום • ${escapeHtml(block.requiredPlacementLabel || 'מיקום מאושר')}</div>
        <div class="font-bold leading-relaxed" style="font-size:${fs}px; color:${block.textColor || ''};">${escapeHtml(block.content || '')}</div>
        <div class="text-[9px] font-sans opacity-65 mt-1">טקסט ופריסה נעולים ע״י המערכת (ניתן לשנות צבע וגודל גופן בלבד)</div>
      </div>
    `;
  }

  // Article / Plain Floating Text
  const twoColStyle =
    block.layoutStyle === 'two-col'
      ? `column-count: 2; column-gap: 14px; column-rule: 1px solid ${palette.border};`
      : '';
  const bodyContent = block.richHtml && block.richHtml.trim() ? block.richHtml : escapeHtml(block.content || '');

  return `
    <div class="h-full" style="${frameCss} ${bgOverride}">
      ${
        block.tag
          ? `<span contenteditable="true" data-cv-edit="${block.id}|tag" class="cursor-text inline-block px-2 py-0.5 rounded text-[10px] font-sans font-extrabold text-white mb-1 focus:outline-none" style="background:${palette.primary}">${escapeHtml(block.tag)}</span>`
          : ''
      }
      ${
        block.title
          ? `<div contenteditable="true" data-cv-edit="${block.id}|title" class="cursor-text font-black pb-0.5 mb-1.5 focus:outline-none" style="font-family:${fontCss}; font-size:${Math.max(15, (block.fontSize || 15) + 3)}px; color:${block.textColor || palette.primary}; text-align:${block.textAlign || 'right'}; border-bottom:1.5px solid ${palette.border};">${escapeHtml(block.title)}</div>`
          : ''
      }
      <div contenteditable="true" data-cv-edit="${block.id}|rich" class="cursor-text leading-relaxed whitespace-pre-wrap focus:outline-none min-h-[24px]" style="${extraTextCss} ${twoColStyle}">${bodyContent}</div>
    </div>
  `;
}

export function renderLiveA4Canvas() {
  const container = document.getElementById('alon-review-container');
  const exportBar = document.getElementById('alon-export-bar');
  const toolbarBar = document.getElementById('alon-canvas-toolbar');
  const colorBar = document.getElementById('alon-live-color-bar');
  const richBar = document.getElementById('alon-rich-text-bar');
  const alertBar = document.getElementById('alon-ai-quality-alert');

  const cfg = store.alonConfig;
  const blocks = ensureCanvasBlocks();
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const pageSizeObj = PAGE_SIZES[cfg.pageSize] || PAGE_SIZES.A4;
  const palette = resolveAlonPalette(cfg);
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const { hebrewDate } = getHebrewDateInfo();

  if (!container) return;

  if (!blocks || blocks.length === 0) {
    container.innerHTML = `
      <div class="text-center py-12 px-4 bg-alabaster rounded-3xl border border-dashed border-slate-300 space-y-3">
        <i data-lucide="layout-template" class="w-10 h-10 text-gold-amber mx-auto opacity-80"></i>
        <div class="text-base font-bold text-midnight">סטודיו העימוד החי (${pageSizeObj.id}) מוכן!</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          ${undoStack.length > 0 ? 'מחקת את כל התיבות? לחץ למעלה על <strong>"↩ חזור"</strong> כדי להחזיר אותן, או הוסף אלמנטים חדשים מהסרגל!' : `לחץ למעלה על <strong>"צור טיוטת עלון ב-AI"</strong> או בחר <strong>עיצוב השראה</strong>, והעלון ייפתח כאן כדף ${pageSizeObj.id} אמיתי!`}
        </p>
      </div>
    `;
    exportBar?.classList.add('hidden');
    if (undoStack.length === 0) {
      toolbarBar?.classList.add('hidden');
      colorBar?.classList.add('hidden');
      richBar?.classList.add('hidden');
    } else {
      richBar?.classList.remove('hidden');
      toolbarBar?.classList.remove('hidden');
    }
    alertBar?.classList.add('hidden');
    updateUndoRedoButtons();
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  exportBar?.classList.remove('hidden');
  toolbarBar?.classList.remove('hidden');
  colorBar?.classList.remove('hidden');
  richBar?.classList.remove('hidden');

  if (activeCanvasPage < 1 || activeCanvasPage > pageCount) activeCanvasPage = 1;

  // Proactive AI Quality Alert Banner
  const alerts = detectPageQualityAlerts(blocks, pageCount);
  if (alertBar) {
    if (alerts.length > 0) {
      alertBar.classList.remove('hidden');
      const msgEl = document.getElementById('alon-ai-alert-msg');
      if (msgEl) msgEl.textContent = alerts[0].message;
    } else {
      alertBar.classList.add('hidden');
    }
  }

  const frameSel = document.getElementById('alon-page-frame-select');
  if (frameSel) frameSel.value = cfg.pageFrameStyle || 'double-gold';

  const statusEl = document.getElementById('alon-approval-status');
  if (statusEl) statusEl.textContent = `${pageSizeObj.id} | ${pageCount} עמודים | ${blocks.length} אלמנטים`;

  // Page tabs
  const filterBar = document.getElementById('alon-canvas-page-tabs');
  if (filterBar) {
    filterBar.innerHTML = Array.from({ length: pageCount }, (_, i) => i + 1)
      .map((p) => {
        const fill = estimatePageFillPercent(blocks, p);
        return `<button type="button" data-cv-filter-page="${p}" class="px-3 py-1 rounded-xl text-xs font-bold transition ${
          activeCanvasPage === p ? 'bg-midnight text-gold-light' : 'bg-white text-slate-600 border border-slate-200'
        }">עמוד ${p} <span class="opacity-75">(${fill}%)</span></button>`;
      })
      .join('');
  }

  // Sync rich text bar with currently selected block
  const selBlk = blocks.find((b) => b.id === selectedBlockId) || blocks.find((b) => Number(b.page) === activeCanvasPage);
  if (selBlk) {
    const fSel = document.getElementById('rt-font-family');
    const sSel = document.getElementById('rt-font-size');
    if (fSel) fSel.value = selBlk.fontFamily || 'Frank Ruhl Libre';
    if (sSel) sSel.value = String(selBlk.fontSize || 15);
  }

  // Render Frame Gallery & Page Layout Gallery if visible
  renderDesignGalleries(palette, selBlk?.frameStyle || 'none');

  const p = activeCanvasPage;
  const pageBlocks = blocks.filter((b) => Number(b.page) === p);
  const bgBlocks = pageBlocks.filter((b) => b.layer === 'background');
  const pageBgColor = cfg.pageBgColor || '#FFFFFF';
  const pageFrameCss = getPageFrameCss(cfg.pageFrameStyle || 'double-gold', palette, pageBgColor);

  const bgColorInput = document.getElementById('alon-page-bg-color');
  if (bgColorInput) bgColorInput.value = pageBgColor;

  const hasCustomRight = cfg.footerRight !== undefined && cfg.footerRight !== '';
  const hasCustomLeft = cfg.footerLeft !== undefined && cfg.footerLeft !== '';
  const fRight = hasCustomRight ? cfg.footerRight : `${cfg.newsletterName || ''} | ${parasha}`;
  const fLeft = hasCustomLeft ? cfg.footerLeft : `עמוד ${p} מתוך ${pageCount}`;

  const bgChipsHtml =
    bgBlocks.length > 0
      ? `<div class="max-w-[840px] mx-auto flex flex-wrap items-center gap-2 px-2">
           <span class="text-[11px] font-bold text-slate-500">תמונות רקע בעמוד ${p}:</span>
           ${bgBlocks
             .map(
               (b) => `<button type="button" data-cv-select-block="${b.id}" class="px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-[11px] font-bold text-midnight">בחר תמונת רקע (${Math.round((b.opacity ?? 1) * 100)}%)</button>`,
             )
             .join('')}
         </div>`
      : '';

  container.innerHTML = `
    <div class="space-y-3">
      ${bgChipsHtml}
      <div id="alon-overflow-banner" class="hidden max-w-[840px] mx-auto p-3 rounded-2xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold flex items-center justify-between gap-2">
        <span>שים לב: אחד האלמנטים חורג מגבולות הדף! גרור אותו מעלה, כווץ טקסט או העבר לעמוד הבא.</span>
        <button type="button" id="btn-cv-fix-overflow" class="px-3 py-1 rounded-lg bg-red-700 text-white text-[11px] font-bold shrink-0">אזן אוטומטית</button>
      </div>

      <!-- FREE 2D PROPORTIONAL SHEET (1:1 pixel sync with Preview & PDF) -->
      <div class="w-full overflow-x-auto pb-4 pt-8">
        <div
          id="alon-live-sheet"
          data-cv-page-zone="${p}"
          class="mx-auto rounded-sm shadow-2xl relative"
          style="width: ${pageSizeObj.canvasW}px; height: ${pageSizeObj.canvasH}px; background: ${pageBgColor}; padding: 14px; display:flex; flex-direction:column;"
        >
          <div class="flex-1 flex flex-col relative" style="padding: 8px; ${pageFrameCss}">
            <div id="alon-stage-area" class="flex-1 relative w-full">
              <!-- Live Smart Alignment Guides (Canva-style) -->
              <div id="alon-guide-v" class="hidden absolute top-0 bottom-0 w-0.5 bg-pink-500 pointer-events-none z-50"></div>
              <div id="alon-guide-h" class="hidden absolute left-0 right-0 h-0.5 bg-pink-500 pointer-events-none z-50"></div>
              <div id="alon-drag-badge" class="hidden absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-midnight/90 text-gold-light text-[10px] font-sans font-bold pointer-events-none z-50 shadow-md"></div>

              ${pageBlocks
                .map((b) => {
                  const isSelected = b.id === selectedBlockId;
                  const zIndex = b.layer === 'background' ? (isSelected ? 15 : 1) : isSelected ? 30 : 10;
                  const isPlainTextEditing =
                    b.type === 'article' &&
                    (!b.frameStyle || b.frameStyle === 'none') &&
                    !b.bgColor &&
                    isSelected;
                  const isEmptyText =
                    b.type === 'article' &&
                    !String(b.title || '').trim() &&
                    !String(b.content || '').trim();
                  const hStyle = b.h ? `height:${b.h}%;` : '';
                  return `
                    <div
                      data-cv-abs-block="${b.id}"
                      class="group absolute transition-shadow cursor-move ${isSelected ? 'ring-2 ring-gold' : 'hover:ring-1 hover:ring-gold/60'} ${isPlainTextEditing ? 'bg-white/95 shadow-md rounded-md' : ''} ${isEmptyText ? 'border border-dashed border-slate-400 bg-white/70 rounded-md' : ''}"
                      style="left:${b.x}%; top:${b.y}%; width:${b.w}%; min-width:64px; min-height:36px; ${hStyle} z-index:${zIndex}; opacity:${b.opacity ?? 1};"
                    >
                      ${renderBlockMiniBar(b, pageCount, isSelected)}
                      ${renderLiveBlockInner(b, { config: cfg, palette, parasha, hebrewDate })}
                      <!-- Multi-Directional Resize Handles (Left, Right, Bottom, Corner) -->
                      <div data-cv-resize="${b.id}|left" title="שנה רוחב משמאל" class="${isSelected ? 'flex' : 'hidden group-hover:flex'} absolute top-2 bottom-2 -left-1.5 w-3 cursor-ew-resize items-center justify-center z-40">
                        <span class="w-1.5 h-7 rounded-full bg-gold"></span>
                      </div>
                      <div data-cv-resize="${b.id}|right" title="שנה רוחב מימין" class="${isSelected ? 'flex' : 'hidden group-hover:flex'} absolute top-2 bottom-2 -right-1.5 w-3 cursor-ew-resize items-center justify-center z-40">
                        <span class="w-1.5 h-7 rounded-full bg-gold"></span>
                      </div>
                      <div data-cv-resize="${b.id}|bottom" title="שנה גובה מלמטה" class="${isSelected ? 'flex' : 'hidden group-hover:flex'} absolute left-3 right-3 -bottom-1.5 h-3 cursor-ns-resize items-center justify-center z-40">
                        <span class="h-1.5 w-8 rounded-full bg-gold"></span>
                      </div>
                      <div data-cv-resize="${b.id}|corner" title="שנה גודל + גודל טקסט בפינה" class="${isSelected ? 'flex' : 'hidden group-hover:flex'} absolute -left-2 -bottom-2 w-4 h-4 rounded-full bg-gold border-2 border-white shadow cursor-nesw-resize z-50"></div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <!-- Fully Editable Footer (No hardcoded 'Kol HaSefer AI' or 'A4') -->
            <div class="mt-1 pt-1 flex justify-between gap-2 text-[10px] font-sans text-slate-500 shrink-0" style="border-top: 1px solid ${palette.border}">
              <span contenteditable="true" data-cv-footer="right" title="לחץ לעריכה או מחיקה של כותרת תחתונה ימנית" class="focus:outline-none focus:bg-gold-soft px-1 rounded min-w-[40px]">${escapeHtml(fRight)}</span>
              <span contenteditable="true" data-cv-footer="left" title="לחץ לעריכה או מחיקה של כותרת תחתונה שמאלית" class="focus:outline-none focus:bg-gold-soft px-1 rounded min-w-[40px]">${escapeHtml(fLeft)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  attachFree2DDragAndResize();
  attachSelectionPopoverWatcher();
  checkSheetOverflow();
  updateUndoRedoButtons();
  if (window.lucide) window.lucide.createIcons();
}

function attachSelectionPopoverWatcher() {
  const stage = document.getElementById('alon-stage-area');
  if (!stage) return;

  const captureSel = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const el = common.nodeType === 1 ? common : common.parentElement;
    const editHost = el?.closest('[data-cv-edit]');
    if (!editHost || !stage.contains(editHost)) return;

    const [blockId] = editHost.getAttribute('data-cv-edit').split('|');
    selectedBlockId = blockId;
    savedSelectionRange = range.cloneRange();

    // Gently highlight the sticky top bar so the user sees it's locked onto their highlighted text!
    const topBar = document.getElementById('alon-rich-text-bar');
    if (topBar) {
      topBar.classList.add('ring-2', 'ring-gold');
      setTimeout(() => topBar.classList.remove('ring-2', 'ring-gold'), 900);
    }
  };

  stage.addEventListener('mouseup', () => setTimeout(captureSel, 15));
  stage.addEventListener('keyup', () => setTimeout(captureSel, 15));
}

export function extractSelectionToFloatingBox() {
  if (!savedSelectionRange || savedSelectionRange.collapsed) {
    return showToast('סמן תחילה מילה או משפט בעלון ואז לחץ "הוצא לתיבה צפה"', 'info');
  }
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(savedSelectionRange);
  const range = sel.getRangeAt(0);
  const extractedText = range.toString().trim();
  if (!extractedText) return showToast('לא סומן טקסט להוצאה', 'info');

  const common = range.commonAncestorContainer;
  const hostEl = (common.nodeType === 1 ? common : common.parentElement)?.closest('[data-cv-edit]');
  if (!hostEl) return;

  pushUndoSnapshot();

  // Remove selected text from source block and create a brand-new movable floating text box!
  range.deleteContents();
  const [srcId, srcField] = hostEl.getAttribute('data-cv-edit').split('|');
  const srcBlk = (store.alonConfig.blocks || []).find((b) => b.id === srcId);
  if (srcBlk) {
    if (srcField === 'rich') {
      srcBlk.richHtml = hostEl.innerHTML;
      srcBlk.content = hostEl.innerText;
    } else {
      srcBlk[srcField] = hostEl.innerText;
    }
  }

  const newBlk = {
    id: makeBlockId('art'),
    type: 'article',
    page: activeCanvasPage,
    x: Math.max(4, Math.min(55, (srcBlk?.x || 10) + 4)),
    y: Math.min(78, (srcBlk?.y || 12) + 12),
    w: 44,
    layer: 'foreground',
    opacity: 1,
    tag: '',
    title: '',
    content: extractedText,
    layoutStyle: 'one-col',
    frameStyle: 'none',
    fontFamily: srcBlk?.fontFamily || 'Frank Ruhl Libre',
    fontSize: srcBlk?.type === 'masthead' ? 24 : srcBlk?.fontSize || 16,
    textColor: srcBlk?.type === 'masthead' ? '#0B132B' : srcBlk?.textColor || '',
    bgColor: '',
    textAlign: 'right',
    approved: true,
  };

  store.alonConfig.blocks.push(newBlk);
  selectedBlockId = newBlk.id;
  savedSelectionRange = null;
  saveAll();
  renderLiveA4Canvas();
  showToast('הטקסט המסומן הופרד לתיבה צפה עצמאית! גרור אותו לכל מקום.', 'success');
}

export function hideSelectionPopover() {
  document.getElementById('alon-floating-selection-bar')?.classList.add('hidden');
}

export function setSelectionScope(scope) {
  selectionScope = scope;
  document.querySelectorAll('[data-rt-scope]').forEach((btn) => {
    const active = btn.getAttribute('data-rt-scope') === scope;
    btn.className = active
      ? 'px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-gold text-white transition'
      : 'px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white/15 text-slate-200 hover:bg-white/25 transition';
  });
}

function checkSheetOverflow() {
  const stage = document.getElementById('alon-stage-area');
  const banner = document.getElementById('alon-overflow-banner');
  if (!stage || !banner) return;

  const stageH = stage.clientHeight;
  let hasOverflow = false;
  stage.querySelectorAll('[data-cv-abs-block]').forEach((el) => {
    const id = el.getAttribute('data-cv-abs-block');
    const blk = (store.alonConfig.blocks || []).find((b) => b.id === id);
    if (blk?.layer === 'background') return;
    if (el.offsetTop + el.offsetHeight > stageH + 4) {
      hasOverflow = true;
      el.classList.add('ring-2', 'ring-red-500');
    }
  });

  banner.classList.toggle('hidden', !hasOverflow);
  document.getElementById('btn-cv-fix-overflow')?.addEventListener('click', () => {
    autoBalanceBlocks(store.alonConfig.blocks, store.alonConfig.pageCount);
    saveAll();
    renderLiveA4Canvas();
    showToast('העמודים אוזנו כדי שייכנסו בצורה מושלמת לגודל הדף!', 'success');
  });
}

function attachFree2DDragAndResize() {
  const stage = document.getElementById('alon-stage-area');
  if (!stage) return;

  // Select block on click (and deselect when clicking empty page area)
  stage.addEventListener('pointerdown', (e) => {
    const absEl = e.target.closest('[data-cv-abs-block]');
    if (!absEl) {
      if (selectedBlockId !== null) {
        selectedBlockId = null;
        renderLiveA4Canvas();
      }
      return;
    }
    const id = absEl.getAttribute('data-cv-abs-block');
    if (selectedBlockId !== id) {
      selectedBlockId = id;
      // Show floating toolbar & temporary white editing backdrop immediately without losing click focus
      stage.querySelectorAll('[data-cv-abs-block]').forEach((x) => {
        x.classList.remove('ring-2', 'ring-gold', 'bg-white/95', 'shadow-md');
        const bar = x.querySelector('[data-cv-drag-handle]');
        if (bar) { bar.classList.remove('flex'); bar.classList.add('hidden', 'group-hover:flex'); }
      });
      absEl.classList.add('ring-2', 'ring-gold');
      const bar = absEl.querySelector('[data-cv-drag-handle]');
      if (bar) { bar.classList.remove('hidden'); bar.classList.add('flex'); }
      const blk = (store.alonConfig.blocks || []).find((b) => b.id === id);
      if (blk) {
        if (blk.type === 'article' && (!blk.frameStyle || blk.frameStyle === 'none') && !blk.bgColor) {
          absEl.classList.add('bg-white/95', 'shadow-md', 'rounded-md');
        }
        const fSel = document.getElementById('rt-font-family');
        const sSel = document.getElementById('rt-font-size');
        if (fSel) fSel.value = blk.fontFamily || 'Frank Ruhl Libre';
        if (sSel) sSel.value = String(blk.fontSize || 15);
      }
    }
  });

  const guideV = document.getElementById('alon-guide-v');
  const guideH = document.getElementById('alon-guide-h');
  const dragBadge = document.getElementById('alon-drag-badge');

  function startDraggingBlock(e, id) {
    const blk = (store.alonConfig.blocks || []).find((b) => b.id === id);
    const box = stage.querySelector(`[data-cv-abs-block="${id}"]`);
    if (!blk || !box) return;

    const stageRect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = blk.x;
    const origY = blk.y;
    const others = (store.alonConfig.blocks || []).filter(
      (b) => b.id !== id && Number(b.page) === activeCanvasPage && b.layer !== 'background',
    );
    let movedEnough = false;

    const onMove = (ev) => {
      if (!movedEnough && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      if (!movedEnough) pushUndoSnapshot();
      movedEnough = true;

      let nx = origX + ((ev.clientX - startX) / stageRect.width) * 100;
      let ny = origY + ((ev.clientY - startY) / stageRect.height) * 100;
      // Truly free placement anywhere on the sheet (never fights the user!)
      nx = Math.max(-2, Math.min(96, nx));
      ny = Math.max(0, Math.min(95, ny));

      // Gentle Smart Alignment Guides (hold Alt/Shift to disable snapping completely)
      let snapV = null;
      let snapH = null;
      let snapLabel = '';

      if (!ev.altKey && !ev.shiftKey) {
        const centerX = nx + blk.w / 2;
        if (Math.abs(centerX - 50) < 0.7) {
          nx = 50 - blk.w / 2;
          snapV = 50;
          snapLabel = 'ממורכז לאמצע הדף ✓';
        } else if (Math.abs(nx - 3) < 0.6) {
          nx = 3;
          snapV = 3;
          snapLabel = 'שול שמאל';
        } else if (Math.abs(nx + blk.w - 97) < 0.6) {
          nx = 97 - blk.w;
          snapV = 97;
          snapLabel = 'שול ימין';
        }

        for (const o of others) {
          if (snapV === null && Math.abs(nx - o.x) < 0.6) {
            nx = o.x;
            snapV = o.x;
            snapLabel = 'מיושר לתיבה אחרת ✓';
          }
          if (snapH === null && Math.abs(ny - o.y) < 0.6) {
            ny = o.y;
            snapH = o.y;
            snapLabel = snapLabel || 'באותו גובה ✓';
          }
        }
      }

      blk.x = Math.round(nx * 10) / 10;
      blk.y = Math.round(ny * 10) / 10;
      box.style.left = `${blk.x}%`;
      box.style.top = `${blk.y}%`;

      if (guideV) {
        if (snapV !== null) {
          guideV.style.left = `${snapV}%`;
          guideV.classList.remove('hidden');
        } else guideV.classList.add('hidden');
      }
      if (guideH) {
        if (snapH !== null) {
          guideH.style.top = `${snapH}%`;
          guideH.classList.remove('hidden');
        } else guideH.classList.add('hidden');
      }
      if (dragBadge) {
        dragBadge.textContent = snapLabel
          ? `${snapLabel} (X:${Math.round(blk.x)}% Y:${Math.round(blk.y)}%)`
          : `X: ${Math.round(blk.x)}% | Y: ${Math.round(blk.y)}%`;
        dragBadge.classList.remove('hidden');
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      guideV?.classList.add('hidden');
      guideH?.classList.add('hidden');
      dragBadge?.classList.add('hidden');
      if (movedEnough) {
        saveAll();
        checkSheetOverflow();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  // Drag from top handle OR from non-text areas of the block; clicking text ALWAYS selects text normally!
  stage.querySelectorAll('[data-cv-abs-block]').forEach((box) => {
    box.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, select, input, label, [data-cv-resize]')) return;
      const id = box.getAttribute('data-cv-abs-block');
      const isHandle = Boolean(e.target.closest('[data-cv-drag-handle]'));
      const editableTarget = e.target.closest('[contenteditable="true"]');
      // Clicking on editable text ALWAYS behaves like normal Word text selection (never hijacks drag!)
      if (!isHandle && editableTarget) {
        return;
      }
      if (isHandle) e.preventDefault();
      startDraggingBlock(e, id);
    });
  });

  // Multi-Directional Resize Handles (Left, Right, Bottom, Diagonal Corner + Auto Font Scale)
  stage.querySelectorAll('[data-cv-resize]').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pushUndoSnapshot();
      const [id, dir] = handle.getAttribute('data-cv-resize').split('|');
      const blk = (store.alonConfig.blocks || []).find((b) => b.id === id);
      const box = stage.querySelector(`[data-cv-abs-block="${id}"]`);
      if (!blk || !box) return;

      const stageRect = stage.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = blk.x;
      const origW = blk.w;
      const origH = blk.h || (box.offsetHeight / stageRect.height) * 100;
      const origFontSize = blk.fontSize || (blk.type === 'masthead' ? 28 : 15);
      const rightEdge = origX + origW;

      const onMove = (ev) => {
        const dxPct = ((ev.clientX - startX) / stageRect.width) * 100;
        const dyPct = ((ev.clientY - startY) / stageRect.height) * 100;

        if (dir === 'left' || dir === 'corner') {
          const newX = Math.max(0, Math.min(rightEdge - 18, origX + dxPct));
          const newW = Math.max(18, Math.min(98, rightEdge - newX));
          blk.x = Math.round(newX * 10) / 10;
          blk.w = Math.round(newW * 10) / 10;
          box.style.left = `${blk.x}%`;
          box.style.width = `${blk.w}%`;
        }
        if (dir === 'right') {
          const newW = Math.max(18, Math.min(100 - origX, origW + dxPct));
          blk.w = Math.round(newW * 10) / 10;
          box.style.width = `${blk.w}%`;
        }
        if (dir === 'bottom' || dir === 'corner') {
          const newH = Math.max(8, Math.min(94 - blk.y, origH + dyPct));
          blk.h = Math.round(newH * 10) / 10;
          box.style.height = `${blk.h}%`;
        }
        if (dir === 'corner') {
          // Proportionally scale text size when resizing diagonally from the corner!
          const scale = blk.w / Math.max(18, origW);
          const nextSize = Math.max(11, Math.min(42, Math.round(origFontSize * scale)));
          blk.fontSize = nextSize;
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        saveAll();
        renderLiveA4Canvas();
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
}

function renderDesignGalleries(palette, activeFrameId) {
  const frameGrid = document.getElementById('alon-frame-palette-grid');
  if (frameGrid) {
    frameGrid.innerHTML = FRAME_PALETTE.map((f) => renderFrameMiniCardHtml(f, palette, activeFrameId)).join('');
  }

  const layoutGrid = document.getElementById('alon-page-layouts-grid');
  if (layoutGrid) {
    layoutGrid.innerHTML = PAGE_LAYOUT_PRESETS.map(
      (lp) => `
      <button type="button" data-apply-page-layout="${lp.id}" class="text-right p-2.5 rounded-xl bg-white hover:bg-gold-soft border border-slate-200 hover:border-gold transition space-y-1.5">
        ${lp.diagram}
        <div class="text-[11px] font-extrabold text-midnight">${lp.name}</div>
        <div class="text-[10px] text-slate-500 leading-tight">${lp.desc}</div>
      </button>
    `,
    ).join('');
  }
}

function wrapSavedSelectionWithStyle(styleProp, styleVal) {
  if (!savedSelectionRange) return false;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(savedSelectionRange);

  const range = sel.getRangeAt(0);
  if (range.collapsed) return false;

  const common = range.commonAncestorContainer;
  const hostEl = (common.nodeType === 1 ? common : common.parentElement)?.closest('[data-cv-edit]');
  if (!hostEl) return false;

  const span = document.createElement('span');
  span.style[styleProp] = styleVal;
  const fragment = range.extractContents();
  span.appendChild(fragment);
  range.insertNode(span);

  // Re-select the newly styled span so the user can apply multiple styles in a row!
  const newRange = document.createRange();
  newRange.selectNodeContents(span);
  sel.removeAllRanges();
  sel.addRange(newRange);
  savedSelectionRange = newRange.cloneRange();

  // Persist into block
  const [blockId, field] = hostEl.getAttribute('data-cv-edit').split('|');
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (blk) {
    if (field === 'rich') {
      blk.richHtml = hostEl.innerHTML;
      blk.content = hostEl.innerText;
    } else {
      blk[field] = hostEl.innerText;
    }
    saveAll();
    checkSheetOverflow();
  }
  return true;
}

function stripInlineCssProp(richHtml, cssPropRegex) {
  if (!richHtml) return '';
  return richHtml.replace(cssPropRegex, '');
}

// === RICH WORD-LIKE TEXT FORMATTING (Supports: Selected Text / Block / Entire Page) ===
export function applyRichTextCommand(cmd, value = null, explicitScope = null) {
  const scope = explicitScope || selectionScope || 'selection';
  const blocks = store.alonConfig.blocks || [];
  const blk = blocks.find((b) => b.id === selectedBlockId);

  pushUndoSnapshot();

  // 1. Apply ONLY to highlighted text selection!
  if (scope === 'selection' && savedSelectionRange) {
    if (cmd === 'textAlign') {
      const map = { right: 'justifyRight', center: 'justifyCenter', left: 'justifyLeft', justify: 'justifyFull' };
      const execName = map[value];
      if (execName) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedSelectionRange);
        document.execCommand(execName, false, null);
        const common = savedSelectionRange.commonAncestorContainer;
        const hostEl = (common.nodeType === 1 ? common : common.parentElement)?.closest('[data-cv-edit]');
        if (hostEl && blk) {
          blk.richHtml = hostEl.innerHTML;
          blk.content = hostEl.innerText;
          saveAll();
        }
        return;
      }
    }
    if (cmd === 'bold' || cmd === 'italic' || cmd === 'underline') {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSelectionRange);
      document.execCommand(cmd, false, null);
      if (sel.rangeCount > 0) savedSelectionRange = sel.getRangeAt(0).cloneRange();
      const common = savedSelectionRange.commonAncestorContainer;
      const hostEl = (common.nodeType === 1 ? common : common.parentElement)?.closest('[data-cv-edit]');
      if (hostEl && blk) {
        blk.richHtml = hostEl.innerHTML;
        blk.content = hostEl.innerText;
        saveAll();
      }
      return;
    }
    if (cmd === 'fontFamily') {
      if (wrapSavedSelectionWithStyle('fontFamily', resolveFontCss(value))) return;
    }
    if (cmd === 'fontSize') {
      if (wrapSavedSelectionWithStyle('fontSize', `${Number(value) || 15}px`)) return;
    }
    if (cmd === 'textColor') {
      if (wrapSavedSelectionWithStyle('color', value)) return;
    }
    if (cmd === 'bgColor') {
      if (wrapSavedSelectionWithStyle('backgroundColor', value)) return;
    }
    if (cmd === 'clearColors') {
      wrapSavedSelectionWithStyle('color', 'inherit');
      wrapSavedSelectionWithStyle('backgroundColor', 'transparent');
      return;
    }
  }

  // 2. Apply to ENTIRE PAGE!
  if (scope === 'page') {
    const pageBlocks = blocks.filter((b) => Number(b.page) === activeCanvasPage && b.type !== 'image');
    pageBlocks.forEach((b) => {
      if (cmd === 'fontFamily') {
        b.fontFamily = value;
        if (b.richHtml) b.richHtml = stripInlineCssProp(b.richHtml, /font-family\s*:[^;"']+;?/gi);
      } else if (cmd === 'fontSize') {
        b.fontSize = Number(value) || 15;
        if (b.richHtml) b.richHtml = stripInlineCssProp(b.richHtml, /font-size\s*:[^;"']+;?/gi);
      } else if (cmd === 'textAlign') b.textAlign = value;
      else if (cmd === 'textColor') b.textColor = value;
      else if (cmd === 'bgColor') b.bgColor = value;
      else if (cmd === 'clearColors') {
        b.textColor = '';
        b.bgColor = '';
      }
    });
    saveAll();
    renderLiveA4Canvas();
    showToast(`ההגדרה הוחלה על כל הטקסטים בעמוד ${activeCanvasPage}!`, 'success');
    return;
  }

  // 3. Apply to SELECTED BLOCK / PARAGRAPH!
  if (!blk) return showToast('סמן טקסט או לחץ על תיבה בדף כדי לעצב אותה', 'info');

  if (cmd === 'bold' || cmd === 'italic' || cmd === 'underline') {
    const ed = document.querySelector(`[data-cv-edit="${blk.id}|rich"]`);
    if (ed) {
      const range = document.createRange();
      range.selectNodeContents(ed);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand(cmd, false, null);
      blk.richHtml = ed.innerHTML;
      blk.content = ed.innerText;
      saveAll();
    }
    return;
  }

  if (cmd === 'fontFamily') {
    blk.fontFamily = value;
    if (blk.richHtml) blk.richHtml = stripInlineCssProp(blk.richHtml, /font-family\s*:[^;"']+;?/gi);
  } else if (cmd === 'fontSize') {
    blk.fontSize = Number(value) || 15;
    if (blk.richHtml) blk.richHtml = stripInlineCssProp(blk.richHtml, /font-size\s*:[^;"']+;?/gi);
  } else if (cmd === 'textAlign') {
    blk.textAlign = value;
    if (blk.richHtml) blk.richHtml = stripInlineCssProp(blk.richHtml, /text-align\s*:[^;"']+;?/gi);
  } else if (cmd === 'textColor') blk.textColor = value;
  else if (cmd === 'bgColor') {
    if (blk.bgColor !== value) prevBlockBgColor = blk.bgColor || '';
    blk.bgColor = value;
    blk.plainStyle = value === 'transparent';
  } else if (cmd === 'clearColors') {
    prevBlockBgColor = blk.bgColor || '';
    blk.textColor = '';
    blk.bgColor = 'transparent';
    blk.plainStyle = true;
    blk.frameStyle = 'none';
  }

  saveAll();
  renderLiveA4Canvas();
}

// === CANVAS TOOLBAR & BLOCK ACTIONS ===
export function setCanvasFilterPage(pageNum) {
  activeCanvasPage = Math.max(1, Number(pageNum) || 1);
  renderLiveA4Canvas();
}

export function setAlonPageBgColor(colorHex) {
  if (store.alonConfig.pageBgColor && store.alonConfig.pageBgColor !== colorHex) {
    prevPageBgColor = store.alonConfig.pageBgColor;
  }
  store.alonConfig.pageBgColor = colorHex || '#FFFFFF';
  saveAll();
  renderLiveA4Canvas();
}

export function undoAlonPageBgColor() {
  const cur = store.alonConfig.pageBgColor || '#FFFFFF';
  store.alonConfig.pageBgColor = prevPageBgColor || '#FFFFFF';
  prevPageBgColor = cur;
  saveAll();
  renderLiveA4Canvas();
  showToast('חזרנו לצבע הרקע הקודם', 'info');
}

export function duplicateCanvasBlock(blockId) {
  const list = store.alonConfig.blocks || [];
  const orig = list.find((b) => b.id === blockId);
  if (!orig) return;
  const clone = JSON.parse(JSON.stringify(orig));
  clone.id = makeBlockId(orig.type || 'blk');
  clone.x = Math.max(0, Math.min(100 - clone.w, (clone.x || 3) + 2));
  clone.y = Math.min(85, (clone.y || 10) + 4);
  list.push(clone);
  selectedBlockId = clone.id;
  saveAll();
  renderLiveA4Canvas();
  showToast('התיבה שוכפלה! גרור אותה למקום הרצוי.', 'success');
}

export function undoSelectedBlockBg() {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === selectedBlockId);
  if (!blk) return;
  const cur = blk.bgColor || '';
  blk.bgColor = prevBlockBgColor;
  prevBlockBgColor = cur;
  saveAll();
  renderLiveA4Canvas();
}

export function handleFooterEdit(side, newText) {
  if (side === 'right') store.alonConfig.footerRight = newText;
  else store.alonConfig.footerLeft = newText;
  saveAll();
}

export function setAlonPageSize(sizeId) {
  if (!PAGE_SIZES[sizeId]) return;
  store.alonConfig.pageSize = sizeId;
  saveAll();
  renderLiveA4Canvas();
  showToast(`גודל הדף שונה ל-${PAGE_SIZES[sizeId].label}!`, 'success');
}

export function addCanvasPage() {
  const cur = Math.max(1, Math.min(6, Number(store.alonConfig.pageCount) || 4));
  if (cur >= 6) return showToast('ניתן להגדיר עד 6 עמודים בגיליון', 'info');
  store.alonConfig.pageCount = cur + 1;
  activeCanvasPage = cur + 1;
  saveAll();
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
  saveAll();
  renderLiveA4Canvas();
  showToast(`עמוד ${cur} הוסר`, 'info');
}

export function addBlockToActivePage(kind) {
  const targetPage = Math.max(1, Math.min(store.alonConfig.pageCount || 4, activeCanvasPage));
  const cfg = store.alonConfig;
  if (!Array.isArray(cfg.blocks)) cfg.blocks = [];
  let created;

  if (kind === 'heading') created = createHeadingBlock(targetPage, 'כותרת חדשה - גרור לכל מקום');
  else if (kind === 'article') {
    // Clean plain floating text by default (NO frame, NO title, NO tag, NO background!)
    created = {
      id: makeBlockId('art'),
      type: 'article',
      page: targetPage,
      x: 10,
      y: 25,
      w: 80,
      layer: 'foreground',
      opacity: 1,
      tag: '',
      title: '',
      content: 'לחץ כאן לכתיבת טקסט חופשי... סמן מילים לעריכה עשירה במקום, או לחץ "מסגרת" להוספת מסגרת/רקע.',
      layoutStyle: 'one-col',
      frameStyle: 'none',
      fontFamily: 'Frank Ruhl Libre',
      fontSize: 16,
      textColor: '',
      bgColor: '',
      textAlign: 'right',
      approved: true,
    };
  } else if (kind === 'dedication') created = createDedicationBlock(cfg, targetPage, 16);
  else if (kind === 'masthead') created = createMastheadBlock(cfg);
  else if (kind === 'shabbat_times') created = createShabbatTimesBlock(targetPage, store.shabbatCities);
  else if (kind === 'prayer_times') created = createPrayerTimesBlock(cfg, targetPage);

  if (created) {
    cfg.blocks.push(created);
    selectedBlockId = created.id;
    saveAll();
    renderLiveA4Canvas();
    showToast(`נוסף לעמוד ${targetPage}! גרור את הסרגל השחור כדי למקם בחופשיות.`, 'success');
  }
}

export async function addQuickImageToActivePage(file) {
  if (!file) return;
  try {
    const compressed = await compressImageForOcr(file, 960, 0.82);
    const targetPage = Math.max(1, Math.min(store.alonConfig.pageCount || 4, activeCanvasPage));
    const imgBlk = {
      id: makeBlockId('img'),
      type: 'image',
      page: targetPage,
      x: 20,
      y: 25,
      w: 58,
      layer: 'foreground',
      opacity: 1,
      title: 'כיתוב לתמונה',
      imageDataUrl: compressed.dataUrl,
      frameStyle: 'thin',
      approved: true,
      isManual: true,
    };
    store.alonConfig.blocks.push(imgBlk);
    selectedBlockId = imgBlk.id;
    saveAll();
    renderLiveA4Canvas();
    showToast('התמונה נוספה! אפשר לגרור, לשנות רוחב, להעביר מאחורי הדף ולשנות שקיפות.', 'success');
  } catch (err) {
    showToast(`שגיאה בטעינת התמונה: ${err.message}`, 'error');
  }
}

export function selectBlockById(id) {
  selectedBlockId = id;
  renderLiveA4Canvas();
}

export function openDesignGalleryModal(blockId = null) {
  if (blockId) selectedBlockId = blockId;
  const panel = document.getElementById('alon-design-gallery-drawer');
  if (panel) {
    panel.classList.remove('hidden');
  }
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === selectedBlockId);
  const labelEl = document.getElementById('design-panel-active-block');
  if (labelEl) {
    const names = {
      masthead: 'כותרת שער',
      dedication: 'מסגרת הקדשה',
      heading: 'כותרת',
      article: blk?.title || 'תיבת טקסט',
      image: 'תמונה',
      shabbat_times: 'זמני שבת',
      prayer_times: 'זמני תפילות',
    };
    labelEl.textContent = blk ? `עורך כעת: ${names[blk.type] || 'אלמנט'}` : 'לחץ על תיבה בדף לעריכה';
  }
  renderLiveA4Canvas();
}

export function closeDesignGalleryModal() {
  const panel = document.getElementById('alon-design-gallery-drawer');
  if (panel) {
    panel.classList.add('hidden');
  }
}

export function applyFrameToSelectedBlock(frameId) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === selectedBlockId);
  if (!blk) return showToast('לחץ תחילה על אלמנט בדף כדי לבחור לו מסגרת', 'info');
  pushUndoSnapshot();
  blk.frameStyle = frameId;
  saveAll();
  renderLiveA4Canvas();
}

export function applyPageLayoutPreset(presetId) {
  pushUndoSnapshot();
  applyLayoutPresetToPage(store.alonConfig.blocks, activeCanvasPage, presetId);
  saveAll();
  renderLiveA4Canvas();
  showToast('העימוד הוחל על העמוד מבלי לשנות מילה מהטקסט!', 'success');
}

export function handleCanvasBlockAction(type, blockId, value) {
  const list = store.alonConfig.blocks || [];
  const idx = list.findIndex((b) => b.id === blockId);
  if (idx === -1) return;
  const blk = list[idx];

  if (type === 'delete') {
    pushUndoSnapshot();
    list.splice(idx, 1);
    if (selectedBlockId === blockId) selectedBlockId = null;
    saveAll();
    renderLiveA4Canvas();
    showToast('האלמנט הוסר', 'info');
  } else if (type === 'page') {
    blk.page = Number(value) || 1;
    saveAll();
    renderLiveA4Canvas();
  } else if (type === 'layout') {
    blk.layoutStyle = value;
    saveAll();
    renderLiveA4Canvas();
  } else if (type === 'layer') {
    blk.layer = blk.layer === 'background' ? 'foreground' : 'background';
    if (blk.layer === 'background' && (blk.opacity ?? 1) > 0.45) blk.opacity = 0.2;
    if (blk.layer === 'foreground' && (blk.opacity ?? 1) < 0.5) blk.opacity = 1;
    saveAll();
    renderLiveA4Canvas();
    showToast(blk.layer === 'background' ? 'התמונה הועברה מאחורי הדף (רקע)!' : 'התמונה הוחזרה לקדמה!', 'info');
  } else if (type === 'opacity') {
    blk.opacity = Math.max(0.1, Math.min(1, Number(value) / 100));
    const el = document.querySelector(`[data-cv-abs-block="${blockId}"]`);
    if (el) el.style.opacity = String(blk.opacity);
    saveAll();
  } else if (type === 'open-frames') {
    openDesignGalleryModal(blockId);
  } else if (type === 'add-title') {
    blk.title = 'כותרת חדשה';
    saveAll();
    renderLiveA4Canvas();
  } else if (type === 'add-city') {
    if (!Array.isArray(blk.cities)) blk.cities = [];
    blk.cities.push({ name: 'עיר חדשה', candles: '16:30', havdalah: '17:35' });
    saveAll();
    renderLiveA4Canvas();
  } else if (type === 'del-city') {
    const ci = Number(value);
    if (Array.isArray(blk.cities)) {
      blk.cities.splice(ci, 1);
      saveAll();
      renderLiveA4Canvas();
    }
  }
}

export function handleShabbatCityEdit(blockId, cityIdx, field, newText) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (!blk || !Array.isArray(blk.cities) || !blk.cities[cityIdx]) return;
  blk.cities[cityIdx][field] = newText.trim();
  saveAll();
}

export function handleCanvasInlineEdit(blockId, field, el) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (!blk) return;

  if (field === 'rich') {
    blk.richHtml = el.innerHTML;
    blk.content = el.innerText;
  } else {
    blk[field] = el.innerText;
    if (blk.type === 'masthead' && field === 'title') {
      store.alonConfig.newsletterName = el.innerText;
    }
  }
  saveAll();
  checkSheetOverflow();
}

export async function improveCanvasBlockWithAI(blockId) {
  const blk = (store.alonConfig.blocks || []).find((b) => b.id === blockId);
  if (!blk) return;

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  showToast(`משפר את "${blk.title || blk.tag}" ב-AI...`, 'info');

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
                text: `שפר והעמק את המדור הבא עבור עלון שבת ל${parasha} (כ-240 מילים).\nכותרת: ${blk.title}\nתוכן:\n${blk.content}\nהחזר JSON בלבד: { "title": "כותרת", "content": "תוכן משופר" }`,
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
    blk.richHtml = '';
    saveAll();
    renderLiveA4Canvas();
    showToast('המדור שופר בהצלחה!', 'success');
  } catch (err) {
    showToast(`שגיאה בשיפור המדור: ${err.message}`, 'error');
  }
}

// === NON-DESTRUCTIVE AI ALTERNATIVE DESIGN & LAYOUT PREVIEW (ZERO TEXT CHANGES!) ===
export async function openAiAlternativeDesignModal() {
  const cfg = store.alonConfig;
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));

  showToast('ה-AI מכין חלופת עיצוב ועימוד משופרת (ללא שינוי הטקסט שלך)...', 'info');

  // Deep clone blocks so user's exact text is 100% preserved!
  const altBlocks = JSON.parse(JSON.stringify(ensureCanvasBlocks()));
  autoBalanceBlocks(altBlocks, pageCount);
  applyLayoutPresetToPage(altBlocks, activeCanvasPage, activeCanvasPage === 1 ? 'classic-cover' : 'main-plus-sidebar');

  // Ask AI for a fresh cohesive color + frame upgrade (fast!)
  let suggestedColors = { primary: '#1E3A5F', accent: '#C6922E', accentSoft: '#F8FAFC' };
  let suggestedFrame = 'ornate';
  let reason = 'עימוד מאוזן עם ניגודיות גבוהה, מסגרת מפוארת ושילוב צבעים קריא להדפסה.';

  try {
    const { text } = await callGeminiAPI(
      {
        systemInstruction: { parts: [{ text: 'אתה מעצב עלוני שבת. החזר JSON בודד בלבד.' }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `הצע חלופת עיצוב אחת מרשימה יותר לעלון "${cfg.newsletterName}" ל${parasha}.\nהחזר JSON: { "primary": "#HEX", "accent": "#HEX", "accentSoft": "#HEX", "pageFrameStyle": "ornate" | "double-gold" | "thin", "articleFrame": "thin" | "right-stripe" | "card-shadow" | "parchment", "reason": "הסבר קצר" }`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 512 },
      },
      { taskType: 'fast' },
    );
    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const obj = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
    if (obj.primary && obj.accent) {
      suggestedColors = { primary: obj.primary, accent: obj.accent, accentSoft: obj.accentSoft || '#FCFBF9' };
    }
    if (obj.pageFrameStyle) suggestedFrame = obj.pageFrameStyle;
    if (obj.articleFrame) {
      altBlocks.forEach((b) => {
        if (b.type === 'article') b.frameStyle = obj.articleFrame;
      });
    }
    if (obj.reason) reason = stripLongDashes(obj.reason);
  } catch {
    // Keep clean fallback alternative
  }

  pendingAiAlternative = {
    customColors: suggestedColors,
    pageFrameStyle: suggestedFrame,
    blocks: altBlocks,
    reason,
  };

  const previewHtml = buildMultiPageAlonHtml({
    config: { ...cfg, ...pendingAiAlternative },
    parasha,
    cities: store.shabbatCities,
    isPreview: true,
    singlePageOnly: activeCanvasPage,
  });

  const modal = document.getElementById('alon-ai-alt-modal');
  const iframe = document.getElementById('alon-ai-alt-iframe');
  const reasonEl = document.getElementById('alon-ai-alt-reason');
  if (iframe) iframe.srcdoc = previewHtml;
  if (reasonEl) reasonEl.textContent = reason;
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
}

export function applyPendingAiAlternative() {
  if (!pendingAiAlternative) return;
  store.alonConfig.customColors = { ...pendingAiAlternative.customColors };
  store.alonConfig.pageFrameStyle = pendingAiAlternative.pageFrameStyle;
  store.alonConfig.blocks = pendingAiAlternative.blocks;
  pendingAiAlternative = null;
  saveAll();
  document.getElementById('alon-ai-alt-modal')?.classList.add('hidden');
  document.getElementById('alon-ai-alt-modal')?.classList.remove('flex');
  renderLiveA4Canvas();
  showToast('החלופה הוחלה בהצלחה! כל הטקסט שלך נשמר במלואו ללא שינוי.', 'success');
}

export async function runAiAlonAdvisor(advisorMode) {
  if (advisorMode === 'layout' || advisorMode === 'design') {
    return openAiAlternativeDesignModal();
  }

  // Content ideas advisor
  const panel = document.getElementById('alon-ai-advisor-results');
  if (!panel) return;
  const cfg = store.alonConfig;
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const blocks = ensureCanvasBlocks();

  panel.classList.remove('hidden');
  panel.innerHTML = `<div class="p-3 text-xs font-bold text-midnight">מביא הצעות תוכן ל${escapeHtml(parasha)}...</div>`;

  try {
    const existing = blocks.filter((b) => b.type === 'article').map((b) => b.title).join(', ');
    const { text } = await callGeminiAPI(
      {
        systemInstruction: { parts: [{ text: 'אתה עורך תוכן תורני. החזר מערך JSON תקין בלבד ללא מקפים ארוכים.' }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `הצע 3 מדורים חדשים ומרתקים ל${parasha} שישלימו את העלון (קיים: ${existing}).\nהחזר JSON: [{ "tag": "שם מדור", "title": "כותרת", "summary": "תיאור קצר", "content": "תוכן מוכן (160 מילים)" }]`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048 },
      },
      { taskType: 'alon' },
    );

    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const ideas = JSON.parse(cleaned.slice(cleaned.indexOf('['), cleaned.lastIndexOf(']') + 1));

    panel.innerHTML = `
      <div class="p-3 bg-white border border-gold-border rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        ${ideas
          .map(
            (item, i) => `
          <div class="p-2.5 rounded-xl border border-slate-200 bg-alabaster flex flex-col justify-between gap-2">
            <div>
              <span class="px-2 py-0.5 rounded bg-gold-soft text-gold-amber text-[10px] font-bold">${escapeHtml(item.tag)}</span>
              <div class="text-xs font-extrabold text-midnight mt-1">${escapeHtml(stripLongDashes(item.title))}</div>
              <p class="text-[11px] text-slate-600 mt-0.5">${escapeHtml(stripLongDashes(item.summary))}</p>
            </div>
            <button type="button" data-add-ai-idea="${i}" class="w-full py-1.5 rounded-lg bg-gold hover:bg-gold-amber text-white text-[11px] font-bold">הוסף לעמוד ${activeCanvasPage}</button>
          </div>
        `,
          )
          .join('')}
      </div>
    `;

    panel.querySelectorAll('[data-add-ai-idea]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idea = ideas[Number(btn.getAttribute('data-add-ai-idea'))];
        if (!idea) return;
        store.alonConfig.blocks.push({
          id: makeBlockId('art'),
          type: 'article',
          page: activeCanvasPage,
          x: 5,
          y: 45,
          w: 90,
          layer: 'foreground',
          opacity: 1,
          tag: stripLongDashes(idea.tag || 'מדור מיוחד'),
          title: stripLongDashes(idea.title || ''),
          content: stripLongDashes(idea.content || ''),
          layoutStyle: 'two-col',
          frameStyle: 'thin',
          fontFamily: 'Frank Ruhl Libre',
          fontSize: 15,
          approved: true,
        });
        saveAll();
        renderLiveA4Canvas();
        showToast(`"${idea.title}" נוסף לעמוד ${activeCanvasPage}!`, 'success');
      });
    });
  } catch (err) {
    panel.innerHTML = `<div class="p-3 text-xs text-red-600">שגיאה: ${escapeHtml(err.message)}</div>`;
  }
}

// ==================== SHAPES, JEWISH ICONS & 6 STUDIO AI TOOLS WITH 5-FREE QUOTA ====================

export function updateAlonAiQuotaBadge() {
  const cfg = store.alonConfig || {};
  if (typeof cfg.freeAiLeft !== 'number') cfg.freeAiLeft = 5;
  const el = document.getElementById('alon-ai-quota-badge');
  if (el) {
    el.textContent = cfg.freeAiLeft > 0 ? `${cfg.freeAiLeft}/5 חינם` : `יתרה: ${store.minutes || 0} דק׳`;
  }
}

function consumeAlonAiQuota(minuteCost = 3) {
  const cfg = store.alonConfig || {};
  if (typeof cfg.freeAiLeft !== 'number') cfg.freeAiLeft = 5;
  if (cfg.freeAiLeft > 0) {
    cfg.freeAiLeft -= 1;
    saveAll();
    updateAlonAiQuotaBadge();
    return { ok: true, usedFree: true, remainingFree: cfg.freeAiLeft };
  }
  if ((Number(store.minutes) || 0) < minuteCost) {
    showToast(`ניצלת את 5 גינרוטי ה-AI החינמיים לעלון. נדרשות ${minuteCost} דקות מהיתרה (יש לך ${store.minutes || 0} דק׳).`, 'error');
    return { ok: false };
  }
  store.minutes = Math.max(0, (Number(store.minutes) || 0) - minuteCost);
  saveAll();
  updateAlonAiQuotaBadge();
  return { ok: true, usedFree: false, chargedMinutes: minuteCost };
}

export function addShapeOrIconBlock(kind, value) {
  const cfg = store.alonConfig;
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const targetPage = filterPageNum === 'all' ? 1 : Math.min(pageCount, Number(filterPageNum) || 1);
  pushUndoSnapshot();
  cfg.blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];

  const isIcon = kind === 'icon';
  const newBlock = {
    id: makeBlockId(isIcon ? 'ico' : 'shp'),
    type: isIcon ? 'icon' : 'shape',
    shapeKind: isIcon ? undefined : value,
    title: value === 'ribbon' ? 'כותרת מדור מהודרת' : '',
    content: isIcon ? value : '',
    page: targetPage,
    xPct: 35,
    yPct: 35,
    wPct: isIcon ? 14 : value === 'divider' ? 84 : value === 'circle' ? 22 : 42,
    hPct: isIcon ? 10 : value === 'divider' ? 5 : value === 'ribbon' ? 9 : 16,
    fontSize: isIcon ? 48 : 16,
    bgColor: value === 'rect' || value === 'circle' ? '#FDF8EE' : '',
    approved: true,
    isManual: true,
  };

  cfg.blocks.push(newBlock);
  selectedBlockId = newBlock.id;
  saveAll();
  renderLiveA4Canvas();
  showToast(isIcon ? `האייקון ${value} נוסף לעמוד ${targetPage}! גרור ושנה גודל בחופשיות.` : `הצורה נוספה לעמוד ${targetPage}!`, 'success');
}

export async function runAlonStudioAiTool(toolName) {
  const cfg = store.alonConfig;
  const blocks = ensureCanvasBlocks();
  const pageCount = Math.max(1, Math.min(6, Number(cfg.pageCount) || 4));
  const activePage = filterPageNum === 'all' ? 1 : Math.min(pageCount, Number(filterPageNum) || 1);
  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';

  const isPageTool = toolName === 'design_page' || toolName === 'next_page';
  const cost = isPageTool ? 6 : 3;

  if (['design_block', 'polish_block', 'sources_block'].includes(toolName)) {
    const blk = blocks.find((b) => b.id === selectedBlockId && b.type !== 'locked_dedication');
    if (!blk) {
      return showToast('לחץ תחילה על תיבת טקסט/מאמר בעמוד כדי לבחור אותה (תיבות הקדשה נעולות מוגנות)', 'error');
    }
    const q = consumeAlonAiQuota(cost);
    if (!q.ok) return;
    pushUndoSnapshot();
    showToast('ה-AI מעבד את התיבה הנבחרת...', 'info');

    try {
      if (toolName === 'design_block') {
        const frames = ['double-gold', 'filled', 'ornate', 'thin'];
        const fonts = ['torah', 'david', 'heebo'];
        blk.frameStyle = frames[Math.floor(Math.random() * frames.length)];
        blk.fontFamily = fonts[Math.floor(Math.random() * fonts.length)];
        blk.bgColor = blk.frameStyle === 'filled' ? '#FDF8EE' : '#FFFFFF';
        blk.textColor = '#0B132B';
        blk.layoutStyle = (blk.content || '').length > 350 ? 'two-col' : 'one-col';
        saveAll();
        renderLiveA4Canvas();
        return showToast(`ה-AI עיצב את התיבה מחדש! (ניתן לבטל ב-"חזור ↩")`, 'success');
      }

      const instruction =
        toolName === 'polish_block'
          ? 'לטש, הדק ושפר את הניסוח התורני של הטקסט הבא שיהיה חד, מרתק ומתאים לעלון שבת, ללא מקפים ארוכים. החזר את הטקסט המלוטש בלבד.'
          : 'הוסף לטקסט התורני הבא 2-3 מראי מקומות מדויקים ופסוקים רלוונטיים המשולבים בטבעיות, ללא מקפים ארוכים. החזר את הטקסט המעודכן בלבד.';
      const { text } = await callGeminiAPI(
        {
          contents: [{ role: 'user', parts: [{ text: `${instruction}\n\nכותרת: ${blk.title || ''}\nתוכן:\n${blk.content || ''}` }] }],
        },
        { taskType: 'alon', qualityMode: 'fast' },
      );
      if (text?.trim()) {
        blk.content = stripLongDashes(text.trim());
        blk.richHtml = '';
        saveAll();
        renderLiveA4Canvas();
        showToast(toolName === 'polish_block' ? 'הטקסט לוטש ב-AI בהצלחה!' : 'נוספו מקורות ופסוקים לתיבה!', 'success');
      }
    } catch (err) {
      showToast(`שגיאה בכלי ה-AI: ${err.message}`, 'error');
    }
    return;
  }

  if (toolName === 'palette_parasha') {
    const q = consumeAlonAiQuota(3);
    if (!q.ok) return;
    pushUndoSnapshot();
    const palettes = [
      { primary: '#0B132B', accent: '#C6922E', accentSoft: '#FDF8EE' },
      { primary: '#1E3A5F', accent: '#B45309', accentSoft: '#FFFBEB' },
      { primary: '#3B0764', accent: '#D97706', accentSoft: '#FAF5FF' },
      { primary: '#064E3B', accent: '#C6922E', accentSoft: '#ECFDF5' },
      { primary: '#450A0A', accent: '#D4A034', accentSoft: '#FEF2F2' },
    ];
    const pick = palettes[Math.floor(Math.random() * palettes.length)];
    cfg.customColors = { ...(cfg.customColors || {}), ...pick };
    saveAll();
    renderLiveA4Canvas();
    return showToast(`פלטת צבעים חדשה הותאמה ל${parasha}! (ניתן לבטל ב-"חזור ↩")`, 'success');
  }

  if (toolName === 'design_page') {
    const pageBlocks = blocks.filter((b) => Number(b.page) === activePage && !b.isLockedDedication);
    if (!pageBlocks.length) return showToast('אין בלוקים בעמוד זה לעיצוב מחדש', 'error');
    const q = consumeAlonAiQuota(6);
    if (!q.ok) return;
    pushUndoSnapshot();
    // Smart balanced magazine grid auto-layout for all blocks on activePage
    const stepH = Math.max(18, Math.floor(78 / Math.max(1, pageBlocks.length)));
    pageBlocks.forEach((b, i) => {
      b.xPct = i % 2 === 0 ? 4 : 6;
      b.wPct = 90;
      b.yPct = Math.min(82, 12 + i * stepH);
      b.hPct = Math.max(16, stepH - 3);
      b.frameStyle = i === 0 ? 'double-gold' : i % 2 === 1 ? 'filled' : 'thin';
      b.layoutStyle = (b.content || '').length > 320 ? 'two-col' : 'one-col';
    });
    saveAll();
    renderLiveA4Canvas();
    return showToast(`עמוד ${activePage} עוצב ועומד מחדש ב-AI! (ניתן לבטל ב-"חזור ↩")`, 'success');
  }

  if (toolName === 'next_page') {
    if (pageCount >= 6) return showToast('הגעת למקסימום 6 עמודים בעלון', 'error');
    const q = consumeAlonAiQuota(6);
    if (!q.ok) return;
    pushUndoSnapshot();
    showToast(`מגנרט עמוד ${pageCount + 1} שלם בסגנון ועיצוב זהה לעמוד ${activePage}...`, 'info');

    const prevStyleRef = blocks.find((b) => Number(b.page) === activePage && b.type === 'article') || {};
    const newPageNum = pageCount + 1;
    cfg.pageCount = newPageNum;

    try {
      const { text } = await callGeminiAPI(
        {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `צור 2 מדורים חדשים ומרתקים לעמוד ${newPageNum} של עלון השבת "${cfg.newsletterName || 'עלון שבת'}" ל${parasha} (ללא מקפים ארוכים). החזר JSON בלבד כמערך של 2 אובייקטים: [{"tag":"...","title":"...","content":"..."}]`,
                },
              ],
            },
          ],
        },
        { taskType: 'alon', qualityMode: 'fast' },
      );
      const m = text.match(/\[[\s\S]*\]/);
      const arr = m ? JSON.parse(m[0]) : [];
      const items = arr.length
        ? arr
        : [
            { tag: 'פנינים לפרשה', title: `חידושים נוספים ל${parasha}`, content: text.trim() || 'דברי תורה לפרשת השבוע.' },
          ];
      items.slice(0, 2).forEach((sec, idx) => {
        cfg.blocks.push({
          id: makeBlockId('ai_pg'),
          type: 'article',
          tag: stripLongDashes(sec.tag || 'מדור המשך'),
          title: stripLongDashes(sec.title || parasha),
          content: stripLongDashes(sec.content || ''),
          page: newPageNum,
          xPct: 5,
          yPct: idx === 0 ? 10 : 52,
          wPct: 90,
          hPct: 38,
          fontFamily: prevStyleRef.fontFamily || 'torah',
          fontSize: prevStyleRef.fontSize || 15,
          frameStyle: prevStyleRef.frameStyle || 'double-gold',
          bgColor: prevStyleRef.bgColor || '#FFFFFF',
          textColor: prevStyleRef.textColor || '',
          layoutStyle: prevStyleRef.layoutStyle || 'two-col',
          approved: true,
          isManual: false,
        });
      });
      filterPageNum = newPageNum;
      saveAll();
      renderLiveA4Canvas();
      showToast(`עמוד ${newPageNum} נוצר בהצלחה בסגנון התואם לעמוד הקודם!`, 'success');
    } catch (err) {
      showToast(`שגיאה בגינרוט העמוד הבא: ${err.message}`, 'error');
    }
  }
}
