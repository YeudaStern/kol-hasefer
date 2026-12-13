/**
 * REAL Torah PDF Generator (Vector Hebrew RTL, Zero Garbled Letters).
 * Supports 3 authentic layouts:
 *  - 'sefer': 2-column Torah book layout (ספר תורני) with decorative frame & בס"ד
 *  - 'alon':  Shabbat Alon newsletter layout (עלון שבת) with Parasha banner & 2 columns
 *  - 'classic': Clean single-column A4 document (מסמך נקי)
 */

import { getHebrewDateInfo } from '../config/constants.js';
import { store } from '../state/store.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatTorahBodyHtml(text) {
  const lines = String(text || '').split(/\n/);
  const blocks = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect markdown/Torah headings (###, **Title**, or short lines ending with :)
    if (/^#{1,3}\s+/.test(line)) {
      const clean = line.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, '');
      blocks.push(`<h2>${escapeHtml(clean)}</h2>`);
    } else if (/^\*\*[^*]+\*\*$/.test(line) && line.length < 90) {
      const clean = line.replace(/^\*\*|\*\*$/g, '');
      blocks.push(`<h2>${escapeHtml(clean)}</h2>`);
    } else if (/^[•\-*]\s+/.test(line)) {
      const clean = line.replace(/^[•\-*]\s+/, '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      blocks.push(`<p class="bullet-item"><span class="bullet-dot">◆</span> ${clean}</p>`);
    } else {
      const rich = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      blocks.push(`<p>${rich}</p>`);
    }
  }
  return blocks.join('\n');
}

export function buildPdfDocumentHtml({ title, text, layout = 'sefer', parasha = '', author = '' }) {
  const { hebrewDate } = getHebrewDateInfo();
  const parashaText = parasha || store.parashaLabel || 'פרשת השבוע';
  const bodyHtml = formatTorahBodyHtml(text);

  const isTwoCol = layout === 'sefer' || layout === 'alon';
  const isAlon = layout === 'alon';
  const isSefer = layout === 'sefer';

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700;900&family=Heebo:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: ${isSefer ? '16mm 15mm 18mm 15mm' : '15mm 16mm 17mm 16mm'};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: "Frank Ruhl Libre", "David", serif;
      direction: rtl;
      text-align: right;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page-frame {
      ${isSefer ? 'border: 2px double #b6892f; padding: 14px 18px; min-height: 258mm;' : 'padding: 4px;'}
    }
    .top-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      color: #64748b;
      margin-bottom: 8px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 5px;
    }
    .bsd {
      font-family: "Frank Ruhl Libre", serif;
      font-weight: 700;
      font-size: 11pt;
      color: #0b132b;
    }
    .doc-header {
      text-align: center;
      margin: 8px 0 16px 0;
      ${
        isAlon
          ? 'background: linear-gradient(135deg, #0b132b 0%, #1c2541 100%); color: #ffffff; padding: 16px 20px; border-radius: 10px; border-bottom: 4px solid #c6922e;'
          : 'border-bottom: 2px solid #c6922e; padding-bottom: 10px;'
      }
    }
    .doc-header .parasha-tag {
      font-family: "Heebo", sans-serif;
      font-size: 9.5pt;
      font-weight: 700;
      color: ${isAlon ? '#e3b85b' : '#b45309'};
      margin-bottom: 4px;
      letter-spacing: 0.4px;
    }
    .doc-header h1 {
      margin: 0;
      font-size: ${isAlon ? '22pt' : '21pt'};
      font-weight: 900;
      line-height: 1.25;
      color: ${isAlon ? '#ffffff' : '#0b132b'};
    }
    .doc-header .author-line {
      margin-top: 5px;
      font-family: "Heebo", sans-serif;
      font-size: 10pt;
      color: ${isAlon ? '#cbd5e1' : '#475569'};
    }
    .content-body {
      ${
        isTwoCol
          ? 'column-count: 2; column-gap: 22px; column-rule: 1px solid #eed9a9;'
          : 'max-width: 100%;'
      }
      font-size: ${isTwoCol ? '11.5pt' : '13pt'};
      line-height: ${isTwoCol ? '1.72' : '1.85'};
      text-align: justify;
    }
    .content-body h2 {
      font-size: ${isTwoCol ? '13pt' : '15pt'};
      font-weight: 700;
      color: #0b132b;
      margin: 12px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #eed9a9;
      break-after: avoid;
    }
    .content-body p {
      margin: 0 0 8px 0;
      orphans: 3;
      widows: 3;
    }
    .bullet-item {
      padding-right: 6px;
    }
    .bullet-dot {
      color: #c6922e;
      font-size: 9pt;
      margin-left: 4px;
    }
    .doc-footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 8.5pt;
      color: #64748b;
    }
    .print-toolbar {
      position: sticky;
      top: 0;
      z-index: 99;
      background: #0b132b;
      color: #ffffff;
      padding: 10px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: "Heebo", sans-serif;
      font-size: 13px;
    }
    .print-btn {
      background: #c6922e;
      color: #ffffff;
      border: none;
      padding: 8px 18px;
      border-radius: 8px;
      font-weight: 700;
      font-family: "Heebo", sans-serif;
      cursor: pointer;
    }
    @media print {
      .print-toolbar { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span>תצוגה מוכנה להדפסה / שמירה כ-PDF - בחר <strong>"שמור כ-PDF"</strong> בחלון ההדפסה</span>
    <button class="print-btn" onclick="window.print()">שמור כ-PDF / הדפס</button>
  </div>
  <div class="page-frame">
    <div class="top-bar">
      <span class="bsd">בס"ד</span>
      <span>${escapeHtml(parashaText)} • ${escapeHtml(hebrewDate)}</span>
    </div>
    <div class="doc-header">
      <div class="parasha-tag">${isAlon ? 'עלון שבת קודש • ' : ''}${escapeHtml(parashaText)}</div>
      <h1>${escapeHtml(title)}</h1>
      ${author ? `<div class="author-line">${escapeHtml(author)}</div>` : ''}
    </div>
    <div class="content-body">
      ${bodyHtml}
    </div>
    <div class="doc-footer">
      <span>הופק ועומד באמצעות קול הספר AI</span>
      <span>${escapeHtml(hebrewDate)}</span>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => { window.print(); }, 450);
    });
  </script>
</body>
</html>`;
}

/**
 * Opens the real Torah PDF print/save window with crisp vector Hebrew text.
 */
export function generateRealTorahPdf({ title, text, layout = 'sefer', parasha = '', author = '' }) {
  const html = buildPdfDocumentHtml({ title, text, layout, parasha, author });
  const win = window.open('', '_blank', 'width=900,height=1050');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  }

  // Fallback if popups are blocked: hidden iframe print
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '-9999px';
  iframe.style.width = '0';
  iframe.style.height = '0';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => document.body.removeChild(iframe), 2000);
  }, 500);
  return true;
}
