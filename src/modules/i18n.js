/**
 * Full Hebrew (RTL) / English (LTR) Internationalization Toggle.
 * Persists user language choice in store.lang and translates key UI labels across the app.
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
    'hero-title-1': 'From Recording or Handwriting —',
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
    'btn-lang-toggle': 'EN',
    'btn-kiosk-label': 'עמדה ציבורית',
    'hero-badge': 'תמלול תורני, פענוח כתבי יד ועימוד PDF תוך שניות',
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

  const toggleBtn = document.getElementById('btn-lang-toggle');
  if (toggleBtn) toggleBtn.textContent = target === 'en' ? 'עברית' : 'English';
}

export function toggleSiteLanguage() {
  const next = store.lang === 'en' ? 'he' : 'en';
  applyLanguage(next);
  persistState();
  showToast(next === 'en' ? 'Switched site language to English' : 'שפת האתר הוחלפה לעברית', 'info');
}
