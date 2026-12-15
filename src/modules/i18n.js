/**
 * Comprehensive Hebrew (RTL) / English (LTR) Internationalization Toggle.
 * Translates both explicit [data-i18n] keys AND visible UI text nodes/buttons/headings/placeholders
 * cleanly, while caching original Hebrew text so switching back is 100% lossless.
 */

import { persistState, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';

const TRANSLATIONS = {
  en: {
    'nav-home': 'Home',
    'nav-studio': 'AI Studio',
    'nav-alon': 'Shabbat Bulletin',
    'nav-kosher': 'Phone & Email',
    'nav-library': 'Torah Library',
    'nav-contact': 'Contact Us',
    'nav-pricing': 'Pricing',
    'btn-open-auth-gate': 'Sign In',
    'btn-lang-toggle': 'עברית',
    'btn-kiosk-label': 'Public Kiosk',
    'hero-badge': 'Torah Transcription, Handwriting OCR & Typeset PDF in Seconds',
    'hero-title-1': 'From Recording or Handwriting - ',
    'hero-title-2': 'To a Typeset Torah Book & Shabbat Bulletin',
    'hero-cta-studio': 'Enter AI Studio',
    'hero-cta-sample': 'Try a Sample Shiur Now',
    'studio-heading': 'Torah AI Studio',
    'btn-run-audio-ai': 'Transcribe Recording Now',
    'btn-run-ocr-ai': 'Decode Handwriting to Live Text',
    'btn-export-pdf': 'Generate Torah PDF',
    'btn-export-word': 'Word',
    'btn-usb-download-wipe': 'Download to USB & Wipe Immediately',
    'btn-save-delayed-pickup': 'Delayed Pickup Code',
    'btn-share-to-library': 'Save to Torah Library',
    'lib-heading': 'Community & Personal Torah Library',
    'btn-open-lib-upload': 'Upload Free Shiur / Bulletin',
    'contact-heading': 'Contact Us',
    'pricing-heading': 'Fair Pricing for Torah Scholars & Institutions',
  },
  he: {
    'nav-home': 'דף הבית',
    'nav-studio': 'סטודיו AI',
    'nav-alon': 'עלון שבת',
    'nav-kosher': 'קו ומייל כשר',
    'nav-library': 'אוצר הקהילה',
    'nav-contact': 'צור קשר',
    'nav-pricing': 'מחירון',
    'btn-open-auth-gate': 'התחברות',
    'btn-lang-toggle': 'English',
    'btn-kiosk-label': 'עמדה ציבורית',
    'hero-badge': 'תמלול תורני, כתב יד, אוצר תורה קהילתי ועימוד PDF תוך שניות',
    'hero-title-1': 'מהקלטה או כתב יד -',
    'hero-title-2': 'לספר תורני ועלון שבת מעוצב',
    'hero-cta-studio': 'כניסה מיידית לסטודיו',
    'hero-cta-sample': 'נסה על שיעור לדוגמה עכשיו',
    'studio-heading': 'סטודיו AI תורני',
    'btn-run-audio-ai': 'תמלל את ההקלטה עכשיו',
    'btn-run-ocr-ai': 'פענח והמר לטקסט חי',
    'btn-export-pdf': 'הפק PDF תורני מעוצב',
    'btn-export-word': 'Word',
    'btn-usb-download-wipe': 'הורד לדיסק-און-קי ומחק מיד',
    'btn-save-delayed-pickup': 'קוד למשיכה מאוחרת',
    'btn-share-to-library': 'שמור באוצר (אישי / קהילה)',
    'lib-heading': 'אוצר הקהילה והאוצר האישי',
    'btn-open-lib-upload': 'העלה שיעור / עלון (אישי או ציבורי)',
    'contact-heading': 'צור קשר עם המערכת',
    'pricing-heading': 'מחירון הוגן ללומדי תורה ומוסדות',
  },
};

// Phrase dictionary for seamless full-page English translation of static Hebrew UI copy
const HE_TO_EN_PHRASES = {
  'שיחה קולית': 'Voice Auth',
  'אזור אישי': 'Personal Area',
  'התנתק': 'Sign Out',
  '🕯️ הקדש גם אתה': '🕯️ Dedicate Now',
  'מקליטים או מעלים': 'Record or Upload',
  'עריכה תורנית בלחיצה': '1-Click Torah Editing',
  'PDF אמיתי, ווצאפ או מייל': 'Real PDF, WhatsApp or Email',
  'תמלול שיעורים, שיחות וחברותות': 'Transcribe Shiurim & Chavrutot',
  'פענוח כתבי יד, PDF ו-Word': 'Handwriting OCR, PDF & Word',
  'כלים תורניים שלא תמצאו בשום מקום': 'Exclusive Torah Publishing Tools',
  'קו טלפון כשר + מערכת "מייל בלבד"': 'Kosher Phone Line + Email-Only System',
  'מגליון בודד ועד ספר תורני שלם': 'From a Single Sheet to a Full Torah Book',
  '✨ דרגות ומסלולי קול הספר AI': '✨ Kol HaSefer AI Ranks & Plans',
  'גליון': 'Gilyon',
  'רמת בסיס': 'Base Tier',
  'קונטרס': 'Kuntres',
  'רמת ביניים': 'Intermediate Tier',
  'ספר': 'Sefer',
  'רמת מוסדות ומחברים': 'Institutions & Authors Tier',
  'הדרגה הפופולרית': 'Most Popular',
  'הכי פופולרי': 'Most Popular',
  'מסלול גליון - החל מ-₪29': 'Gilyon Plan - From ₪29',
  'מסלול קונטרס - ₪79': 'Kuntres Plan - ₪79',
  'מסלול ספר - ₪189': 'Sefer Plan - ₪189',
  'בחר מסלול גליון': 'Choose Gilyon Plan',
  'בחר מסלול קונטרס': 'Choose Kuntres Plan',
  'בחר מסלול ספר': 'Choose Sefer Plan',
  'מחשבון חיסכון חודשי': 'Monthly Savings Calculator',
  'כמה חוסכים מול קלדנית?': 'How Much Do You Save vs. a Typist?',
  'שעות שיעור / תמלול בחודש:': 'Shiur / transcription hours per month:',
  'קלדנית אנושית (~180 ש"ח לשעה)': 'Human Typist (~₪180/hr)',
  'החיסכון החודשי שלך': 'Your Monthly Savings',
  'נסה חינם': 'Try Free',
  'סטודיו AI תורני': 'Torah AI Studio',
  'רמת מנוע AI:': 'AI Engine Tier:',
  'תמלול שמע': 'Audio Transcription',
  'פענוח כתב יד': 'Handwriting OCR',
  'סגנון ומילון': 'Style & Glossary',
  'ניהול חשבון, רכישות, הקדשות והודעות': 'Account, Billing, Dedications & Inbox',
  'האזור האישי שלך': 'Your Personal Area',
  'חזרה לסטודיו': 'Back to Studio',
  'טעינת דקות': 'Top Up Minutes',
  'שדרוג חבילה / טעינה מהירה': 'Upgrade Plan / Quick Top-Up',
  'פרופיל והקדשה': 'Profile & Dedication',
  '📚 היסטוריית היצירות שלי': '📚 My Creations History',
  'חבילות, תשלומים והיסטוריית רכישות': 'Plans, Billing & Purchases',
  'תיבת הודעות מהמערכת': 'System Inbox & Notifications',
  '🕯️ תרומת דקות לעילוי נשמת': '🕯️ Donate Minutes',
  '📞 חידושים מהטלפון': '📞 Phone Creations',
  'עריכת פרטים אישיים': 'Edit Personal Details',
  'שמור פרטים אישיים': 'Save Profile Details',
  'שם מלא': 'Full Name',
  'אימייל': 'Email',
  'טלפון': 'Phone',
  'יתרת דקות': 'Minutes Balance',
  'יתרת דפים': 'Pages Balance',
  'מספר רכישות': 'Purchases',
  'כמה שילמתי': 'Total Paid',
  'כמה גינרטתי': 'Generations',
  'כמה חסכתי': 'Est. Saved',
  'קניית דקות תמלול חד-פעמית לפי צורך': 'One-Time Pay-As-You-Go Minutes',
  'ללא התחייבות וללא מנוי חודשי': 'No Commitment • No Monthly Subscription',
  'קנה וטען מיד לחשבון': 'Buy & Load Instantly',
  'תרום דקות / דפים לעילוי נשמת עכשיו': 'Donate Minutes / Pages Now',
  'מחולל עלון שבת PRO (3-4 עמודים מעומדים)': 'Shabbat Bulletin PRO Builder (3-4 Pages)',
  'תוסף נפרד ומיוחד לקהילות ורבנים': 'Dedicated Add-On for Communities & Rabbis',
  'גיליון בודד': 'Single Issue',
  'רכוש גיליון': 'Buy Single Issue',
  'מנוי חודשי (מומלץ)': 'Monthly Plan (Recommended)',
  'הפעל מנוי עלון': 'Activate Bulletin Plan',
  'רכוש חבילה / דקות': 'Buy Plan / Minutes',
  'עדכן אמצעי תשלום': 'Update Payment Method',
  'היסטוריית רכישות מלאה (מה נקנה, מחיר, תאריך ושעה)': 'Full Purchase History',
  'תיבת הודעות ומענה מהנהלת המערכת': 'Messages & Comment Notifications',
  'מחיקת חשבון לצמיתות': 'Delete Account Permanently',
  'דף הבית': 'Home',
  'סטודיו AI': 'AI Studio',
  'מחולל עלון שבת': 'Shabbat Bulletin Builder',
  'קו ומייל כשר': 'Kosher Phone & Email',
  'אוצר הקהילה (ספרייה חינמית)': 'Community Torah Library (Free)',
  'צור קשר': 'Contact Us',
  'מחירון': 'Pricing',
};

function translateStaticTextNodes(target) {
  const selectors = 'h1, h2, h3, button, label, th, span, div, p';
  document.querySelectorAll(selectors).forEach((el) => {
    if (el.hasAttribute('data-i18n')) return;
    if (el.children.length > 0) return; // leaf text nodes only so we never break nested icons/HTML
    const raw = (el.textContent || '').trim();
    if (!raw) return;

    if (target === 'en') {
      if (HE_TO_EN_PHRASES[raw]) {
        if (!el.dataset.origHe) el.dataset.origHe = raw;
        el.textContent = HE_TO_EN_PHRASES[raw];
      }
    } else if (el.dataset.origHe) {
      el.textContent = el.dataset.origHe;
    }
  });
}

export function applyLanguage(lang) {
  const target = lang === 'en' ? 'en' : 'he';
  store.lang = target;
  document.documentElement.lang = target;
  document.documentElement.dir = target === 'en' ? 'ltr' : 'rtl';

  const dict = TRANSLATIONS[target];
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && dict[key]) {
      el.textContent = dict[key];
    }
  });

  translateStaticTextNodes(target);

  const toggleBtn = document.getElementById('btn-lang-toggle');
  if (toggleBtn) toggleBtn.textContent = target === 'en' ? 'עברית' : 'English';
}

export function toggleSiteLanguage() {
  const next = store.lang === 'en' ? 'he' : 'en';
  applyLanguage(next);
  persistState();
  showToast(next === 'en' ? 'Switched site language to English' : 'שפת האתר הוחלפה לעברית', 'info');
}
