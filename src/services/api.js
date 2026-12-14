/**
 * Clean, resilient API service for communicating with secured serverless routes.
 */

import { persistState, store } from '../state/store.js';

export async function callGeminiAPI(payload, { taskType = 'transcribe', qualityMode } = {}) {
  // Hard safety gate: never allow AI generation without logged-in user + active payment
  if (!store.authUser?.name || !store.paymentMethodConnected) {
    throw new Error('נדרשת התחברות למערכת והפעלת אמצעי תשלום (דמו) לפני גינרוט AI.');
  }

  const mode = qualityMode || store.qualityMode || 'balanced';

  const response = await fetch('/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Id': store.authUser?.email || store.clientId || 'anonymous',
    },
    body: JSON.stringify({
      ...payload,
      taskType,
      qualityMode: mode,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const msg =
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : null) ||
      `שגיאת שרת (${response.status})`;
    throw new Error(msg);
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('לא התקבל טקסט ממנוע ה-AI. נסה שוב.');
  }

  store.totalGenerations = (Number(store.totalGenerations) || 0) + 1;
  store.estimatedSavedIls = (Number(store.estimatedSavedIls) || 0) + (taskType === 'transcribe' ? 45 : 22);
  persistState();

  return {
    text,
    modelUsed: data?._meta?.modelUsed || response.headers.get('X-Model-Used') || 'gemini',
  };
}

export async function sendEmailAPI({ to, subject, text, parasha }) {
  const response = await fetch('/api/send-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Id': store.clientId || 'anonymous',
    },
    body: JSON.stringify({ to, subject, text, parasha }),
  });

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, ...data };
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('שגיאה בקריאת הקובץ'));
    reader.readAsDataURL(blob);
  });
}
