/**
 * Unified Transactional Email Sender (Brevo primary + Resend fallback).
 * Zero external dependencies - uses native fetch.
 * Env vars:
 *  - BREVO_API_KEY (recommended when sending from verified Gmail without a custom domain)
 *  - RESEND_API_KEY (fallback when custom domain is verified on Resend)
 *  - EMAIL_FROM (e.g. "y0584767@gmail.com" or "קול הספר AI <y0584767@gmail.com>")
 */

function parseSender(rawFrom) {
  const raw = String(rawFrom || '').trim();
  const angleMatch = raw.match(/^(.*?)<([^>]+)>$/);
  if (angleMatch) {
    return {
      name: angleMatch[1].trim().replace(/^["']|["']$/g, '') || 'קול הספר AI',
      email: angleMatch[2].trim(),
    };
  }
  if (raw.includes('@')) {
    return { name: 'קול הספר AI', email: raw };
  }
  return { name: 'קול הספר AI', email: 'onboarding@resend.dev' };
}

export function isEmailConfigured() {
  return Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY);
}

const SITE_URL = 'https://kol-hasefer.vercel.app';
const SITE_BANNER_IMG = 'https://kol-hasefer.vercel.app/assets/tiers/tier-sefer-card.png';

function wrapBrandedEmailHtml(innerHtml, fallbackText = '') {
  const body = innerHtml || `<div style="white-space:pre-wrap;font-size:15px;color:#0B132B;">${fallbackText}</div>`;
  return `
    <div dir="rtl" style="background:#F8F5EE;padding:24px 12px;font-family:Heebo,David,Arial,sans-serif;direction:rtl;text-align:right;">
      <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E6D3A3;border-radius:18px;overflow:hidden;box-shadow:0 8px 24px rgba(11,19,43,0.08);">
        <div style="background:linear-gradient(135deg,#070D1F 0%,#121D3D 100%);padding:18px 22px;text-align:center;border-bottom:3px solid #C6922E;">
          <a href="${SITE_URL}" style="text-decoration:none;display:inline-block;">
            <img src="${SITE_BANNER_IMG}" alt="קול הספר AI" style="width:76px;height:76px;object-fit:contain;border-radius:14px;border:2px solid #F6D587;background:#FFFDF7;padding:3px;display:block;margin:0 auto 8px;" />
            <div style="font-size:20px;font-weight:900;color:#F6D587;letter-spacing:0.3px;">קול הספר AI</div>
            <div style="font-size:12px;color:#CBD5E1;margin-top:2px;">תמלול תורני, פענוח כתבי יד ומחולל עלוני שבת</div>
          </a>
        </div>
        <div style="padding:22px 24px;color:#0B132B;line-height:1.75;">
          ${body}
        </div>
        <div style="background:#0B132B;padding:16px 22px;text-align:center;border-top:2px solid #C6922E;">
          <a href="${SITE_URL}" style="display:inline-block;padding:10px 22px;background:#C6922E;color:#070D1F;font-weight:900;font-size:13px;border-radius:10px;text-decoration:none;">
            כניסה לאתר קול הספר AI ←
          </a>
          <div style="font-size:11px;color:#94A3B8;margin-top:10px;">
            נשלח אוטומטית מאתר <a href="${SITE_URL}" style="color:#F6D587;text-decoration:underline;">kol-hasefer.vercel.app</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function sendEmail({ to, subject, text, html }) {
  const recipient = String(to || '').trim();
  if (!recipient || !recipient.includes('@')) {
    return { ok: false, provider: 'none', error: 'כתובת מייל לא תקינה' };
  }

  const brevoKey = process.env.BREVO_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const sender = parseSender(process.env.EMAIL_FROM || process.env.BREVO_SENDER_EMAIL);
  const brandedHtml = wrapBrandedEmailHtml(html, text);
  const brandedText = `${text || ''}\n\nכניסה לאתר קול הספר AI: ${SITE_URL}`;

  // 1. Primary: Brevo Transactional Email API (works with verified Gmail, no domain required!)
  if (brevoKey) {
    try {
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: sender.name, email: sender.email },
          to: [{ email: recipient }],
          subject: String(subject || 'קול הספר AI').slice(0, 180),
          htmlContent: brandedHtml,
          textContent: brandedText,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        return { ok: true, provider: 'brevo', id: data.messageId || '' };
      }
      return { ok: false, provider: 'brevo', error: data?.message || `Brevo HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, provider: 'brevo', error: err.message || 'Brevo network error' };
    }
  }

  // 2. Fallback: Resend API
  if (resendKey) {
    try {
      const fromHeader = process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>';
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [recipient],
          subject: String(subject || 'קול הספר AI').slice(0, 180),
          text: brandedText,
          html: brandedHtml,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        return { ok: true, provider: 'resend', id: data.id || '' };
      }
      return { ok: false, provider: 'resend', error: data?.message || `Resend HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, provider: 'resend', error: err.message || 'Resend network error' };
    }
  }

  return { ok: false, provider: 'none', error: 'Email provider not configured' };
}
