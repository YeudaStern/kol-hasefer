/**
 * Handwriting OCR & Document Scanner Module (Images, PDF, Word, Excel).
 * Supports "Hard Handwriting (Pro Mode)" routing and Personal Glossary injection.
 */

import { callGeminiAPI } from '../services/api.js';
import { parseOcrFile } from '../services/doc-parser.js';
import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showProgress, showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';
import { setEditorContent } from './torah-editor.js';

const KIND_LABELS = {
  image: 'תמונת כתב יד / סריקה',
  pdf: 'מסמך PDF',
  word: 'מסמך Word',
  excel: 'גיליון Excel / CSV',
};

export async function loadOcrFile(file) {
  if (!file) return;
  try {
    showProgress(true, 'טוען ומכין את הקובץ...', file.name, 40);
    const parsed = await parseOcrFile(file);

    store.ocrMode = parsed.kind;
    store.ocrFileName = parsed.fileName;
    store.ocrBase64 = parsed.base64;
    store.ocrMimeType = parsed.mimeType;
    store.ocrExtractedText = parsed.extractedText;

    const previewBox = document.getElementById('ocr-preview-box');
    const imgEl = document.getElementById('ocr-preview-img');
    const docBadge = document.getElementById('ocr-doc-badge');
    const nameEl = document.getElementById('ocr-file-name');
    const metaEl = document.getElementById('ocr-file-meta');

    if (nameEl) nameEl.textContent = parsed.fileName;
    if (metaEl) metaEl.textContent = `${KIND_LABELS[parsed.kind]} • ${parsed.fileSize}`;

    if (parsed.kind === 'image' && parsed.previewUrl) {
      if (imgEl) {
        imgEl.src = parsed.previewUrl;
        imgEl.classList.remove('hidden');
      }
      docBadge?.classList.add('hidden');
    } else {
      imgEl?.classList.add('hidden');
      if (docBadge) {
        docBadge.textContent = KIND_LABELS[parsed.kind];
        docBadge.classList.remove('hidden');
      }
    }

    previewBox?.classList.remove('hidden');
    showToast('הקובץ נטען ומוכן לפענוח AI!', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בטעינת הקובץ', 'error');
  } finally {
    showProgress(false);
  }
}

export function clearOcrSelection() {
  store.ocrBase64 = null;
  store.ocrExtractedText = '';
  store.ocrFileName = '';
  document.getElementById('ocr-preview-box')?.classList.add('hidden');
  const input = document.getElementById('ocr-file-input');
  if (input) input.value = '';
}

export async function runRealHandwritingOCR() {
  if (!store.ocrBase64 && !store.ocrExtractedText) {
    showToast('אנא העלה תמונת כתב יד, PDF, Word או Excel תחילה', 'error');
    return;
  }
  if (store.pages < 1) {
    showToast('יתרת דפי הפענוח הסתיימה. ניתן להוסיף דפים במחירון.', 'error');
    return;
  }

  const hardMode = document.getElementById('opt-ocr-hard')?.checked ?? false;
  const rashiScript = document.getElementById('opt-ocr-rashi')?.checked ?? false;
  const btn = document.getElementById('btn-run-ocr-ai');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  showProgress(
    true,
    hardMode ? 'מפענח כתב יד מורכב במצב דיוק גבוה (Pro)...' : 'מפענח את המסמך באמצעות Gemini AI...',
    'קורא אותיות, ראשי תיבות ומונחים תורניים...',
    55,
  );

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    const systemPrompt = `אתה מומחה עולמי לפענוח כתבי יד תורניים בעברית, ארמית, יידיש וכתב רש"י, וכן לניקוי ועיבוד מסמכים סרוקים.
הנחיות:
- העתק ופענח את כל הטקסט בדיוק מרבי, מבלי להשמיט שורות או הערות שוליים.
- ${rashiScript ? 'שים דגש מיוחד על פענוח מדויק של כתב רש"י / דפוסים ישנים.' : ''}
- פסק וחלק לפסקאות ברורות ושמור על מבנה הכותרות.
- אם מילה מסוימת אינה קריאה כלל, סמן [לא ברור] במקום לנחש.
- החזר אך ורק את הטקסט המפוענח ללא הקדמות.${profileCtx}`;

    let parts;
    if (store.ocrMode === 'image' || store.ocrMode === 'pdf') {
      parts = [
        { text: 'אנא פענח במדויק את כל הטקסט המופיע בקובץ המצורף.' },
        { inlineData: { mimeType: store.ocrMimeType, data: store.ocrBase64 } },
      ];
    } else {
      parts = [
        {
          text: `להלן תוכן גולמי שחולץ ממסמך (${store.ocrFileName}). סדר, נקה ועצב אותו לטקסט תורני נקי וברור:\n\n${store.ocrExtractedText}`,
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

    showProgress(true, 'הפענוח הושלם!', `מודל: ${modelUsed}`, 100);

    if (store.pages < 9000) store.pages = Math.max(0, store.pages - 1);
    const docTitle = store.ocrFileName.replace(/\.[^/.]+$/, '') || 'פענוח כתב יד';
    setEditorContent(docTitle, text);
    addToHistory(docTitle, text, KIND_LABELS[store.ocrMode] || 'פענוח OCR');
    persistState();
    updateBalanceUI();

    const modelBadge = document.getElementById('editor-model-badge');
    if (modelBadge) {
      modelBadge.textContent = `מודל: ${modelUsed}`;
      modelBadge.classList.remove('hidden');
    }

    showToast('המסמך פוענח בהצלחה! מוכן לעריכה, PDF או שליחה.', 'success');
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
