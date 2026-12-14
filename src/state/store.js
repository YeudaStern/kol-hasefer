/**
 * Centralized application state & localStorage persistence.
 * No Google login required - generates an anonymous clientId for rate-limit/usage tracking
 * and remembers delivery contacts, Torah style, personal glossary, and weekly Alon Shabbat branding.
 */

const STORAGE_KEY = 'kol_hasefer_v2_state';

function generateClientId() {
  return 'kh_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const defaultAlonConfig = {
  ownerContact: '', // Email or phone identifying this user's permanent weekly Alon
  newsletterName: 'אור השבת',
  subtitle: 'עלון שבועי לפרשת השבוע, הלכה וסיפורי צדיקים',
  communityName: 'קהילת ובית המדרש המרכזי',
  issueNumber: 1,
  templateId: 'classic-gold',
  pageSize: 'A4', // 'A4' | 'A5' | 'B5' | 'A3'
  pageCount: 4, // 1..6
  pageFrameStyle: 'double-gold',
  pageBgColor: '#FFFFFF',
  footerRight: '',
  footerLeft: '',
  customColors: {
    primary: '',
    accent: '',
    accentSoft: '',
  },
  dedicationType: 'לעילוי נשמת',
  dedicationText: '',
  weeklyDirection: '',
  selectedSections: ['main_parasha', 'halacha', 'story', 'vort_table', 'kids_quiz', 'shut'],
  customSections: [], // User-typed custom AI sections: { id, tag, label, promptGuide }
  includePrayerTimes: true,
  prayerTimes:
    'מנחה ערב שבת: 10 דק׳ אחרי הדלקת נרות\nשחרית שבת קודש: 08:15\nשיעור הדף היומי: 16:00\nמנחה וסעודה שלישית: 16:45',
  logoDataUrl: '',
  generatedSections: [], // Legacy compat
  blocks: [], // Unified movable A4 blocks (masthead, dedication, heading, article, image, shabbat_times, prayer_times)
};

const defaultState = {
  clientId: generateClientId(),
  activeView: 'home',
  studioTab: 'audio',
  minutes: 60,
  pages: 15,
  alonCredits: 0, // Paid add-on: requires payment or credit card connected to export PDF
  paymentMethodConnected: false,
  pronunciation: 'אשכנזית / ישיבתית',
  qualityMode: 'balanced',
  torahStyle: 'litai',
  parashaLabel: 'פרשת השבוע',
  currentRealParasha: '',
  shabbatCities: [],
  glossary: ['רשב"א', 'קצות החושן', 'נתיבות המשפט', 'אביי ורבא', 'ייאוש שלא מדעת'],
  deliveryEmail: '',
  deliveryPhone: '',
  editorFontSize: 19,
  highContrast: false,
  largeText: false,
  history: [],
  kosherPhone: null,
  kosherAuthPhone: '',
  authUser: null,
  lang: 'he',
  dailyDedication: null, // { type, text }
  aiLearningRules: [], // User post-gen corrections injected into AI prompts
  totalPaidIls: 0,
  totalGenerations: 0,
  estimatedSavedIls: 0,
  claimedHolidayGift: '',
  purchaseHistory: [], // { id, name, minutes, pages, alonIssues, price, purchasedAt }
  alonConfig: { ...defaultAlonConfig },

  // Transient runtime state (not persisted)
  mediaRecorder: null,
  audioChunks: [],
  audioBlob: null,
  audioQueue: [],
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
  ocrQueue: [],
  ocrProofImages: [],
  ocrProofIndex: 0,
  ocrProofZoom: 1,
  activePlan: null,
};

export const store = {
  ...defaultState,
  alonConfig: { ...defaultAlonConfig },
};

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
      'alonCredits',
      'paymentMethodConnected',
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
      'kosherAuthPhone',
      'authUser',
      'lang',
      'dailyDedication',
      'aiLearningRules',
      'totalPaidIls',
      'totalGenerations',
      'estimatedSavedIls',
      'claimedHolidayGift',
      'purchaseHistory',
    ];
    for (const k of persistKeys) {
      if (parsed[k] !== undefined) {
        store[k] = parsed[k];
      }
    }
    if (parsed.alonConfig && typeof parsed.alonConfig === 'object') {
      // Only keep saved Alon settings if tied to an owner email/phone; otherwise start fresh with system defaults!
      if (parsed.alonConfig.ownerContact && parsed.alonConfig.ownerContact.trim()) {
        store.alonConfig = {
          ...defaultAlonConfig,
          ...parsed.alonConfig,
          customColors: {
            ...defaultAlonConfig.customColors,
            ...(parsed.alonConfig.customColors || {}),
          },
          selectedSections: Array.isArray(parsed.alonConfig.selectedSections)
            ? parsed.alonConfig.selectedSections
            : [...defaultAlonConfig.selectedSections],
          customSections: Array.isArray(parsed.alonConfig.customSections)
            ? parsed.alonConfig.customSections
            : [],
          generatedSections: Array.isArray(parsed.alonConfig.generatedSections)
            ? parsed.alonConfig.generatedSections
            : [],
          blocks: Array.isArray(parsed.alonConfig.blocks)
            ? parsed.alonConfig.blocks
            : [],
        };
      } else {
        store.alonConfig = { ...defaultAlonConfig };
      }
    }
    if (!store.clientId) store.clientId = generateClientId();
  } catch {
    // Ignore storage errors
  }
}

export function persistState() {
  try {
    const toSave = {
      clientId: store.clientId,
      minutes: store.minutes,
      pages: store.pages,
      alonCredits: store.alonCredits,
      paymentMethodConnected: store.paymentMethodConnected,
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
      kosherAuthPhone: store.kosherAuthPhone || '',
      authUser: store.authUser || null,
      lang: store.lang || 'he',
      dailyDedication: store.dailyDedication || null,
      aiLearningRules: (store.aiLearningRules || []).slice(0, 15),
      totalPaidIls: Number(store.totalPaidIls) || 0,
      totalGenerations: Number(store.totalGenerations) || 0,
      estimatedSavedIls: Number(store.estimatedSavedIls) || 0,
      claimedHolidayGift: store.claimedHolidayGift || '',
      purchaseHistory: Array.isArray(store.purchaseHistory) ? store.purchaseHistory.slice(0, 60) : [],
      alonConfig: store.alonConfig?.ownerContact?.trim()
        ? {
            ...store.alonConfig,
            logoDataUrl: String(store.alonConfig?.logoDataUrl || '').slice(0, 180_000),
          }
        : null,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    // Ignore quota errors
  }
}

export function getLastSavedAlonOwner() {
  try {
    return localStorage.getItem('kol_hasefer_last_alon_owner') || '';
  } catch {
    return '';
  }
}

export function resetAlonToSystemDefaults() {
  store.alonConfig = {
    ...defaultAlonConfig,
    customColors: { ...defaultAlonConfig.customColors },
    selectedSections: [...defaultAlonConfig.selectedSections],
    customSections: [],
    generatedSections: [],
    blocks: [],
  };
  persistState();
}

export function normalizeOwnerContact(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('@')) return s;
  return s.replace(/\D/g, '');
}

export function saveAlonProfileForContact(rawContact) {
  const key = normalizeOwnerContact(rawContact || store.alonConfig.ownerContact);
  if (!key) return false;
  store.alonConfig.ownerContact = String(rawContact || store.alonConfig.ownerContact).trim();
  persistState();
  try {
    localStorage.setItem(`kol_hasefer_alon_owner_${key}`, JSON.stringify(store.alonConfig));
    localStorage.setItem('kol_hasefer_last_alon_owner', store.alonConfig.ownerContact);
    return true;
  } catch {
    return false;
  }
}

export function loadAlonProfileForContact(rawContact) {
  const key = normalizeOwnerContact(rawContact);
  if (!key) return { found: false };
  try {
    const raw = localStorage.getItem(`kol_hasefer_alon_owner_${key}`);
    if (!raw) {
      store.alonConfig.ownerContact = String(rawContact).trim();
      saveAlonProfileForContact(rawContact);
      return { found: false, created: true };
    }
    const parsed = JSON.parse(raw);
    store.alonConfig = {
      ...defaultAlonConfig,
      ...parsed,
      ownerContact: String(rawContact).trim(),
      customColors: { ...defaultAlonConfig.customColors, ...(parsed.customColors || {}) },
    };
    persistState();
    return { found: true };
  } catch {
    return { found: false };
  }
}

export function updateBalanceUI() {
  const pagesDisplay = store.pages >= 9000 ? 'ללא הגבלה' : store.pages.toLocaleString('he-IL');
  const minsDisplay = store.minutes.toLocaleString('he-IL');
  const alonDisplay = store.alonCredits.toLocaleString('he-IL');

  const elMin = document.getElementById('balance-minutes');
  const elPages = document.getElementById('balance-pages');
  const elMobMin = document.getElementById('mobile-balance-minutes');
  const elMobPages = document.getElementById('mobile-balance-pages');
  const elAlon = document.getElementById('alon-credits-badge');

  if (elMin) elMin.textContent = minsDisplay;
  if (elPages) elPages.textContent = pagesDisplay;
  if (elMobMin) elMobMin.textContent = minsDisplay;
  if (elMobPages) elMobPages.textContent = pagesDisplay;
  if (elAlon) elAlon.textContent = alonDisplay;
}
