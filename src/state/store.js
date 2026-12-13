/**
 * Centralized application state & localStorage persistence.
 * No Google login required — generates an anonymous clientId for rate-limit/usage tracking
 * and remembers the user's preferred delivery email, WhatsApp phone, Torah style, and personal glossary.
 */

const STORAGE_KEY = 'kol_hasefer_v2_state';

function generateClientId() {
  return 'kh_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const defaultState = {
  clientId: generateClientId(),
  activeView: 'home',
  studioTab: 'audio',
  minutes: 60,
  pages: 15,
  pronunciation: 'אשכנזית / ישיבתית',
  qualityMode: 'balanced', // 'balanced' | 'high'
  torahStyle: 'litai', // 'litai' | 'chasidi' | 'sefardi' | 'modern'
  parashaLabel: 'פרשת השבוע',
  glossary: ['רשב"א', 'קצות החושן', 'נתיבות המשפט', 'אביי ורבא', 'ייאוש שלא מדעת'],
  deliveryEmail: '',
  deliveryPhone: '',
  editorFontSize: 19,
  highContrast: false,
  largeText: false,
  history: [],
  kosherPhone: null,

  // Transient runtime state (not persisted)
  mediaRecorder: null,
  audioChunks: [],
  audioBlob: null,
  audioMimeType: 'audio/webm',
  audioFileName: '',
  isRecording: false,
  recordingSeconds: 0,
  recordingTimer: null,

  ocrMode: 'image',
  ocrBase64: null,
  ocrMimeType: 'image/jpeg',
  ocrFileName: '',
  ocrExtractedText: '',
  activePlan: null,
};

export const store = { ...defaultState };

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      persistState();
      return;
    }
    const parsed = JSON.parse(raw);
    const persistKeys = [
      'clientId',
      'minutes',
      'pages',
      'pronunciation',
      'qualityMode',
      'torahStyle',
      'parashaLabel',
      'glossary',
      'deliveryEmail',
      'deliveryPhone',
      'editorFontSize',
      'highContrast',
      'largeText',
      'history',
      'kosherPhone',
    ];
    for (const k of persistKeys) {
      if (parsed[k] !== undefined) {
        store[k] = parsed[k];
      }
    }
    if (!store.clientId) store.clientId = generateClientId();
  } catch {
    // Ignore storage errors (private browsing)
  }
}

export function persistState() {
  try {
    const toSave = {
      clientId: store.clientId,
      minutes: store.minutes,
      pages: store.pages,
      pronunciation: store.pronunciation,
      qualityMode: store.qualityMode,
      torahStyle: store.torahStyle,
      parashaLabel: store.parashaLabel,
      glossary: store.glossary.slice(0, 60),
      deliveryEmail: store.deliveryEmail,
      deliveryPhone: store.deliveryPhone,
      editorFontSize: store.editorFontSize,
      highContrast: store.highContrast,
      largeText: store.largeText,
      history: store.history.slice(0, 40),
      kosherPhone: store.kosherPhone,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    // Ignore quota errors
  }
}

export function updateBalanceUI() {
  const pagesDisplay = store.pages >= 9000 ? 'ללא הגבלה' : store.pages.toLocaleString('he-IL');
  const minsDisplay = store.minutes.toLocaleString('he-IL');

  const elMin = document.getElementById('balance-minutes');
  const elPages = document.getElementById('balance-pages');
  const elMobMin = document.getElementById('mobile-balance-minutes');
  const elMobPages = document.getElementById('mobile-balance-pages');

  if (elMin) elMin.textContent = minsDisplay;
  if (elPages) elPages.textContent = pagesDisplay;
  if (elMobMin) elMobMin.textContent = minsDisplay;
  if (elMobPages) elMobPages.textContent = pagesDisplay;
}
