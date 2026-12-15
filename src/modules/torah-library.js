/**
 * High-Scale Community & Personal Torah Library Module (אוצר הקהילה + אוצר אישי פרטי).
 * Features:
 * - Private (only owner sees) OR Public (community) uploads, with 1-click visibility toggle
 * - Publish directly from Torah Editor, File Upload, OR Shabbat Bulletin (Alon PRO)
 * - Free Download as formatted Torah PDF OR Word (.doc) with live download counter
 * - Delete own uploaded items with explicit "Are you sure?" confirmation
 * - Text comments (max 400 chars) + Voice comments (browser mic up to 45s OR kosher phone by shortCode)
 * - Paginated comments loading for high-scale threads + owner comment deletion + report button
 */

import { blobToBase64 } from '../services/api.js';
import { getEditorDoc } from '../services/delivery.js';
import { generateRealTorahPdf } from '../services/pdf-generator.js';
import { store } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getActiveOwnerId, isUserLoggedIn, openAuthGateModal } from './auth-billing.js';

const LOCAL_LIB_KEY = 'kol_hasefer_community_library_v2';
const MAX_VOICE_SEC = 45;

let libraryItems = [];
let activeCategory = 'הכל';
let activeScope = 'public'; // 'public' | 'private' | 'mine'
let activeAuthorFilter = '';
let voiceRecorder = null;
let voiceChunks = [];
let voiceTimer = null;
let voiceRecordingItemId = null;
let voiceSeconds = 0;
let readerPages = [];
let readerCurrentPage = 1;
let readerFilterCommentsByPage = false;
let pendingUploadFileMeta = { fileName: '', fileSizeBytes: 0, largeFilePaid: false };

function paginateDocumentText(rawText, wordsPerPage = 420) {
  const clean = String(rawText || '').trim();
  if (!clean) return [''];
  const paras = clean.split(/\n+/);
  const pages = [];
  let buf = [];
  let count = 0;
  for (const p of paras) {
    const w = p.trim().split(/\s+/).filter(Boolean).length;
    if (count > 0 && count + w > wordsPerPage) {
      pages.push(buf.join('\n\n'));
      buf = [p];
      count = w;
    } else {
      buf.push(p);
      count += w;
    }
  }
  if (buf.length) pages.push(buf.join('\n\n'));
  return pages.length ? pages : [clean];
}

export function goToReaderPage(pageNum) {
  const item = libraryItems.find((i) => i.id === activeReaderItemId);
  if (!item || !readerPages.length) return;
  readerCurrentPage = Math.max(1, Math.min(readerPages.length, Number(pageNum) || 1));

  const bodyEl = document.getElementById('reader-body');
  if (bodyEl) bodyEl.innerHTML = formatReaderBody(readerPages[readerCurrentPage - 1] || '');

  const ind = document.getElementById('reader-page-indicator');
  if (ind) ind.textContent = `עמוד ${readerCurrentPage} / ${readerPages.length}`;
  const slider = document.getElementById('reader-page-slider');
  if (slider) {
    slider.max = String(readerPages.length);
    slider.value = String(readerCurrentPage);
  }
  const prevBtn = document.getElementById('btn-reader-prev-page');
  const nextBtn = document.getElementById('btn-reader-next-page');
  if (prevBtn) prevBtn.disabled = readerCurrentPage <= 1;
  if (nextBtn) nextBtn.disabled = readerCurrentPage >= readerPages.length;

  const myId = getActiveOwnerId();
  const isMine = item.ownerId === myId || item.ownerId === store.clientId;
  renderReaderComments(item, isMine);
}

export function toggleReaderCommentsPageFilter() {
  readerFilterCommentsByPage = !readerFilterCommentsByPage;
  const item = libraryItems.find((i) => i.id === activeReaderItemId);
  if (!item) return;
  const myId = getActiveOwnerId();
  const isMine = item.ownerId === myId || item.ownerId === store.clientId;
  renderReaderComments(item, isMine);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLocalOverlay() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_LIB_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalOverlay(items) {
  try {
    localStorage.setItem(LOCAL_LIB_KEY, JSON.stringify(items.slice(0, 80)));
  } catch {
    // ignore
  }
}

function mergeServerAndLocal(serverItems) {
  const local = getLocalOverlay();
  const map = new Map();
  for (const it of [...local, ...serverItems]) {
    if (!it || !it.id) continue;
    const prev = map.get(it.id);
    if (!prev) {
      const cleanComments = Array.isArray(it.recentComments)
        ? it.recentComments.filter((c) => c && c.item_id === it.id)
        : [];
      map.set(it.id, {
        ...it,
        recentComments: cleanComments,
        commentsCount: Math.max(Number(it.commentsCount) || 0, cleanComments.length),
      });
    } else {
      const mergedCommentsMap = new Map();
      for (const c of [...(prev.recentComments || []), ...(it.recentComments || [])]) {
        if (c && c.id && c.item_id === it.id) mergedCommentsMap.set(c.id, c);
      }
      const cleanComments = Array.from(mergedCommentsMap.values());
      map.set(it.id, {
        ...prev,
        ...it,
        downloads: Math.max(Number(prev.downloads) || 0, Number(it.downloads) || 0),
        recentComments: cleanComments,
        commentsCount: Math.max(Number(it.commentsCount) || 0, cleanComments.length),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

export async function loadLibraryItems() {
  const q = document.getElementById('library-search-input')?.value?.trim() || '';
  const fromDate = document.getElementById('library-date-from')?.value || '';
  const toDate = document.getElementById('library-date-to')?.value || '';
  const ownerId = getActiveOwnerId();
  const grid = document.getElementById('library-items-grid');
  if (grid) {
    grid.innerHTML = Array.from({ length: 6 })
      .map(
        () => `
        <div class="bg-white rounded-3xl border border-slate-200 p-5 shadow-soft animate-pulse space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="h-5 w-24 rounded-full bg-slate-200"></div>
            <div class="h-5 w-16 rounded-md bg-gold-soft"></div>
          </div>
          <div class="h-6 w-3/4 rounded-lg bg-slate-200"></div>
          <div class="h-4 w-full rounded bg-slate-100"></div>
          <div class="h-4 w-2/3 rounded bg-slate-100"></div>
          <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
            <div class="h-7 w-24 rounded-xl bg-slate-200"></div>
            <div class="h-7 w-20 rounded-xl bg-gold-soft"></div>
          </div>
        </div>`,
      )
      .join('');
  }
  try {
    const res = await fetch(
      `/api/library?q=${encodeURIComponent(q)}&category=${encodeURIComponent(activeCategory === 'הכל' ? '' : activeCategory)}&ownerId=${encodeURIComponent(ownerId)}&fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`,
    );
    const data = await res.json().catch(() => ({}));
    const serverItems = Array.isArray(data.items) ? data.items : [];
    libraryItems = mergeServerAndLocal(serverItems);
  } catch {
    libraryItems = getLocalOverlay();
  }
  renderLibraryGrid();
}

export function setLibraryCategory(cat) {
  if (cat === '__PRIVATE__' || cat === '__MINE__') {
    if (!isUserLoggedIn()) {
      openAuthGateModal({ reason: 'התחבר כדי לצפות באוצר האישי והקבצים הפרטיים שלך.' });
      return;
    }
    activeScope = cat === '__PRIVATE__' ? 'private' : 'mine';
    activeCategory = 'הכל';
  } else {
    activeScope = 'public';
    activeCategory = cat || 'הכל';
  }

  document.querySelectorAll('[data-lib-cat]').forEach((btn) => {
    const active = btn.getAttribute('data-lib-cat') === cat;
    btn.className = active
      ? 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-midnight text-gold-light border border-gold/50 transition'
      : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:border-gold transition';
  });
  renderLibraryGrid();
}

export function filterLibraryByAuthor(authorName) {
  activeAuthorFilter = String(authorName || '').trim();
  activeScope = 'public';
  activeCategory = 'הכל';
  renderLibraryGrid();
}

export function renderLibraryGrid() {
  const grid = document.getElementById('library-items-grid');
  const countEl = document.getElementById('library-results-count');
  const authorBar = document.getElementById('library-author-filter-bar');
  const authorLabel = document.getElementById('library-author-filter-name');
  if (!grid) return;

  if (authorBar && authorLabel) {
    authorBar.classList.toggle('hidden', !activeAuthorFilter);
    authorLabel.textContent = activeAuthorFilter;
  }

  const q = (document.getElementById('library-search-input')?.value || '').trim().toLowerCase();
  const myId = getActiveOwnerId();

  const filtered = libraryItems.filter((item) => {
    const isMine = item.ownerId === myId || item.ownerId === store.clientId;
    if (item.visibility === 'private' && !isMine) return false;
    if (activeAuthorFilter && item.authorName !== activeAuthorFilter) return false;
    if (activeScope === 'private' && (!isMine || item.visibility !== 'private')) return false;
    if (activeScope === 'mine' && !isMine) return false;
    if (activeScope === 'public' && item.visibility === 'private') return false;
    if (activeScope === 'public' && activeCategory !== 'הכל' && item.category !== activeCategory) return false;
    if (!q) return true;
    const num = item.shortCode || 1001;
    const codeStr = `קס-${num} קס${num} ks-${num} #${num} ${num}`;
    const hay = `${item.title} ${item.topic} ${item.summary} ${item.authorName} ${item.category} ${codeStr}`.toLowerCase();
    return hay.includes(q);
  });

  if (countEl) {
    countEl.textContent = `${filtered.length} מסמכים`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
      <div class="font-torah text-xl font-bold text-midnight">לא נמצאו מסמכים בקטגוריה זו</div>
      <p class="text-xs text-slate-500">ניתן להעלות שיעור, סיכום או עלון שבת - לאוצר האישי (פרטי) או לפרסום לכולם!</p>
    </div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const isMine = item.ownerId === myId || item.ownerId === store.clientId;
      const isPrivate = item.visibility === 'private';
      const comments = Array.isArray(item.recentComments) ? item.recentComments : [];
      const totalComments = Math.max(Number(item.commentsCount) || 0, comments.length);

      return `<article class="bg-white rounded-3xl border ${isPrivate ? 'border-slate-300 bg-slate-50/40' : isMine ? 'border-gold shadow-md' : 'border-slate-200 shadow-soft'} hover:border-gold transition p-5 flex flex-col justify-between gap-4">
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gold-soft text-gold-amber border border-gold-border">${escapeHtml(item.category)}</span>
              ${isPrivate ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-800 text-white">🔒 אוצר אישי (פרטי)</span>' : `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-midnight text-gold-light border border-gold/50" title="קוד מזהה למציאה באוצר ולתגובה בטלפון">קוד: קס-${item.shortCode || 1001}</span>`}
            </div>
            <div class="flex items-center gap-1.5">
              ${
                !isPrivate
                  ? `<button type="button" data-lib-open-reader="${escapeHtml(item.id)}" class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition" title="לחץ לקריאה ולתגובות">
                      💬 ${totalComments} תגובות
                    </button>`
                  : ''
              }
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-midnight text-gold-light">
                ⬇ <span data-lib-dl-count="${escapeHtml(item.id)}">${Number(item.downloads) || 0}</span>
              </span>
            </div>
          </div>

          <button type="button" data-lib-open-reader="${escapeHtml(item.id)}" class="block text-right w-full group">
            <h3 class="font-torah text-xl font-bold text-midnight group-hover:text-gold-amber leading-snug transition">${escapeHtml(item.title)}</h3>
          </button>
          <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(item.summary)}</p>

          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
            <span>מאת: <button type="button" data-lib-author="${escapeHtml(item.authorName)}" class="font-extrabold text-midnight hover:text-gold-amber underline decoration-gold/60 transition" title="לחץ לצפייה בכל המסמכים של מחבר זה">${escapeHtml(item.authorName)}</button></span>
            ${item.topic ? `<span class="text-gold-amber font-semibold"># ${escapeHtml(item.topic)}</span>` : ''}
          </div>
        </div>

        <div class="space-y-2.5 pt-3 border-t border-slate-100">
          <button type="button" data-lib-open-reader="${escapeHtml(item.id)}" class="w-full py-2.5 px-3 rounded-xl bg-gradient-to-l from-midnight via-midnight-700 to-midnight hover:opacity-95 text-gold-light text-xs font-extrabold transition flex items-center justify-center gap-2">
            📖 פתח לקריאה מלאה ${!isPrivate ? `והצטרף לדיון (${totalComments})` : ''}
          </button>

          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" data-lib-download-pdf="${escapeHtml(item.id)}" class="py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-midnight hover:text-gold-light text-midnight text-[11px] font-extrabold transition">
              הורד PDF
            </button>
            <button type="button" data-lib-download-word="${escapeHtml(item.id)}" class="py-1.5 px-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-midnight text-[11px] font-bold transition">
              הורד Word
            </button>
            <button type="button" data-lib-open-editor="${escapeHtml(item.id)}" class="py-1.5 px-2 rounded-xl bg-gold-soft hover:bg-gold/20 border border-gold-border text-midnight text-[11px] font-bold transition">
              פתח בעורך
            </button>
          </div>

          ${
            isMine
              ? `<div class="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <button type="button" data-lib-toggle-vis="${escapeHtml(item.id)}|${isPrivate ? 'public' : 'private'}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-gold-soft text-midnight font-bold transition">
                    ${isPrivate ? '🌐 פרסם לכולם' : '🔒 העבר לפרטי'}
                  </button>
                  <button type="button" data-lib-delete="${escapeHtml(item.id)}" class="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold transition">
                    🗑 מחק מסמך
                  </button>
                </div>`
              : `<div class="flex justify-end">
                  <button type="button" data-lib-report="${escapeHtml(item.id)}" class="text-[10px] text-slate-400 hover:text-red-600 transition">דווח על תוכן</button>
                </div>`
          }
        </div>
      </article>`;
    })
    .join('');
}

/* ==================== FULL-SCREEN READER & THREADED NEWS-STYLE COMMENTS ==================== */

let activeReaderItemId = null;
let replyingToComment = null;

function formatReaderBody(text) {
  return String(text || '')
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (!t) return '<div class="h-3"></div>';
      if (t.startsWith('##')) {
        return `<h3 class="font-torah text-2xl font-bold text-midnight mt-5 mb-2 border-b border-gold-border/60 pb-1">${escapeHtml(t.replace(/^#+\s*/, ''))}</h3>`;
      }
      return `<p class="font-torah text-lg leading-[1.95] text-slate-800">${escapeHtml(t)}</p>`;
    })
    .join('');
}

const AVATAR_PALETTES = [
  'bg-amber-500 text-white',
  'bg-indigo-600 text-white',
  'bg-emerald-600 text-white',
  'bg-rose-600 text-white',
  'bg-sky-600 text-white',
  'bg-purple-600 text-white',
];

function getAvatarColor(name) {
  let h = 0;
  for (const ch of String(name || 'ל')) h = (h * 31 + ch.charCodeAt(0)) % AVATAR_PALETTES.length;
  return AVATAR_PALETTES[Math.abs(h) % AVATAR_PALETTES.length];
}

function renderCommentTreeHtml(comments, itemId, isMine, parentId = null, depth = 0) {
  const children = comments.filter((c) => (c.parent_id || null) === parentId);
  if (children.length === 0) return '';

  const myId = getActiveOwnerId();
  const myPhone = (store.authUser?.phone || store.kosherAuthPhone || '').replace(/\D/g, '');
  const nowMs = Date.now();
  const depthBorders = ['border-gold/70', 'border-indigo-400/70', 'border-emerald-400/70', 'border-amber-400/70'];

  return children
    .map((c, idx) => {
      const num = c.comment_number || idx + 1;
      const dt = c.created_at ? new Date(c.created_at) : new Date();
      const ageMs = nowMs - dt.getTime();
      const timeStr = dt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      const dateStr = dt.toLocaleDateString('he-IL');
      const rawSender = c.sender_name || c.senderName || 'לומד תורה';
      const sender = escapeHtml(rawSender);
      const initial = escapeHtml(rawSender.trim().charAt(0) || 'ל');
      const body = escapeHtml(c.body_text || c.message || '');
      const isAuthor = Boolean(
        (c.author_id && (c.author_id === myId || c.author_id === store.clientId)) ||
        (myPhone && c.author_phone && c.author_phone === myPhone),
      );
      const canEdit = isAuthor && ageMs <= 60 * 1000;
      const canDelete = isMine || (isAuthor && ageMs <= 5 * 60 * 1000);
      const editSecLeft = canEdit ? Math.max(1, Math.ceil((60000 - ageMs) / 1000)) : 0;
      const indentCls =
        depth > 0
          ? `relative mr-4 sm:mr-7 pr-4 mt-2.5 before:content-[''] before:absolute before:top-0 before:right-0 before:w-3.5 before:h-7 before:border-r-2 before:border-b-2 before:${depthBorders[depth % depthBorders.length]} before:rounded-br-xl after:content-[''] after:absolute after:top-0 after:bottom-0 after:right-0 after:border-r-2 after:${depthBorders[depth % depthBorders.length]} after:opacity-45`
          : 'mt-3';
      const cardBg = depth === 0 ? 'bg-white border-slate-200' : depth === 1 ? 'bg-amber-50/45 border-gold-border/80' : 'bg-indigo-50/35 border-indigo-200/70';

      const isDeleted = Boolean(
        c.deleted ||
        c.body_text === '[תגובה זו נמחקה]' ||
        c.body_text === '[תגובה זו נמחקה ע״י מנהל]',
      );

      if (isDeleted) {
        return `<div class="${indentCls}" data-cmt-wrap="${escapeHtml(c.id)}">
          <div class="rounded-2xl bg-slate-50 border border-dashed border-slate-300 px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2 italic">
            <span>🗑️</span>
            <span>תגובה #${num} נמחקה (ההיררכיה נשמרה)</span>
          </div>
          ${renderCommentTreeHtml(comments, itemId, isMine, c.id, Math.min(depth + 1, 3))}
        </div>`;
      }

      return `<div class="${indentCls}" data-cmt-wrap="${escapeHtml(c.id)}">
        <div class="rounded-2xl ${cardBg} border p-3.5 space-y-2 text-xs shadow-xs hover:shadow-soft transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="w-7 h-7 rounded-full ${getAvatarColor(rawSender)} font-extrabold text-[11px] flex items-center justify-center shrink-0 shadow-xs">${initial}</span>
              <span class="px-2 py-0.5 rounded-lg bg-midnight text-gold-light font-mono text-[10px] font-extrabold">#${num}</span>
              ${c.page_number ? `<button type="button" data-jump-reader-page="${c.page_number}" class="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold transition">📄 עמוד ${c.page_number}</button>` : ''}
              <span class="font-extrabold text-midnight">${sender}</span>
              ${c.source_type && c.source_type !== 'text' ? '<span class="text-[10px] bg-gold-soft text-gold-amber px-1.5 py-0.5 rounded font-bold">🎙 קולי</span>' : ''}
              ${c.edited_at ? '<span class="text-[10px] text-slate-400 italic">(נערך)</span>' : ''}
            </div>
            <div class="flex items-center gap-2.5 text-[11px] text-slate-500">
              <span dir="ltr" class="font-mono text-[10px]">${timeStr} • ${dateStr}</span>
              <button type="button" data-reader-reply="${escapeHtml(c.id)}|${num}|${sender}" class="px-2 py-0.5 rounded-lg bg-gold-soft hover:bg-gold/25 text-gold-amber font-extrabold transition">↩️ השב</button>
              ${canEdit ? `<button type="button" data-reader-edit-comment="${escapeHtml(c.id)}" class="px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold transition" title="ניתן לערוך בתוך דקה מהכתיבה">✏️ ערוך (${editSecLeft}ש׳)</button>` : ''}
              ${canDelete ? `<button type="button" data-reader-del-comment="${escapeHtml(c.id)}|${escapeHtml(itemId)}" class="px-2 py-0.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 font-bold transition">🗑 מחק</button>` : ''}
            </div>
          </div>
          <p class="text-slate-800 leading-relaxed whitespace-pre-wrap text-[13px] pr-9">${body}</p>
        </div>
        ${renderCommentTreeHtml(comments, itemId, isMine, c.id, Math.min(depth + 1, 3))}
      </div>`;
    })
    .join('');
}

export function toggleReaderFullscreen() {
  const box = document.getElementById('library-reader-box');
  if (!box) return;
  if (!document.fullscreenElement) {
    box.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

export async function editReaderCommentPrompt(commentId) {
  if (!activeReaderItemId) return;
  const item = libraryItems.find((i) => i.id === activeReaderItemId);
  const cmt = item?.recentComments?.find((c) => c.id === commentId);
  if (!cmt) return;

  const nextText = window.prompt('ערוך את תגובתך (ניתן לערוך עד דקה מהכתיבה):', cmt.body_text || '');
  if (nextText === null) return;
  const clean = nextText.trim();
  if (!clean) return showToast('התגובה לא יכולה להיות ריקה', 'error');

  try {
    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'edit_note',
        commentId,
        authorId: getActiveOwnerId(),
        authorPhone: (store.authUser?.phone || store.kosherAuthPhone || '').replace(/\D/g, ''),
        message: clean,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'לא ניתן לערוך את התגובה');

    cmt.body_text = clean;
    cmt.edited_at = new Date().toISOString();
    saveLocalOverlay(libraryItems);
    const myId = getActiveOwnerId();
    const isMine = item.ownerId === myId || item.ownerId === store.clientId;
    renderReaderComments(item, isMine);
    showToast('התגובה עודכנה בהצלחה!', 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בעריכת התגובה', 'error');
  }
}

export async function openLibraryReader(itemId, { justUploaded = false } = {}) {
  let item = libraryItems.find((i) => i.id === itemId);
  if (!item) {
    await loadLibraryItems();
    item = libraryItems.find((i) => i.id === itemId);
  }
  if (!item) return;

  activeReaderItemId = item.id;
  replyingToComment = null;

  const modal = document.getElementById('library-reader-modal');
  if (!modal) return;

  const myId = getActiveOwnerId();
  const isMine = item.ownerId === myId || item.ownerId === store.clientId;
  const isPrivate = item.visibility === 'private';

  try {
    const res = await fetch(`/api/library?action=comments&itemId=${encodeURIComponent(item.id)}&page=1&limit=100`);
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data.comments)) {
      item.recentComments = data.comments;
      item.commentsCount = Math.max(Number(item.commentsCount) || 0, data.comments.length);
    }
  } catch {
    // keep cached comments
  }

  const codeLabel = `קס-${item.shortCode || 1001} (KS-${item.shortCode || 1001})`;
  const uploadBanner = document.getElementById('reader-upload-banner');
  if (uploadBanner) {
    if (justUploaded) {
      uploadBanner.classList.remove('hidden');
      uploadBanner.innerHTML = `
        <div class="rounded-2xl bg-emerald-50 border-2 border-emerald-400 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="space-y-0.5">
            <div class="font-extrabold text-emerald-900 text-sm">🎉 הקובץ הועלה בהצלחה ונפתח עבורך באוצר!</div>
            <div class="text-emerald-800">קוד למציאה מהירה באתר ובטלפון: <strong class="font-mono bg-white px-2 py-0.5 rounded border border-emerald-300 text-midnight">${codeLabel}</strong> • קטגוריה: <strong>${escapeHtml(item.category)}</strong></div>
          </div>
          <button type="button" id="btn-copy-lib-code" class="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold transition">📋 העתק קוד למציאה</button>
        </div>`;
      document.getElementById('btn-copy-lib-code')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(`קס-${item.shortCode || 1001}`);
        showToast(`הקוד קס-${item.shortCode || 1001} הועתק ללוח!`, 'success');
      });
    } else {
      uploadBanner.classList.add('hidden');
    }
  }

  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  setTxt('reader-title', item.title);
  setTxt('reader-meta', `מאת: ${item.authorName} • ${item.category} • קוד: קס-${item.shortCode || 1001}`);
  readerPages = paginateDocumentText(item.content, 420);
  readerCurrentPage = 1;
  readerFilterCommentsByPage = false;

  const pagerBar = document.getElementById('reader-pager-bar');
  if (pagerBar) pagerBar.classList.toggle('hidden', readerPages.length <= 1);
  goToReaderPage(1);

  const actionsEl = document.getElementById('reader-actions');
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button type="button" data-lib-download-pdf="${escapeHtml(item.id)}" class="px-3.5 py-2 rounded-xl bg-midnight hover:bg-midnight-700 text-gold-light text-xs font-extrabold transition">📄 הורד PDF</button>
      <button type="button" data-lib-download-word="${escapeHtml(item.id)}" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-midnight text-xs font-bold transition">📝 הורד Word</button>
      <button type="button" data-lib-open-editor="${escapeHtml(item.id)}" class="px-3.5 py-2 rounded-xl bg-gold-soft hover:bg-gold/25 border border-gold-border text-midnight text-xs font-bold transition">✏️ פתח בעורך</button>
    `;
  }

  const commentsWrap = document.getElementById('reader-comments-section');
  if (commentsWrap) {
    commentsWrap.classList.toggle('hidden', isPrivate);
  }

  renderReaderComments(item, isMine);

  const nameIn = document.getElementById('reader-comment-name');
  const loggedBadge = document.getElementById('reader-comment-logged-as');
  if (isUserLoggedIn()) {
    if (nameIn) {
      nameIn.value = store.authUser.name;
      nameIn.classList.add('hidden');
    }
    if (loggedBadge) {
      loggedBadge.textContent = `מגיב כ: ${store.authUser.name}`;
      loggedBadge.classList.remove('hidden');
    }
  } else {
    if (nameIn) {
      nameIn.value = '';
      nameIn.classList.remove('hidden');
    }
    loggedBadge?.classList.add('hidden');
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeLibraryReader() {
  const modal = document.getElementById('library-reader-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
  activeReaderItemId = null;
  replyingToComment = null;
}

export function renderReaderComments(item, isMine) {
  const listEl = document.getElementById('reader-comments-list');
  const countEl = document.getElementById('reader-comments-total');
  const replyChip = document.getElementById('reader-reply-indicator');
  if (!listEl || !item) return;

  const comments = Array.isArray(item.recentComments) ? item.recentComments : [];
  const sortedAll = [...comments].sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
  sortedAll.forEach((c, i) => {
    if (!c.comment_number) c.comment_number = i + 1;
  });

  // Render gold comment-dot badges on pages that have comments!
  const dotsEl = document.getElementById('reader-page-comment-dots');
  if (dotsEl) {
    const pagesWithCmts = Array.from(new Set(sortedAll.filter((c) => !c.deleted && c.page_number).map((c) => c.page_number))).sort((a, b) => a - b);
    dotsEl.innerHTML = pagesWithCmts.length
      ? `<span>הערות בעמודים:</span> ${pagesWithCmts
          .slice(0, 8)
          .map(
            (p) =>
              `<button type="button" data-jump-reader-page="${p}" class="px-1.5 py-0.5 rounded bg-gold-soft border border-gold text-midnight hover:bg-gold hover:text-white transition">• עמ׳ ${p}</button>`,
          )
          .join('')}`
      : '';
  }

  const scopeBtn = document.getElementById('btn-reader-cmt-scope');
  if (scopeBtn) {
    scopeBtn.classList.toggle('hidden', readerPages.length <= 1);
    scopeBtn.textContent = readerFilterCommentsByPage
      ? `💬 הצג את כל התגובות (${sortedAll.length})`
      : `📄 סנן לעמוד ${readerCurrentPage} בלבד`;
  }

  const sorted =
    readerFilterCommentsByPage && readerPages.length > 1
      ? sortedAll.filter((c) => Number(c.page_number) === readerCurrentPage)
      : sortedAll;

  if (countEl) {
    countEl.textContent =
      readerFilterCommentsByPage && readerPages.length > 1
        ? `${sorted.length} תגובות בעמוד ${readerCurrentPage}`
        : `סה״כ ${sorted.length} תגובות בעמוד זה`;
  }

  if (replyChip) {
    if (replyingToComment) {
      replyChip.classList.remove('hidden');
      replyChip.innerHTML = `<span>↩️ משיב לתגובה <strong>#${replyingToComment.number}</strong> של <strong>${escapeHtml(replyingToComment.senderName)}</strong></span>
        <button type="button" id="btn-cancel-reply" class="text-red-600 font-bold hover:underline mr-2">בטל</button>`;
      document.getElementById('btn-cancel-reply')?.addEventListener('click', () => {
        replyingToComment = null;
        renderReaderComments(item, isMine);
      });
    } else {
      replyChip.classList.add('hidden');
    }
  }

  if (sorted.length === 0) {
    listEl.innerHTML = '<div class="text-xs text-slate-400 text-center py-6 bg-alabaster rounded-2xl border border-slate-200">עדיין אין תגובות בעמוד זה. היה הראשון להגיב ולהתחיל דיון!</div>';
    return;
  }

  listEl.innerHTML = renderCommentTreeHtml(sorted, item.id, isMine, null, 0);
}

export function setReaderReplyTarget(commentId, number, senderName) {
  replyingToComment = { id: commentId, number, senderName };
  const item = libraryItems.find((i) => i.id === activeReaderItemId);
  if (item) {
    const myId = getActiveOwnerId();
    const isMine = item.ownerId === myId || item.ownerId === store.clientId;
    renderReaderComments(item, isMine);
  }
  document.getElementById('reader-comment-msg')?.focus();
}

export async function submitReaderComment(ev) {
  ev?.preventDefault();
  if (!activeReaderItemId) return;
  const senderName = document.getElementById('reader-comment-name')?.value?.trim() || store.authUser?.name || 'לומד תורה';
  const msgIn = document.getElementById('reader-comment-msg');
  const message = msgIn?.value?.trim();
  if (!message) {
    showToast('אנא כתוב תגובה לפני השליחה', 'error');
    return;
  }

  const item = libraryItems.find((i) => i.id === activeReaderItemId);
  if (!item) return;

  const parentId = replyingToComment?.id || null;
  const myId = getActiveOwnerId();
  const myPhone = (store.authUser?.phone || store.kosherAuthPhone || '').replace(/\D/g, '');
  let newCmt = {
    id: `cmt_${Date.now().toString(36)}`,
    item_id: item.id,
    parent_id: parentId,
    comment_number: (item.recentComments?.length || 0) + 1,
    author_id: myId,
    author_phone: myPhone,
    sender_name: senderName,
    body_text: message,
    source_type: 'text',
    created_at: new Date().toISOString(),
  };

  const submitBtn = document.getElementById('btn-submit-reader-comment');
  const origBtnHtml = submitBtn?.innerHTML || 'פרסם תגובה';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-80', 'cursor-wait');
    submitBtn.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin inline-block ml-1.5" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle><path class="opacity-85" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"></path></svg>שולח תגובה...`;
  }

  try {
    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'note',
        id: item.id,
        senderName,
        authorId: myId,
        authorPhone: myPhone,
        message,
        parentId,
        pageNumber: readerPages.length > 1 ? readerCurrentPage : null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'שגיאה בשליחת התגובה');
    if (data.comment) newCmt = data.comment;
    if (typeof data.commentsCount === 'number') {
      item.commentsCount = data.commentsCount;
    }
  } catch (err) {
    showToast(err.message || 'שגיאה בשליחת תגובה', 'error');
    return;
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-80', 'cursor-wait');
      submitBtn.innerHTML = origBtnHtml;
    }
  }

  item.recentComments = [...(item.recentComments || []).filter((c) => c.item_id === item.id && c.id !== newCmt.id), newCmt];
  item.commentsCount = Math.max(Number(item.commentsCount) || 0, item.recentComments.length);
  replyingToComment = null;
  if (msgIn) msgIn.value = '';
  saveLocalOverlay(libraryItems);
  renderLibraryGrid();

  const isMine = item.ownerId === myId || item.ownerId === store.clientId;
  renderReaderComments(item, isMine);
  showToast(`תגובה #${newCmt.comment_number} נשמרה בהצלחה! (ניתן לערוך תוך דקה ולמחוק תוך 5 דקות)`, 'success');
}

export async function deleteReaderComment(commentId, itemId) {
  await deleteLibraryComment(commentId, itemId);
  const item = libraryItems.find((i) => i.id === itemId);
  if (item && activeReaderItemId === itemId) {
    const myId = getActiveOwnerId();
    const isMine = item.ownerId === myId || item.ownerId === store.clientId;
    renderReaderComments(item, isMine);
  }
}

async function incrementDownloadCounter(id) {
  const item = libraryItems.find((i) => i.id === id);
  if (!item) return;
  item.downloads = (Number(item.downloads) || 0) + 1;
  saveLocalOverlay(libraryItems);
  const counterEl = document.querySelector(`[data-lib-dl-count="${CSS.escape(id)}"]`);
  if (counterEl) counterEl.textContent = String(item.downloads);

  fetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'download', id }),
  }).catch(() => {});
}

export async function downloadLibraryItemPdf(id) {
  const item = libraryItems.find((i) => i.id === id);
  if (!item) return;
  generateRealTorahPdf({
    title: item.title,
    text: item.content,
    layout: item.category === 'עלוני שבת' ? 'alon' : 'sefer',
    parasha: item.category || 'אוצר הקהילה',
    author: item.authorName || '',
  });
  await incrementDownloadCounter(id);
  showToast(`נפתח קובץ ה-PDF המעוצב של "${item.title}" להורדה והדפסה!`, 'success');
}

export async function downloadLibraryItemWord(id) {
  const item = libraryItems.find((i) => i.id === id);
  if (!item) return;

  const paragraphs = String(item.content || '')
    .split(/\n+/)
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      if (t.startsWith('##')) return `<h2>${escapeHtml(t.replace(/^#+\s*/, ''))}</h2>`;
      return `<p>${escapeHtml(t)}</p>`;
    })
    .filter(Boolean)
    .join('\n');

  const docHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' dir='rtl' lang='he'>
    <head><meta charset='utf-8'><title>${escapeHtml(item.title)}</title>
    <style>
      body { font-family: 'Frank Ruhl Libre', 'David', serif; direction: rtl; text-align: justify; line-height: 1.85; color: #0B132B; }
      h1 { color: #0B132B; border-bottom: 2pt solid #C6922E; padding-bottom: 6pt; text-align: center; }
      h2 { color: #0B132B; background: #FDF8EE; border-right: 4pt solid #C6922E; padding: 4pt 10pt; }
      p { font-size: 13.5pt; margin-bottom: 9pt; }
    </style></head>
    <body>
      <div style="color:#C6922E;font-weight:bold;">בס"ד • אוצר הקהילה</div>
      <h1>${escapeHtml(item.title)}</h1>
      <div style="text-align:center;font-size:11pt;color:#475569;margin-bottom:14pt;">מאת: ${escapeHtml(item.authorName)} | ${escapeHtml(item.category)}</div>
      ${paragraphs}
    </body></html>`;

  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${item.title.replace(/[^\u0590-\u05FFa-zA-Z0-9_-]/g, '_').slice(0, 50)}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  await incrementDownloadCounter(id);
  showToast(`הקובץ "${item.title}" ירד כ-Word מעומד!`, 'success');
}

export async function deleteLibraryItemWithConfirm(id) {
  const item = libraryItems.find((i) => i.id === id);
  if (!item) return;
  const ok = window.confirm(`האם אתה בטוח שברצונך למחוק לצמיתות את המסמך "${item.title}"?\nפעולה זו אינה הפיכה.`);
  if (!ok) return;

  const ownerId = getActiveOwnerId();
  libraryItems = libraryItems.filter((i) => i.id !== id);
  saveLocalOverlay(libraryItems);
  renderLibraryGrid();

  try {
    await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id, ownerId }),
    });
  } catch {
    // already removed locally
  }
  showToast('המסמך נמחק בהצלחה.', 'info');
}

export async function toggleLibraryItemVisibility(id, nextVisibility) {
  const item = libraryItems.find((i) => i.id === id);
  if (!item) return;
  const ownerId = getActiveOwnerId();
  item.visibility = nextVisibility;
  saveLocalOverlay(libraryItems);
  renderLibraryGrid();

  fetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'toggle_visibility', id, ownerId, visibility: nextVisibility }),
  }).catch(() => {});

  showToast(
    nextVisibility === 'public' ? 'המסמך פורסם לכולם באוצר הקהילה!' : 'המסמך הועבר לאוצר האישי (פרטי).',
    'success',
  );
}

export async function submitLibraryNote(id, senderName, message) {
  const cleanMsg = String(message || '').trim().slice(0, 400);
  if (!cleanMsg) {
    showToast('כתוב תגובה קצרה (עד 400 תווים) לפני השליחה', 'info');
    return;
  }
  const cleanSender = String(senderName || '').trim() || store.authUser?.name || 'לומד תורה';

  const commentObj = {
    id: `cmt_${Date.now().toString(36)}`,
    item_id: id,
    sender_name: cleanSender,
    body_text: cleanMsg,
    source_type: 'text',
    created_at: new Date().toISOString(),
  };

  const item = libraryItems.find((i) => i.id === id);
  if (item) {
    item.recentComments = [commentObj, ...(item.recentComments || [])];
    item.commentsCount = (Number(item.commentsCount) || 0) + 1;
    saveLocalOverlay(libraryItems);
    renderLibraryGrid();
  }

  try {
    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'note', id, senderName: cleanSender, message: cleanMsg }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && data.error) {
      showToast(data.error, 'error');
      return;
    }
  } catch {
    // saved locally
  }
  showToast('התגובה פורסמה בהצלחה!', 'success');
}

export async function toggleVoiceCommentRecording(itemId) {
  if (voiceRecorder && voiceRecordingItemId === itemId) {
    voiceRecorder.stop();
    return;
  }
  if (voiceRecorder) {
    voiceRecorder.stop();
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    voiceChunks = [];
    voiceSeconds = 0;
    voiceRecordingItemId = itemId;
    voiceRecorder = new MediaRecorder(stream);

    voiceRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) voiceChunks.push(e.data);
    };

    voiceRecorder.onstop = async () => {
      clearInterval(voiceTimer);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(voiceChunks, { type: voiceRecorder?.mimeType || 'audio/webm' });
      const recDuration = Math.max(1, voiceSeconds);
      const targetId = voiceRecordingItemId;
      voiceRecorder = null;
      voiceRecordingItemId = null;
      renderLibraryGrid();

      showToast('מתמלל את התגובה הקולית ושומר תחת המסמך...', 'info');
      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await fetch('/api/voice-comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'voice_web',
            itemId: targetId,
            senderName: store.authUser?.name || 'מאזין (קולי)',
            audioBase64,
            mimeType: blob.type || 'audio/webm',
            durationSec: recDuration,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה בתמלול התגובה הקולית');

        const item = libraryItems.find((i) => i.id === targetId);
        if (item && data.comment) {
          item.recentComments = [data.comment, ...(item.recentComments || [])];
          item.commentsCount = (Number(item.commentsCount) || 0) + 1;
          saveLocalOverlay(libraryItems);
          renderLibraryGrid();
        }
        showToast('התגובה הקולית תומללה ונוספה בהצלחה (זמינה למפרסם באתר ובטלפון)!', 'success');
      } catch (err) {
        showToast(err.message || 'לא ניתן לשלוח תגובה קולית כרגע', 'error');
      }
    };

    voiceRecorder.start();
    renderLibraryGrid();
    showToast(`מקליט תגובה קולית (עד ${MAX_VOICE_SEC} שניות). לחץ שוב לעצירה ושליחה.`, 'info');

    voiceTimer = setInterval(() => {
      voiceSeconds++;
      renderLibraryGrid();
      if (voiceSeconds >= MAX_VOICE_SEC && voiceRecorder && voiceRecorder.state !== 'inactive') {
        voiceRecorder.stop();
      }
    }, 1000);
  } catch {
    showToast('לא ניתן לגשת למיקרופון. אשר הרשאה או כתוב תגובה בטקסט.', 'error');
  }
}

export async function deleteLibraryComment(commentId, itemId) {
  if (!window.confirm('למחוק תגובה זו?')) return;
  try {
    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_note',
        commentId,
        itemId,
        ownerId: getActiveOwnerId(),
        authorId: getActiveOwnerId(),
        authorPhone: (store.authUser?.phone || store.kosherAuthPhone || '').replace(/\D/g, ''),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showToast(data.error || 'לא ניתן למחוק תגובה זו (ייתכן שחלפו 5 דקות)', 'error');
      return;
    }
    const item = libraryItems.find((i) => i.id === itemId);
    if (item) {
      // Soft-delete locally so thread hierarchy stays intact and placeholder renders immediately!
      const targetCmt = (item.recentComments || []).find((c) => c.id === commentId);
      if (targetCmt) {
        targetCmt.deleted = true;
        targetCmt.body_text = '[תגובה זו נמחקה]';
      }
      item.commentsCount =
        typeof data.commentsCount === 'number'
          ? data.commentsCount
          : (item.recentComments || []).filter((c) => !c.deleted).length;
      saveLocalOverlay(libraryItems);
      renderLibraryGrid();
    }
    showToast('התגובה נמחקה.', 'info');
  } catch {
    showToast('שגיאה במחיקת התגובה', 'error');
  }
}

export async function loadMoreComments(itemId) {
  try {
    const res = await fetch(`/api/library?action=comments&itemId=${encodeURIComponent(itemId)}&page=1&limit=30`);
    const data = await res.json().catch(() => ({}));
    const item = libraryItems.find((i) => i.id === itemId);
    if (item && Array.isArray(data.comments)) {
      item.recentComments = data.comments;
      renderLibraryGrid();
    }
  } catch {
    // ignore
  }
}

export async function reportLibraryItem(id) {
  if (!window.confirm('לדווח להנהלה על תוכן לא מתאים במסמך זה?')) return;
  fetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'report', id }),
  }).catch(() => {});
  showToast('הדיווח נשלח לבדיקת ההנהלה. תודה!', 'info');
}

export function openPublishToLibraryModal({ prefillFromEditor = false, prefillFromAlon = false } = {}) {
  const modal = document.getElementById('library-upload-modal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');

  const authorEl = document.getElementById('lib-up-author');
  if (authorEl && !authorEl.value && store.authUser?.name) {
    authorEl.value = store.authUser.name;
  }

  if (prefillFromEditor) {
    const { title, text } = getEditorDoc();
    const titleEl = document.getElementById('lib-up-title');
    const contentEl = document.getElementById('lib-up-content');
    if (titleEl && title) titleEl.value = title;
    if (contentEl && text) contentEl.value = text;
  }

  if (prefillFromAlon) {
    const cfg = store.alonConfig || {};
    const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
    const textParts = blocks
      .filter((b) => b.content || b.title)
      .map((b) => `${b.title ? `## ${b.title}\n` : ''}${b.content || ''}`.trim())
      .filter(Boolean);
    const titleEl = document.getElementById('lib-up-title');
    const catEl = document.getElementById('lib-up-category');
    const contentEl = document.getElementById('lib-up-content');
    if (titleEl) titleEl.value = `${cfg.newsletterName || 'עלון שבת'} - ${store.parashaLabel || 'פרשת השבוע'}`;
    if (catEl) {
      catEl.value = 'עלוני שבת';
      catEl.disabled = true;
    }
    if (contentEl) {
      contentEl.value = textParts.join('\n\n') || 'עלון שבת קהילתי מוכן להפצה';
      contentEl.classList.add('hidden');
    }
    let badge = document.getElementById('lib-up-alon-auto-badge');
    if (!badge && contentEl?.parentElement) {
      badge = document.createElement('div');
      badge.id = 'lib-up-alon-auto-badge';
      badge.className = 'p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-xs';
      badge.textContent = '✓ קובץ העלון המוכן נאסף אוטומטית מהסטודיו! ניתן גם לטעון קובץ מקומי מהמחשב בלחיצה על "+ טען מקובץ".';
      contentEl.parentElement.appendChild(badge);
    }
    badge?.classList.remove('hidden');
  } else {
    const catEl = document.getElementById('lib-up-category');
    const contentEl = document.getElementById('lib-up-content');
    if (catEl) catEl.disabled = false;
    contentEl?.classList.remove('hidden');
    document.getElementById('lib-up-alon-auto-badge')?.classList.add('hidden');
  }
}

export function closePublishToLibraryModal() {
  const modal = document.getElementById('library-upload-modal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export async function handleLibraryFileImport(file) {
  if (!file) return;
  const contentEl = document.getElementById('lib-up-content');
  const titleEl = document.getElementById('lib-up-title');
  const statusEl = document.getElementById('lib-up-file-status');
  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  pendingUploadFileMeta = { fileName: file.name, fileSizeBytes: file.size, largeFilePaid: false };

  if (statusEl) {
    statusEl.classList.remove('hidden');
    if (file.size > 5 * 1024 * 1024) {
      const fee = file.size > 25 * 1024 * 1024 ? 12 : 5;
      statusEl.innerHTML = `📦 קובץ נטען: <strong>${escapeHtml(file.name)}</strong> (${sizeMb}MB). קובץ מעל 5MB דורש תשלום אחסון חד-פעמי מזערי של <strong>₪${fee}</strong> לפני פרסום + סריקה מהירה.`;
    } else {
      statusEl.innerHTML = `✓ קובץ נטען: <strong>${escapeHtml(file.name)}</strong> (${sizeMb}MB - חינם!) • יעבור סריקת התאמה תורנית זריזה בפרסום.`;
    }
  }

  try {
    let text = '';
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docx') && window.mammoth) {
      const buf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      text = res.value || '';
    } else if (lower.endsWith('.pdf')) {
      const raw = await file.text();
      const readable = raw.replace(/[^\u0590-\u05FFa-zA-Z0-9\s.,:;"'()\-?!\n]/g, ' ').replace(/\s{2,}/g, ' ').trim();
      text = readable.length > 60 ? readable : `מסמך PDF תורני: ${file.name} (${sizeMb}MB).`;
    } else {
      text = await file.text();
    }
    if (contentEl) contentEl.value = text.trim();
    if (titleEl && !titleEl.value.trim()) {
      titleEl.value = file.name.replace(/\.[^/.]+$/, '');
    }
    showToast('הקובץ נטען ומוכן לסריקה ופרסום באוצר!', 'success');
  } catch {
    showToast('לא ניתן לקרוא קובץ זה אוטומטית. הדבק את הטקסט ישירות בתיבה.', 'error');
  }
}

export async function publishToCommunityLibrary(ev) {
  ev?.preventDefault();
  const title = document.getElementById('lib-up-title')?.value?.trim();
  const category = document.getElementById('lib-up-category')?.value || 'סיכומי שיעורים';
  const topic = document.getElementById('lib-up-topic')?.value?.trim() || '';
  const authorName = document.getElementById('lib-up-author')?.value?.trim() || store.authUser?.name || 'לומד תורה';
  const summary = document.getElementById('lib-up-summary')?.value?.trim() || '';
  const content = document.getElementById('lib-up-content')?.value?.trim();
  const visibility = document.getElementById('lib-up-visibility')?.value === 'private' ? 'private' : 'public';

  if (!title || !content) {
    showToast('אנא מלא כותרת ותוכן להעלאה', 'error');
    return;
  }

  if (visibility === 'private' && !isUserLoggedIn()) {
    openAuthGateModal({ reason: 'כדי לשמור מסמך באוצר האישי הפרטי שלך, התחבר תחילה למערכת.' });
    return;
  }

  // Handle minimal one-time fee for heavy files (> 5MB)
  if (pendingUploadFileMeta.fileSizeBytes > 5 * 1024 * 1024 && !pendingUploadFileMeta.largeFilePaid) {
    const fee = pendingUploadFileMeta.fileSizeBytes > 25 * 1024 * 1024 ? 12 : 5;
    if (!window.confirm(`קובץ זה גדול מ-5MB ודורש תשלום אחסון חד-פעמי מזערי של ₪${fee}. האם לאשר תשלום ₪${fee} ולהמשיך בסריקה ופרסום?`)) {
      return;
    }
    pendingUploadFileMeta.largeFilePaid = true;
    store.totalPaidIls = (Number(store.totalPaidIls) || 0) + fee;
  }

  const ownerId = getActiveOwnerId();
  const ownerPhone = store.authUser?.phone || store.kosherAuthPhone || '';
  showToast('סורק פורמט ותוכן תורני במהירות...', 'info');

  let publishedItem = null;
  try {
    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'publish',
        title,
        category,
        topic,
        authorName,
        ownerId,
        ownerPhone,
        visibility,
        summary,
        content,
        fileName: pendingUploadFileMeta.fileName,
        fileSizeBytes: pendingUploadFileMeta.fileSizeBytes,
        largeFilePaid: pendingUploadFileMeta.largeFilePaid,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showToast(data.error || 'הקובץ נדחה בבדיקת ההתאמה לאוצר', 'error');
      return;
    }
    publishedItem = data.item;
  } catch {
    showToast('שגיאת תקשורת בפרסום הקובץ. נסה שוב.', 'error');
    return;
  }

  pendingUploadFileMeta = { fileName: '', fileSizeBytes: 0, largeFilePaid: false };
  document.getElementById('lib-up-file-status')?.classList.add('hidden');

  libraryItems = [publishedItem, ...libraryItems];
  saveLocalOverlay(libraryItems);
  closePublishToLibraryModal();
  renderLibraryGrid();

  ['lib-up-title', 'lib-up-topic', 'lib-up-summary', 'lib-up-content'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  showToast(
    visibility === 'private'
      ? `המסמך נשמר באוצר האישי שלך! קוד: קס-${publishedItem.shortCode}`
      : `זכות הרבים! המסמך פורסם באוצר (קוד למציאה: קס-${publishedItem.shortCode}). מועבר ישירות לעמוד המסמך...`,
    'success',
  );

  // Redirect directly to Library view and open the newly uploaded file in the full-screen reader!
  document.dispatchEvent(new CustomEvent('app:navigate-view', { detail: { view: 'library' } }));
  setTimeout(() => {
    openLibraryReader(publishedItem.id, { justUploaded: true });
  }, 120);
}

export function getLibraryItemById(id) {
  return libraryItems.find((i) => i.id === id) || null;
}
