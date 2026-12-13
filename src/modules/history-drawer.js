/**
 * Saved Documents History Drawer with search, load, and delete.
 */

import { persistState, store } from '../state/store.js';
import { showToast } from '../ui/toast.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function addToHistory(title, text, kind) {
  store.history.unshift({
    id: 'h_' + Date.now(),
    title,
    text,
    kind,
    date: new Date().toLocaleDateString('he-IL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  });
  if (store.history.length > 40) store.history.length = 40;
  persistState();
  renderHistoryDrawer();
}

export function toggleHistoryDrawer() {
  const drawer = document.getElementById('history-drawer');
  if (!drawer) return;
  drawer.classList.toggle('hidden');
  renderHistoryDrawer();
}

export function renderHistoryDrawer(searchQuery = '') {
  const badge = document.getElementById('history-badge');
  if (badge) badge.textContent = String(store.history.length);

  const list = document.getElementById('history-list');
  if (!list) return;

  const q = String(searchQuery || '').trim().toLowerCase();
  const filtered = q
    ? store.history.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.text.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q),
      )
    : store.history;

  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="text-center py-12 text-slate-400 text-xs space-y-2">
        <i data-lucide="folder-open" class="w-8 h-8 mx-auto opacity-50"></i>
        <div>${q ? 'לא נמצאו מסמכים תואמים לחיפוש.' : 'עדיין אין מסמכים שמורים בהיסטוריה.'}</div>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  list.innerHTML = filtered
    .map(
      (item) => `
      <div data-load-history="${item.id}" class="p-3.5 rounded-2xl border border-slate-200 hover:border-gold bg-alabaster hover:bg-white cursor-pointer transition relative group">
        <div class="flex items-center justify-between gap-2 mb-1">
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-gold-soft text-gold-amber">${escapeHtml(item.kind)}</span>
          <span class="text-[11px] text-slate-400">${escapeHtml(item.date)}</span>
        </div>
        <div class="text-xs font-bold text-midnight line-clamp-1 pl-6">${escapeHtml(item.title)}</div>
        <div class="text-[11px] text-slate-500 line-clamp-2 mt-1">${escapeHtml(item.text.slice(0, 95))}...</div>
        <button data-delete-history="${item.id}" class="absolute bottom-3 left-3 p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition" title="מחק מסמך" aria-label="מחק מסמך">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `,
    )
    .join('');

  if (window.lucide) window.lucide.createIcons();
}

export function deleteHistoryRecord(id) {
  store.history = store.history.filter((h) => h.id !== id);
  persistState();
  renderHistoryDrawer(document.getElementById('history-search-input')?.value || '');
  showToast('המסמך נמחק מההיסטוריה', 'info');
}
