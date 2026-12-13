/**
 * Shabbat Alon Design Gallery:
 * - 4 Page Sizes (A4, A5, B5, A3)
 * - 5 Hebrew Torah & Modern Fonts
 * - 12 Rich Frame Styles with Miniature Previews
 * - 6 Visual Page Layout Presets (with mini-diagrams & non-destructive text-preserving rearrangement)
 */

export const PAGE_SIZES = {
  A4: { id: 'A4', label: 'A4 רגיל (210×297)', cssSize: 'A4 portrait', widthMm: 210, heightMm: 297, canvasW: 794, canvasH: 1123 },
  A5: { id: 'A5', label: 'A5 חוברת קטנה (148×210)', cssSize: 'A5 portrait', widthMm: 148, heightMm: 210, canvasW: 560, canvasH: 794 },
  B5: { id: 'B5', label: 'B5 ספר תורני (176×250)', cssSize: '176mm 250mm', widthMm: 176, heightMm: 250, canvasW: 665, canvasH: 945 },
  A3: { id: 'A3', label: 'A3 גיליון גדול (297×420)', cssSize: 'A3 portrait', widthMm: 297, heightMm: 420, canvasW: 960, canvasH: 1358 },
};

export const FONT_FAMILIES = [
  { id: 'Frank Ruhl Libre', label: 'פרנק ריהל (תורני קלאסי)', css: '"Frank Ruhl Libre", "David", serif' },
  { id: 'David Libre', label: 'דוד ליברה (ספר קודש)', css: '"David Libre", "David", serif' },
  { id: 'Heebo', label: 'היבו (נקי ומודרני)', css: '"Heebo", sans-serif' },
  { id: 'Assistant', label: 'אסיסטנט (אלגנטי)', css: '"Assistant", sans-serif' },
  { id: 'Rubik', label: 'רוביק (רך ומזמין)', css: '"Rubik", sans-serif' },
];

export const FRAME_PALETTE = [
  { id: 'none', name: 'ללא מסגרת', css: () => 'border: none; padding: 2px;' },
  { id: 'square-sharp', name: 'מרובעת חדה', css: (p) => `border: 2px solid ${p.primary}; border-radius: 0px; padding: 10px 12px;` },
  { id: 'square-double', name: 'מרובעת כפולה', css: (p) => `border: 3px double ${p.accent}; border-radius: 0px; padding: 10px 12px;` },
  { id: 'thin', name: 'קו דק אלגנטי', css: (p) => `border: 1.5px solid ${p.border}; border-radius: 10px; padding: 10px 12px;` },
  { id: 'double', name: 'כפולה מוזהבת', css: (p) => `border: 3px double ${p.accent}; border-radius: 10px; padding: 10px 12px;` },
  { id: 'filled', name: 'רקע עדין ומסגרת', css: (p) => `background: ${p.accentSoft}; border: 1.5px solid ${p.accent}; border-radius: 10px; padding: 10px 12px;` },
  { id: 'royal-corners', name: 'מלכותית כפולה', css: (p) => `border: 2px solid ${p.primary}; box-shadow: inset 0 0 0 3px #ffffff, inset 0 0 0 4.5px ${p.accent}; border-radius: 8px; padding: 12px 14px;` },
  { id: 'parchment', name: 'קלף עתיק', css: (p) => `background: #FCF9F0; border: 2px solid #D4AF37; box-shadow: 0 3px 10px rgba(180,130,30,0.12); border-radius: 6px; padding: 11px 13px;` },
  { id: 'top-bottom', name: 'קווים עליון ותחתון', css: (p) => `border-top: 3px solid ${p.primary}; border-bottom: 3px solid ${p.accent}; padding: 10px 6px;` },
  { id: 'dashed-soft', name: 'מקווקוות עדינה', css: (p) => `border: 1.5px dashed ${p.accent}; background: ${p.accentSoft}; border-radius: 12px; padding: 10px 12px;` },
  { id: 'card-shadow', name: 'כרטיס מודרני מוצלל', css: () => 'background: #ffffff; border: 1px solid #e2e8f0; box-shadow: 0 6px 18px rgba(15,23,42,0.08); border-radius: 14px; padding: 12px 14px;' },
  { id: 'right-stripe', name: 'פס צד ימני בולט', css: (p) => `border-right: 5px solid ${p.accent}; background: ${p.accentSoft}; border-radius: 8px 0 0 8px; padding: 10px 14px;` },
  { id: 'navy-gold', name: 'מסגרת כחול וזהב', css: (p) => `border: 2px solid ${p.primary}; border-top: 5px solid ${p.accent}; border-radius: 10px; padding: 10px 12px; background: #ffffff;` },
  { id: 'dark-highlight', name: 'תיבה כהה יוקרתית', css: (p) => `background: ${p.primary}; color: #ffffff; border: 2px solid ${p.accent}; border-radius: 12px; padding: 12px 14px;` },
];

export function getFrameCssById(frameId, palette) {
  const item = FRAME_PALETTE.find((f) => f.id === frameId) || FRAME_PALETTE[0];
  return item.css(palette);
}

export function renderFrameMiniCardHtml(frame, palette, activeId) {
  const style = frame.css(palette);
  const isActive = frame.id === activeId;
  return `
    <button type="button" data-pick-frame="${frame.id}" class="text-right p-2 rounded-xl border-2 transition ${isActive ? 'border-gold bg-gold-soft/50' : 'border-slate-200 bg-white hover:border-gold/60'}">
      <div class="h-11 mb-1.5 flex items-center justify-center overflow-hidden" style="${style} padding:4px;">
        <div class="w-10 h-1.5 rounded-full opacity-50" style="background:${frame.id === 'dark-highlight' ? '#fde68a' : palette.primary}"></div>
      </div>
      <div class="text-[10px] font-bold text-midnight text-center truncate">${frame.name}</div>
    </button>
  `;
}

export const PAGE_LAYOUT_PRESETS = [
  {
    id: 'classic-cover',
    name: 'שער קלאסי + מאמר רחב',
    desc: 'כותרת מלאה למעלה, תיבת הקדשה ומאמר ראשי ב-2 טורים',
    diagram: `<div class="h-14 border rounded bg-white p-1 flex flex-col gap-1"><div class="h-3 rounded bg-slate-800"></div><div class="h-1.5 rounded bg-amber-200"></div><div class="flex-1 grid grid-cols-2 gap-1"><div class="bg-slate-200 rounded"></div><div class="bg-slate-200 rounded"></div></div></div>`,
  },
  {
    id: 'two-even-cols',
    name: '2 טורים מקבילים (עיתון)',
    desc: 'חלוקה שווה של המדורים לימין ולשמאל הדף',
    diagram: `<div class="h-14 border rounded bg-white p-1 grid grid-cols-2 gap-1"><div class="flex flex-col gap-1"><div class="flex-1 bg-slate-200 rounded"></div><div class="flex-1 bg-amber-100 rounded"></div></div><div class="flex flex-col gap-1"><div class="flex-1 bg-slate-200 rounded"></div><div class="flex-1 bg-slate-200 rounded"></div></div></div>`,
  },
  {
    id: 'main-plus-sidebar',
    name: 'טור ראשי + טור צד צר',
    desc: 'מאמר רחב (64%) בצד ימין ופינות קצרות/תמונה (32%) בצד שמאל',
    diagram: `<div class="h-14 border rounded bg-white p-1 grid grid-cols-3 gap-1"><div class="col-span-2 bg-slate-200 rounded"></div><div class="flex flex-col gap-1"><div class="flex-1 bg-amber-200 rounded"></div><div class="flex-1 bg-slate-200 rounded"></div></div></div>`,
  },
  {
    id: 'four-quadrants',
    name: 'רשת 4 מדורים מסודרת',
    desc: '4 קוביות שוות (הלכה, סיפור, וורט, חידון ילדים)',
    diagram: `<div class="h-14 border rounded bg-white p-1 grid grid-cols-2 grid-rows-2 gap-1"><div class="bg-slate-200 rounded"></div><div class="bg-amber-100 rounded"></div><div class="bg-amber-100 rounded"></div><div class="bg-slate-200 rounded"></div></div>`,
  },
  {
    id: 'stacked-clean',
    name: 'מדורים מדורגים לרוחב מלא',
    desc: 'כל מדור ברוחב מלא אחד מתחת לשני (קריא ונקי)',
    diagram: `<div class="h-14 border rounded bg-white p-1 flex flex-col gap-1"><div class="flex-1 bg-slate-200 rounded"></div><div class="flex-1 bg-amber-100 rounded"></div><div class="flex-1 bg-slate-200 rounded"></div></div>`,
  },
  {
    id: 'community-back',
    name: 'גב קהילתי (זמנים + הקדשה)',
    desc: 'תוכן למעלה + זמני שבת ותפילות זה לצד זה בתחתית הדף',
    diagram: `<div class="h-14 border rounded bg-white p-1 flex flex-col gap-1"><div class="flex-1 bg-slate-200 rounded"></div><div class="h-5 grid grid-cols-2 gap-1"><div class="bg-slate-700 rounded"></div><div class="bg-amber-300 rounded"></div></div></div>`,
  },
];

/**
 * Rearranges existing blocks on a specific page into the chosen layout preset
 * WITHOUT changing a single character of the user's text!
 */
export function applyLayoutPresetToPage(blocks, pageNum, presetId) {
  const pageBlocks = blocks.filter((b) => Number(b.page) === Number(pageNum) && b.layer !== 'background');
  if (pageBlocks.length === 0) return blocks;

  const masthead = pageBlocks.find((b) => b.type === 'masthead');
  const dedication = pageBlocks.find((b) => b.type === 'dedication');
  const others = pageBlocks.filter((b) => b !== masthead && b !== dedication);

  let cursorY = 3;
  if (masthead) {
    masthead.x = 3;
    masthead.y = cursorY;
    masthead.w = 94;
    cursorY += 18;
  }
  if (dedication) {
    dedication.x = 6;
    dedication.y = cursorY;
    dedication.w = 88;
    cursorY += 9;
  }

  const availH = Math.max(40, 92 - cursorY);

  if (presetId === 'two-even-cols' || presetId === 'four-quadrants') {
    const cols = 2;
    const rows = Math.max(1, Math.ceil(others.length / cols));
    const rowStep = Math.floor(availH / rows);
    others.forEach((b, i) => {
      const col = i % 2; // 0 = right side in RTL (left: 51%), 1 = left side (left: 3%)
      const row = Math.floor(i / 2);
      b.x = col === 0 ? 51 : 3;
      b.y = cursorY + row * rowStep;
      b.w = 46;
      if (b.type === 'article') b.layoutStyle = 'one-col';
    });
  } else if (presetId === 'main-plus-sidebar') {
    others.forEach((b, i) => {
      if (i === 0) {
        b.x = 36;
        b.y = cursorY;
        b.w = 61;
        if (b.type === 'article') b.layoutStyle = 'two-col';
      } else {
        const sideIdx = i - 1;
        const sideStep = Math.floor(availH / Math.max(1, others.length - 1));
        b.x = 3;
        b.y = cursorY + sideIdx * sideStep;
        b.w = 31;
        if (b.type === 'article') b.layoutStyle = 'one-col';
      }
    });
  } else if (presetId === 'community-back') {
    const times = others.filter((b) => b.type === 'shabbat_times' || b.type === 'prayer_times');
    const regular = others.filter((b) => !times.includes(b));
    const regStep = Math.floor(Math.max(20, 56 - cursorY) / Math.max(1, regular.length));
    regular.forEach((b, i) => {
      b.x = 3;
      b.y = cursorY + i * regStep;
      b.w = 94;
      if (b.type === 'article') b.layoutStyle = 'two-col';
    });
    times.forEach((b, i) => {
      b.x = i % 2 === 0 ? 51 : 3;
      b.y = 62;
      b.w = 46;
    });
  } else {
    // classic-cover or stacked-clean
    const step = Math.floor(availH / Math.max(1, others.length));
    others.forEach((b, i) => {
      b.x = 3;
      b.y = cursorY + i * step;
      b.w = 94;
      if (b.type === 'article') b.layoutStyle = presetId === 'classic-cover' ? 'two-col' : 'one-col';
    });
  }

  return blocks;
}
