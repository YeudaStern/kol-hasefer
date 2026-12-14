/**
 * Voice Comments & Phone IVR Playback API (תגובות קוליות מטלפון + השמעת תגובות למפרסם).
 * Enforces strict 45-second recording cap & 400-char text cap to protect high-scale storage.
 *
 * Modes:
 *  - POST { action: 'voice_web', itemId, senderName, audioBase64, mimeType, durationSec }
 *      -> Transcribes browser voice note via Gemini & saves as normalized comment.
 *  - POST { action: 'ivr_record', shortCode, callerPhone, recordingUrl, durationSec }
 *      -> Kosher phone IVR webhook: caller enters document shortCode, records up to 45s -> transcribed & saved!
 *  - GET  ?action=ivr_listen&phone=0521234567&format=yemot|json
 *      -> Publisher calls in to hear unread comments on their documents (TTS text, marks as read).
 */

import { getModelChainForTask } from '../_lib/model-router.js';
import { applyCors, checkRateLimit } from '../_lib/security.js';

globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS || [];
globalThis.__KH_LIBRARY_COMMENTS = globalThis.__KH_LIBRARY_COMMENTS || [];

const MAX_VOICE_SEC = 45;
const MAX_COMMENT_CHARS = 400;

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

async function transcribeShortVoice(base64Data, mimeType) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return '';
  const models = getModelChainForTask('transcribe', 'balanced');
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'תמלל במדויק ובקצרה את ההודעה הקולית הבאה בעברית (תגובה/הערה לשיעור תורה). שמור על ניסוח מכובד וברור עד 400 תווים, ללא הקדמות.',
            },
          ],
        },
        contents: [
          {
            role: 'user',
            parts: [
              { text: 'תמלל את התגובה הקולית:' },
              { inlineData: { mimeType: mimeType || 'audio/webm', data: base64Data } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (resp.ok) {
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
      if (text) return text.slice(0, MAX_COMMENT_CHARS);
    }
  }
  return '';
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'voice_comments', maxRequests: 10, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'מגבלת תגובות קוליות לדקה הושגה. נסה שוב בעוד רגע.' });
  }

  const sb = getSupabase();

  // IVR LISTEN: Publisher dials in to hear unread comments on their documents
  if (req.method === 'GET' && req.query?.action === 'ivr_listen') {
    const phone = String(req.query?.phone || req.query?.ApiPhone || '').replace(/\D/g, '');
    const format = String(req.query?.format || 'json').toLowerCase();
    if (!phone) {
      return res.status(400).json({ ok: false, error: 'Missing phone parameter' });
    }

    let unread = globalThis.__KH_LIBRARY_COMMENTS.filter(
      (c) => String(c.item_owner_phone || '').replace(/\D/g, '') === phone && !c.is_read_by_owner,
    );

    if (sb) {
      try {
        const r = await fetch(
          `${sb.url}/rest/v1/library_comments?item_owner_phone=eq.${encodeURIComponent(phone)}&is_read_by_owner=eq.false&order=created_at.asc&limit=15`,
          {
            headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (r.ok) unread = await r.json();
      } catch {
        // use memory
      }
    }

    // Mark as read so next call only reads new comments
    for (const c of unread) {
      c.is_read_by_owner = true;
    }
    if (sb && unread.length > 0) {
      const ids = unread.map((c) => c.id).join(',');
      await fetch(`${sb.url}/rest/v1/library_comments?id=in.(${encodeURIComponent(ids)})`, {
        method: 'PATCH',
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_read_by_owner: true }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
    }

    const spokenText =
      unread.length === 0
        ? 'שלום מקול הספר. אין לך כרגע תגובות חדשות על המסמכים שפרסמת.'
        : `שלום מקול הספר. ממתינות לך ${unread.length} תגובות חדשות. ` +
          unread.map((c, idx) => `תגובה מספר ${idx + 1} מאת ${c.sender_name}: ${c.body_text}.`).join(' ');

    if (format === 'yemot') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(`id_list_message=t-${spokenText.replace(/[=.]/g, ' ')}`);
    }

    return res.status(200).json({ ok: true, count: unread.length, spokenText, comments: unread });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }

  const { action } = body || {};
  const durationSec = Math.min(MAX_VOICE_SEC, Math.max(1, Number(body?.durationSec) || 15));

  if (Number(body?.durationSec) > MAX_VOICE_SEC + 3) {
    return res.status(400).json({ ok: false, error: `אורך ההקלטה מוגבל לעד ${MAX_VOICE_SEC} שניות למניעת עומס.` });
  }

  let base64Data = '';
  let mimeType = 'audio/webm';
  let itemId = String(body?.itemId || '').trim();
  let senderName = String(body?.senderName || 'מאזין בטלפון').trim().slice(0, 60);
  let senderPhone = String(body?.callerPhone || body?.senderPhone || '').replace(/\D/g, '').slice(0, 20);
  let sourceType = action === 'ivr_record' ? 'voice_phone' : 'voice_web';

  if (action === 'ivr_record') {
    const shortCode = Number(body?.shortCode);
    const recordingUrl = String(body?.recordingUrl || body?.FileUrl || '').trim();
    if (!recordingUrl.startsWith('https://')) {
      return res.status(400).json({ ok: false, error: 'Missing valid HTTPS recordingUrl' });
    }
    if (!itemId && shortCode) {
      const memItem = globalThis.__KH_LIBRARY_ITEMS.find((i) => Number(i.shortCode) === shortCode);
      if (memItem) itemId = memItem.id;
    }
    const audioResp = await fetch(recordingUrl, { signal: AbortSignal.timeout(12_000) });
    if (!audioResp.ok) return res.status(502).json({ ok: false, error: 'Failed to download voice recording' });
    const buf = Buffer.from(await audioResp.arrayBuffer());
    if (buf.byteLength > 1.8 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'הקלטת התגובה גדולה מדי (עד 45 שניות)' });
    }
    base64Data = buf.toString('base64');
    mimeType = (audioResp.headers.get('content-type') || 'audio/mpeg').split(';')[0];
  } else if (action === 'voice_web') {
    base64Data = String(body?.audioBase64 || '').replace(/^data:[^;]+;base64,/, '');
    mimeType = String(body?.mimeType || 'audio/webm').split(';')[0];
    if (!base64Data || base64Data.length > 2.4 * 1024 * 1024) {
      return res.status(400).json({ ok: false, error: 'קובץ שמע ריק או חורג ממגבלת 45 שניות' });
    }
  } else {
    return res.status(400).json({ ok: false, error: 'Unsupported action' });
  }

  if (!itemId) {
    return res.status(400).json({ ok: false, error: 'לא זוהה המסמך שאליו שייכת התגובה' });
  }

  const transcribed = await transcribeShortVoice(base64Data, mimeType);
  if (!transcribed) {
    return res.status(502).json({ ok: false, error: 'לא ניתן לתמלל את ההקלטה כרגע. נסה שוב.' });
  }

  const targetItem = globalThis.__KH_LIBRARY_ITEMS.find((i) => i.id === itemId);
  const commentRecord = {
    id: `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    item_id: itemId,
    item_owner_id: targetItem?.ownerId || '',
    item_owner_phone: targetItem?.ownerPhone || '',
    sender_name: senderName,
    sender_phone: senderPhone,
    body_text: transcribed,
    source_type: sourceType,
    duration_sec: durationSec,
    is_read_by_owner: false,
    created_at: new Date().toISOString(),
  };

  globalThis.__KH_LIBRARY_COMMENTS.unshift(commentRecord);
  if (targetItem) {
    targetItem.commentsCount = (Number(targetItem.commentsCount) || 0) + 1;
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
      body: JSON.stringify(commentRecord),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  return res.status(200).json({ ok: true, comment: commentRecord });
}
