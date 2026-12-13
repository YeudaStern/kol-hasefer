/**
 * Publication-Grade Multi-Page Haredi Shabbat Alon PDF Generator (1 to 6 A4 Pages).
 * Supports 4 authentic templates with mini visual previews, inspiration presets,
 * live custom color overrides, exact per-section page assignment & column layout,
 * uploaded community logo, real 4-city Shabbat times, and synagogue prayer times.
 */

import { getHebrewDateInfo } from '../config/constants.js';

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
    pageCount: 1,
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
    pageCount: 4,
    newsletterName: 'אור השבת',
    subtitle: 'עלון שבועי לפרשת השבוע, הלכה וסיפורי צדיקים',
    selectedSections: ['main_parasha', 'halacha', 'story', 'vort_table', 'kids_quiz', 'shut'],
    customColors: { primary: '', accent: '', accentSoft: '' },
  },
  {
    id: 'chasidi-2p',
    name: 'גיליון חסידי דו-צדדי (2 עמודים)',
    desc: 'דף A4 דו-צדדי מרוכז: מאמר חסידי, סיפור צדיקים ופנינה לשולחן שבת',
    templateId: 'chasidi-warm',
    pageCount: 2,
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
    pageCount: 6,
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

/**
 * Generates a crisp HTML miniature visual preview for a template card.
 */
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
          <div class="h-1 w-full rounded bg-slate-200"></div>
        </div>
        <div class="space-y-1">
          <div class="h-1.5 w-7 rounded" style="background:${tpl.accent}"></div>
          <div class="h-1 w-full rounded bg-slate-200"></div>
          <div class="h-1 w-4/5 rounded bg-slate-200"></div>
          <div class="h-1 w-full rounded bg-slate-200"></div>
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

function renderParagraphs(text) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (/^[•\-*]\s+/.test(line)) {
        const clean = escapeHtml(line.replace(/^[•\-*]\s+/, ''));
        return `<p class="bullet-p"><span class="b-dot">◆</span> ${clean}</p>`;
      }
      const clean = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      return `<p>${clean}</p>`;
    })
    .join('\n');
}

const IMAGE_SIZE_PCT = {
  small: 38,
  medium: 62,
  large: 85,
  full: 100,
};

function renderSectionBlock(sec) {
  // Standalone Draggable Image Block
  if (sec.type === 'image' && sec.imageDataUrl) {
    const pct = IMAGE_SIZE_PCT[sec.imageSize] || 62;
    const align = sec.imageAlign || 'center';
    const justify = align === 'right' ? 'flex-start' : align === 'left' ? 'flex-end' : 'center';
    return `
      <figure class="img-block" style="display:flex; flex-direction:column; align-items:${justify}; margin: 0 0 12px 0; break-inside: avoid;">
        <img src="${sec.imageDataUrl}" alt="${escapeHtml(sec.title || 'תמונה בעלון')}" style="width:${pct}%; max-height: 110mm; object-fit: contain; border-radius: 10px; border: 1.5px solid #cbd5e1;" />
        ${sec.title ? `<figcaption class="img-caption">${escapeHtml(sec.title)}</figcaption>` : ''}
      </figure>
    `;
  }

  const layout = sec.layoutStyle || 'two-col';
  const isBoxed = layout === 'boxed';
  const isTwoCol = layout === 'two-col';

  return `
    <article class="sec-block ${isBoxed ? 'sec-boxed' : ''}">
      <div class="sec-tag">${escapeHtml(sec.tag || 'מדור שבועי')}</div>
      <h2 class="sec-title">${escapeHtml(sec.title || '')}</h2>
      <div class="sec-body ${isTwoCol ? 'two-col' : ''}">
        ${renderParagraphs(sec.content)}
      </div>
    </article>
  `;
}

/**
 * Generates rich, realistic Hebrew Torah sample sections for Inspiration Showcase previews
 * so users can flip through every page of a template and see how a full newsletter looks.
 */
export function buildInspirationSampleSections(preset, parasha = 'פרשת השבוע') {
  const pageCount = Math.max(1, Math.min(6, Number(preset?.pageCount) || 4));
  const pool = [
    {
      id: 'main_parasha',
      tag: 'מאמר השבוע',
      title: `האור הפנימי שב${parasha}`,
      layoutStyle: 'two-col',
      content: `בס"ד. בכל שבוע ושבוע טמון בפרשת השבוע כוח מיוחד המאיר את דרכו של האדם בעבודת ה׳ ובחיי היומיום. חז"ל מלמדים אותנו כי התורה אינה רק סיפור דברים מהעבר, אלא הוראה חיה לכל דור ולכל יהודי.\n\nכאשר אנו מתבוננים לעומק בדברי רש"י והרמב"ן על ${parasha}, אנו מגלים יסוד מרכזי: הצלחתו של אדם אינה נמדדת בגודל הרעש החיצוני אלא בעקביות, במסירות ובלב הטהור שהוא משקיע במעשים הקטנים.\n\nגם בבית המדרש וגם בתוך הבית פנימה, הארת פנים ומילה טובה של חיזוק מסוגלות להפוך שבוע שגרתי לשבוע של התעלות רוחנית אמיתית.`,
    },
    {
      id: 'halacha',
      tag: 'הלכה למעשה',
      title: 'הלכות שבת: טלטול מוקצה לצורך גופו ומקומו',
      layoutStyle: 'two-col',
      content: `רבים שואלים כיצד לנהוג כאשר חפץ המוגדר כ"כלי שמלאכתו לאיסור" (כגון עט, פטיש או מפתח של רכב) נשאר מונח על שולחן השבת או על כיסא שרוצים לשבת עליו.\n\nפסק מרן בשולחן ערוך (אורח חיים סימן ש"ח סעיף ג׳) כי כלי שמלאכתו לאיסור מותר לטלטלו לצורך גופו או לצורך מקומו. כלומר, מותר להזיז את הכלי כדי לפנות את המקום לישיבה או לסעודה.\n\nאולם יש לשים לב (משנה ברורה שם) שאם מדובר בחפץ שהוא "מוקצה מחמת חסרון כיס", שמקפידים עליו מאוד שלא יינזק, אסור לטלטלו אפילו לצורך גופו ומקומו.`,
    },
    {
      id: 'story',
      tag: 'סיפור לשבת',
      title: 'הכוח של מילה אחת טובה בערב שבת',
      layoutStyle: 'two-col',
      content: `מעשה באחד מגדולי הדור שהיה עובר בכל ערב שבת בשוק ומקדים שלום בחיוך רחב לכל בעל מלאכה ולכל ילד שפגש בדרכו.\n\nפעם שאלו אחד מתלמידיו: רבי, הרי זמנו של הרב יקר כל כך בהכנות לשבת קודש, מדוע מתעכב הרב לשוחח דקה ארוכה עם כל עובר ושב?\n\nהשיב לו הרב בחיוך: דע לך, לפעמים אדם עבר שבוע קשה ומלא טרדות, והחיוך הקטן הזה בערב שבת מכניס לו את השבת בשמחה לכל המשפחה. זו ההכנה הגדולה ביותר לשבת!`,
    },
    {
      id: 'vort_table',
      tag: 'פנינה לשולחן שבת',
      title: 'וורט קצר לשולחן שבת ב-2 דקות',
      layoutStyle: 'boxed',
      content: `שאלו המפרשים: מדוע אנו מברכים זה את זה ב"שבת שלום" ולא רק "שבת טובה"?\n\nכי עיקר מעלתה של השבת היא השלום: שלום בין אדם לבוראו, שלום בתוך המשפחה סביב השולחן, ושלום פנימי בלב האדם שמרגיש ליום אחד שכל מלאכתו עשויה.`,
    },
    {
      id: 'shut',
      tag: 'קושיה ותירוץ',
      title: 'שאלה מהפרשה ותשובה בהירה לבית המדרש',
      layoutStyle: 'two-col',
      content: `שאלה: כיצד ניתן ליישב בין הצורך בהשתדלות מעשית בפרנסה ובחינוך לבין מידת הביטחון המלאה בהקב"ה?\n\nתשובה: ביאר בעל חובת הלבבות כי ההשתדלות היא כלי בלבד לקיים את גזירת הבורא, ואילו הלב יודע בבירור שהברכה מגיעה רק מלמעלה. מי שחי כך עובד בשלווה ובשמחה.`,
    },
    {
      id: 'kids_quiz',
      tag: 'פינת הילדים',
      title: `חידון לילדים לשולחן שבת | ${parasha}`,
      layoutStyle: 'boxed',
      content: `• מהו השם של פרשת השבוע שלנו ואיזה פסוק פותח אותה?\n• איזו מידה טובה אנו לומדים מהדמויות המרכזיות בפרשה?\n• כמה נרות שבת מדליקים בערב שבת ומדוע?\n• איזה מזמור אומרים בקבלת שבת לכבוד המלכה?\n• חידת בונוס: ספרו דבר טוב אחד שעשיתם השבוע לחבר או לאח!`,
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
  const sections = (config.generatedSections || []).filter(
    (s) => s && (s.type === 'image' ? Boolean(s.imageDataUrl) : Boolean(s.content?.trim() || s.title?.trim())),
  );

  // Bucket sections by their assigned page (1..pageCount)
  const pagesMap = {};
  for (let p = 1; p <= pageCount; p++) pagesMap[p] = [];

  sections.forEach((sec, idx) => {
    const rawPage = Number(sec.page);
    const assigned =
      rawPage >= 1 && rawPage <= pageCount
        ? rawPage
        : Math.min(pageCount, Math.max(1, Math.ceil(((idx + 1) / Math.max(1, sections.length)) * pageCount)));
    pagesMap[assigned].push(sec);
  });

  const dedicationHtml = config.dedicationText?.trim()
    ? `
      <div class="dedication-box">
        <div class="dedication-type">${escapeHtml(config.dedicationType || 'לעילוי נשמת')}</div>
        <div class="dedication-text">${escapeHtml(config.dedicationText)}</div>
      </div>
    `
    : '';

  const fallbackCities = [
    { name: 'ירושלים', candles: '16:15', havdalah: '17:32' },
    { name: 'בני ברק / ת"א', candles: '16:33', havdalah: '17:34' },
    { name: 'חיפה', candles: '16:22', havdalah: '17:32' },
    { name: 'באר שבע', candles: '16:36', havdalah: '17:35' },
  ];
  const displayCities = cities && cities.length > 0 ? cities : fallbackCities;

  const shabbatTableHtml = `
    <div class="info-card">
      <div class="info-card-title">זמני כניסת ויציאת שבת קודש | ${escapeHtml(parasha)}</div>
      <table class="times-table">
        <thead>
          <tr><th>עיר</th><th>הדלקת נרות</th><th>צאת השבת</th></tr>
        </thead>
        <tbody>
          ${displayCities
            .map(
              (c) => `
            <tr>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td>${escapeHtml(c.candles || '')}</td>
              <td>${escapeHtml(c.havdalah || '')}</td>
            </tr>
          `,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  const prayerBoxHtml =
    config.includePrayerTimes && config.prayerTimes?.trim()
      ? `
      <div class="info-card">
        <div class="info-card-title">זמני תפילות ושיעורים | ${escapeHtml(config.communityName || '')}</div>
        <div class="prayer-lines">${renderParagraphs(config.prayerTimes)}</div>
      </div>
    `
      : '';

  const backUtilitiesHtml = `
    <div class="back-grid ${!prayerBoxHtml ? 'single-card' : ''}">
      ${shabbatTableHtml}
      ${prayerBoxHtml}
    </div>
    ${
      config.dedicationText?.trim() && pageCount > 1
        ? `<div class="back-dedication"><strong>הקדשת הגיליון:</strong> ${escapeHtml(config.dedicationType)} ${escapeHtml(config.dedicationText)}</div>`
        : ''
    }
    <div class="colophon">
      <span><strong>${escapeHtml(config.newsletterName)}</strong> | ${escapeHtml(config.communityName || '')}</span>
      <span>עמוד ${pageCount} מתוך ${pageCount} | קול הספר AI</span>
    </div>
  `;

  const pagesHtml = [];
  const startPage = singlePageOnly ? Math.max(1, Math.min(pageCount, Number(singlePageOnly))) : 1;
  const endPage = singlePageOnly ? startPage : pageCount;

  for (let p = startPage; p <= endPage; p++) {
    const pageSecs = pagesMap[p];
    const isFirst = p === 1;
    const isLast = p === pageCount;

    const headerPart = isFirst
      ? `
        <div class="top-meta">
          <span><strong>בס"ד</strong> | גיליון מס׳ ${escapeHtml(String(config.issueNumber || 1))}</span>
          <span>${escapeHtml(config.communityName || '')}</span>
          <span>${escapeHtml(hebrewDate)}</span>
        </div>
        <header class="masthead">
          ${config.logoDataUrl ? `<img src="${config.logoDataUrl}" alt="לוגו" class="masthead-logo" />` : ''}
          <div class="masthead-center">
            <div class="masthead-parasha">${escapeHtml(parasha)} | שבת שלום ומבורך</div>
            <h1>${escapeHtml(config.newsletterName || 'אור השבת')}</h1>
            ${config.subtitle ? `<div class="masthead-sub">${escapeHtml(config.subtitle)}</div>` : ''}
          </div>
        </header>
        ${dedicationHtml}
      `
      : `
        <div class="running-header">
          <span><strong>${escapeHtml(config.newsletterName || 'אור השבת')}</strong> | גיליון ${escapeHtml(String(config.issueNumber || 1))}</span>
          <span>${escapeHtml(parasha)} | ${escapeHtml(hebrewDate)}</span>
          <span>עמוד ${p} מתוך ${pageCount}</span>
        </div>
      `;

    const bodyPart =
      pageSecs.length > 0
        ? `<div class="page-flow">${pageSecs.map(renderSectionBlock).join('\n')}</div>`
        : isLast
          ? `<div class="sec-block sec-boxed" style="text-align:center; padding:16px;">
               <div class="sec-tag">פינת השבת והקהילה</div>
               <h2 class="sec-title" style="border:none; text-align:center;">שבת שלום ומבורך לכל בני הקהילה!</h2>
               <p style="font-size:11.5pt; margin:4px 0 0 0;">להקדשת הגיליון הבא לעילוי נשמת יקיריכם או לרפואה שלמה, פנו למערכת העלון.</p>
             </div>`
          : `<div class="empty-page-note">עמוד ${p} (גרור לכאן מדור או הוסף מאמר משלך בעורך העימוד)</div>`;

    const footerPart = isLast
      ? backUtilitiesHtml
      : `<div class="colophon">
           <span>${escapeHtml(config.newsletterName)} | ${escapeHtml(parasha)}</span>
           <span>עמוד ${p} מתוך ${pageCount}</span>
         </div>`;

    pagesHtml.push(`
      <section class="alon-page">
        ${headerPart}
        ${bodyPart}
        ${footerPart}
      </section>
    `);
  }

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(config.newsletterName)} - ${escapeHtml(parasha)} (${pageCount} עמודים)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700;900&family=Heebo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isPreview ? '10px' : '0'};
      background: #e2e8f0;
      color: #0f172a;
      font-family: "Frank Ruhl Libre", "David", serif;
      direction: rtl;
      text-align: right;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-toolbar {
      position: sticky;
      top: 0;
      z-index: 99;
      background: ${palette.primary};
      color: #ffffff;
      padding: 10px 20px;
      display: ${isPreview ? 'none' : 'flex'};
      align-items: center;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 13px;
    }
    .print-btn {
      background: ${palette.accent};
      color: #ffffff;
      border: none;
      padding: 8px 20px;
      border-radius: 10px;
      font-weight: 800;
      font-family: "Heebo", sans-serif;
      cursor: pointer;
    }
    .alon-page {
      width: ${isPreview ? '100%' : '210mm'};
      max-width: 210mm;
      min-height: ${isPreview ? 'auto' : '277mm'};
      margin: 12px auto;
      background: #ffffff;
      padding: 10mm 11mm;
      border: 1px solid #cbd5e1;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
      display: flex;
      flex-direction: column;
      page-break-after: always;
      break-after: page;
    }
    .alon-page:last-of-type { page-break-after: auto; break-after: auto; }
    .top-meta {
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 9pt;
      color: #475569;
      margin-bottom: 6px;
      border-bottom: 1px solid ${palette.border};
      padding-bottom: 4px;
    }
    .masthead {
      background: ${palette.primary};
      color: ${palette.headerText};
      border-radius: 12px;
      padding: 14px 18px;
      border-bottom: 4px solid ${palette.accent};
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 10px;
    }
    .masthead-logo {
      width: 56px;
      height: 56px;
      object-fit: contain;
      background: rgba(255,255,255,0.95);
      border-radius: 10px;
      padding: 4px;
      flex-shrink: 0;
    }
    .masthead-center { flex: 1; text-align: center; }
    .masthead-parasha {
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      font-weight: 700;
      color: #fde68a;
      margin-bottom: 2px;
    }
    .masthead h1 { margin: 0; font-size: 26pt; font-weight: 900; line-height: 1.12; }
    .masthead-sub { font-family: "Heebo", sans-serif; font-size: 9.5pt; opacity: 0.9; margin-top: 4px; }
    .dedication-box {
      background: ${palette.accentSoft};
      border: 1.5px solid ${palette.accent};
      border-radius: 10px;
      padding: 7px 14px;
      text-align: center;
      margin-bottom: 10px;
    }
    .dedication-type { font-family: "Heebo", sans-serif; font-size: 9pt; font-weight: 800; color: ${palette.accent}; }
    .dedication-text { font-size: 11.5pt; font-weight: 700; color: ${palette.primary}; margin-top: 2px; }
    .running-header {
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 8.5pt;
      color: #475569;
      border-bottom: 2px solid ${palette.accent};
      padding-bottom: 5px;
      margin-bottom: 12px;
    }
    .page-flow { flex: 1; }
    .sec-block { margin-bottom: 12px; }
    .sec-boxed {
      background: ${palette.accentSoft};
      border: 1.5px solid ${palette.accent};
      border-radius: 10px;
      padding: 10px 13px;
      break-inside: avoid;
    }
    .sec-tag {
      display: inline-block;
      font-family: "Heebo", sans-serif;
      font-size: 8pt;
      font-weight: 800;
      background: ${palette.primary};
      color: #ffffff;
      padding: 2px 9px;
      border-radius: 6px;
      margin-bottom: 4px;
    }
    .sec-title {
      margin: 0 0 6px 0;
      font-size: 14pt;
      font-weight: 900;
      color: ${palette.primary};
      border-bottom: 1.5px solid ${palette.border};
      padding-bottom: 3px;
      line-height: 1.25;
      break-after: avoid;
    }
    .sec-body { font-size: 11pt; line-height: 1.65; text-align: justify; }
    .sec-body.two-col { column-count: 2; column-gap: 18px; column-rule: 1px solid ${palette.border}; }
    .sec-body p { margin: 0 0 6px 0; }
    .img-caption { font-family: "Heebo", sans-serif; font-size: 9pt; color: #475569; margin-top: 4px; font-weight: 600; text-align: center; }
    .bullet-p { padding-right: 4px; }
    .b-dot { color: ${palette.accent}; font-size: 8.5pt; margin-left: 4px; }
    .empty-page-note {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px dashed #cbd5e1;
      border-radius: 10px;
      color: #94a3b8;
      font-family: "Heebo", sans-serif;
      font-size: 10pt;
      padding: 20px;
    }
    .back-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: auto; padding-top: 10px; }
    .back-grid.single-card { grid-template-columns: 1fr; }
    .info-card { border: 1.5px solid ${palette.border}; border-radius: 10px; overflow: hidden; background: #ffffff; }
    .info-card-title {
      background: ${palette.primary};
      color: #ffffff;
      font-family: "Heebo", sans-serif;
      font-size: 9pt;
      font-weight: 800;
      padding: 5px 10px;
      text-align: center;
    }
    .times-table { width: 100%; border-collapse: collapse; font-family: "Heebo", sans-serif; font-size: 9pt; }
    .times-table th, .times-table td { padding: 5px 7px; border-bottom: 1px solid #e2e8f0; text-align: center; }
    .times-table th { background: ${palette.accentSoft}; color: ${palette.primary}; font-weight: 800; }
    .prayer-lines { padding: 7px 10px; font-family: "Heebo", sans-serif; font-size: 9pt; line-height: 1.6; }
    .prayer-lines p { margin: 0 0 3px 0; }
    .back-dedication {
      margin-top: 10px;
      background: ${palette.accentSoft};
      border: 1px dashed ${palette.accent};
      border-radius: 8px;
      padding: 7px 12px;
      text-align: center;
      font-size: 10.5pt;
      color: ${palette.primary};
    }
    .colophon {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1.5px solid ${palette.border};
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 8.5pt;
      color: #64748b;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .print-toolbar { display: none !important; }
      .alon-page { width: auto; min-height: 275mm; margin: 0; padding: 0; border: none; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span>עלון שבת מוכן להדפסה (${pageCount} עמודים) | בחר <strong>"שמור כ-PDF"</strong> בחלון ההדפסה</span>
    <button class="print-btn" onclick="window.print()">הורד PDF / הדפס עכשיו</button>
  </div>
  ${pagesHtml.join('\n')}
  ${
    isPreview
      ? ''
      : `<script>window.addEventListener('load', () => { setTimeout(() => { window.print(); }, 480); });</script>`
  }
</body>
</html>`;
}

export function openAlonPdfWindow({ config, parasha, cities }) {
  const html = buildMultiPageAlonHtml({ config, parasha, cities, isPreview: false });
  const win = window.open('', '_blank', 'width=960,height=1100');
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
