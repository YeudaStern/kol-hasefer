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
import { addToHistory } from './history-drawer.js';
import { getStyleAndGlossaryPromptContext } from './profile-glossary.js';

const AI_MODES = {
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
};

export function setEditorContent(title, text) {
  const titleEl = document.getElementById('editor-doc-title');
  const editorEl = document.getElementById('torah-editor');
  if (titleEl && title) titleEl.value = title;
  if (editorEl) editorEl.innerText = text || '';
  updateEditorStats();
  extractAndRenderSefariaLinks(text || '');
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

export async function runAiTextTransform(mode) {
  const editor = document.getElementById('torah-editor');
  const currentText = editor?.innerText?.trim() || '';
  const cfg = AI_MODES[mode];
  if (!cfg) return;

  const parasha = store.parashaLabel || store.currentRealParasha || 'פרשת השבוע';
  const customTopic = document.getElementById('shabbat-topic-input')?.value?.trim() || '';

  if (!currentText && !cfg.allowEmpty) {
    showToast('העורך ריק! תמלל שמע, פענח כתב יד או טען דוגמה תחילה.', 'error');
    return;
  }

  const overlay = document.getElementById('editor-loading-overlay');
  const msgEl = document.getElementById('editor-loading-msg');
  if (msgEl) {
    msgEl.textContent =
      mode === 'vort' || mode === 'alon'
        ? `${cfg.label} (${parasha})`
        : cfg.label;
  }
  overlay?.classList.remove('hidden');

  try {
    const profileCtx = getStyleAndGlossaryPromptContext();
    let userText = '';

    if (mode === 'vort' || mode === 'alon') {
      const topicLine = customTopic
        ? `\nכיוון, רעיון או נושא שביקש המשתמש לשלב: "${customTopic}".`
        : '';
      const sourceBlock = currentText
        ? `\n\nהטקסט / השיעור הקיים בעורך שעליו יש להתבסס ולחבר לפרשה:\n${currentText}`
        : `\n\nאין טקסט קיים בעורך. צור תוכן מקורי, עמוק ומדויק ישירות על ${parasha}${customTopic ? ` סביב הכיוון שביקש המשתמש` : ''}.`;

      userText = `${cfg.instruction}\nפרשת השבוע הנוכחית: ${parasha}.${topicLine}${sourceBlock}`;
    } else {
      userText = `${cfg.instruction}\n\nהטקסט לעיבוד:\n${currentText}`;
    }

    const payload = {
      systemInstruction: {
        parts: [
          {
            text: `אתה עורך תורני בכיר ומומחה לספרות הש"ס, הפוסקים, החסידות והעלונים. הקפד על עברית תקינה וללא שימוש במקפים ארוכים (ללא מקף ארוך).${profileCtx}`,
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
    const cleanText = text.replace(/\s*[\\u2014\\u2013]\s*/g, ', ').replace(/,\s*,/g, ',');

    const titleEl = document.getElementById('editor-doc-title');
    if ((mode === 'vort' || mode === 'alon') && (!currentText || titleEl?.value === 'מסמך תורני חדש')) {
      const autoTitle =
        mode === 'vort'
          ? `וורט לשולחן שבת | ${parasha}${customTopic ? ` (${customTopic.slice(0, 30)})` : ''}`
          : `עלון שבת | ${parasha}${customTopic ? ` (${customTopic.slice(0, 30)})` : ''}`;
      if (titleEl) titleEl.value = autoTitle;
      addToHistory(autoTitle, cleanText, mode === 'vort' ? 'וורט לשבת' : 'עלון שבת');
    }

    editor.innerText = cleanText;
    updateEditorStats();
    extractAndRenderSefariaLinks(cleanText);

    const modelBadge = document.getElementById('editor-model-badge');
    if (modelBadge) {
      modelBadge.textContent = `מודל: ${modelUsed}`;
      modelBadge.classList.remove('hidden');
    }

    showToast('הטקסט נוצר ועובד בהצלחה!', 'success');
  } catch (err) {
    showToast(`שגיאה בעיבוד הטקסט: ${err.message}`, 'error');
  } finally {
    overlay?.classList.add('hidden');
  }
}
