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
import { openLowBalanceModal } from './pricing.js';
import { openPreGenerationModal } from './pre-gen-modal.js';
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
  loadAudioFiles([file]);
}

export function loadAudioFiles(fileList) {
  const valid = Array.from(fileList || []).filter(
    (f) => f && (f.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(f.name)),
  );
  if (valid.length === 0) {
    showToast('אנא העלה קובץ שמע תקין (MP3, WAV, M4A, WEBM, OGG)', 'error');
    return;
  }
  const limited = valid.slice(0, 12);
  store.audioQueue = limited;
  const first = limited[0];
  setAudioPreview(
    first,
    first.type || 'audio/mpeg',
    limited.length > 1 ? `העלאה מרוכזת (${limited.length} קבצי שמע)` : first.name,
  );
  const metaEl = document.getElementById('audio-file-meta');
  if (metaEl && limited.length > 1) {
    const totalBytes = limited.reduce((acc, f) => acc + (f.size || 0), 0);
    metaEl.textContent = `${limited.length} קבצים (${formatFileSize(totalBytes)}) • יתומללו ברצף למסמך אחד ממוספר`;
  }
  if (limited.length > 1) {
    showToast(`נטענו ${limited.length} קבצי שמע מהתיקייה לתמלול מרוכז (Batch)!`, 'success');
  }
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
  store.audioQueue = [];
  store.audioFileName = '';
  const box = document.getElementById('audio-preview-box');
  const input = document.getElementById('audio-file-input');
  const folderInput = document.getElementById('audio-folder-input');
  box?.classList.add('hidden');
  if (input) input.value = '';
  if (folderInput) folderInput.value = '';
}

export function loadSampleAudioTranscript(key) {
  const sample = SAMPLE_TEXTS[key];
  if (!sample) return;
  setEditorContent(sample.title, sample.text);
  addToHistory(sample.title, sample.text, 'דוגמה');
  showToast('דוגמה נטענה לעורך! נסה עכשיו את כפתורי העריכה וייצוא ה-PDF', 'success');
}

export async function runRealAudioTranscription(confirmed = false) {
  const queue =
    store.audioQueue && store.audioQueue.length > 0
      ? store.audioQueue
      : store.audioBlob
        ? [store.audioBlob]
        : [];

  if (queue.length === 0) {
    showToast('אנא הקלט שמע מהמיקרופון או העלה קובץ שמע תחילה', 'error');
    return;
  }
  if (!confirmed) {
    openPreGenerationModal({
      actionLabel: `תמלול שמע AI (${queue.length} ${queue.length > 1 ? 'קבצים' : 'קובץ'})`,
      detectedTopic: store.audioFileName || 'שיעור מוקלט',
      simpleMode: true,
      baseMultiplier: Math.max(1, queue.length * 1.2),
      onConfirm: () => runRealAudioTranscription(true),
    });
    return;
  }
  if (store.minutes < 1) {
    openLowBalanceModal(() => runRealAudioTranscription(true));
    return;
  }

  const btn = document.getElementById('btn-run-audio-ai');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  const noiseReduction = document.getElementById('opt-noise-reduction')?.checked ?? true;
  const includeAramaic = document.getElementById('opt-aramaic')?.checked ?? true;
  const includePunct = document.getElementById('opt-punctuation')?.checked ?? true;
  const includeDiar = document.getElementById('opt-diarization')?.checked ?? true;
  const includeTimestamps = document.getElementById('opt-timestamps')?.checked ?? true;
  const autoCitations = document.getElementById('opt-auto-citations')?.checked ?? true;
  const chiddushimMode = document.getElementById('opt-chiddushim-mode')?.checked ?? false;
  const abbrMode = document.getElementById('opt-abbr-mode')?.value || 'keep';
  const profileCtx = getStyleAndGlossaryPromptContext();

  const abbrInstruction =
    abbrMode === 'expand'
      ? 'פתח אוטומטית ראשי תיבות תורניים למילים מלאות וברורות (למשל: קמ"ל -> קא משמע לן, איכ"ל -> איכא למימר, רשב"א -> רבי שלמה בן אדרת, שו"ע -> שולחן ערוך).'
      : 'שמור על ראשי תיבות תורניים מקובלים בצורתם המקוצרת המדויקת (כמו קמ"ל, רשב"א, איכ"ל, קיי"ל, שו"ע, חו"מ, או"ח, ודו"ק).';

  const chiddushimInstruction = chiddushimMode
    ? 'במקום תמלול מילולי יבש עם חזרות וגמגומי דיבור, ערוך את הדברים למאמר חידושי תורה מסודר במבנה של ## פתיחת הסוגיה, ## הקושיה, ## היסוד והתירוץ, ו-## נפקא מינה להלכה למעשה.'
    : '';

  const systemPrompt = `אתה מומחה עולמי לתמלול עברית, ארמית תלמודית, יידיש ומונחים תורניים (ש"ס, רמב"ם, שולחן ערוך, פוסקים, חסידות ומוסר).
תפקידך לתמלל במדויק את קטע השמע המצורף לעברית תקנית, ברורה ומכובדת.
הנחיות:
- סגנון הברה צפוי: ${store.pronunciation}.
- ${includeAramaic ? 'זהה וכתוב במדויק מונחים בארמית תלמודית וביטויים תורניים.' : ''}
- ${abbrInstruction}
- ${autoCitations ? 'זהה ציטוטים מהתנ"ך, הש"ס, הרמב"ם והשולחן ערוך תוך כדי תמלול והוסף את המקור המדויק בסוגריים מיד אחרי הציטוט (למשל: ברכות דף ב ע"א).' : ''}
- ${chiddushimInstruction}
- ${includePunct ? 'פסק את הטקסט היטב וחלק לפסקאות קריאות.' : ''}
- ${includeDiar && !chiddushimMode ? 'אם יש יותר מדובר אחד (למשל שיחה או חברותא), הפרד ביניהם ("דובר א:", "דובר ב:").' : ''}
- ${includeTimestamps && !chiddushimMode ? 'בתחילת כל פסקה מרכזית או מעבר דובר, ציין חותמת זמן משוערת בסוגריים מרובעים בפורמט [MM:SS] ביחס לתחילת קטע השמע (למשל [00:00], [00:35], [01:12]).' : ''}
- אל תשתמש במקפים ארוכים. החזר אך ורק את טקסט התמלול עצמו ללא הקדמות או הסברים.${profileCtx}`;

  showProgress(
    true,
    noiseReduction ? 'מנקה רעשי בית מדרש והדהוד ומכין לתמלול...' : 'מכין את ההקלטה לתמלול AI...',
    queue.length > 1 ? `העלאה מרוכזת: ${queue.length} קבצים` : 'בודק אורך ואיכות שמע...',
    10,
  );

  try {
    const allFileTranscripts = [];
    let lastModel = 'gemini';
    let totalDurationSec = 0;
    let totalChunksProcessed = 0;

    for (let fIdx = 0; fIdx < queue.length; fIdx++) {
      const fileItem = queue[fIdx];
      const fMime = fileItem.type || store.audioMimeType || 'audio/mpeg';
      const fName = fileItem.name || `הקלטה ${fIdx + 1}`;

      const { chunks, durationSec, chunked } = await prepareAudioChunks(fileItem, fMime, {
        noiseReduction,
      });
      if (durationSec) totalDurationSec += durationSec;
      totalChunksProcessed += chunks.length;

      const transcriptParts = [];
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const overallProgress = (fIdx + (i + 0.5) / chunks.length) / queue.length;
        const pct = Math.round(15 + overallProgress * 80);
        showProgress(
          true,
          queue.length > 1
            ? `מתמלל קובץ ${fIdx + 1}/${queue.length} (${fName})${chunked ? ` • מקטע ${i + 1}/${chunks.length}` : ''}...`
            : chunked
              ? `מתמלל מקטע ${i + 1} מתוך ${chunks.length}...`
              : 'מתמלל את ההקלטה ב-Gemini AI...',
          noiseReduction ? 'שמע מסונן מרעשי בית מדרש • מפענח ארמית וראשי תיבות...' : 'מפענח הברה, ארמית ופיסוק חכם...',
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
        const cleanChunk = text.replace(/\s*[\u2014\u2013]\s*/g, ', ');
        const shiftedChunk =
          includeTimestamps && !chiddushimMode && ch.offsetSec > 0
            ? shiftTimestamps(cleanChunk, ch.offsetSec)
            : cleanChunk;
        transcriptParts.push(shiftedChunk);
        lastModel = modelUsed;
      }

      const fileMerged = transcriptParts.join('\n\n').trim();
      allFileTranscripts.push(
        queue.length > 1 ? `## שיעור ${fIdx + 1}: ${fName.replace(/\.[^/.]+$/, '')}\n\n${fileMerged}` : fileMerged,
      );
    }

    const fullTranscript = allFileTranscripts.join('\n\n').trim();
    showProgress(true, 'התמלול הושלם!', `פוענח באמצעות ${lastModel}`, 100);

    const minsUsed = totalDurationSec
      ? Math.max(1, Math.ceil(totalDurationSec / 60))
      : Math.max(1, totalChunksProcessed);
    store.minutes = Math.max(0, store.minutes - minsUsed);

    const docTitle =
      queue.length > 1
        ? `תמלול מרוכז (${queue.length} שיעורים)`
        : store.audioFileName.replace(/\.[^/.]+$/, '') || 'תמלול שיעור / שיחה';
    setEditorContent(docTitle, fullTranscript);
    addToHistory(
      docTitle,
      fullTranscript,
      queue.length > 1
        ? `העלאה מרוכזת (${queue.length} קבצים)`
        : chiddushimMode
          ? 'תמלול חידושי תורה'
          : 'תמלול שמע',
    );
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

/**
 * Formats seconds as MM:SS or H:MM:SS.
 */
export function formatSecondsToTimestamp(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Parses "MM:SS" or "H:MM:SS" into total seconds.
 */
export function parseTimestampToSeconds(ts) {
  const parts = String(ts || '')
    .replace(/[\[\]]/g, '')
    .split(':')
    .map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

/**
 * Shifts all [MM:SS] timestamps in a chunk by offsetSec so multi-chunk recordings stay synchronized.
 */
function shiftTimestamps(text, offsetSec) {
  return String(text || '').replace(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g, (_, ts) => {
    const secs = parseTimestampToSeconds(ts) + offsetSec;
    return `[${formatSecondsToTimestamp(secs)}]`;
  });
}

/**
 * Seeks the audio preview player to a specific second and starts playback.
 */
export function seekAudioToTimestamp(seconds) {
  const player = document.getElementById('audio-preview-player');
  if (!player || !player.src) {
    showToast('אין קובץ שמע פעיל בנגן. העלה או הקלט שמע כדי לדלג בזמן.', 'info');
    return;
  }
  const target = Math.max(0, Number(seconds) || 0);
  try {
    player.currentTime = target;
    player.play().catch(() => {});
    document.getElementById('audio-preview-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    showToast(`מדלג לנקודת הזמן [${formatSecondsToTimestamp(target)}] בהקלטה`, 'info');
  } catch {
    showToast('לא ניתן לדלג בזמן בקובץ שמע זה', 'error');
  }
}

/**
 * Detects [MM:SS] timestamps in text and renders clickable quick-jump chips above the editor.
 */
export function renderTimestampJumpBar(text) {
  const bar = document.getElementById('timestamp-jump-bar');
  const list = document.getElementById('timestamp-jump-list');
  if (!bar || !list) return;

  const matches = Array.from(String(text || '').matchAll(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g));
  const unique = [];
  const seen = new Set();
  for (const m of matches) {
    const label = m[1];
    if (!seen.has(label)) {
      seen.add(label);
      unique.push({ label, seconds: parseTimestampToSeconds(label) });
    }
  }

  if (unique.length === 0) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  list.innerHTML = unique
    .slice(0, 24)
    .map(
      (item) =>
        `<button type="button" data-seek-sec="${item.seconds}" class="px-2 py-1 rounded-lg bg-white hover:bg-midnight hover:text-gold-light border border-gold-border text-[11px] font-mono font-bold text-midnight transition" title="קפוץ לשנייה זו בהקלטה">[${item.label}]</button>`,
    )
    .join('');
}

/**
 * Detects generic speaker labels ("דובר א:", "דובר ב:", etc.) and renders a 1-click rename bar.
 */
export function renderSpeakerRenameBar(text) {
  const bar = document.getElementById('speaker-rename-bar');
  const inputsWrap = document.getElementById('speaker-rename-inputs');
  if (!bar || !inputsWrap) return;

  const matches = String(text || '').match(/דובר\s+[א-ת0-9"'׳]{1,3}\s*:/g) || [];
  const speakers = Array.from(new Set(matches.map((s) => s.replace(/\s*:\s*$/, '').trim())));

  if (speakers.length === 0) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  const suggestions = ['הרב', 'שואל', 'מגיד שיעור', 'תלמיד'];
  inputsWrap.innerHTML = speakers
    .slice(0, 4)
    .map((sp, idx) => {
      const safe = sp.replace(/"/g, '&quot;');
      const ph = suggestions[idx] || 'שם חדש';
      return `<label class="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-xl border border-slate-200 text-xs">
        <span class="font-bold text-midnight shrink-0">${safe}:</span>
        <input type="text" data-speaker-from="${safe}" placeholder="${ph}" class="w-24 sm:w-28 text-xs focus:outline-none text-midnight font-semibold" />
      </label>`;
    })
    .join('');
}

/**
 * Replaces all generic speaker labels across the entire Torah editor in 1 click.
 */
export function applySpeakerRename() {
  const editor = document.getElementById('torah-editor');
  if (!editor) return;

  const inputs = document.querySelectorAll('[data-speaker-from]');
  let text = editor.innerText || '';
  let replacedCount = 0;

  inputs.forEach((inp) => {
    const fromLabel = inp.getAttribute('data-speaker-from');
    const toLabel = inp.value.trim().replace(/:+$/, '');
    if (!fromLabel || !toLabel) return;
    const escaped = fromLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`${escaped}\\s*:`, 'g');
    const matches = text.match(re);
    if (matches && matches.length > 0) {
      text = text.replace(re, `${toLabel}:`);
      replacedCount += matches.length;
    }
  });

  if (replacedCount === 0) {
    showToast('הזן שם חדש לפחות לדובר אחד (למשל: הרב, שואל) ואז לחץ החלף.', 'info');
    return;
  }

  editor.innerText = text;
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  showToast(`הוחלפו ${replacedCount} מופעים של שמות דוברים בכל המסמך!`, 'success');
}
