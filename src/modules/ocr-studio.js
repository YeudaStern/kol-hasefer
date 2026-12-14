/**
 * Handwriting OCR & Document Scanner Module (Images, PDF, Word, Excel).
 * Supports:
 * - Multi-page Notebook Batch OCR (up to 15 pages sequentially merged into one document)
 * - Side-by-Side Proofing Mode with Zoom (+ / - / Reset) & Page Switcher
 * - "Hard Handwriting (Pro Mode)" routing and Personal Glossary injection
 */

import { callGeminiAPI } from '../services/api.js';
import { parseOcrFile } from '../services/doc-parser.js';
import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showProgress, showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { openLowBalanceModal } from './pricing.js';
import { openPreGenerationModal } from './pre-gen-modal.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';
import { setEditorContent } from './torah-editor.js';

const MAX_BATCH_FILES = 15;

const KIND_LABELS = {
  image: 'תמונת כתב יד / סריקה',
  pdf: 'מסמך PDF',
  word: 'מסמך Word',
  excel: 'גיליון Excel / CSV',
};

export async function loadOcrFile(file) {
  if (!file) return;
  return loadOcrFiles([file]);
}

export async function loadOcrFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (files.length === 0) return;

  const limited = files.slice(0, MAX_BATCH_FILES);
  if (files.length > MAX_BATCH_FILES) {
    showToast(`נבחרו ${files.length} קבצים. המערכת טוענת עד ${MAX_BATCH_FILES} דפים בכל פענוח מרובה.`, 'info');
  }

  try {
    const autoDeskew = document.getElementById('opt-ocr-deskew')?.checked ?? true;
    const splitSpread = document.getElementById('opt-ocr-split-spread')?.checked ?? true;
    const enhanceContrast = document.getElementById('opt-ocr-hard')?.checked ?? false;

    const queue = [];
    const proofImages = [];
    let splitCount = 0;
    let deskewedCount = 0;

    for (let i = 0; i < limited.length; i++) {
      const f = limited[i];
      const pct = Math.round(((i + 0.5) / limited.length) * 90);
      showProgress(
        true,
        limited.length > 1 ? `מעבד ומתקן דף ${i + 1} מתוך ${limited.length}...` : 'מתקן סריקה ומכין את הקובץ...',
        f.name,
        pct,
      );
      const parsed = await parseOcrFile(f, { autoDeskew, splitSpread, enhanceContrast });
      const items = parsed.multi ? parsed.items : [parsed];
      if (parsed.wasSplit) splitCount++;
      if (parsed.deskewDeg) deskewedCount++;

      for (const item of items) {
        queue.push(item);
        if (item.kind === 'image' && item.previewUrl) {
          proofImages.push({ name: item.fileName, previewUrl: item.previewUrl });
        }
      }
    }

    store.ocrQueue = queue;
    store.ocrProofImages = proofImages;
    store.ocrProofIndex = 0;
    store.ocrProofZoom = 1;

    const first = queue[0];
    store.ocrMode = first.kind;
    store.ocrFileName = queue.length > 1 ? `מחברת (${queue.length} דפים)` : first.fileName;
    store.ocrBase64 = first.base64;
    store.ocrMimeType = first.mimeType;
    store.ocrExtractedText = first.extractedText;

    const previewBox = document.getElementById('ocr-preview-box');
    const imgEl = document.getElementById('ocr-preview-img');
    const docBadge = document.getElementById('ocr-doc-badge');
    const nameEl = document.getElementById('ocr-file-name');
    const metaEl = document.getElementById('ocr-file-meta');
    const batchStrip = document.getElementById('ocr-batch-strip');

    if (nameEl) nameEl.textContent = store.ocrFileName;
    if (metaEl) {
      metaEl.textContent =
        queue.length > 1
          ? `${queue.length} דפים נבחרו לפענוח ברצף • ימוזגו למסמך אחד ממוספר`
          : `${KIND_LABELS[first.kind]} • ${first.fileSize}`;
    }

    if (first.kind === 'image' && first.previewUrl) {
      if (imgEl) {
        imgEl.src = first.previewUrl;
        imgEl.classList.remove('hidden');
      }
      docBadge?.classList.add('hidden');
    } else {
      imgEl?.classList.add('hidden');
      if (docBadge) {
        docBadge.textContent = KIND_LABELS[first.kind];
        docBadge.classList.remove('hidden');
      }
    }

    if (batchStrip) {
      if (queue.length > 1) {
        batchStrip.classList.remove('hidden');
        batchStrip.innerHTML = queue
          .map((item, idx) =>
            item.previewUrl
              ? `<div class="relative shrink-0 w-14 h-16 rounded-lg overflow-hidden border border-gold-border bg-white">
                   <img src="${item.previewUrl}" alt="דף ${idx + 1}" class="w-full h-full object-cover" />
                   <span class="absolute bottom-0 right-0 bg-midnight/85 text-gold-light text-[9px] font-bold px-1 rounded-tl">${idx + 1}</span>
                 </div>`
              : `<div class="shrink-0 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-midnight">${idx + 1}. ${item.fileName.slice(0, 12)}</div>`,
          )
          .join('');
      } else {
        batchStrip.classList.add('hidden');
        batchStrip.innerHTML = '';
      }
    }

    previewBox?.classList.remove('hidden');
    renderOcrProofPanel();
    const repairNotes = [];
    if (splitCount > 0) repairNotes.push(`פוצלו ${splitCount} כפולות עמודים אוטומטית (ימין ← שמאל)`);
    if (deskewedCount > 0) repairNotes.push(`יושרו ${deskewedCount} סריקות עקומות`);
    showToast(
      repairNotes.length > 0
        ? `${queue.length} עמודים מוכנים! ${repairNotes.join(' • ')}`
        : queue.length > 1
          ? `${queue.length} דפים נטענו בהצלחה ומוכנים לפענוח רצוף!`
          : 'הקובץ נטען ומוכן לפענוח AI!',
      'success',
    );
  } catch (err) {
    showToast(err.message || 'שגיאה בטעינת הקובץ', 'error');
  } finally {
    showProgress(false);
  }
}

export function clearOcrSelection() {
  store.ocrQueue = [];
  store.ocrProofImages = [];
  store.ocrProofIndex = 0;
  store.ocrProofZoom = 1;
  store.ocrBase64 = null;
  store.ocrExtractedText = '';
  store.ocrFileName = '';
  document.getElementById('ocr-preview-box')?.classList.add('hidden');
  document.getElementById('ocr-batch-strip')?.classList.add('hidden');
  toggleOcrProofPanel(false);
  const input = document.getElementById('ocr-file-input');
  if (input) input.value = '';
}

export function toggleOcrProofPanel(forceState) {
  const panel = document.getElementById('ocr-proofing-panel');
  const splitWrap = document.getElementById('editor-split-wrap');
  const toggleBtn = document.getElementById('btn-toggle-ocr-proof');
  if (!panel || !splitWrap) return;

  const hasImages = (store.ocrProofImages || []).length > 0;
  const shouldOpen =
    typeof forceState === 'boolean' ? forceState && hasImages : panel.classList.contains('hidden') && hasImages;

  if (!hasImages && forceState !== false) {
    showToast('העלה תמונת כתב יד בלשונית "כתב יד / קובץ" כדי לפתוח מצב הגהה צד-מול-צד.', 'info');
    return;
  }

  panel.classList.toggle('hidden', !shouldOpen);
  splitWrap.classList.toggle('md:grid-cols-2', shouldOpen);
  splitWrap.classList.toggle('md:grid-cols-1', !shouldOpen);
  if (toggleBtn) {
    toggleBtn.classList.toggle('bg-midnight', shouldOpen);
    toggleBtn.classList.toggle('text-gold-light', shouldOpen);
    toggleBtn.classList.toggle('bg-white', !shouldOpen);
    toggleBtn.classList.toggle('text-midnight', !shouldOpen);
  }
  if (shouldOpen) renderOcrProofPanel();
}

export function renderOcrProofPanel() {
  const images = store.ocrProofImages || [];
  const img = document.getElementById('ocr-proof-img');
  const pageLbl = document.getElementById('ocr-proof-page-label');
  const zoomLbl = document.getElementById('ocr-proof-zoom-label');
  const toggleBtn = document.getElementById('btn-toggle-ocr-proof');

  if (toggleBtn) {
    toggleBtn.classList.toggle('hidden', images.length === 0);
  }
  if (images.length === 0) return;

  store.ocrProofIndex = Math.max(0, Math.min(images.length - 1, store.ocrProofIndex || 0));
  const current = images[store.ocrProofIndex];
  if (img) {
    img.src = current.previewUrl;
    img.style.transform = `scale(${store.ocrProofZoom || 1})`;
    img.style.transformOrigin = 'top center';
  }
  if (pageLbl) {
    pageLbl.textContent = `דף ${store.ocrProofIndex + 1} מתוך ${images.length}`;
  }
  if (zoomLbl) {
    zoomLbl.textContent = `${Math.round((store.ocrProofZoom || 1) * 100)}%`;
  }
}

export function stepOcrProofPage(delta) {
  const images = store.ocrProofImages || [];
  if (images.length <= 1) return;
  store.ocrProofIndex = (store.ocrProofIndex + delta + images.length) % images.length;
  renderOcrProofPanel();
}

export function zoomOcrProofImage(delta) {
  if (delta === 0) {
    store.ocrProofZoom = 1;
  } else {
    store.ocrProofZoom = Math.max(0.75, Math.min(3, Number(((store.ocrProofZoom || 1) + delta).toFixed(2))));
  }
  renderOcrProofPanel();
}

export async function runRealHandwritingOCR(confirmed = false) {
  const queue =
    store.ocrQueue && store.ocrQueue.length > 0
      ? store.ocrQueue
      : store.ocrBase64 || store.ocrExtractedText
        ? [
            {
              kind: store.ocrMode,
              fileName: store.ocrFileName,
              base64: store.ocrBase64,
              mimeType: store.ocrMimeType,
              extractedText: store.ocrExtractedText,
            },
          ]
        : [];

  if (queue.length === 0) {
    showToast('אנא העלה תמונת כתב יד, PDF, Word או Excel תחילה', 'error');
    return;
  }
  if (!confirmed) {
    openPreGenerationModal({
      actionLabel: `פענוח כתב יד / OCR (${queue.length} ${queue.length > 1 ? 'דפים' : 'דף'})`,
      detectedTopic: store.ocrFileName || 'סריקת כתב יד',
      simpleMode: true,
      baseMultiplier: Math.max(1, queue.length * 0.9),
      onConfirm: () => runRealHandwritingOCR(true),
    });
    return;
  }
  if (store.pages < 1) {
    openLowBalanceModal(() => runRealHandwritingOCR(true));
    return;
  }

  const hardMode = document.getElementById('opt-ocr-hard')?.checked ?? false;
  const rashiScript = document.getElementById('opt-ocr-rashi')?.checked ?? false;
  const marginNotes = document.getElementById('opt-ocr-margins')?.checked ?? true;
  const autoCitations = document.getElementById('opt-ocr-auto-citations')?.checked ?? false;
  const abbrMode = document.getElementById('opt-ocr-abbr-mode')?.value || 'keep';
  const btn = document.getElementById('btn-run-ocr-ai');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    const abbrRule =
      abbrMode === 'expand'
        ? 'פתח אוטומטית ראשי תיבות תורניים למילים מלאות וברורות (כגון קמ"ל -> קא משמע לן, איכ"ל -> איכא למימר, רשב"א -> רבי שלמה בן אדרת).'
        : 'שמור על ראשי תיבות תורניים בצורתם המדויקת (כמו קמ"ל, רשב"א, איכ"ל, שו"ע, ודו"ק).';

    const systemPrompt = `אתה מומחה עולמי לפענוח כתבי יד תורניים בעברית, ארמית, יידיש וכתב רש"י, מחברות ישנות של רבנים, הערות צפופות בשולי הדף וניקוי מסמכים סרוקים.
הנחיות:
- העתק ופענח את כל הטקסט בדיוק מרבי, מבלי להשמיט שורות או הגהות.
- ${rashiScript ? 'שים דגש מיוחד על פענוח מדויק של כתב רש"י ודפוסים ישנים.' : ''}
- ${marginNotes ? 'זהה הערות צפופות בשולי הדף, תוספות בין השורות והגהות במחברות ישנות. שלב אותן בצורה מסודרת בסימון [הערת שוליים: ...] בסוף הפסקה הרלוונטית כדי שלא יתערבבו עם השורה הראשית.' : ''}
- ${abbrRule}
- ${autoCitations ? 'זהה ציטוטים מהתנ"ך, הש"ס והשולחן ערוך והוסף את מראה המקום המדויק בסוגריים (למשל: ברכות דף ב ע"א).' : ''}
- פסק וחלק לפסקאות ברורות ושמור על מבנה הכותרות.
- אם מילה מסוימת אינה קריאה כלל, סמן [לא ברור] במקום לנחש.
- אל תשתמש במקפים ארוכים. החזר אך ורק את הטקסט המפוענח ללא הקדמות.${profileCtx}`;

    const results = [];
    let lastModel = 'gemini';

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      const pct = Math.round(15 + ((i + 0.5) / queue.length) * 80);
      showProgress(
        true,
        queue.length > 1
          ? `מפענח דף ${i + 1} מתוך ${queue.length}${hardMode ? ' (מצב Pro)' : ''}...`
          : hardMode
            ? 'מפענח כתב יד מורכב במצב דיוק גבוה (Pro)...'
            : 'מפענח את המסמך באמצעות Gemini AI...',
        item.fileName || 'קורא אותיות, ראשי תיבות ומונחים תורניים...',
        pct,
      );

      let parts;
      if (item.kind === 'image' || item.kind === 'pdf') {
        parts = [
          { text: `אנא פענח במדויק את כל הטקסט המופיע בקובץ המצורף${queue.length > 1 ? ` (עמוד ${i + 1})` : ''}.` },
          { inlineData: { mimeType: item.mimeType, data: item.base64 } },
        ];
      } else {
        parts = [
          {
            text: `להלן תוכן גולמי שחולץ ממסמך (${item.fileName}). סדר, נקה ועצב אותו לטקסט תורני נקי וברור:\n\n${item.extractedText}`,
          },
        ];
      }

      const payload = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
      };

      const { text, modelUsed } = await callGeminiAPI(payload, {
        taskType: hardMode ? 'ocr_hard' : 'ocr',
        qualityMode: hardMode ? 'high' : store.qualityMode,
      });

      const cleanText = text.replace(/\s*[\u2014\u2013]\s*/g, ', ');
      results.push(queue.length > 1 ? `## עמוד ${i + 1}\n\n${cleanText}` : cleanText);
      lastModel = modelUsed;
    }

    const mergedText = results.join('\n\n').trim();
    showProgress(true, 'הפענוח הושלם!', `מודל: ${lastModel}`, 100);

    if (store.pages < 9000) store.pages = Math.max(0, store.pages - queue.length);
    const docTitle =
      queue.length > 1
        ? `פענוח מחברת (${queue.length} עמודים)`
        : store.ocrFileName.replace(/\.[^/.]+$/, '') || 'פענוח כתב יד';

    setEditorContent(docTitle, mergedText);
    addToHistory(
      docTitle,
      mergedText,
      queue.length > 1 ? `פענוח מרובה (${queue.length} דפים)` : KIND_LABELS[store.ocrMode] || 'פענוח OCR',
    );
    persistState();
    updateBalanceUI();

    const modelBadge = document.getElementById('editor-model-badge');
    if (modelBadge) {
      modelBadge.textContent = `מודל: ${lastModel}`;
      modelBadge.classList.remove('hidden');
    }

    // Automatically open side-by-side proofing mode if image(s) were scanned!
    if ((store.ocrProofImages || []).length > 0) {
      toggleOcrProofPanel(true);
    }

    showToast(
      queue.length > 1
        ? `${queue.length} עמודים פוענחו ומוזגו בהצלחה! מצב הגהה צד-מול-צד נפתח לנוחיותך.`
        : 'המסמך פוענח בהצלחה! מוכן להגהה, PDF או שליחה.',
      'success',
    );
  } catch (err) {
    showToast(`שגיאה בפענוח: ${err.message}`, 'error');
  } finally {
    setTimeout(() => showProgress(false), 500);
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'cursor-not-allowed');
    }
  }
}
