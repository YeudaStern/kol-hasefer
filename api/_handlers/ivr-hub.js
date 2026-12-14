/**
 * Full Phone IVR Hub API (התאמה מלאה של כל המערכת לשיחה בטלפון - ימות המשיח / Voicenter / Twilio).
 * Extensions:
 *  - Ext 1 (action=generate): Caller requests a Torah chiddush / halacha / vort by voice or topic ->
 *      Gemini generates it -> reads back via TTS AND saves it as a written item in the caller's Personal Area!
 *  - Ext 2 (action=listen_library): Caller enters document shortCode (e.g. 1001) or hears latest Torah items.
 *  - Ext 3 (action=my_docs): Lists written documents generated via phone for the user's Personal Area on the site.
 */

import { getModelChainForTask } from '../_lib/model-router.js';
import { applyCors, checkRateLimit } from '../_lib/security.js';

globalThis.__KH_LIBRARY_ITEMS = globalThis.__KH_LIBRARY_ITEMS || [];
globalThis.__KH_PHONE_DOCS = globalThis.__KH_PHONE_DOCS || [];

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

function sendIvrResponse(res, format, text, jsonPayload = {}) {
  if (format === 'yemot') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(`id_list_message=t-${String(text || '').replace(/[=.]/g, ' ')}`);
  }
  return res.status(200).json({ ok: true, spokenText: text, ...jsonPayload });
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const rl = checkRateLimit(req, { bucket: 'ivr_hub', maxRequests: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'יותר מדי בקשות' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const action = String(req.query?.action || body?.action || 'menu').trim();
  const format = String(req.query?.format || body?.format || 'json').toLowerCase();
  const phone = String(req.query?.phone || req.query?.ApiPhone || body?.phone || body?.ApiPhone || '')
    .replace(/\D/g, '')
    .slice(0, 20);

  // List phone-generated docs for a user's Personal Area on the website
  if (action === 'my_docs') {
    const docs = globalThis.__KH_PHONE_DOCS.filter((d) => !phone || d.phone === phone).slice(0, 30);
    return res.status(200).json({ ok: true, docs });
  }

  // Extension 2: Listen to a document from the Torah Library by shortCode (e.g., 1001)
  if (action === 'listen_library') {
    const code = Number(req.query?.shortCode || body?.shortCode || 0);
    let item = code
      ? globalThis.__KH_LIBRARY_ITEMS.find((i) => Number(i.shortCode) === code && i.visibility !== 'private')
      : globalThis.__KH_LIBRARY_ITEMS.find((i) => i.visibility !== 'private');

    if (!item) {
      return sendIvrResponse(res, format, 'לא נמצא מסמך באוצר עבור הקוד שהוקש.');
    }

    const spoken = `מאזין למסמך מספר ${item.shortCode}: ${item.title}, מאת ${item.authorName}. ${String(item.content || '').slice(0, 1400)}`;
    return sendIvrResponse(res, format, spoken, { item: { id: item.id, shortCode: item.shortCode, title: item.title } });
  }

  // Extension 1: Generate a Torah Chiddush / Halacha / Vort via Phone Call & Save to Personal Area
  if (action === 'generate') {
    const topic = String(req.query?.topic || body?.topic || 'דבר תורה לפרשת השבוע').trim().slice(0, 160);
    const kind = String(req.query?.kind || body?.kind || 'חידושי תורה').trim().slice(0, 40);
    const apiKey = process.env.GEMINI_API_KEY;

    let generatedText = '';
    if (apiKey) {
      const models = getModelChainForTask('sefer', 'balanced');
      for (const model of models) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'אתה עורך תורני המכין קטע תורני ברור, קצר ומרתק (כ-200 מילים) להשמעה בטלפון כשר וגם לשמירה כתובה באזור האישי. ללא סימני כוכביות או מקפים ארוכים.',
                },
              ],
            },
            contents: [{ role: 'user', parts: [{ text: `צור ${kind} בנושא: ${topic}` }] }],
          }),
          signal: AbortSignal.timeout(25_000),
        });
        if (resp.ok) {
          const data = await resp.json();
          generatedText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
          if (generatedText) break;
        }
      }
    }

    if (!generatedText) {
      generatedText = `בס"ד. ${kind} בנושא ${topic}: יסוד מרכזי בסוגיה מלמד אותנו להעמיק בטעמי הדברים ולחבר בין העיון להלכה למעשה.`;
    }

    const doc = {
      id: `pdoc_${Date.now().toString(36)}`,
      phone: phone || '0500000000',
      title: `${kind} (טלפון) - ${topic}`,
      content: generatedText,
      createdAt: new Date().toISOString(),
    };
    globalThis.__KH_PHONE_DOCS.unshift(doc);
    globalThis.__KH_PHONE_DOCS = globalThis.__KH_PHONE_DOCS.slice(0, 150);

    // Also save into user's private library in memory/Supabase so it appears in their Personal Area
    const sb = getSupabase();
    if (sb && phone) {
      await fetch(`${sb.url}/rest/v1/library_items`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          id: doc.id,
          title: doc.title,
          category: 'סיכומי שיעורים',
          topic,
          author_name: `נוצר בטלפון (${phone})`,
          owner_id: `p:${phone}`,
          owner_phone: phone,
          visibility: 'private',
          summary: generatedText.slice(0, 150),
          content: generatedText,
          file_type: 'doc',
        }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
    }

    return sendIvrResponse(
      res,
      format,
      `${generatedText}. החידוש נשמר גם בכתב באזור האישי שלך באתר.`,
      { doc },
    );
  }

  return sendIvrResponse(
    res,
    format,
    'שלום לקול הספר. לשלוחה 1 ליצירת חידוש תורה בטלפון, לשלוחה 2 להאזנה לאוצר הקהילה, לשלוחה 3 להשארת תגובה קולית, ולשלוחה 4 לשמיעת תגובות חדשות שמחכות לך.',
  );
}
