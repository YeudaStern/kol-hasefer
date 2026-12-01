export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Missing GEMINI_API_KEY on server' });
  }

  try {
    const models = [
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
    ];

    let lastStatus = 500;
    let lastData = { error: 'No response from Gemini API' };

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req.body),
          signal: AbortSignal.timeout(25000),
        });

        const data = await response.json();
        if (response.ok) {
          return res.status(response.status).json(data);
        }

        lastStatus = response.status;
        lastData = data;
        // Fallback to next model on transient overload or deprecated/not-found model
        if (response.status !== 503 && response.status !== 429 && response.status !== 404) {
          return res.status(response.status).json(data);
        }
      } catch (fetchErr) {
        lastStatus = 504;
        lastData = { error: { message: fetchErr.message } };
      }
    }

    return res.status(lastStatus).json(lastData);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}