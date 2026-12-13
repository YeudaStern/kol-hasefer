/**
 * Unified Free-Positioning Block Model for the Live Word+Canva Shabbat Alon Editor.
 * Every element has free 2D coordinates (x%, y%, w%), layer (foreground/background),
 * opacity (0.1..1), rich typography (fontFamily, fontSize, textColor, bgColor, textAlign),
 * and frameStyle (12 gallery frames).
 * Shabbat times block carries its own editable & deletable cities array!
 */

export const DEFAULT_SHABBAT_CITIES = [
  { name: 'ירושלים', candles: '16:15', havdalah: '17:32' },
  { name: 'בני ברק / ת"א', candles: '16:33', havdalah: '17:34' },
  { name: 'חיפה', candles: '16:22', havdalah: '17:32' },
  { name: 'באר שבע', candles: '16:36', havdalah: '17:35' },
];

export function makeBlockId(prefix = 'blk') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createMastheadBlock(config) {
  return {
    id: makeBlockId('masthead'),
    type: 'masthead',
    page: 1,
    x: 3,
    y: 3,
    w: 94,
    layer: 'foreground',
    opacity: 1,
    title: config.newsletterName || 'אור השבת',
    subtitle: config.subtitle || 'עלון שבועי לפרשת השבוע, הלכה וסיפורי צדיקים',
    communityName: config.communityName || 'קהילת ובית המדרש המרכזי',
    frameStyle: 'none',
    fontFamily: 'Frank Ruhl Libre',
    approved: true,
  };
}

export function createDedicationBlock(config, page = 1, y = 21) {
  return {
    id: makeBlockId('dedication'),
    type: 'dedication',
    page,
    x: 5,
    y,
    w: 90,
    layer: 'foreground',
    opacity: 1,
    dedicationType: config.dedicationType || 'לעילוי נשמת',
    title: config.dedicationText || 'לחץ כאן להזנת שם המוקדש השבוע',
    frameStyle: 'double',
    fontFamily: 'Frank Ruhl Libre',
    fontSize: 16,
    approved: true,
  };
}

export function createHeadingBlock(page = 1, title = 'כותרת חדשה לעלון', y = 10) {
  return {
    id: makeBlockId('heading'),
    type: 'heading',
    page,
    x: 10,
    y,
    w: 80,
    layer: 'foreground',
    opacity: 1,
    tag: 'מדור מיוחד',
    title,
    frameStyle: 'right-stripe',
    fontFamily: 'Frank Ruhl Libre',
    fontSize: 22,
    approved: true,
  };
}

export function createShabbatTimesBlock(page, cities = null) {
  const list = Array.isArray(cities) && cities.length > 0 ? cities : DEFAULT_SHABBAT_CITIES;
  return {
    id: makeBlockId('shabbat'),
    type: 'shabbat_times',
    page,
    x: 51,
    y: 66,
    w: 46,
    layer: 'foreground',
    opacity: 1,
    title: 'זמני כניסת ויציאת שבת קודש',
    cities: list.map((c) => ({ name: c.name, candles: c.candles || '', havdalah: c.havdalah || '' })),
    frameStyle: 'thin',
    approved: true,
  };
}

export function createPrayerTimesBlock(config, page) {
  return {
    id: makeBlockId('prayers'),
    type: 'prayer_times',
    page,
    x: 3,
    y: 66,
    w: 46,
    layer: 'foreground',
    opacity: 1,
    title: `זמני תפילות ושיעורים | ${config.communityName || 'בית הכנסת'}`,
    content:
      config.prayerTimes ||
      'מנחה ערב שבת: 10 דק׳ אחרי הדלקת נרות\nשחרית שבת קודש: 08:15\nשיעור הדף היומי: 16:00\nמנחה וסעודה שלישית: 16:45',
    frameStyle: 'thin',
    approved: true,
  };
}

export function normalizeBlockGeometry(b, idxInPage = 0) {
  if (typeof b.x !== 'number') b.x = 3;
  if (typeof b.y !== 'number') b.y = Math.min(76, 6 + idxInPage * 24);
  if (typeof b.w !== 'number') b.w = b.type === 'shabbat_times' || b.type === 'prayer_times' ? 46 : 94;
  if (!b.layer) b.layer = 'foreground';
  if (typeof b.opacity !== 'number') b.opacity = 1;
  if (b.type === 'shabbat_times' && !Array.isArray(b.cities)) {
    b.cities = DEFAULT_SHABBAT_CITIES.map((c) => ({ ...c }));
  }
  return b;
}

export function buildBlocksFromSections(config, sections, liveCities = null) {
  const pageCount = Math.max(1, Math.min(6, Number(config.pageCount) || 4));
  const blocks = [];

  blocks.push(createMastheadBlock(config));
  if (config.dedicationText?.trim()) {
    blocks.push(createDedicationBlock(config, 1, 21));
  }

  // Track Y cursor per page so blocks start neatly spaced without overlapping!
  const yCursor = {};
  for (let p = 1; p <= pageCount; p++) yCursor[p] = p === 1 ? (config.dedicationText?.trim() ? 31 : 22) : 6;

  (sections || []).forEach((s, idx) => {
    const rawPage = Number(s.page);
    const assigned =
      rawPage >= 1 && rawPage <= pageCount
        ? rawPage
        : Math.min(pageCount, Math.max(1, Math.ceil(((idx + 1) / Math.max(1, sections.length)) * pageCount)));

    const startY = Math.min(72, yCursor[assigned]);

    if (s.type === 'image') {
      blocks.push({
        id: s.id || makeBlockId('img'),
        type: 'image',
        page: assigned,
        x: 18,
        y: startY,
        w: 64,
        layer: s.layer || 'foreground',
        opacity: typeof s.opacity === 'number' ? s.opacity : 1,
        tag: s.tag || 'תמונה',
        title: s.title || '',
        imageDataUrl: s.imageDataUrl,
        imageAlign: s.imageAlign || 'center',
        frameStyle: s.frameStyle || 'thin',
        approved: true,
        isManual: true,
      });
      yCursor[assigned] += 28;
    } else {
      blocks.push({
        id: s.id || makeBlockId('art'),
        type: 'article',
        page: assigned,
        x: 3,
        y: startY,
        w: 94,
        layer: 'foreground',
        opacity: 1,
        tag: s.tag || 'מדור שבועי',
        title: s.title || '',
        content: s.content || '',
        layoutStyle: s.layoutStyle || (s.id === 'kids_quiz' || s.id === 'vort_table' ? 'one-col' : 'two-col'),
        frameStyle: s.frameStyle || (s.id === 'kids_quiz' || s.id === 'vort_table' ? 'filled' : 'none'),
        fontFamily: s.fontFamily || 'Frank Ruhl Libre',
        fontSize: s.fontSize || 15,
        textColor: s.textColor || '',
        bgColor: s.bgColor || '',
        textAlign: s.textAlign || 'justify',
        approved: Boolean(s.approved),
        isManual: Boolean(s.isManual),
      });
      yCursor[assigned] += 34;
    }
  });

  blocks.push(createShabbatTimesBlock(pageCount, liveCities));
  if (config.includePrayerTimes !== false) {
    blocks.push(createPrayerTimesBlock(config, pageCount));
  }

  return blocks;
}

export function estimatePageFillPercent(blocks, pageNum) {
  const pageBlocks = (blocks || []).filter((b) => Number(b.page) === Number(pageNum) && b.layer !== 'background');
  if (pageBlocks.length === 0) return 0;

  let score = 0;
  for (const b of pageBlocks) {
    if (b.type === 'masthead') score += 20;
    else if (b.type === 'dedication') score += 10;
    else if (b.type === 'heading') score += 8;
    else if (b.type === 'shabbat_times') score += 18;
    else if (b.type === 'prayer_times') score += 16;
    else if (b.type === 'image') score += Math.round((Number(b.w) || 60) * 0.35);
    else if (b.type === 'article') {
      const words = String(b.content || '').trim().split(/\s+/).filter(Boolean).length;
      score += Math.min(75, 12 + Math.round((words / 500) * 70));
    }
  }
  return Math.min(130, score);
}

/**
 * Checks a page for layout/design quality issues so the AI Advisor can alert proactively.
 */
export function detectPageQualityAlerts(blocks, pageCount) {
  const alerts = [];
  for (let p = 1; p <= pageCount; p++) {
    const pct = estimatePageFillPercent(blocks, p);
    if (pct > 105) {
      alerts.push({ page: p, severity: 'high', message: `עמוד ${p} עמוס מדי (${pct}%) ועלול לחרוג מגודל הדף הנבחר` });
    } else if (pct > 0 && pct < 38) {
      alerts.push({ page: p, severity: 'medium', message: `עמוד ${p} דליל יחסית (${pct}%) - כדאי לאזן או לשנות פריסה` });
    }
  }
  return alerts;
}

export function autoBalanceBlocks(blocks, pageCount) {
  const n = Math.max(1, Math.min(6, Number(pageCount) || 4));
  const articles = blocks.filter((b) => (b.type === 'article' || b.type === 'image') && b.layer !== 'background');
  const masthead = blocks.find((b) => b.type === 'masthead');
  const dedication = blocks.find((b) => b.type === 'dedication');
  const shabbat = blocks.find((b) => b.type === 'shabbat_times');
  const prayers = blocks.find((b) => b.type === 'prayer_times');

  if (masthead) { masthead.page = 1; masthead.x = 3; masthead.y = 3; masthead.w = 94; }
  if (dedication) { dedication.page = 1; dedication.x = 5; dedication.y = 21; dedication.w = 90; }
  if (shabbat) { shabbat.page = n; shabbat.x = 51; shabbat.y = 67; shabbat.w = 46; }
  if (prayers) { prayers.page = n; prayers.x = 3; prayers.y = 67; prayers.w = 46; }

  const loads = {};
  const yCursor = {};
  for (let p = 1; p <= n; p++) {
    loads[p] = (p === 1 ? (masthead ? 20 : 0) + (dedication ? 10 : 0) : 0) + (p === n ? (shabbat ? 18 : 0) + (prayers ? 16 : 0) : 0);
    yCursor[p] = p === 1 ? (dedication ? 31 : 22) : 6;
  }

  articles.forEach((b, idx) => {
    const weight = b.type === 'image' ? 24 : Math.min(65, 12 + Math.round((String(b.content || '').split(/\s+/).length / 500) * 70));
    let bestPage = idx === 0 ? 1 : 1;
    if (idx > 0) {
      let minLoad = Infinity;
      for (let p = 1; p <= n; p++) {
        if (loads[p] < minLoad) { minLoad = loads[p]; bestPage = p; }
      }
    }
    b.page = bestPage;
    b.x = b.type === 'image' ? 18 : 3;
    b.w = b.type === 'image' ? 64 : 94;
    b.y = Math.min(70, yCursor[bestPage]);
    yCursor[bestPage] += 32;
    loads[bestPage] += weight;
  });

  return blocks;
}
