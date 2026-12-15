import { isEmailConfigured, sendEmail } from './_lib/email-sender.js';
import {
  applyCors,
  checkRateLimit,
  escapeHtml,
  sanitizeEmail,
} from './_lib/security.js';

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ sent: false, error: 'Origin not allowed' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ sent: false, error: 'Method Not Allowed' });
  }

  const rl = checkRateLimit(req, { bucket: 'email', maxRequests: 12, windowMs: 60_000 });
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({
      sent: false,
      error: `נשלחו יותר מדי מיילים. נסה שוב בעוד ${rl.retryAfterSec} שניות.`,
    });
  }

  let parsedBody = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      return res.status(400).json({ sent: false, error: 'גוף בקשה לא תקין' });
    }
  }

  const { to, subject, text, parasha } = parsedBody || {};
  const cleanEmail = sanitizeEmail(to);
  if (!cleanEmail) {
    return res.status(400).json({ sent: false, error: 'כתובת מייל לא תקינה' });
  }

  const bodyText = String(text || '').trim();
  if (!bodyText || bodyText.length > 200_000) {
    return res.status(400).json({ sent: false, error: 'תוכן המייל ריק או ארוך מדי' });
  }

  if (!isEmailConfigured()) {
    return res.status(200).json({
      sent: false,
      configured: false,
      message: 'BREVO_API_KEY / RESEND_API_KEY not configured on server',
    });
  }

  try {
    const cleanSubject = String(subject || 'מסמך תורני | קול הספר AI').slice(0, 180);
    const paragraphsHtml = bodyText
      .split(/\n{2,}/)
      .map((p) => `<p style="margin: 0 0 14px 0;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
      .join('');

    const parashaBadge = parasha
      ? `<div style="font-size: 12px; color: #C6922E; font-weight: bold; margin-bottom: 6px;">בס"ד • ${escapeHtml(parasha)}</div>`
      : `<div style="font-size: 12px; color: #C6922E; font-weight: bold; margin-bottom: 6px;">בס"ד</div>`;

    const html = `
      <div dir="rtl" style="font-family: 'Frank Ruhl Libre', David, Arial, sans-serif; line-height: 1.9; color: #0B132B; max-width: 720px; margin: 0 auto; background: #FCFBF9; border: 1px solid #EED9A9; border-radius: 16px; padding: 28px;">
        ${parashaBadge}
        <h1 style="margin: 0 0 18px 0; font-size: 24px; color: #0B132B; border-bottom: 2px solid #C6922E; padding-bottom: 10px;">
          ${escapeHtml(cleanSubject)}
        </h1>
        <div style="font-size: 17px; color: #1E293B;">
          ${paragraphsHtml}
        </div>
        <hr style="margin: 28px 0 14px 0; border: none; border-top: 1px solid #E2E8F0;" />
        <p style="font-size: 12px; color: #64748B; margin: 0;">
          הופק ונשלח אוטומטית באמצעות <strong>קול הספר AI</strong> (תמלול תורני, פענוח כתבי יד ועימוד PDF).
        </p>
      </div>
    `;

    const mailRes = await sendEmail({ to: cleanEmail, subject: cleanSubject, text: bodyText, html });
    if (!mailRes.ok) {
      return res.status(200).json({
        sent: false,
        configured: true,
        error: mailRes.error || 'שגיאה בשליחת המייל מהשרת',
      });
    }

    return res.status(200).json({ sent: true, configured: true, provider: mailRes.provider, id: mailRes.id });
  } catch (error) {
    return res.status(200).json({ sent: false, configured: true, error: error.message });
  }
}
