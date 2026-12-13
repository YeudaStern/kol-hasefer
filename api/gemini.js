import {
  applyCors,
  checkRateLimit,
  getClientIp,
  validateGeminiPayload,
} from './_lib/security.js';
import { getModelChainForTask } from './_lib/model-router.js';
import { logUsageEvent } from './_lib/storage-adapter.js';

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Rate limit: 35 requests/min per IP (supports chunked long audio)
  const rl = checkRateLimit(req, { bucket: 'gemini', maxRequests: 35, windowMs: 60_000 });
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({
      error: `יותר מדי בקשות כרגע. נסה שוב בעוד ${rl.retryAfterSec} שניות.`,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'חסר מפתח GEMINI_API_KEY בשרת' });
  }

  let parsedBody = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      return res.status(400).json({ error: 'גוף בקשה לא תקין' });
    }
  }

  const { taskType = 'transcribe', qualityMode = 'balanced', ...geminiBody } = parsedBody || {};

  const validation = validateGeminiPayload(geminiBody);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  const models = getModelChainForTask(taskType, qualityMode);
  const ip = getClientIp(req);
  const clientId = req.headers['x-client-id'] || 'anonymous';

  let lastStatus = 500;
  let lastData = { error: { message: 'לא התקבלה תגובה ממנוע ה-AI' } };

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(geminiBody),
        signal: AbortSignal.timeout(22_000),
      });

      const data = await response.json().catch(() => ({ error: { message: 'תשובה לא תקינה מה-AI' } }));

      if (response.ok) {
        // Fire-and-forget audit log (non-blocking if Supabase is configured)
        logUsageEvent({
          clientId,
          ip,
          taskType,
          modelUsed: model,
          inputBytes: validation.totalInlineBytes,
          status: 'ok',
        }).catch(() => {});

        res.setHeader('X-Model-Used', model);
        return res.status(200).json({ ...data, _meta: { modelUsed: model, taskType } });
      }

      lastStatus = response.status;
      lastData = data;

      // Fallback on overload, rate-limit, or unavailable/deprecated model
      if (![429, 500, 502, 503, 504, 404].includes(response.status)) {
        return res.status(response.status).json(data);
      }
    } catch (fetchErr) {
      lastStatus = 504;
      lastData = { error: { message: fetchErr.message || 'תם הזמן הקצוב לבקשה' } };
    }
  }

  logUsageEvent({
    clientId,
    ip,
    taskType,
    modelUsed: 'failed',
    inputBytes: validation.totalInlineBytes,
    status: `error_${lastStatus}`,
  }).catch(() => {});

  return res.status(lastStatus).json(lastData);
}
