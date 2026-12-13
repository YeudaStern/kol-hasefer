/**
 * Publication-Grade Multi-Page Haredi Shabbat Alon PDF Generator (3 or 4 A4 Pages).
 * Supports 4 authentic templates, uploaded community logo, automatic Parashat HaShavua,
 * weekly dedication frame, 2-column Torah typography, real 4-city Shabbat times table,
 * and synagogue prayer times box. Ready for print / "Save as PDF".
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
    headerBg: 'linear-gradient(135deg, #0B132B 0%, #1C2541 100%)',
    headerText: '#FFFFFF',
    swatch: ['#0B132B', '#C6922E', '#FDF8EE'],
  },
  'yeshiva-navy': {
    id: 'yeshiva-navy',
    name: 'ישיבתי נקי',
    desc: 'קו למדני חד ובהיר, כחול רויאל ומסגרות אלגנטיות',
    primary: '#1E3A5F',
    accent: '#2B6CB0',
    accentSoft: '#F0F7FF',
    border: '#BFDBFE',
    headerBg: 'linear-gradient(135deg, #1E3A5F 0%, #2C5282 100%)',
    headerText: '#FFFFFF',
    swatch: ['#1E3A5F', '#2B6CB0', '#F0F7FF'],
  },
  'chasidi-warm': {
    id: 'chasidi-warm',
    name: 'חסידי מלכותי',
    desc: 'גווני יין, בורדו וזהב עתיק, חמים ומרומם לשבת',
    primary: '#4A1525',
    accent: '#B7791F',
    accentSoft: '#FEF9F2',
    border: '#E9CFA0',
    headerBg: 'linear-gradient(135deg, #4A1525 0%, #70243B 100%)',
    headerText: '#FFFFFF',
    swatch: ['#4A1525', '#B7791F', '#FEF9F2'],
  },
  'modern-emerald': {
    id: 'modern-emerald',
    name: 'קהילתי מודרני',
    desc: 'ירוק אזמרגד וזהב עדין, נקי, קריא ומזמין למשפחות',
    primary: '#064E3B',
    accent: '#D97706',
    accentSoft: '#F0FDF4',
    border: '#A7F3D0',
    headerBg: 'linear-gradient(135deg, #064E3B 0%, #0F766E 100%)',
    headerText: '#FFFFFF',
    swatch: ['#064E3B', '#D97706', '#F0FDF4'],
  },
};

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

function renderSectionBlock(sec, isBoxed = false) {
  return `
    <article class="sec-block ${isBoxed ? 'sec-boxed' : ''}">
      <div class="sec-tag">${escapeHtml(sec.tag || 'מדור שבועי')}</div>
      <h2 class="sec-title">${escapeHtml(sec.title || '')}</h2>
      <div class="sec-body ${sec.id === 'main_parasha' ? 'two-col' : ''}">
        ${renderParagraphs(sec.content)}
      </div>
    </article>
  `;
}

export function buildMultiPageAlonHtml({ config, parasha, cities = [] }) {
  const tpl = ALON_TEMPLATES[config.templateId] || ALON_TEMPLATES['classic-gold'];
  const { hebrewDate } = getHebrewDateInfo();
  const pageCount = Number(config.pageCount) === 3 ? 3 : 4;
  const sections = (config.generatedSections || []).filter((s) => s && s.content && s.content.trim());

  const leadSection = sections[0] || {
    id: 'main_parasha',
    tag: 'מאמר השבוע',
    title: parasha,
    content: '',
  };
  const restSections = sections.slice(1);

  // Split remaining sections across inner pages cleanly
  let page2Sections = [];
  let page3Sections = [];

  if (pageCount === 3) {
    const mid = Math.ceil(restSections.length / 2);
    page2Sections = restSections.slice(0, mid);
    page3Sections = restSections.slice(mid);
  } else {
    const mid = Math.ceil(restSections.length / 2);
    page2Sections = restSections.slice(0, mid);
    page3Sections = restSections.slice(mid);
  }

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
          <tr>
            <th>עיר</th>
            <th>הדלקת נרות</th>
            <th>צאת השבת</th>
          </tr>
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

  const runningHeader = (pageNum) => `
    <div class="running-header">
      <span><strong>${escapeHtml(config.newsletterName || 'אור השבת')}</strong> | גיליון ${escapeHtml(String(config.issueNumber || 1))}</span>
      <span>${escapeHtml(parasha)} | ${escapeHtml(hebrewDate)}</span>
      <span>עמוד ${pageNum} מתוך ${pageCount}</span>
    </div>
  `;

  const backPageUtilities = `
    <div class="back-grid">
      ${shabbatTableHtml}
      ${prayerBoxHtml}
    </div>
    ${
      config.dedicationText?.trim()
        ? `<div class="back-dedication"><strong>הקדשת הגיליון:</strong> ${escapeHtml(config.dedicationType)} ${escapeHtml(config.dedicationText)}</div>`
        : ''
    }
    <div class="colophon">
      <div><strong>${escapeHtml(config.newsletterName)}</strong> | ${escapeHtml(config.communityName || '')}</div>
      <div>נערך ועומד באמצעות קול הספר AI | שבת שלום ומבורך!</div>
    </div>
  `;

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(config.newsletterName)} - ${escapeHtml(parasha)} (גיליון ${escapeHtml(String(config.issueNumber || 1))})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700;900&family=Heebo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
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
      background: ${tpl.primary};
      color: #ffffff;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 13px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    }
    .print-btn {
      background: ${tpl.accent};
      color: #ffffff;
      border: none;
      padding: 8px 20px;
      border-radius: 10px;
      font-weight: 800;
      font-family: "Heebo", sans-serif;
      cursor: pointer;
    }
    .alon-page {
      width: 210mm;
      min-height: 277mm;
      margin: 12px auto;
      background: #ffffff;
      padding: 10mm 11mm;
      border: 1px solid #cbd5e1;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
      display: flex;
      flex-direction: column;
      page-break-after: always;
      break-after: page;
      position: relative;
    }
    .alon-page:last-of-type {
      page-break-after: auto;
      break-after: auto;
    }
    .top-meta {
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 9pt;
      color: #475569;
      margin-bottom: 6px;
      border-bottom: 1px solid ${tpl.border};
      padding-bottom: 4px;
    }
    .masthead {
      background: ${tpl.headerBg};
      color: ${tpl.headerText};
      border-radius: 12px;
      padding: 14px 18px;
      border-bottom: 4px solid ${tpl.accent};
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 10px;
    }
    .masthead-logo {
      width: 58px;
      height: 58px;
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
    .masthead h1 {
      margin: 0;
      font-size: 28pt;
      font-weight: 900;
      line-height: 1.1;
      letter-spacing: -0.3px;
    }
    .masthead-sub {
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      opacity: 0.9;
      margin-top: 4px;
    }
    .dedication-box {
      background: ${tpl.accentSoft};
      border: 1.5px solid ${tpl.accent};
      border-radius: 10px;
      padding: 8px 14px;
      text-align: center;
      margin-bottom: 12px;
    }
    .dedication-type {
      font-family: "Heebo", sans-serif;
      font-size: 9pt;
      font-weight: 800;
      color: ${tpl.accent};
    }
    .dedication-text {
      font-size: 12pt;
      font-weight: 700;
      color: ${tpl.primary};
      margin-top: 2px;
    }
    .running-header {
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 8.5pt;
      color: #475569;
      border-bottom: 2px solid ${tpl.accent};
      padding-bottom: 5px;
      margin-bottom: 12px;
    }
    .page-columns {
      column-count: 2;
      column-gap: 18px;
      column-rule: 1px solid ${tpl.border};
      flex: 1;
    }
    .two-col {
      column-count: 2;
      column-gap: 18px;
      column-rule: 1px solid ${tpl.border};
    }
    .sec-block {
      margin-bottom: 12px;
    }
    .sec-boxed {
      background: ${tpl.accentSoft};
      border: 1px solid ${tpl.border};
      border-radius: 10px;
      padding: 10px 12px;
      break-inside: avoid;
    }
    .sec-tag {
      display: inline-block;
      font-family: "Heebo", sans-serif;
      font-size: 8pt;
      font-weight: 800;
      background: ${tpl.primary};
      color: #ffffff;
      padding: 2px 9px;
      border-radius: 6px;
      margin-bottom: 4px;
    }
    .sec-title {
      margin: 0 0 6px 0;
      font-size: 14.5pt;
      font-weight: 900;
      color: ${tpl.primary};
      border-bottom: 1.5px solid ${tpl.border};
      padding-bottom: 3px;
      line-height: 1.25;
      break-after: avoid;
    }
    .sec-body {
      font-size: 11.2pt;
      line-height: 1.66;
      text-align: justify;
    }
    .sec-body p {
      margin: 0 0 7px 0;
    }
    .bullet-p {
      padding-right: 4px;
    }
    .b-dot {
      color: ${tpl.accent};
      font-size: 8.5pt;
      margin-left: 4px;
    }
    .back-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: auto;
      padding-top: 10px;
    }
    .info-card {
      border: 1.5px solid ${tpl.border};
      border-radius: 10px;
      overflow: hidden;
      background: #ffffff;
    }
    .info-card-title {
      background: ${tpl.primary};
      color: #ffffff;
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      font-weight: 800;
      padding: 6px 10px;
      text-align: center;
    }
    .times-table {
      width: 100%;
      border-collapse: collapse;
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
    }
    .times-table th, .times-table td {
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8f0;
      text-align: center;
    }
    .times-table th {
      background: ${tpl.accentSoft};
      color: ${tpl.primary};
      font-weight: 800;
    }
    .prayer-lines {
      padding: 8px 12px;
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      line-height: 1.65;
    }
    .prayer-lines p { margin: 0 0 4px 0; }
    .back-dedication {
      margin-top: 12px;
      background: ${tpl.accentSoft};
      border: 1px dashed ${tpl.accent};
      border-radius: 8px;
      padding: 8px 12px;
      text-align: center;
      font-size: 11pt;
      color: ${tpl.primary};
    }
    .colophon {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1.5px solid ${tpl.border};
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 8.5pt;
      color: #64748b;
    }
    @media print {
      body { background: #ffffff; }
      .print-toolbar { display: none !important; }
      .alon-page {
        width: auto;
        min-height: 275mm;
        margin: 0;
        padding: 0;
        border: none;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span>עלון שבת מוכן להדפסה (${pageCount} עמודים) | בחר <strong>"שמור כ-PDF"</strong> בחלון ההדפסה (ללא שוליים נוספים)</span>
    <button class="print-btn" onclick="window.print()">הורד PDF / הדפס עכשיו</button>
  </div>

  <!-- PAGE 1: COVER -->
  <section class="alon-page">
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

    <div style="flex: 1;">
      ${renderSectionBlock(leadSection, false)}
    </div>

    <div class="colophon">
      <span>${escapeHtml(config.newsletterName)} | ${escapeHtml(parasha)}</span>
      <span>עמוד 1 מתוך ${pageCount}</span>
    </div>
  </section>

  <!-- PAGE 2: INNER PAGE 1 -->
  <section class="alon-page">
    ${runningHeader(2)}
    <div class="page-columns">
      ${page2Sections.map((s) => renderSectionBlock(s, s.id === 'vort_table' || s.id === 'kids_quiz')).join('\n')}
    </div>
  </section>

  <!-- PAGE 3: INNER PAGE 2 (or final page in 3-page mode) -->
  <section class="alon-page">
    ${runningHeader(3)}
    <div class="page-columns">
      ${page3Sections.map((s) => renderSectionBlock(s, s.id === 'kids_quiz' || s.id === 'vort_table')).join('\n')}
    </div>
    ${pageCount === 3 ? backPageUtilities : ''}
  </section>

  ${
    pageCount === 4
      ? `
  <!-- PAGE 4: PRINT BACK PAGE -->
  <section class="alon-page">
    ${runningHeader(4)}
    <div style="flex: 1; display: flex; flex-direction: column; justify-content: space-between;">
      <div class="sec-block sec-boxed" style="text-align: center; padding: 18px;">
        <div class="sec-tag">פינת השבת והקהילה</div>
        <h2 class="sec-title" style="border: none; text-align: center;">שבת שלום ומבורך לכל בני הקהילה!</h2>
        <p style="font-size: 12pt; margin: 4px 0 0 0;">
          להקדשת הגיליון הבא לעילוי נשמת יקיריכם, לרפואה שלמה או להצלחה, פנו לגבאי הקהילה או למערכת העלון.
        </p>
      </div>
      ${backPageUtilities}
    </div>
  </section>
  `
      : ''
  }

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => { window.print(); }, 500);
    });
  </script>
</body>
</html>`;
}

export function openAlonPdfWindow({ config, parasha, cities }) {
  const html = buildMultiPageAlonHtml({ config, parasha, cities });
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
