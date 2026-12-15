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

export async function sendEmail({ to, subject, text, html }) {
  const recipient = String(to || '').trim();
  if (!recipient || !recipient.includes('@')) {
    return { ok: false, provider: 'none', error: 'כתובת מייל לא תקינה' };
  }

  const brevoKey = process.env.BREVO_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const sender = parseSender(process.env.EMAIL_FROM);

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
          htmlContent: html || `<div dir="rtl" style="white-space:pre-wrap;font-family:Arial,sans-serif;">${text || ''}</div>`,
          textContent: text || '',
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
          text: text || '',
          html: html || '',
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
