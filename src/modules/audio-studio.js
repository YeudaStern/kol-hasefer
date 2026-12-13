/**
 * Audio Studio Module:
 * - Live microphone recording (MediaRecorder)
 * - Audio file upload (MP3, WAV, M4A, OGG, WEBM)
 * - Automatic client-side chunking for LONG recordings (10-60+ min)
 * - Pronunciations (Ashkenazi / Chasidi / Sefardi / Israeli) + Personal Glossary injection
 */

import { SAMPLE_TEXTS } from '../config/constants.js';
import { blobToBase64, callGeminiAPI } from '../services/api.js';
import { prepareAudioChunks } from '../services/audio-chunker.js';
import { formatFileSize } from '../services/doc-parser.js';
import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showProgress, showToast } from '../ui/toast.js';
import { addToHistory } from './history-drawer.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';
import { setEditorContent } from './torah-editor.js';

export function selectPronunciation(val) {
  store.pronunciation = val;
  persistState();
  document.querySelectorAll('[data-pronunciation]').forEach((btn) => {
    const active = btn.getAttribute('data-pronunciation') === val;
    btn.className = active
      ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-midnight text-gold-light border border-gold/50 transition'
      : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });
}

export async function toggleAudioRecording() {
  const btn = document.getElementById('btn-mic-record');
  const label = document.getElementById('mic-record-label');
  const timerEl = document.getElementById('mic-record-timer');

  if (!store.isRecording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      store.audioChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';

      store.mediaRecorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      store.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) store.audioChunks.push(e.data);
      };

      store.mediaRecorder.onstop = () => {
        const finalMime = store.mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(store.audioChunks, { type: finalMime });
        setAudioPreview(blob, finalMime, `הקלטה_חיה_${new Date().toLocaleTimeString('he-IL').replace(/:/g, '-')}.webm`);
        stream.getTracks().forEach((t) => t.stop());
      };

      store.mediaRecorder.start();
      store.isRecording = true;
      store.recordingSeconds = 0;

      btn?.classList.add('bg-red-600', 'hover:bg-red-700', 'rec-active');
      btn?.classList.remove('bg-midnight', 'hover:bg-midnight-700');
      if (label) label.textContent = 'עצור הקלטה';
      timerEl?.classList.remove('hidden');

      store.recordingTimer = setInterval(() => {
        store.recordingSeconds++;
        const m = String(Math.floor(store.recordingSeconds / 60)).padStart(2, '0');
        const s = String(store.recordingSeconds % 60).padStart(2, '0');
        if (timerEl) timerEl.textContent = `${m}:${s}`;
      }, 1000);

      showToast('ההקלטה החלה! דבר ברור ליד המיקרופון.', 'info');
    } catch {
      showToast('לא ניתן לגשת למיקרופון. אשר הרשאת מיקרופון או העלה קובץ שמע.', 'error');
    }
  } else {
    store.isRecording = false;
    if (store.recordingTimer) clearInterval(store.recordingTimer);
    if (store.mediaRecorder && store.mediaRecorder.state !== 'inactive') {
      store.mediaRecorder.stop();
    }
    btn?.classList.remove('bg-red-600', 'hover:bg-red-700', 'rec-active');
    btn?.classList.add('bg-midnight', 'hover:bg-midnight-700');
    if (label) label.textContent = 'הקלט מהמיקרופון';
    timerEl?.classList.add('hidden');
  }
}

export function loadAudioFile(file) {
  if (!file) return;
  const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(file.name);
  if (!isAudio) {
    showToast('אנא העלה קובץ שמע תקין (MP3, WAV, M4A, WEBM, OGG)', 'error');
    return;
  }
  setAudioPreview(file, file.type || 'audio/mpeg', file.name);
}

export function setAudioPreview(blob, mimeType, fileName) {
  store.audioBlob = blob;
  store.audioMimeType = mimeType;
  store.audioFileName = fileName;

  const box = document.getElementById('audio-preview-box');
  const player = document.getElementById('audio-preview-player');
  const nameEl = document.getElementById('audio-file-name');
  const metaEl = document.getElementById('audio-file-meta');

  if (player) player.src = URL.createObjectURL(blob);
  if (nameEl) nameEl.textContent = fileName;
  if (metaEl) {
    const isLong = blob.size > 2.8 * 1024 * 1024;
    metaEl.textContent = isLong
      ? `${formatFileSize(blob.size)} • הקלטה ארוכה - תפוצל אוטומטית למקטעים`
      : `${formatFileSize(blob.size)} • מוכן לתמלול מהיר`;
  }
  box?.classList.remove('hidden');
}

export function clearAudioSelection() {
  store.audioBlob = null;
  store.audioFileName = '';
  const box = document.getElementById('audio-preview-box');
  const input = document.getElementById('audio-file-input');
  box?.classList.add('hidden');
  if (input) input.value = '';
}

export function loadSampleAudioTranscript(key) {
  const sample = SAMPLE_TEXTS[key];
  if (!sample) return;
  setEditorContent(sample.title, sample.text);
  addToHistory(sample.title, sample.text, 'דוגמה');
  showToast('דוגמה נטענה לעורך! נסה עכשיו את כפתורי העריכה וייצוא ה-PDF', 'success');
}

export async function runRealAudioTranscription() {
  if (!store.audioBlob) {
    showToast('אנא הקלט שמע מהמיקרופון או העלה קובץ שמע תחילה', 'error');
    return;
  }
  if (store.minutes < 1) {
    showToast('יתרת הדקות הסתיימה. ניתן להוסיף דקות במחירון.', 'error');
    return;
  }

  const btn = document.getElementById('btn-run-audio-ai');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  showProgress(true, 'מכין את ההקלטה לתמלול AI...', 'בודק אורך ואיכות שמע...', 10);

  try {
    const { chunks, durationSec, chunked } = await prepareAudioChunks(
      store.audioBlob,
      store.audioMimeType,
    );

    const includeAramaic = document.getElementById('opt-aramaic')?.checked ?? true;
    const includePunct = document.getElementById('opt-punctuation')?.checked ?? true;
    const includeDiar = document.getElementById('opt-diarization')?.checked ?? true;
    const profileCtx = getStyleAndGlossaryPromptContext();

    const systemPrompt = `אתה מומחה עולמי לתמלול עברית, ארמית תלמודית, יידיש ומונחים תורניים (ש"ס, רמב"ם, שולחן ערוך, פוסקים, חסידות ומוסר).
תפקידך לתמלל במדויק את קטע השמע המצורף לעברית תקנית, ברורה ומכובדת.
הנחיות:
- סגנון הברה צפוי: ${store.pronunciation}.
- ${includeAramaic ? 'זהה וכתוב במדויק מונחים בארמית וביטויים תורניים.' : ''}
- ${includePunct ? 'פסק את הטקסט היטב וחלק לפסקאות קריאות.' : ''}
- ${includeDiar ? 'אם יש יותר מדובר אחד (למשל שיחה או חברותא), הפרד ביניהם ("דובר א:", "דובר ב:").' : ''}
- החזר אך ורק את טקסט התמלול עצמו ללא הקדמות או הסברים.${profileCtx}`;

    const transcriptParts = [];
    let lastModel = 'gemini';

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const pct = Math.round(15 + ((i + 0.5) / chunks.length) * 80);
      showProgress(
        true,
        chunked ? `מתמלל מקטע ${i + 1} מתוך ${chunks.length}...` : 'מתמלל את ההקלטה ב-Gemini AI...',
        chunked ? 'מעבד הקלטה ארוכה ברצף מאובטח...' : 'מפענח הברה, ארמית ופיסוק חכם...',
        pct,
      );

      const base64Audio = await blobToBase64(ch.blob);
      const userPrompt = chunked
        ? `אנא תמלל במדויק את מקטע השמע (${i + 1} מתוך ${chunks.length}) בעברית תורנית ברורה.`
        : 'אנא תמלל את קטע השמע המצורף בעברית מדויקת.';

      const payload = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: 'user',
            parts: [
              { text: userPrompt },
              { inlineData: { mimeType: ch.mimeType, data: base64Audio } },
            ],
          },
        ],
      };

      const { text, modelUsed } = await callGeminiAPI(payload, { taskType: 'transcribe' });
      transcriptParts.push(text);
      lastModel = modelUsed;
    }

    const fullTranscript = transcriptParts.join('\n\n').trim();
    showProgress(true, 'התמלול הושלם!', `פוענח באמצעות ${lastModel}`, 100);

    const minsUsed = durationSec ? Math.max(1, Math.ceil(durationSec / 60)) : Math.max(1, chunks.length);
    store.minutes = Math.max(0, store.minutes - minsUsed);

    const docTitle = store.audioFileName.replace(/\.[^/.]+$/, '') || 'תמלול שיעור / שיחה';
    setEditorContent(docTitle, fullTranscript);
    addToHistory(docTitle, fullTranscript, chunked ? `תמלול ארוך (${chunks.length} מקטעים)` : 'תמלול שמע');
    persistState();
    updateBalanceUI();

    const modelBadge = document.getElementById('editor-model-badge');
    if (modelBadge) {
      modelBadge.textContent = `מודל: ${lastModel}`;
      modelBadge.classList.remove('hidden');
    }

    showToast('התמלול הושלם בהצלחה! כעת ניתן לערוך, לייצא ל-PDF או לשלוח לווצאפ/מייל.', 'success');
  } catch (err) {
    showToast(`שגיאה בתמלול: ${err.message}`, 'error');
  } finally {
    setTimeout(() => showProgress(false), 500);
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'cursor-not-allowed');
    }
  }
}
