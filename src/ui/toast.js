/**
 * Accessible Toast Notifications & AI Progress Bar.
 */

let toastTimer = null;

export function showToast(message, type = 'info') {
  const toast = document.getElementById('toast-box');
  if (!toast) return;

  const colors = {
    success: 'bg-emerald-900 text-white border-emerald-500/50',
    error: 'bg-red-900 text-white border-red-500/50',
    info: 'bg-midnight text-white border-gold/50',
  };

  toast.className = `fixed bottom-5 left-5 z-50 px-5 py-3.5 rounded-2xl shadow-elevated border text-sm font-semibold max-w-md transition-all flex items-center gap-2.5 ${colors[type] || colors.info}`;
  toast.textContent = message;
  toast.classList.remove('hidden');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 4200);
}

export function showProgress(visible, title = '', step = '', pct = 0, contextKey = '') {
  const box = document.getElementById('ai-progress-box');
  if (!box) return;
  if (!visible) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const tEl = document.getElementById('ai-progress-title');
  const sEl = document.getElementById('ai-progress-step');
  const bEl = document.getElementById('ai-progress-bar');
  if (tEl) tEl.textContent = title;
  if (sEl) sEl.textContent = step;
  if (bEl) bEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;

  const combined = `${title} ${step}`;
  const inferredKey =
    contextKey ||
    (combined.includes('כתב יד') || combined.includes('פענוח') || combined.includes('דף')
      ? 'ocr'
      : 'audio');
  document.dispatchEvent(
    new CustomEvent('app:progress-dedication', {
      detail: { slotId: 'ai-progress-dedication', contextKey: inferredKey },
    }),
  );
}
