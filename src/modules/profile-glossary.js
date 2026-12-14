/**
 * Personal Torah Style Profile (Litai / Chasidi / Sefardi / Modern) & Custom Glossary.
 * Automatically injected into transcription, OCR, and AI editing prompts for much higher accuracy.
 */

import { TORAH_STYLE_PROFILES } from '../config/constants.js';
import { persistState, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getStyleAndGlossaryPromptContext() {
  const profile = TORAH_STYLE_PROFILES[store.torahStyle] || TORAH_STYLE_PROFILES.litai;
  const glossaryLine =
    store.glossary && store.glossary.length > 0
      ? `\nמילון מונחים ושמות אישי של המשתמש (הקפד לאיית אותם במדויק אם מופיעים): ${store.glossary.join(', ')}.`
      : '';
  const feedbackRules =
    store.aiLearningRules && store.aiLearningRules.length > 0
      ? `\nהנחיות תיקון ושיפור שלמד המודל ממשוב המשתמש (הקפד לא לחזור על טעויות אלו): ${store.aiLearningRules.slice(0, 8).join(' | ')}.`
      : '';
  return `\nסגנון תורני מועדף של המשתמש (${profile.label}): ${profile.promptHint}${glossaryLine}${feedbackRules}`;
}

export function selectTorahStyle(styleId) {
  if (!TORAH_STYLE_PROFILES[styleId]) return;
  store.torahStyle = styleId;
  persistState();
  renderProfileGlossaryUI();
  showToast(`סגנון העריכה עודכן ל: ${TORAH_STYLE_PROFILES[styleId].label}`, 'info');
}

export function addGlossaryTerm(rawTerm) {
  const term = String(rawTerm || '').trim();
  if (!term) return;
  if (term.length > 50) return showToast('מונח ארוך מדי (עד 50 תווים)', 'error');
  if (store.glossary.includes(term)) return showToast('המונח כבר קיים במילון שלך', 'info');

  store.glossary.unshift(term);
  persistState();
  renderProfileGlossaryUI();
  const input = document.getElementById('glossary-term-input');
  if (input) input.value = '';
  showToast(`"${term}" נוסף למילון האישי שלך!`, 'success');
}

export function removeGlossaryTerm(term) {
  store.glossary = store.glossary.filter((t) => t !== term);
  persistState();
  renderProfileGlossaryUI();
}

export function renderProfileGlossaryUI() {
  // Style pills
  document.querySelectorAll('[data-torah-style]').forEach((btn) => {
    const active = btn.getAttribute('data-torah-style') === store.torahStyle;
    btn.className = active
      ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-midnight text-gold-light border border-gold/50 shadow-sm transition'
      : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });

  // Glossary chips
  const container = document.getElementById('glossary-chips');
  if (!container) return;

  if (store.glossary.length === 0) {
    container.innerHTML = '<span class="text-xs text-slate-400">הוסף מונחים, שמות רבנים או מסכתות לשיפור הדיוק...</span>';
    return;
  }

  container.innerHTML = store.glossary
    .map(
      (term) => `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gold-soft border border-gold-border text-xs font-semibold text-midnight">
        ${escapeHtml(term)}
        <button data-remove-glossary="${escapeHtml(term)}" class="text-slate-400 hover:text-red-600 transition" title="הסר מונח" aria-label="הסר ${escapeHtml(term)}">&times;</button>
      </span>
    `,
    )
    .join('');
}
