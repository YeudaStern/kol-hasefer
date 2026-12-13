/**
 * Production-ready Kosher Phone (IVR / Yemot HaMashiach / Voicenter) Webhook.
 * Receives recording URL + caller phone + target email, transcribes via Gemini,
 * logs to Supabase (if configured), and emails the finished Torah transcript automatically.
 */

import { escapeHtml, sanitizeEmail } from './_lib/security.js';
import { getModelChainForTask } from './_lib/model-router.js';
import { saveKosherRecordingRecord } from './_lib/storage-adapter.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const configuredSecret = process.env.KOSHER_WEBHOOK_SECRET;
  const incomingSecret = req.headers['x-webhook-secret'] || req.query?.secret || req.body?.secret;

  if (!configuredSecret) {
    return res.status(503).json({
      error: 'KOSHER_WEBHOOK_SECRET is not configured on server',
    });
  }

  if (incomingSecret !== configuredSecret) {
    return res.status(401).json({ error: 'Unauthorized webhook caller' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Missing GEMINI_API_KEY' });
  }

  // Flexible field mapping for Yemot HaMashiach / Voicenter / custom IVR
  const body = req.body || {};
  const phone = String(body.ApiPhone || body.caller || body.phone || 'לא ידוע').trim();
  const audioUrl = String(body.recording_url || body.audioUrl || body.FileUrl || '').trim();
  const targetEmail = sanitizeEmail(body.email || body.targetEmail);

  if (!audioUrl || !audioUrl.startsWith('https://')) {
    return res.status(400).json({ error: 'Missing valid HTTPS recording URL' });
  }

  try {
    // 1. Download recording from IVR provider (cap at 3.5MB for direct inline pass)
    const audioResp = await fetch(audioUrl, { signal: AbortSignal.timeout(15_000) });
    if (!audioResp.ok) {
      return res.status(502).json({ error: `Failed to fetch recording (${audioResp.status})` });
    }
    const contentType = (audioResp.headers.get('content-type') || 'audio/mpeg').split(';')[0];
    const buffer = Buffer.from(await audioResp.arrayBuffer());
    if (buffer.byteLength > 3.5 * 1024 * 1024) {
      return res.status(413).json({ error: 'Recording exceeds direct webhook size limit' });
    }
    const base64Audio = buffer.toString('base64');

    // 2. Transcribe with Gemini standard chain
    const models = getModelChainForTask('transcribe', 'balanced');
    let transcript = '';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const gResp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'אתה מומחה לתמלול שיעורי תורה, עברית, ארמית ויידיש מהקלטות טלפון. תמלל במדויק, פסק היטב וחלק לפסקאות קריאות. החזר רק את הטקסט המתומלל.',
              },
            ],
          },
          contents: [
            {
              role: 'user',
              parts: [
                { text: 'תמלל את ההקלטה הטלפונית הבאה לעברית תורנית מדויקת.' },
                { inlineData: { mimeType: contentType, data: base64Audio } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(40_000),
      });

      if (gResp.ok) {
        const gData = await gResp.json();
        transcript = gData?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
        if (transcript) break;
      }
    }

    if (!transcript) {
      return res.status(502).json({ error: 'Transcription failed across all models' });
    }

    // 3. Save to Supabase if configured
    await saveKosherRecordingRecord({ phone, email: targetEmail || '', transcript, audioUrl });

    // 4. Send email automatically if Resend + targetEmail are available
    let emailSent = false;
    if (targetEmail && process.env.RESEND_API_KEY) {
      const mailResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>',
          to: [targetEmail],
          subject: `תמלול חדש מהקו הכשר (${phone}) — קול הספר AI`,
          text: transcript,
          html: `<div dir="rtl" style="font-family: David, Arial, sans-serif; line-height: 1.85;">
            <h2>תמלול חדש מהקו הכשר (${escapeHtml(phone)})</h2>
            <div style="white-space: pre-wrap;">${escapeHtml(transcript)}</div>
          </div>`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      emailSent = mailResp.ok;
    }

    return res.status(200).json({
      ok: true,
      phone,
      emailSent,
      transcriptChars: transcript.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Webhook processing failed' });
  }
}
