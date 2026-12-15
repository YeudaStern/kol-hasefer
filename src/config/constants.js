/**
 * Domain constants, Torah style profiles, sample texts, and offline Hebrew calendar/Shabbat helpers.
 */

export const MAX_DIRECT_AUDIO_BYTES = 2.8 * 1024 * 1024; // ~2.8MB safe chunk size for Vercel JSON
export const MAX_PDF_BYTES = 3.2 * 1024 * 1024;
export const MAX_DOC_TEXT_CHARS = 95_000;

export const TORAH_STYLE_PROFILES = {
  litai: {
    id: 'litai',
    label: 'ליטאי / ישיבתי',
    short: 'ליטאי',
    promptHint:
      'כתוב בסגנון ישיבתי-למדני חד ובהיר (כדרך ראשי הישיבות הליטאיים), עם חלוקה ברורה לחקירות, קושיות, יסודות ותירוצים ושימוש מדויק בלשון הגמרא והראשונים.',
  },
  chasidi: {
    id: 'chasidi',
    label: 'חסידי / מוסרי',
    short: 'חסידי',
    promptHint:
      'כתוב בסגנון חסידי-לבבי, מרומם ומעורר לב (תוך שמירה על מונחי החסידות, הבעש"ט והאדמו"רים, חמימות פנימית ומסר לעבודת ה\').',
  },
  sefardi: {
    id: 'sefardi',
    label: 'ספרדי / פסיקה בהירה',
    short: 'ספרדי',
    promptHint:
      'כתוב בסגנון ספרדי קלאסי ובהיר (כדרך מרן הבית יוסף, הבן איש חי והגר"ע יוסף), עם דגש על השתלשלות ההלכה, פוסקים ומסקנה ברורה להלכה למעשה.',
  },
  modern: {
    id: 'modern',
    label: 'תורני בהיר ועכשווי',
    short: 'בהיר',
    promptHint:
      'כתוב בעברית תורנית קולחת, מכובדת ונגישה לכל קורא (מתאים לעלוני שבת, שיעורים לציבור הרחב ומשפחות), בלי להכביד בארמית לא מוסברת.',
  },
};

export const SAMPLE_TEXTS = {
  gemara: {
    title: 'שיעור עיון - בבא מציעא דף כא: ייאוש שלא מדעת',
    text: `בס"ד. שלום וברכה לכל הלומדים. היום נעסוק בסוגיית ייאוש שלא מדעת במסכת בבא מציעא דף כ"א עמוד ב'.\n\nאיתמר: ייאוש שלא מדעת - אביי אמר לא הוי ייאוש, ורבא אמר הוי ייאוש. וצריך להבין מהו יסוד המחלוקת בין אביי לרבא. הרי ברור שבעל האבידה עדיין לא יודע שהחפץ נפל ממנו, אם כן מדוע סובר רבא שהוי ייאוש?\n\nהרמב"ם בהלכות גזילה ואבידה פרק י"ד פוסק כאביי, שייאוש שלא מדעת לא הוי ייאוש, כיון שברגע שנטל המוצא את האבידה עדיין לא התייאשו הבעלים בפועל, ובאיסורא אתא לידיה. וכך פסק גם מרן בשולחן ערוך חושן משפט סימן רס"ב.\n\nוהאחרונים (הקצות החושן והנתיבות המשפט) חקרו האם ייאוש הוא מדין הפקר או מדין סילוק בעלות בלבד, ומזה יוצאות כמה נפקא מינות חשובות להלכה למעשה.`,
  },
  halacha: {
    title: 'הלכות שבת - מוקצה מחמת איסור וטלטול לצורך גופו ומקומו',
    text: `בס"ד. נקודה מעשית וחשובה בהלכות שבת: רבים שואלים לגבי כלי שמלאכתו לאיסור, כגון פטיש, עט או טלפון, שנשאר מונח על כיסא או על השולחן בשבת.\n\nמרן בשולחן ערוך (אורח חיים סימן ש"ח סעיף ג') מבאר שכלי שמלאכתו לאיסור מותר לטלטלו בשני אופנים: לצורך גופו (להשתמש בו שימוש מותר, כגון לפצח אגוזים בפטיש) או לצורך מקומו (כדי להשתמש במקום שבו הוא מונח, כגון לשבת על הכיסא).\n\nאולם יש לשים לב שאם מדובר בחפץ שהוא מוקצה מחמת חסרון כיס, כמו סכין מילה או מכשיר יקר שמקפידים שלא להשתמש בו לשום דבר אחר - אסור לטלטלו אפילו לצורך גופו ומקומו.`,
  },
  vort: {
    title: 'דבר תורה לפרשת השבוע - כוחה של מילה טובה',
    text: `בס"ד. פעמים רבות אדם חושב שכדי להשפיע ולשנות את העולם צריך מעשים כבירים וגדולים, אך התורה מלמדת אותנו שהמפתח האמיתי נמצא דווקא בפרטים הקטנים של בין אדם לחברו.\n\nמילה אחת של חיזוק, הארת פנים בבוקר, או הקשבה אמיתית לחבר בבית המדרש או בבית - יכולים להרים אדם שלם ולהאיר לו את כל השבוע. וכפי שאמרו חז"ל: "טוב המלבין שיניים לחבירו יותר ממשקהו חלב".`,
  },
};

function toHebrewGematria(numRaw) {
  let n = Math.floor(Number(numRaw) || 0);
  if (n <= 0) return '';
  if (n >= 5000) n = n % 1000; // e.g., 5787 -> 787 -> תשפ"ז

  const hundreds = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
  const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];

  let out = '';
  if (n >= 100) {
    out += hundreds[Math.floor(n / 100)] || '';
    n %= 100;
  }
  if (n === 15) {
    out += 'טו';
  } else if (n === 16) {
    out += 'טז';
  } else {
    if (n >= 10) {
      out += tens[Math.floor(n / 10)] || '';
      n %= 10;
    }
    if (n > 0) {
      out += ones[n] || '';
    }
  }

  if (out.length === 1) return `${out}׳`;
  if (out.length >= 2) return `${out.slice(0, -1)}״${out.slice(-1)}`;
  return out;
}

/**
 * Computes Hebrew date string offline with authentic Hebrew letters (e.g., ה׳ בטבת תשפ״ז).
 */
export function getHebrewDateInfo(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(date);

    const dayPart = parts.find((p) => p.type === 'day')?.value || '';
    const monthPart = parts.find((p) => p.type === 'month')?.value || '';
    const yearPart = parts.find((p) => p.type === 'year')?.value || '';

    const dayNum = parseInt(dayPart, 10);
    const yearNum = parseInt(yearPart, 10);

    const dayHeb = Number.isFinite(dayNum) ? toHebrewGematria(dayNum) : dayPart;
    const yearHeb = Number.isFinite(yearNum) ? toHebrewGematria(yearNum) : yearPart;
    const monthWithBet = monthPart && !monthPart.startsWith('ב') ? `ב${monthPart}` : monthPart;

    const hebrewDate = [dayHeb, monthWithBet, yearHeb].filter(Boolean).join(' ');
    const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(date);
    return { hebrewDate, weekday };
  } catch {
    return { hebrewDate: 'תאריך עברי', weekday: '' };
  }
}

/**
 * Computes time remaining until upcoming Shabbat (approx. Friday 17:30 Israel time)
 * for Alon Shabbat & Shiur preparation reminders.
 */
export function getShabbatCountdown(now = new Date()) {
  const day = now.getDay(); // 0=Sun ... 5=Fri, 6=Sat
  if (day === 6) {
    return { isShabbat: true, label: 'שבת שלום ומבורך!' };
  }

  const target = new Date(now);
  const daysUntilFriday = (5 - day + 7) % 7;
  target.setDate(now.getDate() + daysUntilFriday);
  target.setHours(17, 30, 0, 0);

  if (day === 5 && now >= target) {
    return { isShabbat: true, label: 'שבת שלום! כניסת שבת' };
  }

  const diffMs = Math.max(0, target.getTime() - now.getTime());
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  if (days === 0) {
    return {
      isShabbat: false,
      urgent: true,
      label: `עוד ${hours} שעות לכניסת שבת - הזמן האחרון לסגור את עלון השבת!`,
    };
  }
  return {
    isShabbat: false,
    urgent: days <= 1,
    label: `עוד ${days} ימים ו-${hours} שעות לשבת`,
  };
}
