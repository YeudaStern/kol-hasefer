/**
 * Kol HaSefer AI - Modular Application Bootstrap & Event Router.
 */

import { loadState, persistState, store, updateBalanceUI } from './state/store.js';
import { renderParashaBar, updateParashaLabel } from './ui/parasha-bar.js';
import { showToast } from './ui/toast.js';
import {
  clearAudioSelection,
  loadAudioFile,
  loadSampleAudioTranscript,
  runRealAudioTranscription,
  selectPronunciation,
  toggleAudioRecording,
} from './modules/audio-studio.js';
import { clearOcrSelection, loadOcrFile, runRealHandwritingOCR } from './modules/ocr-studio.js';
import {
  changeEditorFontSize,
  clearEditor,
  extractAndRenderSefariaLinks,
  runAiTextTransform,
  saveCurrentToHistory,
  setEditorContent,
  updateEditorStats,
} from './modules/torah-editor.js';
import {
  addGlossaryTerm,
  removeGlossaryTerm,
  renderProfileGlossaryUI,
  selectTorahStyle,
} from './modules/profile-glossary.js';
import {
  deleteHistoryRecord,
  renderHistoryDrawer,
  toggleHistoryDrawer,
} from './modules/history-drawer.js';
import {
  disconnectKosherPhone,
  registerKosherPhone,
  renderKosherUI,
  simulateIncomingKosherRecording,
} from './modules/kosher-phone.js';
import {
  closeCheckoutModal,
  completeMockCheckout,
  openCheckoutModal,
  switchPaymentTab,
} from './modules/pricing.js';
import {
  addAlonImageBlock,
  addCustomAiSection,
  addManualReadyArticle,
  advanceAlonToNextWeek,
  applyInspirationPreset,
  clearAlonLogo,
  closeAlonLivePreview,
  closeInspirationModal,
  exportApprovedAlonPdf,
  generateFullAlonDraft,
  gotoInspirationModalPage,
  handleAlonLogoUpload,
  openAlonLivePreview,
  openInspirationModal,
  regenerateSingleAlonSection,
  removeCustomAiSection,
  renderAlonBuilderUI,
  renderGeneratedAlonSections,
  reorderAlonSection,
  resetAlonColorsToTemplate,
  stepInspirationModalPage,
  syncAlonFormToStore,
  updateAlonCustomColor,
} from './modules/alon-builder.js';
import {
  closePdfModal,
  confirmGeneratePdf,
  copyEditorText,
  exportToTxt,
  exportToWord,
  openPdfModal,
  sendViaEmail,
  sendViaWhatsApp,
} from './services/delivery.js';

function switchView(viewName) {
  store.activeView = viewName;
  ['home', 'studio', 'alon-pro', 'kosher-phone', 'pricing'].forEach((v) => {
    document.getElementById(`view-${v}`)?.classList.toggle('hidden', v !== viewName);
  });

  document.querySelectorAll('.nav-pill').forEach((btn) => {
    const active = btn.getAttribute('data-nav') === viewName;
    btn.className = active
      ? 'nav-pill px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 bg-white text-midnight shadow-sm'
      : 'nav-pill px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 text-slate-600 hover:text-midnight';
  });

  if (viewName === 'alon-pro') {
    renderAlonBuilderUI();
  }

  document.getElementById('mobile-menu')?.classList.add('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchStudioTab(tab) {
  store.studioTab = tab;
  ['audio', 'ocr', 'profile'].forEach((t) => {
    document.getElementById(`panel-${t}`)?.classList.toggle('hidden', t !== tab);
  });

  document.querySelectorAll('.studio-tab').forEach((btn) => {
    const active = btn.getAttribute('data-studio-tab') === tab;
    btn.className = active
      ? 'studio-tab py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold bg-white text-midnight shadow-sm flex items-center justify-center gap-1.5 transition'
      : 'studio-tab py-2.5 px-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 flex items-center justify-center gap-1.5 transition';
  });
}

function setQualityMode(mode) {
  store.qualityMode = mode;
  persistState();
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    const active = btn.getAttribute('data-quality') === mode;
    btn.className = active
      ? 'px-2.5 py-1 rounded-lg text-xs font-bold bg-midnight text-gold-light transition'
      : 'px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition';
  });
  showToast(
    mode === 'high' ? 'מצב דיוק Pro הופעל (איכות מירבית לכתבי יד ומקורות)' : 'מצב חכם ומהיר הופעל',
    'info',
  );
}

function applyAccessibility() {
  document.body.classList.toggle('a11y-large-text', Boolean(store.largeText));
  document.body.classList.toggle('a11y-high-contrast', Boolean(store.highContrast));
}

function setupDropzone(el, onFile) {
  if (!el) return;
  ['dragenter', 'dragover'].forEach((ev) => {
    el.addEventListener(ev, (e) => {
      e.preventDefault();
      el.classList.add('dropzone-active');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    el.addEventListener(ev, (e) => {
      e.preventDefault();
      el.classList.remove('dropzone-active');
    });
  });
  el.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) onFile(file);
  });
}

function bindAlonBuilderEvents() {
  // Auto-save form inputs
  document.querySelectorAll('.alon-sync').forEach((el) => {
    el.addEventListener('change', syncAlonFormToStore);
    el.addEventListener('blur', syncAlonFormToStore);
  });

  // Inspiration presets -> open floating multi-page showcase modal!
  document.getElementById('alon-inspiration-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-alon-preset]');
    if (btn) openInspirationModal(btn.getAttribute('data-alon-preset'));
  });
  document.getElementById('btn-close-inspo-modal')?.addEventListener('click', closeInspirationModal);
  document.getElementById('btn-inspo-prev')?.addEventListener('click', () => stepInspirationModalPage(-1));
  document.getElementById('btn-inspo-next')?.addEventListener('click', () => stepInspirationModalPage(1));
  document.getElementById('inspo-page-pills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-inspo-goto]');
    if (pill) gotoInspirationModalPage(pill.getAttribute('data-inspo-goto'));
  });
  document.getElementById('btn-inspo-apply-design')?.addEventListener('click', () => {
    applyInspirationPreset(null, { includeSampleContent: false });
  });
  document.getElementById('btn-inspo-apply-full')?.addEventListener('click', () => {
    applyInspirationPreset(null, { includeSampleContent: true });
  });

  // Template selection (delegated)
  document.getElementById('alon-templates-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-alon-template]');
    if (!btn) return;
    store.alonConfig.templateId = btn.getAttribute('data-alon-template');
    store.alonConfig.customColors = { primary: '', accent: '', accentSoft: '' };
    persistState();
    renderAlonBuilderUI();
  });

  // Page count selection (1 to 6)
  document.querySelectorAll('[data-alon-pages]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Math.max(1, Math.min(6, Number(btn.getAttribute('data-alon-pages')) || 4));
      store.alonConfig.pageCount = n;
      (store.alonConfig.generatedSections || []).forEach((s) => {
        if (s.page > n) s.page = n;
      });
      persistState();
      renderAlonBuilderUI();
    });
  });

  // Sections checkbox toggles & remove custom section (delegated)
  const secPicker = document.getElementById('alon-sections-picker');
  secPicker?.addEventListener('change', (e) => {
    const input = e.target.closest('[data-alon-section-toggle]');
    if (!input) return;
    const id = input.getAttribute('data-alon-section-toggle');
    const set = new Set(store.alonConfig.selectedSections || []);
    if (input.checked) set.add(id);
    else set.delete(id);
    store.alonConfig.selectedSections = Array.from(set);
    persistState();
    renderAlonBuilderUI();
  });
  secPicker?.addEventListener('click', (e) => {
    const rem = e.target.closest('[data-remove-custom-sec]');
    if (rem) removeCustomAiSection(rem.getAttribute('data-remove-custom-sec'));
  });

  // Add free-text custom AI section
  document.getElementById('btn-add-custom-sec')?.addEventListener('click', () => {
    addCustomAiSection(
      document.getElementById('alon-custom-sec-name')?.value,
      document.getElementById('alon-custom-sec-guide')?.value,
    );
  });

  // Add ready-made manual article
  document.getElementById('btn-toggle-manual-article')?.addEventListener('click', () => {
    document.getElementById('alon-manual-article-box')?.classList.toggle('hidden');
  });
  document.getElementById('btn-cancel-manual-article')?.addEventListener('click', () => {
    document.getElementById('alon-manual-article-box')?.classList.add('hidden');
  });
  document.getElementById('btn-add-manual-article')?.addEventListener('click', () => {
    addManualReadyArticle({
      tag: document.getElementById('manual-art-tag')?.value,
      title: document.getElementById('manual-art-title')?.value,
      content: document.getElementById('manual-art-body')?.value,
      page: document.getElementById('manual-art-page')?.value,
    });
  });

  // Add draggable Image Block
  document.getElementById('btn-toggle-alon-image')?.addEventListener('click', () => {
    document.getElementById('alon-image-block-box')?.classList.toggle('hidden');
  });
  document.getElementById('btn-cancel-alon-image')?.addEventListener('click', () => {
    document.getElementById('alon-image-block-box')?.classList.add('hidden');
  });
  document.getElementById('btn-add-alon-image')?.addEventListener('click', () => {
    addAlonImageBlock({
      file: document.getElementById('alon-img-block-file')?.files?.[0],
      title: document.getElementById('alon-img-block-caption')?.value,
      page: document.getElementById('alon-img-block-page')?.value,
      imageSize: document.getElementById('alon-img-block-size')?.value,
      imageAlign: document.getElementById('alon-img-block-align')?.value,
    });
  });

  // Live Color Customizer
  document.getElementById('alon-color-primary')?.addEventListener('input', (e) => {
    updateAlonCustomColor('primary', e.target.value);
  });
  document.getElementById('alon-color-accent')?.addEventListener('input', (e) => {
    updateAlonCustomColor('accent', e.target.value);
  });
  document.getElementById('alon-color-soft')?.addEventListener('input', (e) => {
    updateAlonCustomColor('accentSoft', e.target.value);
  });
  document.getElementById('btn-alon-reset-colors')?.addEventListener('click', resetAlonColorsToTemplate);

  // Live Preview Modal
  document.getElementById('btn-preview-alon-live')?.addEventListener('click', openAlonLivePreview);
  document.getElementById('btn-preview-alon-live-2')?.addEventListener('click', openAlonLivePreview);
  document.getElementById('btn-close-alon-preview')?.addEventListener('click', closeAlonLivePreview);
  document.getElementById('btn-modal-export-alon-pdf')?.addEventListener('click', exportApprovedAlonPdf);

  // Logo upload
  document.getElementById('alon-logo-input')?.addEventListener('change', (e) => {
    handleAlonLogoUpload(e.target.files?.[0]);
  });
  document.getElementById('btn-alon-clear-logo')?.addEventListener('click', clearAlonLogo);

  // Generate, export & next week
  document.getElementById('btn-generate-alon')?.addEventListener('click', generateFullAlonDraft);
  document.getElementById('btn-export-alon-pdf')?.addEventListener('click', exportApprovedAlonPdf);
  document.getElementById('btn-alon-next-week')?.addEventListener('click', advanceAlonToNextWeek);

  // Per-section review/edit/approve/reorder/delete/regenerate (delegated)
  const reviewContainer = document.getElementById('alon-review-container');
  reviewContainer?.addEventListener('click', (e) => {
    const approveBtn = e.target.closest('[data-alon-approve]');
    if (approveBtn) {
      const idx = Number(approveBtn.getAttribute('data-alon-approve'));
      const sec = store.alonConfig.generatedSections?.[idx];
      if (sec) {
        sec.approved = !sec.approved;
        persistState();
        renderGeneratedAlonSections();
      }
      return;
    }

    const delBtn = e.target.closest('[data-alon-delete]');
    if (delBtn) {
      const idx = Number(delBtn.getAttribute('data-alon-delete'));
      store.alonConfig.generatedSections.splice(idx, 1);
      persistState();
      renderGeneratedAlonSections();
      showToast('המדור הוסר מהעלון', 'info');
      return;
    }

    const reorderBtn = e.target.closest('[data-alon-reorder]');
    if (reorderBtn) {
      const [idxStr, dir] = reorderBtn.getAttribute('data-alon-reorder').split('|');
      reorderAlonSection(Number(idxStr), dir);
      return;
    }

    const regenBtn = e.target.closest('[data-alon-regen]');
    if (regenBtn) {
      const idx = Number(regenBtn.getAttribute('data-alon-regen'));
      regenerateSingleAlonSection(idx);
    }
  });

  reviewContainer?.addEventListener('change', (e) => {
    const pageSel = e.target.closest('[data-alon-move-page]');
    if (pageSel) {
      const idx = Number(pageSel.getAttribute('data-alon-move-page'));
      const newPage = Number(pageSel.value);
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].page = newPage;
        persistState();
        renderGeneratedAlonSections();
        showToast(`המדור הועבר לעמוד ${newPage}`, 'info');
      }
      return;
    }

    const layoutSel = e.target.closest('[data-alon-layout-style]');
    if (layoutSel) {
      const idx = Number(layoutSel.getAttribute('data-alon-layout-style'));
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].layoutStyle = layoutSel.value;
        persistState();
        renderGeneratedAlonSections();
      }
      return;
    }

    const imgSizeSel = e.target.closest('[data-alon-img-size]');
    if (imgSizeSel) {
      const idx = Number(imgSizeSel.getAttribute('data-alon-img-size'));
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].imageSize = imgSizeSel.value;
        persistState();
        showToast('גודל התמונה עודכן!', 'info');
      }
      return;
    }

    const imgAlignSel = e.target.closest('[data-alon-img-align]');
    if (imgAlignSel) {
      const idx = Number(imgAlignSel.getAttribute('data-alon-img-align'));
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].imageAlign = imgAlignSel.value;
        persistState();
      }
    }
  });

  reviewContainer?.addEventListener('input', (e) => {
    const titleEl = e.target.closest('[data-alon-edit-title]');
    if (titleEl) {
      const idx = Number(titleEl.getAttribute('data-alon-edit-title'));
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].title = titleEl.value;
        persistState();
      }
      return;
    }
    const bodyEl = e.target.closest('[data-alon-edit-body]');
    if (bodyEl) {
      const idx = Number(bodyEl.getAttribute('data-alon-edit-body'));
      if (store.alonConfig.generatedSections?.[idx]) {
        store.alonConfig.generatedSections[idx].content = bodyEl.value;
        persistState();
      }
    }
  });
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('[data-nav-target]').forEach((el) => {
    el.addEventListener('click', () => switchView(el.getAttribute('data-nav-target')));
  });

  document.querySelectorAll('[data-open-studio-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      switchView('studio');
      switchStudioTab(el.getAttribute('data-open-studio-tab'));
    });
  });

  document.querySelectorAll('[data-studio-tab]').forEach((el) => {
    el.addEventListener('click', () => switchStudioTab(el.getAttribute('data-studio-tab')));
  });

  document.getElementById('btn-mobile-menu')?.addEventListener('click', () => {
    document.getElementById('mobile-menu')?.classList.toggle('hidden');
  });

  // Home Quick Sample
  document.getElementById('btn-home-try-sample')?.addEventListener('click', () => {
    switchView('studio');
    switchStudioTab('audio');
    loadSampleAudioTranscript('gemara');
  });

  // Parasha Bar & Accessibility
  document.getElementById('parasha-quick-input')?.addEventListener('change', (e) => {
    updateParashaLabel(e.target.value);
  });

  document.getElementById('btn-a11y-text')?.addEventListener('click', () => {
    store.largeText = !store.largeText;
    persistState();
    applyAccessibility();
    showToast(store.largeText ? 'טקסט מוגדל הופעל' : 'גודל טקסט רגיל', 'info');
  });

  document.getElementById('btn-a11y-contrast')?.addEventListener('click', () => {
    store.highContrast = !store.highContrast;
    persistState();
    applyAccessibility();
    showToast(store.highContrast ? 'מצב ניגודיות גבוהה הופעל' : 'ניגודיות רגילה', 'info');
  });

  // Quality mode
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => setQualityMode(btn.getAttribute('data-quality')));
  });

  // Audio Studio
  document.getElementById('btn-mic-record')?.addEventListener('click', toggleAudioRecording);
  document.getElementById('audio-file-input')?.addEventListener('change', (e) => {
    loadAudioFile(e.target.files?.[0]);
  });
  setupDropzone(document.getElementById('audio-dropzone'), loadAudioFile);
  document.getElementById('btn-clear-audio')?.addEventListener('click', clearAudioSelection);
  document.getElementById('btn-run-audio-ai')?.addEventListener('click', runRealAudioTranscription);

  document.querySelectorAll('[data-pronunciation]').forEach((btn) => {
    btn.addEventListener('click', () => selectPronunciation(btn.getAttribute('data-pronunciation')));
  });

  document.querySelectorAll('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => loadSampleAudioTranscript(btn.getAttribute('data-sample')));
  });

  // OCR Studio
  document.getElementById('ocr-file-input')?.addEventListener('change', (e) => {
    loadOcrFile(e.target.files?.[0]);
  });
  setupDropzone(document.getElementById('ocr-dropzone'), loadOcrFile);
  document.getElementById('btn-clear-ocr')?.addEventListener('click', clearOcrSelection);
  document.getElementById('btn-run-ocr-ai')?.addEventListener('click', runRealHandwritingOCR);

  // Profile & Glossary
  document.querySelectorAll('[data-torah-style]').forEach((btn) => {
    btn.addEventListener('click', () => selectTorahStyle(btn.getAttribute('data-torah-style')));
  });
  document.getElementById('glossary-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    addGlossaryTerm(document.getElementById('glossary-term-input')?.value);
  });
  document.getElementById('glossary-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-glossary]');
    if (btn) removeGlossaryTerm(btn.getAttribute('data-remove-glossary'));
  });

  // Torah Editor & AI Transforms
  document.querySelectorAll('[data-ai-transform]').forEach((btn) => {
    btn.addEventListener('click', () => runAiTextTransform(btn.getAttribute('data-ai-transform')));
  });

  const editor = document.getElementById('torah-editor');
  editor?.addEventListener('input', () => {
    updateEditorStats();
    extractAndRenderSefariaLinks(editor.innerText);
  });
  document.getElementById('btn-font-up')?.addEventListener('click', () => changeEditorFontSize(2));
  document.getElementById('btn-font-down')?.addEventListener('click', () => changeEditorFontSize(-2));
  document.getElementById('btn-save-history')?.addEventListener('click', saveCurrentToHistory);
  document.getElementById('btn-clear-editor')?.addEventListener('click', clearEditor);

  // Frictionless Delivery
  document.getElementById('btn-export-pdf')?.addEventListener('click', openPdfModal);
  document.getElementById('btn-close-pdf-modal')?.addEventListener('click', closePdfModal);
  document.querySelectorAll('[data-pdf-layout]').forEach((btn) => {
    btn.addEventListener('click', () => confirmGeneratePdf(btn.getAttribute('data-pdf-layout')));
  });
  document.getElementById('btn-export-word')?.addEventListener('click', exportToWord);
  document.getElementById('btn-export-txt')?.addEventListener('click', exportToTxt);
  document.getElementById('btn-copy-text')?.addEventListener('click', copyEditorText);
  document.getElementById('btn-send-whatsapp')?.addEventListener('click', () => sendViaWhatsApp());
  document.getElementById('btn-send-email')?.addEventListener('click', () => sendViaEmail());

  // History Drawer
  document.getElementById('btn-open-history')?.addEventListener('click', toggleHistoryDrawer);
  document.getElementById('btn-close-history')?.addEventListener('click', toggleHistoryDrawer);
  document.getElementById('history-search-input')?.addEventListener('input', (e) => {
    renderHistoryDrawer(e.target.value);
  });
  document.getElementById('history-list')?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-delete-history]');
    if (delBtn) {
      e.stopPropagation();
      deleteHistoryRecord(delBtn.getAttribute('data-delete-history'));
      return;
    }
    const card = e.target.closest('[data-load-history]');
    if (card) {
      const id = card.getAttribute('data-load-history');
      const rec = store.history.find((h) => h.id === id);
      if (rec) {
        setEditorContent(rec.title, rec.text);
        toggleHistoryDrawer();
        switchView('studio');
        showToast('המסמך נטען לעורך', 'info');
      }
    }
  });

  // Kosher Phone
  document.getElementById('kosher-form')?.addEventListener('submit', registerKosherPhone);
  document.getElementById('btn-disconnect-kosher')?.addEventListener('click', disconnectKosherPhone);
  document.getElementById('btn-sim-kosher')?.addEventListener('click', () => {
    simulateIncomingKosherRecording(() => switchView('studio'));
  });

  // Pricing & Checkout (supports core + separate Alon PRO add-on)
  document.querySelectorAll('[data-checkout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [name, mins, pages, price, alonIssues = '0'] = btn.getAttribute('data-checkout').split('|');
      openCheckoutModal(name, Number(mins), Number(pages), Number(price), Number(alonIssues));
    });
  });
  document.getElementById('btn-close-checkout')?.addEventListener('click', closeCheckoutModal);
  document.querySelectorAll('[data-pay-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchPaymentTab(btn.getAttribute('data-pay-tab')));
  });
  document.getElementById('btn-complete-checkout')?.addEventListener('click', completeMockCheckout);

  // Alon PRO Builder
  bindAlonBuilderEvents();
}

function init() {
  loadState();
  applyAccessibility();
  updateBalanceUI();
  renderParashaBar();
  renderProfileGlossaryUI();
  renderAlonBuilderUI();
  renderKosherUI();
  renderHistoryDrawer();
  selectPronunciation(store.pronunciation);

  const emailInput = document.getElementById('delivery-email-input');
  const phoneInput = document.getElementById('delivery-phone-input');
  if (emailInput && store.deliveryEmail) emailInput.value = store.deliveryEmail;
  if (phoneInput && store.deliveryPhone) phoneInput.value = store.deliveryPhone;

  const editor = document.getElementById('torah-editor');
  if (editor) editor.style.fontSize = `${store.editorFontSize}px`;

  bindEvents();
  if (window.lucide) window.lucide.createIcons();
}

document.addEventListener('DOMContentLoaded', init);
