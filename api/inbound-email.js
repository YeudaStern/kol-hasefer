/**
 * Email-to-AI Inbound Webhook (מערכת "מייל בלבד" ללא דפדפן).
 * Compatible with Resend Inbound / Postmark / SendGrid / Mailgun JSON webhooks.
 * Flow:
 *  1. User with kosher email-only plan sends an audio file (MP3/WAV/M4A) or scanned handwriting image/PDF
 *     to the system email address (e.g., ai@kol-hasefer.co.il).
 *  2. This webhook extracts the attachment, transcribes/OCRs it via Gemini with Torah prompts,
 *     builds a formatted RTL Word (.doc) document in Frank Ruhl Libre,
 *     and automatically replies to the sender with the ready Word attachment!
 */

import { getModelChainForTask } from './_lib/model-router.js';
import { escapeHtml, sanitizeEmail } from './_lib/security.js';
import { logUsageEvent } from './_lib/storage-adapter.js';

function buildTorahWordHtml(title, text) {
  const paragraphs = String(text || '')
    .split(/\n+/)
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      if (t.startsWith('##')) return `<h2>${escapeHtml(t.replace(/^#+\s*/, ''))}</h2>`;
      return `<p>${escapeHtml(t)}</p>`;
    })
    .filter(Boolean)
    .join('\n');

  return `\ufeff<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' dir='rtl' lang='he'>
<head><meta charset='utf-8'><title>${escapeHtml(title)}</title>
<style>
  body { font-family: 'Frank Ruhl Libre', 'David', serif; direction: rtl; text-align: justify; line-height: 1.85; color: #0B132B; }
  h1 { color: #0B132B; border-bottom: 2pt solid #C6922E; padding-bottom: 6pt; text-align: center; }
  h2 { color: #0B132B; background: #FDF8EE; border-right: 4pt solid #C6922E; padding: 4pt 10pt; }
  p { font-size: 13pt; margin-bottom: 8pt; }
</style></head>
<body>
  <div style="color:#C6922E;font-weight:bold;">בס"ד</div>
  <h1>${escapeHtml(title)}</h1>
  ${paragraphs}
  <hr/><div style="font-size:9pt;color:#64748B;">הופק אוטומטית באמצעות מערכת "מייל בלבד" - קול הספר AI</div>
</body></html>`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const configuredSecret = process.env.INBOUND_EMAIL_SECRET;
  const incomingSecret = req.headers['x-webhook-secret'] || req.query?.secret || req.body?.secret;
  if (configuredSecret && incomingSecret !== configuredSecret) {
    return res.status(401).json({ error: 'Unauthorized inbound email webhook' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Missing GEMINI_API_KEY' });
  }

  const body = req.body || {};
  const rawFrom = String(body.from || body.sender || body.From || '').trim();
  const emailMatch = rawFrom.match(/[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/);
  const senderEmail = sanitizeEmail(emailMatch ? emailMatch[0] : rawFrom);
  const subject = String(body.subject || body.Subject || 'מסמך תורני').trim().slice(0, 140);
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!senderEmail) {
    return res.status(400).json({ error: 'Missing valid sender email' });
  }

  const supported = attachments.find((a) => {
    const ct = String(a?.contentType || a?.content_type || a?.type || '').toLowerCase();
    return ct.startsWith('audio/') || ct.startsWith('image/') || ct === 'application/pdf';
  });

  if (!supported || !supported.content) {
    return res.status(400).json({
      error: 'No supported audio/image/PDF attachment (base64 content) found in email payload',
    });
  }

  const mimeType = String(supported.contentType || supported.content_type || supported.type || 'audio/mpeg').split(';')[0];
  const isAudio = mimeType.startsWith('audio/');
  const base64Data = String(supported.content).replace(/^data:[^;]+;base64,/, '');

  const taskType = isAudio ? 'transcribe' : 'ocr';
  const models = getModelChainForTask(taskType, 'balanced');
  const systemText = isAudio
    ? 'אתה מומחה לתמלול שיעורי תורה, עברית, ארמית וראשי תיבות תורניים. תמלל במדויק, פסק היטב, הוסף מראי מקומות בסוגריים וחלק לפסקאות עם כותרות (##). החזר אך ורק את הטקסט הערוך.'
    : 'אתה מומחה לפענוח כתבי יד תורניים, כתב רש"י ומחברות ישנות. פענח במדויק את כל הטקסט והערות השוליים, פסק היטב וחלק לפסקאות. החזר אך ורק את הטקסט המפוענח.';

  let outputText = '';
  let modelUsed = '';

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const gResp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [
          {
            role: 'user',
            parts: [
              { text: isAudio ? 'תמלל וערוך את ההקלטה המצורפת.' : 'פענח את כתב היד / הסריקה המצורפת.' },
              { inlineData: { mimeType, data: base64Data } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (gResp.ok) {
      const gData = await gResp.json();
      outputText = gData?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      if (outputText) {
        modelUsed = model;
        break;
      }
    }
  }

  if (!outputText) {
    return res.status(502).json({ error: 'Gemini processing failed across all models' });
  }

  const wordHtml = buildTorahWordHtml(subject, outputText);
  const wordBase64 = Buffer.from(wordHtml, 'utf-8').toString('base64');

  let replied = false;
  if (process.env.RESEND_API_KEY) {
    const mailResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>',
        to: [senderEmail],
        subject: `מוכן! ${subject} | קול הספר AI (מייל בלבד)`,
        text: `בס"ד\nהמסמך שלך מוכן ומצורף כקובץ Word מעומד!\n\n${outputText}`,
        html: `<div dir="rtl" style="font-family:David,Arial,sans-serif;line-height:1.85;">
          <p><strong>בס"ד</strong></p>
          <p>הקובץ ששלחת עובד בהצלחה ומצורף כקובץ Word מעומד (בגופן פרנק-ריהל) מוכן להדפסה!</p>
          <hr/>
          <div style="white-space:pre-wrap;">${escapeHtml(outputText)}</div>
        </div>`,
        attachments: [
          {
            filename: `${subject.replace(/[^\u0590-\u05FFa-zA-Z0-9_-]/g, '_') || 'kol_hasefer'}.doc`,
            content: wordBase64,
          },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    replied = mailResp.ok;
  }

  await logUsageEvent({
    clientId: `email:${senderEmail}`,
    taskType: `email_${taskType}`,
    modelUsed,
    inputBytes: base64Data.length,
    status: replied ? 'ok' : 'processed_no_reply',
  });

  return res.status(200).json({
    ok: true,
    senderEmail,
    taskType,
    modelUsed,
    replied,
    chars: outputText.length,
  });
}
