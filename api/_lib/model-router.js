/**
 * Smart Model Router for Kol HaSefer AI.
 * Prioritizes fast, reliable Flash models first to avoid serverless timeouts on long outputs
 * (like multi-page Shabbat newsletters), while keeping Pro available when explicitly requested.
 */

const MODEL_CHAINS = {
  // Explicit high-precision mode (hard handwriting OCR / user-selected Pro)
  pro: [
    'gemini-2.5-flash',
    'gemini-3.8-flash',
    'gemini-2.5-pro',
    'gemini-3.5-flash-lite',
  ],
  // Fast & high-accuracy default for audio transcription, Alon Shabbat, and Torah editing
  standard: [
    'gemini-2.5-flash',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  // Ultra-fast text utilities
  fast: [
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
  ],
};

const TASK_TO_TIER = {
  transcribe: 'standard',
  ocr: 'standard',
  ocr_hard: 'pro',
  sefer: 'standard',
  citations: 'standard',
  kashiyot: 'standard',
  alon: 'standard',
  vort: 'standard',
  nikud: 'standard',
  'expand-abbr': 'fast',
  summary: 'fast',
};

export function getModelChainForTask(taskType = 'transcribe', qualityMode = 'balanced') {
  if (qualityMode === 'high') {
    return MODEL_CHAINS.pro;
  }
  const tier = TASK_TO_TIER[taskType] || 'standard';
  return MODEL_CHAINS[tier] || MODEL_CHAINS.standard;
}
