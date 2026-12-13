/**
 * Document & Image Parsing Utilities (Images, PDF, Word .docx/.doc, Excel .xlsx/.xls/.csv).
 */

import { MAX_DOC_TEXT_CHARS, MAX_PDF_BYTES } from '../config/constants.js';

export function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectOcrFileType(file) {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (name.endsWith('.pdf') || type === 'application/pdf') return 'pdf';
  if (
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    type.includes('wordprocessingml') ||
    type === 'application/msword'
  ) {
    return 'word';
  }
  if (
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    name.endsWith('.csv') ||
    type.includes('spreadsheetml') ||
    type === 'application/vnd.ms-excel' ||
    type === 'text/csv'
  ) {
    return 'excel';
  }
  if (
    type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(name)
  ) {
    return 'image';
  }
  return 'unknown';
}

export function compressImageForOcr(file, maxDim = 1800, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('שגיאה בקריאת התמונה'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('פורמט תמונה לא נתמך'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({
          dataUrl,
          base64: dataUrl.split(',')[1],
          mimeType: 'image/jpeg',
        });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function isZipBuffer(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function extractLegacyDocText(arrayBuffer) {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
  if (/<html|<body|<p[\s>]/i.test(utf8)) {
    const doc = new DOMParser().parseFromString(utf8, 'text/html');
    const clean = (doc.body?.innerText || '').trim();
    if (clean.length > 20) return clean;
  }
  const utf16 = new TextDecoder('utf-16le', { fatal: false }).decode(arrayBuffer);
  const matches = utf16.match(/[\u0590-\u05FFa-zA-Z0-9\s.,:;"'()\-?!״׳]{10,}/g) || [];
  return matches.join('\n').trim();
}

export async function parseOcrFile(file) {
  const kind = detectOcrFileType(file);
  if (kind === 'unknown') {
    throw new Error('פורמט קובץ לא נתמך. ניתן להעלות תמונה, PDF, Word (DOC/DOCX) או Excel (XLS/XLSX/CSV).');
  }

  if (kind === 'image') {
    const compressed = await compressImageForOcr(file);
    return {
      kind: 'image',
      fileName: file.name,
      fileSize: formatFileSize(file.size),
      previewUrl: compressed.dataUrl,
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      extractedText: '',
    };
  }

  if (kind === 'pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error('קובץ ה-PDF גדול מדי (עד 3.2MB). נסה לדחוס או לפצל את ה-PDF.');
    }
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => resolve(String(r.result).split(',')[1]);
      r.onerror = () => reject(new Error('שגיאה בקריאת קובץ PDF'));
      r.readAsDataURL(file);
    });
    return {
      kind: 'pdf',
      fileName: file.name,
      fileSize: formatFileSize(file.size),
      base64,
      mimeType: 'application/pdf',
      extractedText: '',
    };
  }

  if (kind === 'word') {
    const buf = await file.arrayBuffer();
    let text = '';
    if (isZipBuffer(buf) && window.mammoth) {
      const result = await window.mammoth.extractRawText({ arrayBuffer: buf });
      text = (result.value || '').trim();
    } else {
      text = extractLegacyDocText(buf);
    }
    if (!text) throw new Error('לא נמצא טקסט קריא בקובץ ה-Word.');
    return {
      kind: 'word',
      fileName: file.name,
      fileSize: formatFileSize(file.size),
      base64: null,
      mimeType: 'text/plain',
      extractedText: text.slice(0, MAX_DOC_TEXT_CHARS),
    };
  }

  // Excel / CSV
  if (!window.XLSX) {
    throw new Error('ספריית Excel עדיין נטענת. נסה שוב בעוד רגע.');
  }
  const buf = await file.arrayBuffer();
  const wb = window.XLSX.read(buf, { type: 'array' });
  const parts = [];
  for (const sheetName of wb.SheetNames) {
    const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
    if (csv.trim()) {
      parts.push(`--- גיליון: ${sheetName} ---\n${csv.trim()}`);
    }
  }
  const combined = parts.join('\n\n').trim();
  if (!combined) throw new Error('לא נמצאו נתונים בקובץ ה-Excel.');

  return {
    kind: 'excel',
    fileName: file.name,
    fileSize: formatFileSize(file.size),
    base64: null,
    mimeType: 'text/plain',
    extractedText: combined.slice(0, MAX_DOC_TEXT_CHARS),
  };
}
