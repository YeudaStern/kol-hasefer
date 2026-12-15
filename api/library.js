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

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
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

    // Paginated comments fetch for high-scale threads
    if (action === 'comments') {
      const itemId = String(req.query?.itemId || '').trim();
      const page = Math.max(1, Number(req.query?.page) || 1);
      const limit = Math.min(50, Math.max(5, Number(req.query?.limit) || 20));
      const offset = (page - 1) * limit;

      if (sb && itemId) {
        try {
          const r = await fetch(
            `${sb.url}/rest/v1/library_comments?item_id=eq.${encodeURIComponent(itemId)}&order=created_at.desc&limit=${limit}&offset=${offset}`,
            {
              headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
              signal: AbortSignal.timeout(4000),
            },
          );
          if (r.ok) {
            const rows = await r.json();
            return res.status(200).json({ ok: true, comments: rows, page, hasMore: rows.length === limit });
          }
        } catch {
          // fallback
        }
      }

      const all = globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.item_id === itemId);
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

    const filtered = items
      .filter((item) => {
        // Enforce private item isolation!
        if (item.visibility === 'private' && (!ownerId || item.ownerId !== ownerId)) return false;
        if (category && category !== 'הכל' && item.category !== category) return false;
        if (!q) return true;
        const hay = `${item.title} ${item.topic} ${item.summary} ${item.authorName} ${item.category} ${item.shortCode || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .map((item) => ({
        ...item,
        recentComments: globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.item_id === item.id).slice(0, 5),
      }));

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
      const title = String(body.title || '').trim().slice(0, 140);
      const category = String(body.category || 'סיכומי שיעורים').trim().slice(0, 40);
      const topic = String(body.topic || '').trim().slice(0, 140);
      const authorName = String(body.authorName || 'לומד תורה').trim().slice(0, 80);
      const ownerId = String(body.ownerId || 'anonymous').trim().slice(0, 80);
      const ownerPhone = String(body.ownerPhone || '').replace(/\D/g, '').slice(0, 20);
      const visibility = body.visibility === 'private' ? 'private' : 'public';
      const summary = String(body.summary || '').trim().slice(0, 320);
      const content = String(body.content || '').trim().slice(0, 120_000);

      if (!title || !content) {
        return res.status(400).json({ ok: false, error: 'יש למלא כותרת ותוכן' });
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
        fileType: 'doc',
        downloads: 0,
        commentsCount: 0,
        reportsCount: 0,
        recentComments: [],
        createdAt: new Date().toISOString(),
      };

      globalThis.__KH_LIBRARY_ITEMS = [newItem, ...globalThis.__KH_LIBRARY_ITEMS].slice(0, 300);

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
      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      if (target && target.ownerId !== ownerId) {
        return res.status(403).json({ ok: false, error: 'ניתן למחוק רק מסמכים שאתה העלית' });
      }
      globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS.filter((i) => i.id !== id);
      globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.item_id !== id);
      if (sb && id && ownerId) {
        await fetch(`${sb.url}/rest/v1/library_items?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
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
      const noteRl = checkRateLimit(req, { bucket: 'library_notes', maxRequests: 6, windowMs: 60_000 });
      if (!noteRl.allowed) {
        return res.status(429).json({ ok: false, error: 'ניתן לשלוח עד 6 תגובות בדקה למניעת הצפה.' });
      }
      const id = String(body.id || '').trim();
      const senderName = String(body.senderName || 'לומד תורה').trim().slice(0, 60);
      const message = String(body.message || '').trim().slice(0, MAX_COMMENT_CHARS);
      if (!id || !message) {
        return res.status(400).json({ ok: false, error: 'אנא כתוב תגובה קצרה (עד 400 תווים)' });
      }

      const target = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === id);
      const parentId = String(body.parentId || '').trim() || null;
      const existingForItem = globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.item_id === id);
      const commentNumber = existingForItem.length + 1;

      const commentObj = {
        id: `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        item_id: id,
        parent_id: parentId,
        comment_number: commentNumber,
        item_owner_id: target?.ownerId || '',
        item_owner_phone: target?.ownerPhone || '',
        sender_name: senderName,
        body_text: message,
        source_type: 'text',
        is_read_by_owner: false,
        created_at: new Date().toISOString(),
      };

      globalThis.__KH_LIBRARY_COMMENTS.push(commentObj);
      if (target) {
        target.commentsCount = Math.max((Number(target.commentsCount) || 0) + 1, commentNumber);
        if (target.ownerId && target.ownerId !== 'system_seed') {
          pushUserNotification(target.ownerId, {
            title: `תגובה חדשה (#${commentNumber}) על "${target.title}"`,
            body: `${senderName}: "${message.slice(0, 140)}"`,
            libraryItemId: target.id,
          });
        }
      }

      if (sb) {
        await fetch(`${sb.url}/rest/v1/library_comments`, {
          method: 'POST',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(commentObj),
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true, comment: commentObj });
    }

    if (action === 'delete_note') {
      const commentId = String(body.commentId || '').trim();
      globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS.filter((c) => c.id !== commentId);
      if (sb && commentId) {
        await fetch(`${sb.url}/rest/v1/library_comments?id=eq.${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
      }
      return res.status(200).json({ ok: true });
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
