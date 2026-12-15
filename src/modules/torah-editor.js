/**
 * Smart Torah Editor & AI Transformations
 * Includes: Sefer, Alon Shabbat (connected to real current Parasha + custom direction),
 * 3-Min Shabbat Vort (connected to real current Parasha + custom direction),
 * Kashiyot/Shu"t + Review Questions, Citations + Sefaria Links, Verse Nikud,
 * Expand Abbreviations, and Summary.
 */

import { callGeminiAPI } from '../services/api.js';
import { persistState, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { ensureCanGenerate } from './auth-billing.js';
import { renderLoadingDedicationSlot, showPostGenerationAssistBar } from './community-features.js';
import { addToHistory } from './history-drawer.js';
import { detectMasechetOrTopic, openPreGenerationModal } from './pre-gen-modal.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

const AI_MODES = {
  chiddushim: {
    taskType: 'sefer',
    allowEmpty: true,
    label: 'יוצר מאמר חידושי תורה (קושיה ← תירוץ ← נפקא מינה)...',
    instruction:
      'הפוך את התמלול או צור מאמר חידושי תורה מסודר, מלוטש ומוכן להדפסה בקונטרס או ספר תורני. נקה לחלוטין חזרות וגמגומי דיבור. בנה במבנה למדני קלאסי עם הכותרות:\n## פתיחת הסוגיה והמקור\n## הקושיה המרכזית\n## יסוד החידוש והתירוץ\n## נפקא מינה להלכה ולמעשה\nשלב מראי מקומות מדויקים בסוגריים, ללא מקפים ארוכים. החזר אך ורק את המאמר הערוך.',
  },
  chabura: {
    taskType: 'sefer',
    allowEmpty: true,
    label: 'כותב חבורה ישיבתית מעמיקה בנושא שנבחר...',
    instruction:
      'כתוב "חבורה" ישיבתית מובנית ובהירה בנושא המבוקש, הכוללת:\n## הצגת הסוגיה והשאלה היסודית\n## שיטות הראשונים ומחלוקתם\n## חקירת האחרונים ובירור היסוד\n## יישוב הקושיות ונפקא מינות\nשלב מראי מקומות מדויקים, ללא מקפים ארוכים. החזר רק את החבורה.',
  },
  sugya_summary: {
    taskType: 'kashiyot',
    allowEmpty: true,
    label: 'מסכם סוגיה באופן בהיר ומסודר...',
    instruction:
      'בנה סיכום סוגיה מקיף וברור הכולל:\n## מהלך הגמרא (שקלא וטריא)\n## עיקרי רש"י ותוספות\n## הכרעת הרמב"ם והשולחן ערוך\n## נקודות מפתח לחזרה\nללא מקפים ארוכים. החזר רק את סיכום הסוגיה.',
  },
  psak_halacha: {
    taskType: 'citations',
    allowEmpty: true,
    label: 'כותב בירור ופסיקת הלכה למעשה...',
    instruction:
      'ערוך בירור הלכתי מסודר עד להלכה למעשה בנושא המבוקש:\n## מקור הדין בש"ס ובראשונים\n## דעת השולחן ערוך והרמ"א\n## דעות האחרונים ופוסקי זמננו\n## מסקנה ברורה להלכה למעשה (ספרדים ואשכנזים)\nללא מקפים ארוכים. החזר רק את הבירור ההלכתי.',
  },
  drasha: {
    taskType: 'vort',
    allowEmpty: true,
    label: 'כותב דרשה / שיחת מוסר וחיזוק...',
    instruction:
      'כתוב דרשה מרתקת, מחזקת ומעוררת לב בנושא המבוקש (לשבת, אירוע, או שיעור בבית המדרש) עם פסוק פתיחה, שאלה מסקרנת, משל או סיפור צדיקים, ביאור עמוק ומסר מעשי לחיים. ללא מקפים ארוכים.',
  },
  custom_topic: {
    taskType: 'sefer',
    allowEmpty: true,
    label: 'יוצר מאמר תורני מותאם אישית לנושא שבחרת...',
    instruction:
      'כתוב מאמר תורני מסודר, מעמיק וברור בנושא החופשי שהגדיר המשתמש, עם כותרות משנה (##), מראי מקומות מדויקים בסוגריים ומסקנה בהירה. ללא מקפים ארוכים.',
  },
  sefer: {
    taskType: 'sefer',
    label: 'מעבד לספר תורני מלוטש בלשון הקודש...',
    instruction:
      'ערוך ושכתב את הטקסט הבא בסגנון ספר תורני מלוטש, מכובד ובהיר המתאים להדפסה ב-2 טורים. חלק לכותרות משנה קצרות ומדויקות (התחל כל כותרת ב-##), שמור על כל התוכן והמקורות. החזר רק את הטקסט הערוך בעברית.',
  },
  alon: {
    taskType: 'alon',
    allowEmpty: true,
    label: 'כותב ומעבד עלון שבת לפרשת השבוע...',
    instruction:
      'כתוב ועבד מאמר קולח, מרתק ומעורר לב המתאים לעלון שבת. הוסף כותרת מושכת (##), כותרות ביניים קצרות, קשר ברור לפרשת השבוע, ופסקת סיום עם מסר מעשי לשולחן שבת. החזר רק את המאמר הערוך.',
  },
  vort: {
    taskType: 'vort',
    allowEmpty: true,
    label: 'מזקק וורט קצר (3 דקות) לפרשת השבוע...',
    instruction:
      'כתוב "וורט" קצר, חד ומרתק של 3 דקות המתאים לאמירה בעל-פה בשולחן שבת, מחובר ישירות לפרשת השבוע הנוכחית. מבנה: כותרת פתיחה מושכת (##), פסוק או שאלה חזקה מהפרשה, תשובה בהירה ומחודדת, ונקודה קצרה לחיים. החזר רק את דבר התורה.',
  },
  kashiyot: {
    taskType: 'kashiyot',
    label: 'מחלץ קושיות ותירוצים, שו"ת ושאלות חזרה...',
    instruction:
      'נתח את הטקסט התורני הבא וסדר אותו בפורמט לימודי מובנה עם הכותרות הבאות:\n## עיקרי הסוגיה / הנושא\n## קושיות ותירוצים (או שאלות ותשובות)\n## מסקנה להלכה למעשה / יסוד מרכזי\n## 5 שאלות חזרה לחברותא\nהחזר רק את הטקסט המסודר בעברית.',
  },
  citations: {
    taskType: 'citations',
    label: 'מאתר מראי מקומות (ש"ס, רמב"ם, שו"ע) ובונה מפתח מקורות...',
    instruction:
      'קרא את הטקסט התורני הבא, אתר כל פסוק, גמרא, רש"י, תוספות, רמב"ם, טור או שולחן ערוך המוזכרים או נרמזים בו. הטמע את מראי המקומות המדויקים בתוך הטקסט בסוגריים, ובסוף הוסף סעיף מסודר תחת הכותרת "## מפתח מראי מקומות" שבו כל מקור בשורה נפרדת המתחילה ב-•. החזר רק את הטקסט המעודכן.',
  },
  nikud: {
    taskType: 'nikud',
    label: 'מוסיף ניקוד מדויק לפסוקים ולציטוטים מרכזיים...',
    instruction:
      'עבור על הטקסט התורני הבא והוסף ניקוד מלא ומדויק לפסוקים מהתנ"ך, למאמרי חז"ל ולציטוטים מרכזיים (מבלי לנקד סתם טקסט שוטף רגיל, כדי לשמור על קריאות נוחה). החזר רק את הטקסט המעודכן.',
  },
  'expand-abbr': {
    taskType: 'expand-abbr',
    label: 'פותח את כל ראשי התיבות התורניים...',
    instruction:
      'פתח את כל ראשי התיבות התורניים והעבריים בטקסט הבא (כגון שו"ע, חו"מ, או"ח, ב"מ, עכ"ל, זצ"ל, ודו"ק, קיי"ל, רש"י, רשב"א וכו\') למילים מלאות וברורות, תוך שמירה מלאה על התוכן. החזר רק את הטקסט המתוקן.',
  },
  summary: {
    taskType: 'summary',
    label: 'מסכם לנקודות חזרה מהירות...',
    instruction:
      'סכם את הטקסט הבא לנקודות מרכזיות, קצרות ומסודרות (התחל כל נקודה ב-•) כך שניתן יהיה לחזור על כל עיקרי השיעור בדקה אחת. החזר רק את הסיכום בעברית.',
  },
  opinions_table: {
    taskType: 'kashiyot',
    label: 'בונה טבלת השוואת שיטות (רש"י, תוספות, רמב"ם ולהלכה)...',
    instruction:
      'נתח את הסוגיה או השיעור הבא ובנה השוואת שיטות מסודרת ובהירה בין המפרשים והפוסקים המרכזיים (כגון רש"י | תוספות | רמב"ם | שולחן ערוך ולהלכה למעשה). הצג כל שיטה תחת כותרת משנה (##) עם: 1. יסוד השיטה 2. ראיה או טעם 3. נפקא מינה למעשה, ובסוף הוסף סעיף "## טבלת סיכום מהירה" שבו כל שורה מופרדת ב-| (שם השיטה | עיקרון | להלכה). ללא מקפים ארוכים. החזר רק את הטקסט הערוך בעברית.',
  },
  source_sheet: {
    taskType: 'citations',
    allowEmpty: true,
    label: 'מפיק דף מקורות מסודר לשיעור...',
    instruction:
      'צור דף מקורות מסודר, מדויק ומוכן להדפסה לשיעור תורה או חברותא, מסודר מהשורש ועד להלכה למעשה עם הכותרות הבאות:\n## פסוקים מהתנ"ך\n## משנה וגמרא\n## ראשונים ורמב"ם\n## שולחן ערוך ופוסקים אחרונים\n## 3 נקודות לדיון בחברותא\nלכל מקור הבא ציטוט תמציתי ומדויק וציין את מראה המקום המדויק. ללא מקפים ארוכים. החזר רק את דף המקורות בעברית.',
  },
  exam: {
    taskType: 'kashiyot',
    label: 'מחולל מבחן חזרה לכולל / דרשו + דף תשובות...',
    instruction:
      'הפוך את השיעור או הטקסט התורני הבא למבחן חזרה מקצועי בסגנון כולל / דרשו.\nמבנה המבחן:\n## מבחן חזרה (10 שאלות)\nכתוב 10 שאלות ממוספרות (1 עד 10) המשלבות שאלות הבנה פתוחות, קושיות ושאלות אמריקאיות קצרות (א/ב/ג/ד) על עיקרי הסוגיה וההלכה.\n## דף תשובות ומפתח מקורות\nכתוב תשובות קצרות, ברורות וממוספרות (1 עד 10) התואמות לכל שאלה.\nללא מקפים ארוכים. החזר רק את המבחן ודף התשובות בעברית.',
  },
};

export function setEditorContent(title, text) {
  const titleEl = document.getElementById('editor-doc-title');
  const editorEl = document.getElementById('torah-editor');
  if (titleEl && title) titleEl.value = title;
  if (editorEl) editorEl.innerText = text || '';
  updateEditorStats();
  extractAndRenderSefariaLinks(text || '');
  updateUnclearCounter(text || '');
  document.dispatchEvent(new CustomEvent('editor:content-updated', { detail: { text: text || '' } }));
}

export function updateEditorStats() {
  const editorEl = document.getElementById('torah-editor');
  const statsEl = document.getElementById('editor-stats');
  if (!editorEl || !statsEl) return;

  const text = editorEl.innerText.trim();
  const words = text ? text.split(/\s+/).length : 0;
  const chars = text.length;
  const readMins = Math.max(1, Math.ceil(words / 180));
  statsEl.textContent = words
    ? `${words.toLocaleString('he-IL')} מילים • ${chars.toLocaleString('he-IL')} תווים • ~${readMins} דק׳ קריאה`
    : '0 מילים • 0 תווים';
  updateUnclearCounter(text);
}

let lastUnclearIndex = -1;

/**
 * Counts [לא ברור] tokens from OCR so users can jump straight to unclear handwriting spots.
 */
export function updateUnclearCounter(text) {
  const bar = document.getElementById('ocr-unclear-bar');
  const countEl = document.getElementById('ocr-unclear-count');
  if (!bar || !countEl) return;

  const matches = String(text || '').match(/\[לא ברור\]/g) || [];
  if (matches.length === 0) {
    bar.classList.add('hidden');
    lastUnclearIndex = -1;
    return;
  }
  bar.classList.remove('hidden');
  countEl.textContent = String(matches.length);
}

/**
 * Selects and scrolls to the next [לא ברור] token inside #torah-editor for rapid fixing.
 */
export function jumpToNextUnclearToken() {
  const editor = document.getElementById('torah-editor');
  if (!editor) return;
  const target = '[לא ברור]';
  const fullText = editor.innerText || '';
  if (!fullText.includes(target)) {
    updateUnclearCounter(fullText);
    showToast('כל המילים הלא ברורות כבר תוקנו!', 'success');
    return;
  }

  let nextIdx = fullText.indexOf(target, lastUnclearIndex + 1);
  if (nextIdx === -1) nextIdx = fullText.indexOf(target, 0);
  lastUnclearIndex = nextIdx;

  // Walk text nodes to highlight exact range
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
  let pos = 0;
  let node;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (pos + len >= nextIdx + target.length) {
      const startInNode = Math.max(0, nextIdx - pos);
      const endInNode = Math.min(len, startInNode + target.length);
      const range = document.createRange();
      range.setStart(node, startInNode);
      range.setEnd(node, endInNode);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      editor.focus();
      const rect = range.getBoundingClientRect();
      const edRect = editor.getBoundingClientRect();
      if (rect && edRect) {
        editor.scrollTop += rect.top - edRect.top - edRect.height / 3;
      }
      showToast('סומן [לא ברור] בעורך. הקלד ישירות את המילה הנכונה!', 'info');
      return;
    }
    pos += len;
  }
}

export function changeEditorFontSize(delta) {
  store.editorFontSize = Math.max(14, Math.min(30, store.editorFontSize + delta));
  const editorEl = document.getElementById('torah-editor');
  if (editorEl) editorEl.style.fontSize = `${store.editorFontSize}px`;
  persistState();
}

export function clearEditor() {
  setEditorContent('מסמך תורני חדש', '');
}

export function saveCurrentToHistory() {
  const text = document.getElementById('torah-editor')?.innerText?.trim();
  if (!text) return showToast('אין טקסט לשמירה', 'error');
  const title = document.getElementById('editor-doc-title')?.value?.trim() || 'מסמך תורני שמור';
  addToHistory(title, text, 'שמירה ידנית');
  showToast('המסמך נשמר בהיסטוריה שלך!', 'success');
}

/**
 * Extracts Torah source references from the editor text and renders clickable Sefaria search links.
 */
export function extractAndRenderSefariaLinks(text) {
  const bar = document.getElementById('sefaria-links-bar');
  const list = document.getElementById('sefaria-links-list');
  if (!bar || !list) return;

  const patterns = [
    /(?:בבא קמא|בבא מציעא|בבא בתרא|ברכות|שבת|עירובין|פסחים|יומא|סוכה|ביצה|ראש השנה|תענית|מגילה|כתובות|נדרים|גיטין|קידושין|סנהדרין|מכות|שבועות|חולין|מנחות)\s+(?:דף\s+)?[א-ת"׳]{1,4}/g,
    /(?:שולחן ערוך|שו"ע)\s+(?:אורח חיים|או"ח|יורה דעה|יו"ד|אבן העזר|אה"ע|חושן משפט|חו"מ)\s+סימן\s+[א-ת"׳]{1,5}/g,
    /(?:רמב"ם|משנה תורה)\s+הלכות\s+[א-ת\s"׳]{3,28}(?:פרק\s+[א-ת"׳]{1,3})?/g,
  ];

  const found = new Set();
  for (const re of patterns) {
    const matches = String(text || '').match(re) || [];
    for (const m of matches) {
      found.add(m.trim());
    }
  }

  const items = Array.from(found).slice(0, 8);
  if (items.length === 0) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  list.innerHTML = items
    .map((ref) => {
      const url = `https://www.sefaria.org/search?q=${encodeURIComponent(ref)}&tab=text&tvar=1&tsort=relevance&svar=1&ssort=relevance`;
      const safeRef = ref.replace(/</g, '&lt;');
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gold-border text-[11px] font-bold text-midnight hover:bg-gold-soft hover:border-gold transition">
        <i data-lucide="external-link" class="w-3 h-3 text-gold-amber"></i>
        ${safeRef}
      </a>`;
    })
    .join('');

  if (window.lucide) window.lucide.createIcons();
}

export async function runAiTextTransform(mode, preGenOptions = null) {
  const editor = document.getElementById('torah-editor');
  const currentText = editor?.innerText?.trim() || '';
  const cfg = AI_MODES[mode];
  if (!cfg) return;

  if (!currentText && !cfg.allowEmpty) {
    showToast('העורך ריק! תמלל שמע, פענח כתב יד או טען דוגמה תחילה.', 'error');
    return;
  }

  // Open smart Pre-Generation confirmation modal (Masechet verification + Style + 2,000+ Rabbis + Length + Cost)
  if (!preGenOptions) {
    const docTitle = document.getElementById('editor-doc-title')?.value?.trim() || '';
    const typedTopic = document.getElementById('shabbat-topic-input')?.value?.trim() || '';
    const detectedTopic = typedTopic || detectMasechetOrTopic(docTitle, currentText);
    openPreGenerationModal({
      actionLabel: cfg.label.replace(/\.\.\.$/, ''),
      detectedTopic,
      mode,
      simpleMode: false,
      baseMultiplier: 1,
      onConfirm: (opts) => runAiTextTransform(mode, opts),
    });
    return;
  }

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const customTopic =
    preGenOptions.confirmedTopic || document.getElementById('shabbat-topic-input')?.value?.trim() || '';
  const extraStyleHint = preGenOptions.styleObj?.hint ? `\nהנחיית סגנון נבחרת: ${preGenOptions.styleObj.hint}` : '';
  const rabbiHint = preGenOptions.rabbi
    ? `\nהשראה סגנונית ודרך לימוד בסגנון: ${preGenOptions.rabbi.name} (${preGenOptions.rabbi.desc}).`
    : '';
  const lengthHint = preGenOptions.lengthCfg?.prompt ? `\nאורך מבוקש: ${preGenOptions.lengthCfg.prompt}` : '';
  const topicConfirmHint = preGenOptions.confirmedTopic
    ? `\nמסכת / נושא מאומת ע"י המשתמש: ${preGenOptions.confirmedTopic}.`
    : '';

  const overlay = document.getElementById('editor-loading-overlay');
  const msgEl = document.getElementById('editor-loading-msg');
  if (msgEl) {
    msgEl.textContent =
      mode === 'vort' || mode === 'alon'
        ? `${cfg.label} (${parasha})`
        : cfg.label;
  }
  renderLoadingDedicationSlot('editor-loading-dedication', mode);
  overlay?.classList.remove('hidden');

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    let userText = '';

    if (mode === 'vort' || mode === 'alon') {
      const topicLine = customTopic
        ? `\nנושא או כיוון שביקש המשתמש: "${customTopic}".`
        : '';
      const sourceBlock = currentText
        ? `\n\nהטקסט הקיים בעורך שעליו יש להתבסס:\n${currentText}`
        : `\n\nאין טקסט קיים בעורך. צור תוכן מקורי, עמוק ומדויק בנושא ${customTopic || parasha}.`;

      userText = `${cfg.instruction}${topicLine}${sourceBlock}`;
    } else if (['chiddushim', 'chabura', 'sugya_summary', 'psak_halacha', 'drasha', 'source_sheet', 'custom_topic'].includes(mode)) {
      const topicLine = customTopic ? `\nנושא מרכזי שביקש המשתמש: "${customTopic}".` : '';
      const sourceBlock = currentText
        ? `\n\nהתבסס על הטקסט הבא בעורך:\n${currentText}`
        : `\n\nאין טקסט קיים בעורך. צור תוכן תורני מלא, מדויק ועשיר בנושא: ${customTopic || parasha}.`;
      userText = `${cfg.instruction}${topicLine}${sourceBlock}`;
    } else {
      userText = `${cfg.instruction}\n\nהטקסט לעיבוד:\n${currentText}`;
    }

    const payload = {
      systemInstruction: {
        parts: [
          {
            text: `אתה עורך תורני בכיר ומומחה לספרות הש"ס, הפוסקים, החסידות והעלונים. הקפד על עברית תקינה וללא שימוש במקפים ארוכים (ללא מקף ארוך).${profileCtx}${topicConfirmHint}${extraStyleHint}${rabbiHint}${lengthHint}`,
          },
        ],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userText }],
        },
      ],
    };

    const { text, modelUsed } = await callGeminiAPI(payload, { taskType: cfg.taskType });
    // Strip any stray em/en dashes from AI output as well
    const cleanText = text.replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/,\s*,/g, ',');

    const titleEl = document.getElementById('editor-doc-title');
    if (
      (mode === 'vort' || mode === 'alon' || mode === 'source_sheet' || mode === 'exam' || mode === 'opinions_table') &&
      (!currentText || titleEl?.value === 'מסמך תורני חדש')
    ) {
      const autoTitleMap = {
        vort: `וורט לשולחן שבת | ${parasha}${customTopic ? ` (${customTopic.slice(0, 30)})` : ''}`,
        alon: `עלון שבת | ${parasha}${customTopic ? ` (${customTopic.slice(0, 30)})` : ''}`,
        source_sheet: `דף מקורות | ${customTopic ? customTopic.slice(0, 36) : parasha}`,
        exam: `מבחן חזרה לכולל | ${parasha}`,
        opinions_table: `השוואת שיטות | ${parasha}`,
      };
      const autoTitle = autoTitleMap[mode];
      if (titleEl && autoTitle) titleEl.value = autoTitle;
      if (autoTitle) addToHistory(autoTitle, cleanText, autoTitle.split('|')[0].trim());
    }

    editor.innerText = cleanText;
    updateEditorStats();
    extractAndRenderSefariaLinks(cleanText);
    document.dispatchEvent(new CustomEvent('editor:content-updated', { detail: { text: cleanText } }));

    const modelBadge = document.getElementById('editor-model-badge');
    if (modelBadge) {
      modelBadge.textContent = `מודל: ${modelUsed}`;
      modelBadge.classList.remove('hidden');
    }

    showPostGenerationAssistBar();
    showToast('הטקסט נוצר ועובד בהצלחה! תוכל לשמור אותו מיד באוצר או לתת משוב ל-AI למטה.', 'success');
  } catch (err) {
    showToast(`שגיאה בעיבוד הטקסט: ${err.message}`, 'error');
  } finally {
    overlay?.classList.add('hidden');
  }
}

let lastShiurAnswer = '';

/**
 * "Ask the Shiur" (שאל את השיעור): answers questions strictly based on the current editor transcript/text.
 */
export async function askTheShiur() {
  const editorText = document.getElementById('torah-editor')?.innerText?.trim() || '';
  const inputEl = document.getElementById('shiur-qa-input');
  const question = inputEl?.value?.trim() || '';

  if (!editorText) {
    showToast('העורך ריק! תמלל שיעור, פענח כתב יד או טען דוגמה לפני שתשאל שאלה על השיעור.', 'error');
    return;
  }
  if (!question) {
    showToast('כתוב שאלה על השיעור (למשל: מה הרב תירץ על הקושיה? אילו פוסקים הוזכרו?)', 'info');
    inputEl?.focus();
    return;
  }
  if (!ensureCanGenerate('שאל את השיעור', () => askTheShiur())) return;

  const btn = document.getElementById('btn-ask-shiur');
  const resultBox = document.getElementById('shiur-qa-result');
  const answerEl = document.getElementById('shiur-qa-answer');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'בודק בשיעור...';
  }

  try {
    const payload = {
      systemInstruction: {
        parts: [
          {
            text: 'אתה עוזר לימודי חכם. עליך לענות על שאלת המשתמש אך ורק על בסיס טקסט השיעור המצורף. צטט או ציין במדויק את הדברים שנאמרו בשיעור. אם הנושא לא הוזכר בטקסט, ציין זאת בכנות. ענה בעברית קצרה, ברורה ומכובדת ללא מקפים ארוכים.',
          },
        ],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `טקסט השיעור:\n${editorText.slice(0, 18000)}\n\nשאלת המשתמש על השיעור:\n${question}`,
            },
          ],
        },
      ],
    };

    const { text } = await callGeminiAPI(payload, { taskType: 'fast' });
    const cleanAnswer = text.replace(/\s*[\u2014\u2013]\s*/g, ', ').trim();
    lastShiurAnswer = `שאלה: ${question}\nתשובה מהשיעור: ${cleanAnswer}`;

    if (answerEl) answerEl.textContent = cleanAnswer;
    resultBox?.classList.remove('hidden');
  } catch (err) {
    showToast(`שגיאה בשאלת השיעור: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      if (window.lucide) window.lucide.createIcons();
    }
  }
}

export function appendShiurAnswerToEditor() {
  if (!lastShiurAnswer) return;
  const editor = document.getElementById('torah-editor');
  if (!editor) return;
  const current = editor.innerText.trim();
  editor.innerText = current ? `${current}\n\n## שאלה ותשובה מהשיעור\n${lastShiurAnswer}` : lastShiurAnswer;
  updateEditorStats();
  extractAndRenderSefariaLinks(editor.innerText);
  showToast('השאלה והתשובה נוספו לסוף המסמך!', 'success');
}
