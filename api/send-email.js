export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { to, subject, text } = req.body || {};
  if (!to || !text) {
    return res.status(400).json({ error: 'Missing required fields: to, text' });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(String(to).trim())) {
    return res.status(400).json({ error: 'כתובת מייל לא תקינה' });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return res.status(200).json({
      sent: false,
      configured: false,
      message: 'RESEND_API_KEY not configured on server',
    });
  }

  try {
    const fromAddr = process.env.EMAIL_FROM || 'קול הספר AI <onboarding@resend.dev>';
    const escapedText = String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [String(to).trim()],
        subject: subject || 'תוצאת פענוח כתב יד — קול הספר AI',
        text: String(text),
        html: `<div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.8; color: #0B132B; max-width: 680px; margin: 0 auto;">
          <h2 style="border-bottom: 2px solid #C6922E; padding-bottom: 8px;">${String(subject || 'תוצאת פענוח — קול הספר AI').replace(/</g, '&lt;')}</h2>
          <div style="font-size: 16px; white-space: pre-wrap;">${escapedText}</div>
          <hr style="margin-top: 24px; border: none; border-top: 1px solid #e2e8f0;" />
          <p style="font-size: 12px; color: #64748B;">הופק ונשלח באמצעות קול הספר AI</p>
        </div>`,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        sent: false,
        configured: true,
        error: data?.message || 'שגיאה בשליחת המייל',
      });
    }

    return res.status(200).json({ sent: true, configured: true, id: data.id });
  } catch (error) {
    return res.status(500).json({ sent: false, configured: true, error: error.message });
  }
}
