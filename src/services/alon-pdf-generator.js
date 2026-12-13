/**
 * Publication-Grade Multi-Size Shabbat Alon PDF Generator (A4, A5, B5, A3; 1-6 Pages).
 * Renders exact free-positioned 2D blocks (x%, y%, w%), foreground/background layers,
 * image opacity watermarks, all 12 Frame Palette styles, rich per-block fonts & colors,
 * and editable/deletable Shabbat times cities.
 */

import { getHebrewDateInfo } from '../config/constants.js';
import { buildBlocksFromSections, DEFAULT_SHABBAT_CITIES, normalizeBlockGeometry } from './alon-blocks.js';
import { FONT_FAMILIES, getFrameCssById, PAGE_SIZES } from './alon-design-gallery.js';

export const ALON_TEMPLATES = {
  'classic-gold': {
    id: 'classic-gold',
    name: 'קלאסי מוזהב',
    desc: 'סגנון עלון תורני מסורתי, שמנת, כחול עמוק וזהב',
    primary: '#0B132B',
    accent: '#C6922E',
    accentSoft: '#FDF8EE',
    border: '#E5C98B',
    headerText: '#FFFFFF',
  },
  'yeshiva-navy': {
    id: 'yeshiva-navy',
    name: 'ישיבתי נקי',
    desc: 'קו למדני חד ובהיר, כחול רויאל ומסגרות אלגנטיות',
    primary: '#1E3A5F',
    accent: '#2B6CB0',
    accentSoft: '#F0F7FF',
    border: '#BFDBFE',
    headerText: '#FFFFFF',
  },
  'chasidi-warm': {
    id: 'chasidi-warm',
    name: 'חסידי מלכותי',
    desc: 'גווני יין, בורדו וזהב עתיק, חמים ומרומם לשבת',
    primary: '#4A1525',
    accent: '#B7791F',
    accentSoft: '#FEF9F2',
    border: '#E9CFA0',
    headerText: '#FFFFFF',
  },
  'modern-emerald': {
    id: 'modern-emerald',
    name: 'קהילתי מודרני',
    desc: 'ירוק אזמרגד וזהב עדין, נקי, קריא ומזמין למשפחות',
    primary: '#064E3B',
    accent: '#D97706',
    accentSoft: '#F0FDF4',
    border: '#A7F3D0',
    headerText: '#FFFFFF',
  },
};

export const ALON_INSPIRATION_PRESETS = [
  {
    id: 'shabbat-sheet-1p',
    name: 'דף פרשה קצר (עמוד 1)',
    desc: 'מושלם להדפסה ביתית לשולחן שבת: וורט מרכזי + חידון ילדים + זמני שבת',
    templateId: 'modern-emerald',
    pageSize: 'A4',
    pageCount: 1,
    pageFrameStyle: 'double-gold',
    newsletterName: 'שולחן שבת',
    subtitle: 'פנינים קצרות ושאלות לילדים לפרשת השבוע',
    selectedSections: ['vort_table', 'kids_quiz'],
    customColors: { primary: '', accent: '', accentSoft: '' },
  },
  {
    id: 'community-classic-4p',
    name: 'עלון קהילה קלאסי (4 עמודים)',
    desc: 'הפורמט הנפוץ ביותר בבתי כנסת: שער, הלכה, סיפור, וורט, ילדים וזמני תפילות',
    templateId: 'classic-gold',
    pageSize: 'A4',
    pageCount: 4,
    pageFrameStyle: 'ornate',
    newsletterName: 'אור השבת',
    subtitle: 'עלון שבועי לפרשת השבוע, הלכה וסיפורי צדיקים',
    selectedSections: ['main_parasha', 'halacha', 'story', 'vort_table', 'kids_quiz', 'shut'],
    customColors: { primary: '', accent: '', accentSoft: '' },
  },
  {
    id: 'chasidi-2p',
    name: 'גיליון חסידי דו-צדדי (2 עמודים)',
    desc: 'חוברת B5/A4 דו-צדדית מרוכזת: מאמר חסידי, סיפור צדיקים ופנינה לשולחן שבת',
    templateId: 'chasidi-warm',
    pageSize: 'B5',
    pageCount: 2,
    pageFrameStyle: 'double-gold',
    newsletterName: 'נר לשבת',
    subtitle: 'אור החסידות וסיפורי צדיקים לפרשת השבוע',
    selectedSections: ['main_parasha', 'story', 'vort_table'],
    customColors: { primary: '', accent: '', accentSoft: '' },
  },
  {
    id: 'yeshiva-deep-6p',
    name: 'קובץ ישיבתי מורחב (6 עמודים)',
    desc: 'גיליון מלא לכוללים וישיבות עם שו"ת, הלכה למעשה ומקום למאמרי אברכים',
    templateId: 'yeshiva-navy',
    pageSize: 'A4',
    pageCount: 6,
    pageFrameStyle: 'thin',
    newsletterName: 'קול בית המדרש',
    subtitle: 'חידושי תורה, שו"ת והלכה למעשה מאברכי הכולל',
    selectedSections: ['main_parasha', 'shut', 'halacha', 'story', 'vort_table', 'kids_quiz'],
    customColors: { primary: '', accent: '', accentSoft: '' },
  },
];

export function resolveAlonPalette(config) {
  const base = ALON_TEMPLATES[config?.templateId] || ALON_TEMPLATES['classic-gold'];
  const custom = config?.customColors || {};
  return {
    primary: custom.primary || base.primary,
    accent: custom.accent || base.accent,
    accentSoft: custom.accentSoft || base.accentSoft,
    border: base.border,
    headerText: base.headerText || '#FFFFFF',
  };
}

export function renderTemplateMiniPreviewHtml(tpl) {
  return `
    <div class="w-full h-24 rounded-xl border overflow-hidden bg-white p-1.5 flex flex-col gap-1 shadow-xs pointer-events-none" style="border-color:${tpl.border}">
      <div class="rounded-md px-2 py-1.5 text-center" style="background:${tpl.primary}; border-bottom: 2px solid ${tpl.accent}">
        <div class="h-1.5 w-10 mx-auto rounded-full opacity-75 mb-1" style="background:${tpl.accent}"></div>
        <div class="text-[9px] font-torah font-bold text-white leading-none">אור השבת</div>
      </div>
      <div class="rounded px-1.5 py-0.5 text-center" style="background:${tpl.accentSoft}; border:1px solid ${tpl.accent}">
        <div class="h-1 w-14 mx-auto rounded-full" style="background:${tpl.primary}; opacity:0.6"></div>
      </div>
      <div class="grid grid-cols-2 gap-1.5 flex-1 px-0.5 pt-0.5">
        <div class="space-y-1 border-l pl-1" style="border-color:${tpl.border}">
          <div class="h-1.5 w-8 rounded" style="background:${tpl.primary}"></div>
          <div class="h-1 w-full rounded bg-slate-200"></div>
          <div class="h-1 w-5/6 rounded bg-slate-200"></div>
        </div>
        <div class="space-y-1">
          <div class="h-1.5 w-7 rounded" style="background:${tpl.accent}"></div>
          <div class="h-1 w-full rounded bg-slate-200"></div>
          <div class="h-1 w-4/5 rounded bg-slate-200"></div>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderRichOrPlain(text, richHtml) {
  if (richHtml && richHtml.trim()) return richHtml;
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (/^[•\-*]\s+/.test(line)) {
        return `<p class="bullet-p"><span class="b-dot">◆</span> ${escapeHtml(line.replace(/^[•\-*]\s+/, ''))}</p>`;
      }
      return `<p>${escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`;
    })
    .join('\n');
}

function resolveFontCss(fontId) {
  const f = FONT_FAMILIES.find((x) => x.id === fontId);
  return f ? f.css : FONT_FAMILIES[0].css;
}

function renderBlockForPrint(block, { config, palette, parasha, hebrewDate, fallbackCities }) {
  normalizeBlockGeometry(block);
  const zIndex = block.layer === 'background' ? 1 : 10;
  const opacity = typeof block.opacity === 'number' ? block.opacity : 1;
  const frameCss = getFrameCssById(block.frameStyle || 'none', palette);
  const fontCss = resolveFontCss(block.fontFamily);
  const customStyle = [
    `left: ${block.x}%;`,
    `top: ${block.y}%;`,
    `width: ${block.w}%;`,
    block.h ? `height: ${block.h}%;` : '',
    `z-index: ${zIndex};`,
    `opacity: ${opacity};`,
    `font-family: ${fontCss};`,
    block.textColor ? `color: ${block.textColor};` : '',
    block.bgColor ? `background-color: ${block.bgColor};` : '',
    block.textAlign ? `text-align: ${block.textAlign};` : '',
  ]
    .filter(Boolean)
    .join(' ');

  let inner = '';

  if (block.type === 'masthead') {
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    const mhBg = isTransparent ? 'transparent' : block.bgColor || palette.primary;
    const mhColor = isTransparent ? block.textColor || palette.primary : block.textColor || '#ffffff';
    const mhBorder = isTransparent ? '' : `border-bottom:4px solid ${palette.accent};`;
    inner = `
      <header class="masthead" style="${frameCss} height:100%; background:${mhBg}; color:${mhColor}; ${mhBorder}">
        ${config.logoDataUrl ? `<img src="${config.logoDataUrl}" alt="לוגו" class="masthead-logo" />` : ''}
        <div class="masthead-center" style="text-align:${block.textAlign || 'center'};">
          <div class="masthead-parasha" style="${isTransparent ? `color:${palette.accent};` : ''}">בס"ד | ${escapeHtml(parasha)} | גיליון מס׳ ${escapeHtml(String(config.issueNumber || 1))} | ${escapeHtml(hebrewDate)}</div>
          <h1 style="${block.fontSize ? `font-size:${block.fontSize}px;` : ''}">${escapeHtml(block.title || config.newsletterName || 'אור השבת')}</h1>
          ${block.subtitle ? `<div class="masthead-sub">${escapeHtml(block.subtitle)}</div>` : ''}
          ${block.communityName ? `<div class="masthead-comm" style="${isTransparent ? `color:${palette.accent};` : ''}">${escapeHtml(block.communityName)}</div>` : ''}
        </div>
      </header>
    `;
  } else if (block.type === 'dedication') {
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    inner = `
      <div class="dedication-box" style="${frameCss} height:100%; ${isTransparent ? 'background:transparent;' : block.bgColor ? `background:${block.bgColor};` : ''} text-align:${block.textAlign || 'center'};">
        <div class="dedication-type">${escapeHtml(block.dedicationType || 'לעילוי נשמת')}</div>
        <div class="dedication-text">${escapeHtml(block.title || '')}</div>
      </div>
    `;
  } else if (block.type === 'heading') {
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    inner = `
      <div class="custom-heading-banner" style="${frameCss} height:100%; ${isTransparent ? 'background:transparent;' : block.bgColor ? `background:${block.bgColor};` : ''} text-align:${block.textAlign || 'center'};">
        ${block.tag ? `<span class="sec-tag">${escapeHtml(block.tag)}</span>` : ''}
        <h2 class="banner-title" style="${block.fontSize ? `font-size:${block.fontSize}px;` : ''}">${escapeHtml(block.title || '')}</h2>
      </div>
    `;
  } else if (block.type === 'image' && block.imageDataUrl) {
    inner = `
      <figure class="img-block" style="${frameCss} height:100%;">
        <img src="${block.imageDataUrl}" alt="${escapeHtml(block.title || 'תמונה')}" style="width:100%; height:auto; display:block; border-radius:8px;" />
        ${block.title ? `<figcaption class="img-caption">${escapeHtml(block.title)}</figcaption>` : ''}
      </figure>
    `;
  } else if (block.type === 'shabbat_times') {
    const citiesList = Array.isArray(block.cities) && block.cities.length > 0 ? block.cities : fallbackCities;
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    const cardBg = isTransparent ? 'transparent' : block.bgColor || '#ffffff';
    const headStyle = isTransparent
      ? `background:transparent; color:${block.textColor || palette.primary}; border-bottom:1.5px solid ${palette.border};`
      : `background:${palette.primary}; color:#ffffff;`;
    inner = `
      <div class="info-card" style="${frameCss} height:100%; padding:0; background:${cardBg};">
        <div class="info-card-title" style="${headStyle}">${escapeHtml(block.title || 'זמני כניסת ויציאת שבת קודש')} | ${escapeHtml(parasha)}</div>
        <table class="times-table">
          <thead><tr><th>עיר</th><th>הדלקת נרות</th><th>צאת השבת</th></tr></thead>
          <tbody>
            ${citiesList
              .map(
                (c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td>${escapeHtml(c.candles || '')}</td><td>${escapeHtml(c.havdalah || '')}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (block.type === 'prayer_times') {
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    const cardBg = isTransparent ? 'transparent' : block.bgColor || '#ffffff';
    const headStyle = isTransparent
      ? `background:transparent; color:${block.textColor || palette.primary}; border-bottom:1.5px solid ${palette.border};`
      : `background:${palette.primary}; color:#ffffff;`;
    inner = `
      <div class="info-card" style="${frameCss} height:100%; padding:0; background:${cardBg};">
        <div class="info-card-title" style="${headStyle}">${escapeHtml(block.title || 'זמני תפילות ושיעורים')}</div>
        <div class="prayer-lines" style="text-align:${block.textAlign || 'right'}; ${block.fontSize ? `font-size:${block.fontSize}px;` : ''}">${renderRichOrPlain(block.content, block.richHtml)}</div>
      </div>
    `;
  } else {
    const isTwoCol = block.layoutStyle === 'two-col';
    const isTransparent = block.bgColor === 'transparent' || block.plainStyle;
    const textSizeCss = block.fontSize ? `font-size: ${block.fontSize}px;` : '';
    const alignCss = block.textAlign ? `text-align: ${block.textAlign};` : '';
    inner = `
      <article class="sec-block" style="${frameCss} height:100%; ${isTransparent ? 'background:transparent;' : block.bgColor ? `background:${block.bgColor};` : ''}">
        ${block.tag ? `<span class="sec-tag">${escapeHtml(block.tag)}</span>` : ''}
        ${block.title ? `<h2 class="sec-title" style="text-align:${block.textAlign || 'right'};">${escapeHtml(block.title)}</h2>` : ''}
        <div class="sec-body ${isTwoCol ? 'two-col' : ''}" style="${textSizeCss} ${alignCss}">
          ${renderRichOrPlain(block.content, block.richHtml)}
        </div>
      </article>
    `;
  }

  return `<div class="abs-block" style="${customStyle}">${inner}</div>`;
}

export function buildInspirationSampleSections(preset, parasha = 'פרשת השבוע') {
  const pageCount = Math.max(1, Math.min(6, Number(preset?.pageCount) || 4));
  const pool = [
    {
      id: 'main_parasha',
      tag: 'מאמר השבוע',
      title: `האור הפנימי שב${parasha}`,
      layoutStyle: 'two-col',
      frameStyle: 'none',
      content: `בס"ד. בכל שבוע ושבוע טמון בפרשת השבוע כוח מיוחד המאיר את דרכו של האדם בעבודת ה׳ ובחיי היומיום. חז"ל מלמדים אותנו כי התורה אינה רק סיפור דברים מהעבר, אלא הוראה חיה לכל דור ולכל יהודי.\n\nכאשר אנו מתבוננים לעומק בדברי רש"י והרמב"ן על ${parasha}, אנו מגלים יסוד מרכזי: הצלחתו של אדם אינה נמדדת בגודל הרעש החיצוני אלא בעקביות, במסירות ובלב הטהור שהוא משקיע במעשים הקטנים של כל יום.\n\nשבת קודש היא הזמן שבו אנו עוצרים לרגע מהמרוץ, מתבוננים בברכה שזכינו לה השבוע וממלאים את הנשמה בכוחות חדשים לכל השבוע הבא.`,
    },
    {
      id: 'halacha',
      tag: 'הלכה למעשה',
      title: 'הלכות שבת: טלטול מוקצה לצורך גופו ומקומו',
      layoutStyle: 'two-col',
      frameStyle: 'thin',
      content: `פסק מרן בשולחן ערוך (אורח חיים סימן ש"ח סעיף ג׳) כי כלי שמלאכתו לאיסור מותר לטלטלו לצורך גופו או לצורך מקומו. כלומר, מותר להזיז את הכלי כדי לפנות את המקום לישיבה או לסעודה.\n\nאולם יש לשים לב (משנה ברורה שם) שאם מדובר בחפץ שהוא מוקצה מחמת חסרון כיס, אסור לטלטלו אפילו לצורך גופו ומקומו.`,
    },
    {
      id: 'story',
      tag: 'סיפור לשבת',
      title: 'הכוח של מילה אחת טובה בערב שבת',
      layoutStyle: 'two-col',
      frameStyle: 'parchment',
      content: `מעשה באחד מגדולי הדור שהיה עובר בכל ערב שבת בשוק ומקדים שלום בחיוך רחב לכל בעל מלאכה ולכל ילד שפגש בדרכו.\n\nהשיב לתלמידו: לפעמים אדם עבר שבוע קשה ומלא טרדות, והחיוך הקטן הזה בערב שבת מכניס לו את השבת בשמחה לכל המשפחה!`,
    },
    {
      id: 'vort_table',
      tag: 'פנינה לשולחן שבת',
      title: 'וורט קצר לשולחן שבת ב-2 דקות',
      layoutStyle: 'one-col',
      frameStyle: 'right-stripe',
      content: `שאלו המפרשים: מדוע אנו מברכים זה את זה ב"שבת שלום"? כי עיקר מעלתה של השבת היא השלום: שלום בין אדם לבוראו, שלום בתוך המשפחה סביב השולחן, ושלום פנימי בלב.`,
    },
    {
      id: 'shut',
      tag: 'קושיה ותירוץ',
      title: 'שאלה מהפרשה ותשובה לבית המדרש',
      layoutStyle: 'two-col',
      frameStyle: 'thin',
      content: `שאלה: כיצד מיישבים בין חובת ההשתדלות בפרנסה לבין מידת הביטחון?\n\nתשובה: ביאר בעל חובת הלבבות כי ההשתדלות היא כלי בלבד, ואילו הלב יודע שהברכה מגיעה רק מלמעלה.`,
    },
    {
      id: 'kids_quiz',
      tag: 'פינת הילדים',
      title: `חידון לילדים לשולחן שבת | ${parasha}`,
      layoutStyle: 'one-col',
      frameStyle: 'double',
      content: `• מהו השם של פרשת השבוע שלנו ואיזה פסוק פותח אותה?\n• איזו מידה טובה אנו לומדים מהדמויות המרכזיות בפרשה?\n• כמה נרות שבת מדליקים בערב שבת ומדוע?\n• ספרו דבר טוב אחד שעשיתם השבוע לחבר או לאח!`,
    },
  ];

  const chosen = pool.filter((s) => (preset?.selectedSections || []).includes(s.id));
  const list = chosen.length > 0 ? chosen : pool.slice(0, 4);

  return list.map((sec, idx) => {
    const autoPage =
      pageCount === 1
        ? 1
        : idx === 0
          ? 1
          : Math.min(pageCount, Math.max(2, Math.ceil(((idx + 1) / list.length) * Math.max(2, pageCount - (pageCount >= 4 ? 1 : 0)))));
    return { ...sec, page: autoPage, approved: true };
  });
}

export function buildMultiPageAlonHtml({ config, parasha, cities = [], isPreview = false, singlePageOnly = null }) {
  const palette = resolveAlonPalette(config);
  const { hebrewDate } = getHebrewDateInfo();
  const pageCount = Math.max(1, Math.min(6, Number(config.pageCount) || 4));
  const pageSizeObj = PAGE_SIZES[config.pageSize] || PAGE_SIZES.A4;
  const pageFrameStyle = config.pageFrameStyle || 'double-gold';
  const pageBgColor = config.pageBgColor || '#FFFFFF';

  const fallbackCities = cities && cities.length > 0 ? cities : DEFAULT_SHABBAT_CITIES;
  const blocks =
    Array.isArray(config.blocks) && config.blocks.length > 0
      ? config.blocks
      : buildBlocksFromSections(config, config.generatedSections || [], fallbackCities);

  const pageBorderCss =
    pageFrameStyle === 'none'
      ? 'border: none; border-radius: 0;'
      : pageFrameStyle === 'square'
        ? `border: 2px solid ${palette.primary}; border-radius: 0;`
        : pageFrameStyle === 'thin'
          ? `border: 1.5px solid ${palette.accent}; border-radius: 6px;`
          : pageFrameStyle === 'ornate'
            ? `border: 3px double ${palette.accent}; border-radius: 6px; box-shadow: inset 0 0 0 3px ${pageBgColor}, inset 0 0 0 4.5px ${palette.border};`
            : `border: 3px double ${palette.accent}; border-radius: 6px;`;

  const pagesHtml = [];
  const startPage = singlePageOnly ? Math.max(1, Math.min(pageCount, Number(singlePageOnly))) : 1;
  const endPage = singlePageOnly ? startPage : pageCount;

  const hasCustomRight = config.footerRight !== undefined && config.footerRight !== '';
  const hasCustomLeft = config.footerLeft !== undefined && config.footerLeft !== '';

  for (let p = startPage; p <= endPage; p++) {
    const pageBlocks = blocks.filter((b) => Number(b.page) === p);
    const rendered = pageBlocks
      .map((b) => renderBlockForPrint(b, { config, palette, parasha, hebrewDate, fallbackCities }))
      .join('\n');

    const fRight = hasCustomRight ? config.footerRight : `${config.newsletterName || ''} | ${parasha}`;
    const fLeft = hasCustomLeft ? config.footerLeft : `עמוד ${p} מתוך ${pageCount}`;

    pagesHtml.push(`
      <section class="alon-page">
        <div class="page-inner-frame">
          <div class="page-stage">${rendered}</div>
          ${
            fRight.trim() || fLeft.trim()
              ? `<div class="colophon">
                   <span>${escapeHtml(fRight)}</span>
                   <span>${escapeHtml(fLeft)}</span>
                 </div>`
              : ''
          }
        </div>
      </section>
    `);
  }

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(config.newsletterName)} - ${escapeHtml(parasha)} (${pageSizeObj.id})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700;800&family=David+Libre:wght@400;500;700&family=Frank+Ruhl+Libre:wght@400;500;700;900&family=Heebo:wght@400;600;700;800&family=Rubik:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: ${pageSizeObj.cssSize}; margin: 6mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isPreview ? '12px' : '0'};
      background: #cbd5e1;
      color: #0f172a;
      font-family: "Frank Ruhl Libre", "David", serif;
      direction: rtl;
      text-align: right;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-toolbar {
      position: sticky; top: 0; z-index: 99;
      background: ${palette.primary}; color: #ffffff;
      padding: 10px 20px; display: ${isPreview ? 'none' : 'flex'};
      align-items: center; justify-content: space-between;
      font-family: "Heebo", sans-serif; font-size: 13px;
    }
    .print-btn { background: ${palette.accent}; color: #ffffff; border: none; padding: 8px 20px; border-radius: 10px; font-weight: 800; font-family: "Heebo", sans-serif; cursor: pointer; }
    .alon-page {
      width: ${isPreview ? `${pageSizeObj.canvasW}px` : `${pageSizeObj.widthMm}mm`};
      height: ${isPreview ? `${pageSizeObj.canvasH}px` : `${pageSizeObj.heightMm - 12}mm`};
      max-width: 100%;
      margin: 12px auto;
      background: ${pageBgColor};
      padding: 14px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
      display: flex; flex-direction: column;
      overflow: hidden;
      page-break-after: always; break-after: page;
    }
    .alon-page:last-of-type { page-break-after: auto; break-after: auto; }
    .page-inner-frame {
      flex: 1; display: flex; flex-direction: column;
      padding: 8px; position: relative; overflow: hidden;
      ${pageBorderCss}
    }
    .page-stage { flex: 1; position: relative; width: 100%; overflow: hidden; }
    .abs-block { position: absolute; overflow: hidden; }
    .masthead { border-radius: 10px; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .masthead-logo { width: 52px; height: 52px; object-fit: contain; background: #fff; border-radius: 8px; padding: 3px; flex-shrink: 0; }
    .masthead-center { flex: 1; text-align: center; }
    .masthead-parasha { font-family: "Heebo", sans-serif; font-size: 8.5pt; font-weight: 700; color: #fde68a; }
    .masthead h1 { margin: 0; font-size: 24pt; font-weight: 900; line-height: 1.1; }
    .masthead-sub { font-family: "Heebo", sans-serif; font-size: 9pt; opacity: 0.92; margin-top: 2px; }
    .masthead-comm { font-family: "Heebo", sans-serif; font-size: 8pt; color: #fde68a; font-weight: 600; }
    .dedication-box { text-align: center; background: ${palette.accentSoft}; }
    .dedication-type { font-family: "Heebo", sans-serif; font-size: 8.5pt; font-weight: 800; color: ${palette.accent}; }
    .dedication-text { font-size: 11.5pt; font-weight: 700; color: ${palette.primary}; }
    .custom-heading-banner { text-align: center; }
    .banner-title { margin: 2px 0 0 0; font-size: 15pt; font-weight: 900; color: ${palette.primary}; }
    .sec-tag { display: inline-block; font-family: "Heebo", sans-serif; font-size: 7.5pt; font-weight: 800; background: ${palette.primary}; color: #fff; padding: 2px 8px; border-radius: 5px; margin-bottom: 3px; }
    .sec-title { margin: 0 0 5px 0; font-size: 13.5pt; font-weight: 900; color: ${palette.primary}; border-bottom: 1.5px solid ${palette.border}; padding-bottom: 2px; }
    .sec-body { font-size: 10.5pt; line-height: 1.58; text-align: justify; }
    .sec-body.two-col { column-count: 2; column-gap: 14px; column-rule: 1px solid ${palette.border}; }
    .sec-body p { margin: 0 0 5px 0; }
    .bullet-p { padding-right: 4px; }
    .b-dot { color: ${palette.accent}; font-size: 8pt; margin-left: 3px; }
    .img-block { margin: 0; }
    .img-caption { font-family: "Heebo", sans-serif; font-size: 8.5pt; color: #475569; margin-top: 3px; font-weight: 600; text-align: center; }
    .info-card { overflow: hidden; background: #ffffff; }
    .info-card-title { background: ${palette.primary}; color: #fff; font-family: "Heebo", sans-serif; font-size: 9pt; font-weight: 800; padding: 5px 8px; text-align: center; }
    .times-table { width: 100%; border-collapse: collapse; font-family: "Heebo", sans-serif; font-size: 8.5pt; }
    .times-table th, .times-table td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; text-align: center; }
    .times-table th { background: ${palette.accentSoft}; color: ${palette.primary}; font-weight: 800; }
    .prayer-lines { padding: 6px 9px; font-family: "Heebo", sans-serif; font-size: 8.5pt; line-height: 1.55; }
    .prayer-lines p { margin: 0 0 3px 0; }
    .colophon { margin-top: 4px; padding-top: 4px; border-top: 1px solid ${palette.border}; display: flex; justify-content: space-between; font-family: "Heebo", sans-serif; font-size: 8pt; color: #64748b; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .print-toolbar { display: none !important; }
      .alon-page { margin: 0; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span>עלון שבת ${pageSizeObj.id} מוכן להדפסה (${pageCount} עמודים) | בחר <strong>"שמור כ-PDF"</strong></span>
    <button class="print-btn" onclick="window.print()">הורד PDF / הדפס עכשיו</button>
  </div>
  ${pagesHtml.join('\n')}
  ${isPreview ? '' : `<script>window.addEventListener('load', () => { setTimeout(() => { window.print(); }, 480); });</script>`}
</body>
</html>`;
}

export function openAlonPdfWindow({ config, parasha, cities }) {
  const html = buildMultiPageAlonHtml({ config, parasha, cities, isPreview: false });
  const win = window.open('', '_blank', 'width=1020,height=1100');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  }
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '-9999px';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => document.body.removeChild(iframe), 2000);
  }, 600);
  return true;
}
