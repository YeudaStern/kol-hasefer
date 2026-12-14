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

/**
 * Estimates small scan skew angle (-5°..+5°) using horizontal projection variance on a downscaled canvas.
 */
function estimateSkewAngleDeg(sourceCanvas) {
  try {
    const sampleW = 240;
    const sampleH = Math.max(120, Math.round((sourceCanvas.height / sourceCanvas.width) * sampleW));
    const small = document.createElement('canvas');
    small.width = sampleW;
    small.height = sampleH;
    const sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, sampleW, sampleH);
    sctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);

    const testCanvas = document.createElement('canvas');
    testCanvas.width = sampleW;
    testCanvas.height = sampleH;
    const tctx = testCanvas.getContext('2d', { willReadFrequently: true });

    let bestAngle = 0;
    let bestScore = -1;

    for (let deg = -4.5; deg <= 4.5; deg += 0.75) {
      tctx.fillStyle = '#ffffff';
      tctx.fillRect(0, 0, sampleW, sampleH);
      tctx.save();
      tctx.translate(sampleW / 2, sampleH / 2);
      tctx.rotate((deg * Math.PI) / 180);
      tctx.drawImage(small, -sampleW / 2, -sampleH / 2);
      tctx.restore();

      const data = tctx.getImageData(0, 0, sampleW, sampleH).data;
      const rowSums = new Float32Array(sampleH);
      for (let y = 0; y < sampleH; y++) {
        let darkCount = 0;
        const rowOff = y * sampleW * 4;
        for (let x = 0; x < sampleW; x += 2) {
          const i = rowOff + x * 4;
          const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
          if (lum < 175) darkCount++;
        }
        rowSums[y] = darkCount;
      }
      // Variance of horizontal projection is maximized when text lines are horizontal
      let mean = 0;
      for (let y = 0; y < sampleH; y++) mean += rowSums[y];
      mean /= sampleH;
      let variance = 0;
      for (let y = 0; y < sampleH; y++) {
        const diff = rowSums[y] - mean;
        variance += diff * diff;
      }
      if (variance > bestScore) {
        bestScore = variance;
        bestAngle = deg;
      }
    }
    return Math.abs(bestAngle) >= 0.75 ? bestAngle : 0;
  } catch {
    return 0;
  }
}

/**
 * Applies gentle contrast boost for faded ink / old notebooks while keeping readability.
 */
function enhanceContrastOnCanvas(canvas) {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    const contrast = 1.22; // +22% contrast
    const intercept = 128 * (1 - contrast);
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.max(0, Math.min(255, d[i] * contrast + intercept));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] * contrast + intercept));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] * contrast + intercept));
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore canvas pixel errors
  }
}

export function compressImageForOcr(
  file,
  { maxDim = 1800, quality = 0.86, autoDeskew = false, splitSpread = false, enhanceContrast = false } = {},
) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('שגיאה בקריאת התמונה'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('פורמט תמונה לא נתמך'));
      img.onload = () => {
        let { width, height } = img;
        const maxSide = splitSpread && width > height * 1.25 ? maxDim * 1.5 : maxDim;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = Math.round(maxSide);
          } else {
            width = Math.round((width * maxSide) / height);
            height = Math.round(maxSide);
          }
        }

        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = width;
        baseCanvas.height = height;
        const bctx = baseCanvas.getContext('2d');
        bctx.fillStyle = '#ffffff';
        bctx.fillRect(0, 0, width, height);
        bctx.drawImage(img, 0, 0, width, height);

        let deskewDeg = 0;
        let workingCanvas = baseCanvas;

        if (autoDeskew) {
          deskewDeg = estimateSkewAngleDeg(baseCanvas);
          if (deskewDeg !== 0) {
            const rotCanvas = document.createElement('canvas');
            rotCanvas.width = width;
            rotCanvas.height = height;
            const rctx = rotCanvas.getContext('2d');
            rctx.fillStyle = '#ffffff';
            rctx.fillRect(0, 0, width, height);
            rctx.translate(width / 2, height / 2);
            rctx.rotate((deskewDeg * Math.PI) / 180);
            rctx.drawImage(baseCanvas, -width / 2, -height / 2);
            workingCanvas = rotCanvas;
          }
        }

        if (enhanceContrast) {
          enhanceContrastOnCanvas(workingCanvas);
        }

        const isDoubleSpread = splitSpread && width > height * 1.25;
        if (isDoubleSpread) {
          const halfW = Math.floor(width / 2);
          const overlap = Math.min(24, Math.floor(width * 0.015));
          // RTL Hebrew order: Right page FIRST, then Left page
          const crops = [
            { sx: Math.max(0, halfW - overlap), sw: width - Math.max(0, halfW - overlap), suffix: 'עמוד ימין' },
            { sx: 0, sw: Math.min(width, halfW + overlap), suffix: 'עמוד שמאל' },
          ];
          const pages = crops.map((c) => {
            const pCanvas = document.createElement('canvas');
            pCanvas.width = c.sw;
            pCanvas.height = height;
            const pctx = pCanvas.getContext('2d');
            pctx.fillStyle = '#ffffff';
            pctx.fillRect(0, 0, c.sw, height);
            pctx.drawImage(workingCanvas, c.sx, 0, c.sw, height, 0, 0, c.sw, height);
            const dataUrl = pCanvas.toDataURL('image/jpeg', quality);
            return {
              dataUrl,
              base64: dataUrl.split(',')[1],
              mimeType: 'image/jpeg',
              suffix: c.suffix,
              deskewDeg,
              wasSplit: true,
            };
          });
          resolve({ pages, wasSplit: true, deskewDeg });
          return;
        }

        const dataUrl = workingCanvas.toDataURL('image/jpeg', quality);
        resolve({
          pages: [
            {
              dataUrl,
              base64: dataUrl.split(',')[1],
              mimeType: 'image/jpeg',
              suffix: '',
              deskewDeg,
              wasSplit: false,
            },
          ],
          wasSplit: false,
          deskewDeg,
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

export async function parseOcrFile(file, options = {}) {
  const kind = detectOcrFileType(file);
  if (kind === 'unknown') {
    throw new Error('פורמט קובץ לא נתמך. ניתן להעלות תמונה, PDF, Word (DOC/DOCX) או Excel (XLS/XLSX/CSV).');
  }

  if (kind === 'image') {
    const processed = await compressImageForOcr(file, {
      autoDeskew: Boolean(options.autoDeskew),
      splitSpread: Boolean(options.splitSpread),
      enhanceContrast: Boolean(options.enhanceContrast),
    });
    const items = processed.pages.map((p) => ({
      kind: 'image',
      fileName: p.suffix ? `${file.name} (${p.suffix})` : file.name,
      fileSize: formatFileSize(file.size),
      previewUrl: p.dataUrl,
      base64: p.base64,
      mimeType: p.mimeType,
      extractedText: '',
      deskewDeg: p.deskewDeg,
      wasSplit: p.wasSplit,
    }));
    return items.length > 1 ? { multi: true, items, wasSplit: true, deskewDeg: processed.deskewDeg } : items[0];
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
