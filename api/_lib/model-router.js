/**
 * Smart Model Router for Kol HaSefer AI.
 * Balances quality and cost for heavy users:
 * - High-precision tasks (hard OCR, citations, Torah book editing, Kashiyot/Shut) -> Pro/Full Flash first
 * - Standard fast tasks (audio chunks, summaries, expand abbreviations) -> Full Flash first, Lite fallback
 */

const MODEL_CHAINS = {
  // Complex rabbinic reasoning & hard handwriting OCR
  pro: [
    'gemini-2.5-pro',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
  ],
  // High-accuracy audio transcription & standard OCR
  standard: [
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  // Fast lightweight text utilities
  fast: [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-3.1-flash-lite',
  ],
};

const TASK_TO_TIER = {
  transcribe: 'standard',
  ocr: 'standard',
  ocr_hard: 'pro',
  sefer: 'pro',
  citations: 'pro',
  kashiyot: 'pro',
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
