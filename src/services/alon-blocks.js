/**
 * Unified Block Model for the Live A4 Shabbat Alon WYSIWYG Editor.
 * EVERY element on an A4 page is a movable, editable, deletable block:
 * - 'masthead'      : Main newsletter title, subtitle, community name, logo, issue#
 * - 'dedication'    : Ornate dedication frame (לעילוי נשמת / לרפואה שלמה / להצלחה)
 * - 'heading'       : Standalone decorative Torah banner/heading
 * - 'article'       : Torah section/article (tag, title, content, 2-col / 1-col / boxed, frame)
 * - 'image'         : Uploaded photo with caption, size (38%-100%), align, frame
 * - 'shabbat_times' : Live 4-city Shabbat times table
 * - 'prayer_times'  : Synagogue prayer & shiur times box
 */

export function makeBlockId(prefix = 'blk') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createMastheadBlock(config) {
  return {
    id: makeBlockId('masthead'),
    type: 'masthead',
    page: 1,
    title: config.newsletterName || 'אור השבת',
    subtitle: config.subtitle || 'עלון שבועי לפרשת השבוע, הלכה וסיפורי צדיקים',
    communityName: config.communityName || 'קהילת ובית המדרש המרכזי',
    frameStyle: 'filled',
    approved: true,
  };
}

export function createDedicationBlock(config, page = 1) {
  return {
    id: makeBlockId('dedication'),
    type: 'dedication',
    page,
    dedicationType: config.dedicationType || 'לעילוי נשמת',
    title: config.dedicationText || 'לחץ כאן להזנת שם המוקדש השבוע (לעילוי נשמת / לרפואה שלמה)',
    frameStyle: 'double',
    approved: true,
  };
}

export function createHeadingBlock(page = 1, title = 'כותרת חדשה לעלון') {
  return {
    id: makeBlockId('heading'),
    type: 'heading',
    page,
    tag: 'מדור מיוחד',
    title,
    frameStyle: 'thin',
    approved: true,
  };
}

export function createShabbatTimesBlock(page) {
  return {
    id: makeBlockId('shabbat'),
    type: 'shabbat_times',
    page,
    title: 'זמני כניסת ויציאת שבת קודש',
    frameStyle: 'thin',
    approved: true,
  };
}

export function createPrayerTimesBlock(config, page) {
  return {
    id: makeBlockId('prayers'),
    type: 'prayer_times',
    page,
    title: `זמני תפילות ושיעורים | ${config.communityName || 'בית הכנסת'}`,
    content:
      config.prayerTimes ||
      'מנחה ערב שבת: 10 דק׳ אחרי הדלקת נרות\nשחרית שבת קודש: 08:15\nשיעור הדף היומי: 16:00\nמנחה וסעודה שלישית: 16:45',
    frameStyle: 'thin',
    approved: true,
  };
}

/**
 * Converts legacy generatedSections array into full unified blocks (including movable masthead,
 * dedication, shabbat times, and prayer times) so EVERYTHING on the A4 sheet can be moved or deleted!
 */
export function buildBlocksFromSections(config, sections) {
  const pageCount = Math.max(1, Math.min(6, Number(config.pageCount) || 4));
  const blocks = [];

  // Page 1 movable Masthead + Dedication
  blocks.push(createMastheadBlock(config));
  if (config.dedicationText?.trim()) {
    blocks.push(createDedicationBlock(config, 1));
  }

  // Articles & Images
  (sections || []).forEach((s, idx) => {
    const rawPage = Number(s.page);
    const assigned =
      rawPage >= 1 && rawPage <= pageCount
        ? rawPage
        : Math.min(pageCount, Math.max(1, Math.ceil(((idx + 1) / Math.max(1, sections.length)) * pageCount)));

    if (s.type === 'image') {
      blocks.push({
        id: s.id || makeBlockId('img'),
        type: 'image',
        page: assigned,
        tag: s.tag || 'תמונה',
        title: s.title || '',
        imageDataUrl: s.imageDataUrl,
        imageSize: s.imageSize || 'medium',
        imageAlign: s.imageAlign || 'center',
        frameStyle: s.frameStyle || 'thin',
        approved: true,
        isManual: true,
      });
    } else {
      blocks.push({
        id: s.id || makeBlockId('art'),
        type: 'article',
        page: assigned,
        tag: s.tag || 'מדור שבועי',
        title: s.title || '',
        content: s.content || '',
        layoutStyle: s.layoutStyle || (s.id === 'kids_quiz' || s.id === 'vort_table' ? 'boxed' : 'two-col'),
        frameStyle: s.frameStyle || (s.layoutStyle === 'boxed' ? 'filled' : 'none'),
        approved: Boolean(s.approved),
        isManual: Boolean(s.isManual),
      });
    }
  });

  // Back page movable Shabbat times & Prayer times
  blocks.push(createShabbatTimesBlock(pageCount));
  if (config.includePrayerTimes !== false) {
    blocks.push(createPrayerTimesBlock(config, pageCount));
  }

  return blocks;
}

/**
 * Estimates how full an A4 page is (0-120%) so the user & AI Advisor can balance pages for A4 print.
 */
export function estimatePageFillPercent(blocks, pageNum) {
  const pageBlocks = (blocks || []).filter((b) => Number(b.page) === Number(pageNum));
  if (pageBlocks.length === 0) return 0;

  let score = 0;
  for (const b of pageBlocks) {
    if (b.type === 'masthead') score += 22;
    else if (b.type === 'dedication') score += 10;
    else if (b.type === 'heading') score += 8;
    else if (b.type === 'shabbat_times') score += 20;
    else if (b.type === 'prayer_times') score += 18;
    else if (b.type === 'image') {
      const sz = b.imageSize || 'medium';
      score += sz === 'full' ? 36 : sz === 'large' ? 30 : sz === 'medium' ? 22 : 15;
    } else if (b.type === 'article') {
      const words = String(b.content || '').trim().split(/\s+/).filter(Boolean).length;
      // ~550 words fills a 2-column A4 page nicely (~80-90%)
      score += Math.min(78, 12 + Math.round((words / 550) * 75));
    }
  }
  return Math.min(120, score);
}

/**
 * Auto-balances all movable articles across 1..pageCount so every A4 page looks evenly filled.
 */
export function autoBalanceBlocks(blocks, pageCount) {
  const n = Math.max(1, Math.min(6, Number(pageCount) || 4));
  const articles = blocks.filter((b) => b.type === 'article' || b.type === 'image');
  const masthead = blocks.find((b) => b.type === 'masthead');
  const dedication = blocks.find((b) => b.type === 'dedication');
  const shabbat = blocks.find((b) => b.type === 'shabbat_times');
  const prayers = blocks.find((b) => b.type === 'prayer_times');

  if (masthead) masthead.page = 1;
  if (dedication) dedication.page = 1;
  if (shabbat) shabbat.page = n;
  if (prayers) prayers.page = n;

  // Greedy bin-packing across pages 1..n based on estimated A4 fill
  const loads = {};
  for (let p = 1; p <= n; p++) {
    loads[p] = 0;
    if (p === 1) loads[p] += (masthead ? 22 : 0) + (dedication ? 10 : 0);
    if (p === n) loads[p] += (shabbat ? 20 : 0) + (prayers ? 18 : 0);
  }

  articles.forEach((b, idx) => {
    const weight =
      b.type === 'image'
        ? 24
        : Math.min(70, 12 + Math.round((String(b.content || '').split(/\s+/).length / 550) * 75));

    if (idx === 0) {
      b.page = 1;
      loads[1] += weight;
      return;
    }

    // Pick page with lowest current load
    let bestPage = 1;
    let minLoad = Infinity;
    for (let p = 1; p <= n; p++) {
      if (loads[p] < minLoad) {
        minLoad = loads[p];
        bestPage = p;
      }
    }
    b.page = bestPage;
    loads[bestPage] += weight;
  });

  return blocks;
}
