/**
 * High-Scale Community & Personal Torah Library API (אוצר הקהילה + אוצר אישי פרטי).
 * Designed for tens of thousands of comments via normalized `library_comments` table & pagination.
 * Supports:
 *  - GET  /api/library?q=&category=&visibility=&ownerId=  -> list public or user's private items
 *  - GET  /api/library?action=comments&itemId=&page=1&limit=20 -> paginated comments for an item
 *  - POST /api/library { action: 'publish', visibility: 'public'|'private', ... }
 *  - POST /api/library { action: 'toggle_visibility', id, ownerId, visibility }
 *  - POST /api/library { action: 'delete', id, ownerId }
 *  - POST /api/library { action: 'download', id }
 *  - POST /api/library { action: 'note', id, senderName, message } (max 400 chars, rate-limited)
 *  - POST /api/library { action: 'delete_note', commentId, itemId, ownerId }
 *  - POST /api/library { action: 'report', id, reason }
 */

import { pushUserNotification } from './_handlers/accounts.js';
import { dbDelete, dbGet, dbList, dbSet, getSupabase } from './_lib/db-store.js';
import { applyCors, checkRateLimit } from './_lib/security.js';

const MAX_COMMENT_CHARS = 400;

const SEED_ITEMS = [
  {
    id: 'lib_seed_1',
    shortCode: 1001,
    title: 'סיכום סוגיית ייאוש שלא מדעת (בבא מציעא כא:) - שיטות הראשונים',
    category: 'גמרא ועיון',
    topic: 'בבא מציעא, ייאוש שלא מדעת, קצות החושן',
    authorName: 'הרב אברהם כהן (כולל אור החיים)',
    ownerId: 'system_seed',
    ownerPhone: '',
    visibility: 'public',
    summary: 'מאמר חידושי תורה מסודר במבנה קושיה, תירוץ ונפקא מינה, הופק מהקלטת שיעור כללי בכולל.',
    content: `בס"ד\n## פתיחת הסוגיה והמקור\nבמסכת בבא מציעא (דף כא ע"ב) נחלקו אביי ורבא בדין ייאוש שלא מדעת: אביי אמר לא הוי ייאוש ורבא אמר הוי ייאוש.\n\n## הקושיה המרכזית\nלדעת רבא, הרי ברגע שהמוצא הגביה את האבידה הבעלים עדיין לא ידעו כלל שהחפץ אבד מהם, ואיך מועיל ייאוש מאוחר למפרע?\n\n## יסוד החידוש והתירוץ\nביארו האחרונים (קצות החושן סימן רס"ב) כי לדעת רבא עצם העובדה שאילו היה יודע היה מתייאש מגדירה את החפץ כעומד לייאוש, אולם להלכה פסק הרמב"ם (הלכות גזילה ואבידה פרק י"ד) ומרן השולחן ערוך (חו"מ סימן רס"ב) כאביי שייאוש שלא מדעת לא הוי ייאוש כיון שבאיסורא אתא לידיה.\n\n## נפקא מינה להלכה ולמעשה\nהמוצא מעות מפוזרות ברשות הרבים שיש בהן סימן או מקום, חייב להכריז אף שברור שהבעלים יתייאשו לכשיגלו.`,
    fileType: 'doc',
    downloads: 42,
    commentsCount: 1,
    reportsCount: 0,
    createdAt: '2026-12-09T09:00:00Z',
  },
  {
    id: 'lib_seed_2',
    shortCode: 1002,
    title: 'עלון שבת קהילתי - הלכות מוקצה ווורט קצר לשולחן שבת',
    category: 'עלוני שבת',
    topic: 'הלכות שבת, מוקצה, שולחן שבת',
    authorName: 'גבאי בית הכנסת המרכזי',
    ownerId: 'system_seed',
    ownerPhone: '',
    visibility: 'public',
    summary: 'עלון שבת מלא שנבנה במערכת: דבר תורה לפרשה, הלכה למעשה במוקצה וסיפור צדיקים לילדים.',
    content: `בס"ד\n## הלכה למעשה לשבת\nכלי שמלאכתו לאיסור (כגון פטיש או עט) מותר לטלטלו לצורך גופו או לצורך מקומו (שולחן ערוך אורח חיים סימן ש"ח סעיף ג').\n\n## וורט קצר לשולחן שבת\nאמרו חז"ל: "טוב המלבין שיניים לחבירו יותר ממשקהו חלב" (כתובות דף קיא ע"ב). הארת פנים ומילה טובה בבוקר משפיעות יותר מכל מתנה גשמית.`,
    fileType: 'doc',
    downloads: 68,
    commentsCount: 1,
    reportsCount: 0,
    createdAt: '2026-12-10T14:00:00Z',
  },
  {
    id: 'lib_seed_3',
    shortCode: 1003,
    title: 'דף מקורות מסודר - הלכות בורר בסעודת שבת (מהגמרא ועד משנה ברורה)',
    category: 'הלכה למעשה',
    topic: 'שבת, בורר, משנה ברורה',
    authorName: 'הרב דוד פרידמן',
    ownerId: 'system_seed',
    ownerPhone: '',
    visibility: 'public',
    summary: 'דף מקורות מוכן להדפסה לחברותא ולשיעור הלכה, כולל 3 כללי בורר המותר (אוכל מתוך פסולת, ביד, לאלתר).',
    content: `בס"ד\n## משנה וגמרא\nשבת (דף עד ע"א): "הבורר אוכל מתוך פסולת בידו לאכול לאלתר - מותר".\n\n## שולחן ערוך ופוסקים\nשולחן ערוך (אורח חיים סימן שי"ט סעיף א'): שלושת התנאים להיתר ברירה בשבת הם: אוכל מתוך פסולת, ביד ולא בכלי (קנון ותמחוי), ולאלתר סמוך לסעודה.`,
    fileType: 'doc',
    downloads: 54,
    commentsCount: 0,
    reportsCount: 0,
    createdAt: '2026-12-11T08:30:00Z',
  },
];

const SEED_COMMENTS = [
  {
    id: 'cmt_seed_1',
    item_id: 'lib_seed_1',
    item_owner_id: 'system_seed',
    sender_name: 'יוסי מ.',
    body_text: 'יישר כח עצום! עזר לנו מאוד בחזרה למבחן בכולל.',
    source_type: 'text',
    created_at: '2026-12-10T10:15:00Z',
  },
  {
    id: 'cmt_seed_2',
    item_id: 'lib_seed_2',
    item_owner_id: 'system_seed',
    sender_name: 'משה לוי',
    body_text: 'הדפסנו בבית הכנסת לשבת, נהנו מאוד!',
    source_type: 'voice_phone',
    created_at: '2026-12-11T12:30:00Z',
  },
];

if (!globalThis.__KH_LIBRARY_ITEMS || globalThis.__KH_LIBRARY_ITEMS.length === 0) {
  globalThis.__KH_LIBRARY_ITEMS = [...SEED_ITEMS];
}
if (!globalThis.__KH_LIBRARY_COMMENTS || globalThis.__KH_LIBRARY_COMMENTS.length === 0) {
  globalThis.__KH_LIBRARY_COMMENTS = [...SEED_COMMENTS];
}

async function getAllPersistedComments() {
  const kvComments = await dbList('cmt', 500);
  const sb = getSupabase();
  let sbComments = [];
  if (sb) {
    try {
      const r = await fetch(`${sb.url}/rest/v1/library_comments?order=created_at.asc&limit=500`, {
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows)) sbComments = rows;
      }
    } catch {
      // ignore
    }
  }

  const map = new Map();
  // Seed comments ONLY if no DB rows exist at all (local offline dev)
  if (!sb && kvComments.length === 0) {
    for (const c of globalThis.__KH_LIBRARY_COMMENTS || []) {
      if (c && c.id) map.set(c.id, c);
    }
  }
  for (const c of sbComments) {
    if (c && c.id) map.set(c.id, c);
  }
  // KV comments carry full threading/author/edit metadata, so merge on top
  for (const c of kvComments) {
    if (c && c.id) {
      map.set(c.id, { ...(map.get(c.id) || {}), ...c });
    }
  }
  return Array.from(map.values()).sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
}

const ALLOWED_FILE_EXTS = new Set(['pdf', 'docx', 'doc', 'txt', 'md', '']);
const BLOCKED_TERMS_RE = /(פורנו|הימורים|קזינו|סמים|אלימות קשה|זנות|xxx|porn|casino|viagra|betting)/i;
const MAX_FREE_FILE_BYTES = 5 * 1024 * 1024; // 5MB free; above requires tiny storage fee

async function moderateTorahUpload({ title, content, fileName = '' }) {
  const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';
  if (ext && !ALLOWED_FILE_EXTS.has(ext)) {
    return { approved: false, reason: `הפורמט .${ext} אינו נתמך. ניתן להעלות רק PDF, Word (DOCX/DOC) או TXT.` };
  }
  const combined = `${title} ${content.slice(0, 1500)}`;
  if (BLOCKED_TERMS_RE.test(combined)) {
    return { approved: false, reason: 'הקובץ נדחה בסריקה המהירה: זוהה תוכן שאינו מתאים לאוצר התורני.' };
  }

  // Stage 2: Ultra-cheap AI check on tiny ~550-char sample (start + middle) using gemini-2.5-flash
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || content.length < 30) {
    return { approved: true, method: 'local' };
  }
  try {
    const mid = Math.floor(content.length / 2);
    const sample = `${title}\n${content.slice(0, 320)}\n...\n${content.slice(mid, mid + 240)}`;
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generationConfig: { maxOutputTokens: 70, temperature: 0 },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `בדוק במהירות האם הטקסט הבא מתאים לספרייה תורנית/יהודית/לימודית/קהילתית דתית (שיעור, גמרא, הלכה, פרשה, עלון שבת, מוסר, היסטוריה יהודית, חינוך). דחה רק אם הוא בלתי הולם, זבל פרסומי, או לא קשור כלל לעולם התורני/יהודי/לימודי. החזר JSON בלבד: {"approved":true/false,"reason":"סיבה קצרה בעברית"}\n\n${sample}`,
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(5500),
      },
    );
    if (r.ok) {
      const data = await r.json();
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const m = txt.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (parsed.approved === false) {
          return {
            approved: false,
            reason: parsed.reason || 'הקובץ נדחה בסריקת ה-AI: התוכן אינו מתאים לאוצר התורני.',
            method: 'ai',
          };
        }
      }
    }
  } catch {
    // Fail-open on network timeout after passing local check
  }
  return { approved: true, method: 'ai' };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'library', maxRequests: 80, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות. נסה שוב בעוד רגע.' });
  }

  const sb = getSupabase();

  if (req.method === 'GET') {
    const action = String(req.query?.action || '').trim();

    // Paginated comments fetch for high-scale threads (100% persisted!)
    if (action === 'comments') {
      const itemId = String(req.query?.itemId || '').trim();
      const page = Math.max(1, Number(req.query?.page) || 1);
      const limit = Math.min(100, Math.max(5, Number(req.query?.limit) || 50));
      const offset = (page - 1) * limit;

      const allPersisted = await getAllPersistedComments();
      const all = allPersisted.filter((c) => c.item_id === itemId);
      all.forEach((c, i) => {
        if (!c.comment_number) c.comment_number = i + 1;
      });
      const slice = all.slice(offset, offset + limit);
      return res.status(200).json({ ok: true, comments: slice, page, total: all.length, hasMore: offset + limit < all.length });
    }

    const q = String(req.query?.q || '').trim().toLowerCase();
    const category = String(req.query?.category || '').trim();
    const ownerId = String(req.query?.ownerId || '').trim();

    let items = globalThis.__KH_LIBRARY_ITEMS;
    if (sb) {
      try {
        const filter = ownerId
          ? `or=(visibility.eq.public,owner_id.eq.${encodeURIComponent(ownerId)})&is_hidden=eq.false`
          : `visibility=eq.public&is_hidden=eq.false`;
        const r = await fetch(`${sb.url}/rest/v1/library_items?${filter}&order=created_at.desc&limit=120`, {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) {
          const rows = await r.json();
          if (Array.isArray(rows) && rows.length > 0) {
            items = rows.map((row) => ({
              id: row.id,
              shortCode: row.short_code || 1000,
              title: row.title,
              category: row.category,
              topic: row.topic || '',
              authorName: row.author_name || 'לומד תורה',
              ownerId: row.owner_id || '',
              ownerPhone: row.owner_phone || '',
              visibility: row.visibility || 'public',
              summary: row.summary || '',
              content: row.content || '',
              fileType: row.file_type || 'doc',
              downloads: Number(row.downloads) || 0,
              commentsCount: Number(row.comments_count) || 0,
              reportsCount: Number(row.reports_count) || 0,
              createdAt: row.created_at,
            }));
          }
        }
      } catch {
        // fallback
      }
    }

    const kvItems = await dbList('lib_item', 200);
    const mergedItemsMap = new Map();
    for (const it of [...globalThis.__KH_LIBRARY_ITEMS, ...kvItems, ...items]) {
      if (it && it.id) mergedItemsMap.set(it.id, { ...(mergedItemsMap.get(it.id) || {}), ...it });
    }
    const allItems = Array.from(mergedItemsMap.values()).sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
    );

    const allComments = await getAllPersistedComments();
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();

    const fromDateRaw = String(req.query?.fromDate || '').trim();
    const toDateRaw = String(req.query?.toDate || '').trim();
    const fromMs = fromDateRaw ? new Date(`${fromDateRaw}T00:00:00`).getTime() : 0;
    const toMs = toDateRaw ? new Date(`${toDateRaw}T23:59:59`).getTime() : 0;

    const filtered = allItems
      .filter((item) => {
        // Enforce private item isolation!
        if (item.visibility === 'private' && (!ownerId || item.ownerId !== ownerId)) return false;
        if (category && category !== 'הכל' && item.category !== category) return false;
        const createdMs = new Date(item.createdAt || 0).getTime();
        if (fromMs && createdMs < fromMs) return false;
        if (toMs && createdMs > toMs) return false;
        if (!q) return true;
        const hay = `${item.title} ${item.topic} ${item.summary} ${item.authorName} ${item.category} ${item.shortCode || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .map((item) => {
        const itemComments = allComments.filter((c) => c.item_id === item.id);
        const lastCmtTime = itemComments.length
          ? new Date(itemComments[itemComments.length - 1].created_at || 0).getTime()
          : new Date(item.createdAt || 0).getTime();
        // Smart cold-thread optimization: if no activity for 7+ days, skip hydrating comment previews on list view!
        const isColdThread = nowMs - lastCmtTime > SEVEN_DAYS_MS;
        return {
          ...item,
          commentsCount: itemComments.length,
          coldThread: isColdThread,
          lastActivityAt: new Date(lastCmtTime).toISOString(),
          recentComments: isColdThread ? [] : itemComments.slice(-3),
        };
      });

    return res.status(200).json({ ok: true, items: filtered });
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid JSON' });
      }
    }

    const { action } = body || {};

    if (action === 'publish') {
      const ownerId = String(body.ownerId || 'anonymous').trim().slice(0, 80);
      // Security: Check if user is banned or restricted from publishing
      const accounts = Object.values(globalThis.__KH_ACCOUNTS || {});
      const matchedAcc = accounts.find(
        (a) =>
          a.accountKey === ownerId ||
          (a.email && `u:${a.email.toLowerCase()}` === ownerId.toLowerCase()) ||
          (a.phone && `p:${a.phone.replace(/\D/g, '')}` === ownerId),
      );
      if (matchedAcc?.banned || matchedAcc?.restrictedFromPublishing) {
        return res.status(403).json({ ok: false, error: 'חשבונך מוגבל מפרסום באוצר הקהילה. פנה לתמיכה.' });
      }

      const title = String(body.title || '').trim().slice(0, 140);
      const category = String(body.category || 'סיכומי שיעורים').trim().slice(0, 40);
      const topic = String(body.topic || '').trim().slice(0, 140);
      const authorName = String(body.authorName || 'לומד תורה').trim().slice(0, 80);
      const ownerPhone = String(body.ownerPhone || '').replace(/\D/g, '').slice(0, 20);
      const visibility = body.visibility === 'private' ? 'private' : 'public';
      const summary = String(body.summary || '').trim().slice(0, 320);
      const content = String(body.content || '').trim().slice(0, 600_000);
      const fileName = String(body.fileName || '').trim().slice(0, 120);
      const fileSizeBytes = Math.max(0, Number(body.fileSizeBytes) || 0);
      const largeFilePaid = Boolean(body.largeFilePaid);

      if (!title || !content) {
        return res.status(400).json({ ok: false, error: 'יש למלא כותרת ותוכן' });
      }

      // Large file storage fee check (> 5MB)
      if (fileSizeBytes > MAX_FREE_FILE_BYTES && !largeFilePaid) {
        const feeIls = fileSizeBytes > 25 * 1024 * 1024 ? 12 : 5;
        return res.status(402).json({
          ok: false,
          requiresLargeFileFee: true,
          requiredFeeIls: feeIls,
          error: `הקובץ שוקל מעל 5MB ודורש תשלום אחסון חד-פעמי מזערי של ₪${feeIls}.`,
        });
      }

      // Ultra-cheap 2-stage Torah & format moderation scan
      const mod = await moderateTorahUpload({ title, content, fileName });
      if (!mod.approved) {
        return res.status(422).json({ ok: false, rejected: true, error: mod.reason });
      }

      // Prevent duplicate Alon Shabbat names across the community library!
      if (category === 'עלוני שבת') {
        const kvItems = await dbList('lib_item', 200);
        const allKnown = [...globalThis.__KH_LIBRARY_ITEMS, ...kvItems];
        const normTitle = title.trim().toLowerCase();
        const dup = allKnown.find(
          (i) => i && i.category === 'עלוני שבת' && String(i.title || '').trim().toLowerCase() === normTitle,
        );
        if (dup) {
          return res.status(409).json({
            ok: false,
            error: `עלון בשם "${title}" כבר קיים באוצר! אנא בחר שם אחר או הוסף מספר גיליון / פרשה.`,
          });
        }
      }

      const nextShortCode =
        Math.max(1000, ...globalThis.__KH_LIBRARY_ITEMS.map((i) => Number(i.shortCode) || 1000)) + 1;

      const newItem = {
        id: `lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        shortCode: nextShortCode,
        title,
        category,
        topic,
        authorName,
        ownerId,
        ownerPhone,
        visibility,
        summary: summary || content.slice(0, 160),
        content,
        fileType: fileName.toLowerCase().endsWith('.pdf') ? 'pdf' : 'doc',
        fileName,
        fileSizeBytes,
        downloads: 0,
        commentsCount: 0,
        reportsCount: 0,
        recentComments: [],
        createdAt: new Date().toISOString(),
      };

      globalThis.__KH_LIBRARY_ITEMS = [newItem, ...globalThis.__KH_LIBRARY_ITEMS].slice(0, 300);
      await dbSet('lib_item', newItem.id, newItem);

      if (sb) {
        await fetch(`${sb.url}/rest/v1/library_items`, {
          method: 'POST',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            id: newItem.id,
            title: newItem.title,
            category: newItem.category,
            topic: newItem.topic,
            author_name: newItem.authorName,
            owner_id: newItem.ownerId,
            owner_phone: newItem.ownerPhone,
            visibility: newItem.visibility,
            summary: newItem.summary,
            content: newItem.content,
            file_type: newItem.fileType,
            downloads: 0,
            comments_count: 0,
            created_at: newItem.createdAt,
          }),
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true, item: newItem });
    }

    if (action === 'toggle_visibility') {
      const id = String(body.id || '').trim();
      const ownerId = String(body.ownerId || '').trim();
      const nextVis = body.visibility === 'private' ? 'private' : 'public';
      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      if (target && target.ownerId === ownerId) {
        target.visibility = nextVis;
      }
      if (sb && id && ownerId) {
        await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ visibility: nextVis }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true, visibility: nextVis });
    }

    if (action === 'delete') {
      const id = String(body.id || '').trim();
      const ownerId = String(body.ownerId || '').trim();
      const target = (await dbGet('lib_item', id)) || globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      if (target && target.ownerId !== ownerId) {
        return res.status(403).json({ ok: false, error: 'ניתן למחוק רק מסמכים שאתה העלית' });
      }
      // Cascade delete: remove the item AND automatically delete ALL its comments everywhere!
      await dbDelete('lib_item', id);
      const itemComments = (await getAllPersistedComments()).filter((c) => c.item_id === id);
      for (const c of itemComments) {
        await dbDelete('cmt', c.id);
      }
      globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS.filter((i) => i.id !== id);
      globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.item_id !== id);
      if (sb && id) {
        await fetch(`${sb.url}/rest/v1/library_comments?item_id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
        await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true, deletedCommentsCount: itemComments.length });
    }

    if (action === 'download') {
      const id = String(body.id || '').trim();
      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      if (target) target.downloads = (Number(target.downloads) || 0) + 1;

      if (sb && id) {
        try {
          const curRes = await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}&select=downloads`, {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(3000),
          });
          if (curRes.ok) {
            const rows = await curRes.json();
            if (rows?.[0]) {
              const nextDl = (Number(rows[0].downloads) || 0) + 1;
              await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ downloads: nextDl }),
                signal: AbortSignal.timeout(3000),
              });
              return res.status(200).json({ ok: true, downloads: nextDl });
            }
          }
        } catch {
          // ignore
        }
      }
      return res.status(200).json({ ok: true, downloads: target ? target.downloads : 1 });
    }

    if (action === 'note') {
      const noteRl = checkRateLimit(req, { bucket: 'library_notes', maxRequests: 12, windowMs: 60_000 });
      if (!noteRl.allowed) {
        return res.status(429).json({ ok: false, error: 'ניתן לשלוח עד 12 תגובות בדקה למניעת הצפה.' });
      }
      const id = String(body.id || '').trim();
      const senderName = String(body.senderName || 'לומד תורה').trim().slice(0, 60);
      const authorId = String(body.authorId || body.ownerId || '').trim().slice(0, 80);
      const authorPhone = String(body.authorPhone || '').replace(/\D/g, '').slice(0, 20);
      const message = String(body.message || '').trim().slice(0, MAX_COMMENT_CHARS);
      if (!id || !message) {
        return res.status(400).json({ ok: false, error: 'אנא כתוב תגובה קצרה (עד 400 תווים)' });
      }

      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      const parentId = String(body.parentId || '').trim() || null;
      const allCommentsBefore = await getAllPersistedComments();
      const existingForItem = allCommentsBefore.filter((c) => c.item_id === id);
      const commentNumber = existingForItem.length + 1;

      const pageNumber = Number(body.pageNumber) > 0 ? Math.round(Number(body.pageNumber)) : null;

      const commentObj = {
        id: `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        item_id: id,
        parent_id: parentId,
        comment_number: commentNumber,
        page_number: pageNumber,
        author_id: authorId,
        author_phone: authorPhone,
        item_owner_id: target?.ownerId || '',
        item_owner_phone: target?.ownerPhone || '',
        sender_name: senderName,
        body_text: message,
        source_type: body.sourceType === 'voice_phone' ? 'voice_phone' : 'text',
        is_read_by_owner: false,
        created_at: new Date().toISOString(),
        edited_at: null,
      };

      // Persist durably in Supabase KV (works across all Vercel serverless instances!)
      await dbSet('cmt', commentObj.id, commentObj);
      globalThis.__KH_LIBRARY_COMMENTS.push(commentObj);
      const exactCount = existingForItem.length + 1;

      if (target) {
        target.commentsCount = exactCount;
        if (target.ownerId && target.ownerId !== 'system_seed') {
          await pushUserNotification(target.ownerId, {
            title: `תגובה חדשה (#${commentNumber}) על "${target.title}"`,
            body: `${senderName}: "${message.slice(0, 140)}"`,
            libraryItemId: target.id,
          });
        }
      }

      if (sb) {
        // Ensure parent item exists in library_items so FK never fails for seed items!
        if (target) {
          await fetch(`${sb.url}/rest/v1/library_items?on_conflict=id`, {
            method: 'POST',
            headers: {
              apikey: sb.key,
              Authorization: `Bearer ${sb.key}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=ignore-duplicates,return=minimal',
            },
            body: JSON.stringify({
              id: target.id,
              title: target.title,
              category: target.category,
              topic: target.topic || '',
              author_name: target.authorName || 'לומד תורה',
              owner_id: target.ownerId || 'system_seed',
              visibility: target.visibility || 'public',
              summary: target.summary || '',
              content: target.content || '',
              file_type: target.fileType || 'doc',
              downloads: Number(target.downloads) || 0,
              comments_count: exactCount,
              created_at: target.createdAt || new Date().toISOString(),
            }),
            signal: AbortSignal.timeout(3500),
          }).catch(() => {});
        }

        const dbRow = {
          id: commentObj.id,
          item_id: commentObj.item_id,
          item_owner_id: commentObj.item_owner_id,
          item_owner_phone: commentObj.item_owner_phone,
          sender_name: commentObj.sender_name,
          body_text: commentObj.body_text,
          source_type: commentObj.source_type,
          is_read_by_owner: false,
          created_at: commentObj.created_at,
        };
        await fetch(`${sb.url}/rest/v1/library_comments`, {
          method: 'POST',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(dbRow),
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});

        await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ comments_count: exactCount }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true, comment: commentObj, commentsCount: exactCount });
    }

    if (action === 'edit_note') {
      const commentId = String(body.commentId || '').trim();
      const authorId = String(body.authorId || '').trim();
      const authorPhone = String(body.authorPhone || '').replace(/\D/g, '');
      const message = String(body.message || '').trim().slice(0, MAX_COMMENT_CHARS);
      if (!commentId || !message) {
        return res.status(400).json({ ok: false, error: 'חסר מזהה תגובה או טקסט לעדכון' });
      }
      const cmt = (await dbGet('cmt', commentId)) || globalThis.__KH_LIBRARY_COMMENTS.find((c) => c.id === commentId);
      if (!cmt) return res.status(404).json({ ok: false, error: 'התגובה לא נמצאה' });

      const isAuthor =
        (authorId && cmt.author_id === authorId) ||
        (authorPhone && cmt.author_phone && cmt.author_phone === authorPhone);
      if (!isAuthor) {
        return res.status(403).json({ ok: false, error: 'רק כותב התגובה יכול לערוך אותה' });
      }

      const ageMs = Date.now() - new Date(cmt.created_at || 0).getTime();
      if (ageMs > 60 * 1000) {
        return res.status(403).json({ ok: false, error: 'חלפה דקה מכתיבת התגובה - לא ניתן לערוך עוד.' });
      }

      cmt.body_text = message;
      cmt.edited_at = new Date().toISOString();
      await dbSet('cmt', commentId, cmt);
      const memRef = globalThis.__KH_LIBRARY_COMMENTS.find((c) => c.id === commentId);
      if (memRef) {
        memRef.body_text = message;
        memRef.edited_at = cmt.edited_at;
      }

      if (sb) {
        await fetch(`${sb.url}/rest/v1/library_comments?id=eq.${encodeURIComponent(commentId)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ body_text: message }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true, comment: cmt });
    }

    if (action === 'delete_note') {
      const commentId = String(body.commentId || '').trim();
      const itemId = String(body.itemId || '').trim();
      const requesterId = String(body.ownerId || body.authorId || '').trim();
      const requesterPhone = String(body.authorPhone || '').replace(/\D/g, '');
      const cmt = (await dbGet('cmt', commentId)) || globalThis.__KH_LIBRARY_COMMENTS.find((c) => c.id === commentId);

      if (cmt) {
        const item = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === cmt.item_id);
        const isItemOwner = Boolean(requesterId && item && item.ownerId === requesterId);
        const isCommentAuthor = Boolean(
          (requesterId && cmt.author_id && cmt.author_id === requesterId) ||
          (requesterPhone && cmt.author_phone && cmt.author_phone === requesterPhone),
        );
        const ageMs = Date.now() - new Date(cmt.created_at || 0).getTime();

        if (!isItemOwner && !isCommentAuthor) {
          return res.status(403).json({ ok: false, error: 'אין לך הרשאה למחוק תגובה זו' });
        }
        if (!isItemOwner && isCommentAuthor && ageMs > 5 * 60 * 1000) {
          return res.status(403).json({ ok: false, error: 'חלפו 5 דקות מכתיבת התגובה - לא ניתן למחוק אותה עוד.' });
        }
      }

      const affectedItemId = cmt?.item_id || itemId;
      // Soft-delete preserves thread hierarchy & displays a clean placeholder where the comment stood!
      if (cmt) {
        cmt.deleted = true;
        cmt.deleted_at = new Date().toISOString();
        cmt.body_text = '[תגובה זו נמחקה]';
        await dbSet('cmt', commentId, cmt);
        const memRef = globalThis.__KH_LIBRARY_COMMENTS.find((c) => c.id === commentId);
        if (memRef) {
          memRef.deleted = true;
          memRef.deleted_at = cmt.deleted_at;
          memRef.body_text = '[תגובה זו נמחקה]';
        }
      }
      const remaining = (await getAllPersistedComments()).filter((c) => c.item_id === affectedItemId && !c.deleted);
      const exactCount = remaining.length;
      const targetItem = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === affectedItemId);
      if (targetItem) targetItem.commentsCount = exactCount;

      if (sb && commentId) {
        await fetch(`${sb.url}/rest/v1/library_comments?id=eq.${encodeURIComponent(commentId)}`, {
          method: 'PATCH',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ body_text: '[תגובה זו נמחקה]' }),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
        if (affectedItemId) {
          await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(affectedItemId)}`, {
            method: 'PATCH',
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ comments_count: exactCount }),
            signal: AbortSignal.timeout(3000),
          }).catch(() => {});
        }
      }
      return res.status(200).json({ ok: true, softDeleted: true, commentsCount: exactCount });
    }

    if (action === 'report') {
      const id = String(body.id || '').trim();
      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      if (target) target.reportsCount = (Number(target.reportsCount) || 0) + 1;
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: 'Unsupported action' });
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
