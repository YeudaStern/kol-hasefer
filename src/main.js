/**
 * Kol HaSefer AI - Modular Application Bootstrap & Event Router.
 */

import {
  getLastSavedAlonOwner,
  loadAlonProfileForContact,
  loadState,
  persistState,
  resetAlonToSystemDefaults,
  store,
  updateBalanceUI,
} from './state/store.js';
import { renderParashaBar, updateParashaLabel } from './ui/parasha-bar.js';
import { showToast } from './ui/toast.js';
import {
  applySpeakerRename,
  clearAudioSelection,
  loadAudioFile,
  loadAudioFiles,
  loadSampleAudioTranscript,
  renderSpeakerRenameBar,
  renderTimestampJumpBar,
  runRealAudioTranscription,
  seekAudioToTimestamp,
  selectPronunciation,
  toggleAudioRecording,
} from './modules/audio-studio.js';
import {
  closeVoiceAuthModal,
  createDelayedPickupCode,
  downloadToUsbAndWipe,
  logoutVoiceAuth,
  openVoiceAuthModal,
  renderVoiceAuthBadge,
  requestVoiceOtpCall,
  retrieveDelayedPickupJob,
  toggleKioskMode,
  verifyVoiceOtpCode,
} from './modules/kiosk-and-auth.js';
import {
  closeLibraryReader,
  closePublishToLibraryModal,
  deleteLibraryComment,
  deleteLibraryItemWithConfirm,
  deleteReaderComment,
  downloadLibraryItemPdf,
  downloadLibraryItemWord,
  editReaderCommentPrompt,
  filterLibraryByAuthor,
  getLibraryItemById,
  goToReaderPage,
  handleLibraryFileImport,
  loadLibraryItems,
  loadMoreComments,
  openLibraryReader,
  openPublishToLibraryModal,
  publishToCommunityLibrary,
  renderLibraryGrid,
  reportLibraryItem,
  setLibraryCategory,
  setReaderReplyTarget,
  submitLibraryNote,
  submitReaderComment,
  toggleLibraryItemVisibility,
  toggleReaderCommentsPageFilter,
  toggleReaderFullscreen,
  toggleVoiceCommentRecording,
} from './modules/torah-library.js';
import {
  checkImpersonateLoginFromUrl,
  closeAuthGateModal,
  closeForgotPassword,
  closePersonalInboxModal,
  closeQuickTopUpModal,
  deleteUserAccountWithConfirm,
  isUserLoggedIn,
  logoutUserAccount,
  openAuthGateModal,
  openForgotPassword,
  openPersonalInboxModal,
  openQuickTopUpModal,
  renderAuthNavbarUI,
  renderPersonalHistoryTab,
  requestAuthLoginCode,
  requestForgotPasswordCode,
  savePersonalProfileEdit,
  startPresenceHeartbeat,
  submitChangePasswordFromProfile,
  submitForgotPasswordReset,
  submitLoginForm,
  submitRegisterForm,
  switchAuthModalTab,
  switchPersonalAreaTab,
  toggleLoginMethod,
} from './modules/auth-billing.js';
import {
  applyDedicationPreset,
  claimAdminBroadcastGift,
  claimFloatingDonation,
  claimHolidayGift,
  closeGuestDedicationModal,
  dismissAdminBroadcast,
  dismissFloatingDonation,
  loadAndRenderAdminBroadcast,
  loadAndRenderFloatingDonation,
  openGuestDedicationModal,
  renderDedicationMarquee,
  renderHolidayOfferBanner,
  renderLoadingDedicationSlot,
  renderPersonalDedicationStatus,
  saveDailyDedication,
  startAdminBroadcastPolling,
  submitAiImprovementFeedback,
  submitGuestDedication,
  submitSponsoredDonation,
  updateDedicationPricePreview,
  updateDonationCostPreview,
  updateGuestDedicationPreview,
} from './modules/community-features.js';
import { applyLanguage, toggleSiteLanguage } from './modules/i18n.js';
import { bindPreGenModalEvents } from './modules/pre-gen-modal.js';
import {
  closeAdminModal,
  loadAdminDashboardData,
  loginAdminDashboard,
  logoutAdminDashboard,
  openAdminModal,
  prefillContactFormFromAuth,
  renderAdminInquiriesTable,
  sendAdminReply,
  submitContactInquiry,
} from './modules/contact-admin.js';
import {
  clearOcrSelection,
  loadOcrFiles,
  runRealHandwritingOCR,
  stepOcrProofPage,
  toggleOcrProofPanel,
  zoomOcrProofImage,
} from './modules/ocr-studio.js';
import {
  appendShiurAnswerToEditor,
  askTheShiur,
  changeEditorFontSize,
  clearEditor,
  extractAndRenderSefariaLinks,
  jumpToNextUnclearToken,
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
  buyOneTimeMinutesFromSlider,
  buyQuickLowBalancePack,
  closeCheckoutModal,
  closeLowBalanceModal,
  completeMockCheckout,
  openCheckoutModal,
  switchPaymentTab,
  updateOneTimeMinutesSlider,
} from './modules/pricing.js';
import {
  addAlonImageBlock,
  addCustomAiSection,
  addManualReadyArticle,
  advanceAlonToNextWeek,
  applyInspirationPreset,
  clearAlonLogo,
  closeAlonLivePreview,
  closeAlonPostDraftModal,
  closeInspirationModal,
  closeSponsorAlonModal,
  embedSponsorBlockIntoAlon,
  exportApprovedAlonPdf,
  filterAlonSponsorSelectOptions,
  generateFullAlonDraft,
  gotoInspirationModalPage,
  handleAlonLogoUpload,
  openAlonLivePreview,
  openInspirationModal,
  openSponsorAlonModal,
  removeCustomAiSection,
  renderAlonBuilderUI,
  resetAlonColorsToTemplate,
  stepInspirationModalPage,
  submitAlonSponsorship,
  syncAlonFormToStore,
  updateAlonCustomColor,
  updateAlonSponsorPricePreview,
} from './modules/alon-builder.js';
import {
  addBlockToActivePage,
  addCanvasPage,
  addQuickImageToActivePage,
  addShapeOrIconBlock,
  applyFrameToSelectedBlock,
  applyPageLayoutPreset,
  applyPendingAiAlternative,
  applyRichTextCommand,
  closeDesignGalleryModal,
  duplicateCanvasBlock,
  extractSelectionToFloatingBox,
  handleCanvasBlockAction,
  handleCanvasInlineEdit,
  handleFooterEdit,
  handleShabbatCityEdit,
  improveCanvasBlockWithAI,
  openAiAlternativeDesignModal,
  openDesignGalleryModal,
  redoAlonAction,
  removeCanvasLastPage,
  renderLiveA4Canvas,
  runAiAlonAdvisor,
  runAlonStudioAiTool,
  selectBlockById,
  setAlonPageBgColor,
  setAlonPageSize,
  setCanvasFilterPage,
  setSelectionScope,
  undoAlonAction,
  undoAlonPageBgColor,
  undoSelectedBlockBg,
  updateAlonAiQuotaBadge,
} from './modules/alon-canvas-editor.js';
import {
  closeAiDocDesignerModal,
  generateAiDocDesignProposals,
  openAiDocDesignerModal,
  purchaseAndDownloadSelectedAiDesign,
  selectAiDocProposal,
} from './modules/ai-doc-designer.js';
import {
  closePdfModal,
  confirmGeneratePdf,
  copyEditorText,
  exportToTxt,
  exportToWord,
  openPdfModal,
  sendKollelWhatsAppSummary,
  sendViaEmail,
  sendViaWhatsApp,
} from './services/delivery.js';

function switchView(viewName) {
  // Security: NEVER expose Personal Area to unauthenticated guests!
  if (viewName === 'personal-area' && !isUserLoggedIn()) {
    openAuthGateModal({
      reason: 'כדי להיכנס לאזור האישי שלך יש להתחבר תחילה.',
      onReady: () => openPersonalInboxModal('profile', switchView),
    });
    return;
  }

  store.activeView = viewName;
  ['home', 'studio', 'alon-pro', 'kosher-phone', 'library', 'contact', 'pricing', 'personal-area'].forEach((v) => {
    document.getElementById(`view-${v}`)?.classList.toggle('hidden', v !== viewName);
  });

  document.querySelectorAll('.nav-pill').forEach((btn) => {
    const active = btn.getAttribute('data-nav') === viewName;
    btn.className = active
      ? 'nav-pill px-3.5 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-1.5 bg-white text-midnight shadow-sm'
      : 'nav-pill px-3.5 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-1.5 text-slate-600 hover:text-midnight';
  });

  if (viewName === 'alon-pro') {
    renderAlonBuilderUI();
  }
  if (viewName === 'library') {
    setLibraryCategory('הכל');
    loadLibraryItems();
  }
  if (viewName === 'contact') {
    prefillContactFormFromAuth();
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

function setupDropzone(el, onFiles, { multiple = false } = {}) {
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
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (multiple) onFiles(files);
    else onFiles(files[0]);
  });
}

function updateSavingsCalculator(hoursRaw) {
  const hours = Math.max(1, Math.min(40, Number(hoursRaw) || 8));
  const typistCost = hours * 180;
  const typistDays = Math.max(2, Math.round(hours * 0.6));

  let planName = 'מסלול גליון';
  let aiCost = 29;
  if (hours > 15) {
    planName = 'מסלול ספר';
    aiCost = 189;
  } else if (hours > 4) {
    planName = 'מסלול קונטרס';
    aiCost = 79;
  }

  const savings = Math.max(0, typistCost - aiCost);
  const pct = Math.min(99, Math.round((savings / typistCost) * 100));

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt('calc-hours-val', String(hours));
  setTxt('calc-typist-cost', `${typistCost.toLocaleString('he-IL')} ש"ח`);
  setTxt('calc-typist-time', `זמן המתנה: ~${typistDays} ימים`);
  setTxt('calc-plan-name', planName);
  setTxt('calc-ai-cost', `${aiCost.toLocaleString('he-IL')} ש"ח`);
  setTxt('calc-savings-amount', `${savings.toLocaleString('he-IL')} ש"ח`);
  setTxt('calc-savings-pct', `חיסכון של ${pct}%`);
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
      (store.alonConfig.blocks || []).forEach((b) => {
        if (b.page > n) b.page = n;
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

  // Permanent Alon Identifier by Email or Phone + Returning Owner Prompt
  const updateSaveModeBadge = () => {
    const badge = document.getElementById('alon-save-mode-badge');
    if (!badge) return;
    if (store.alonConfig.ownerContact?.trim()) {
      badge.textContent = `שמירה קבועה פעילה (${store.alonConfig.ownerContact})`;
      badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800';
    } else {
      badge.textContent = 'מצב אורח (מתאפס בכל כניסה)';
      badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600';
    }
  };
  updateSaveModeBadge();

  const lastOwner = getLastSavedAlonOwner();
  if (lastOwner && !store.alonConfig.ownerContact) {
    const banner = document.getElementById('alon-returning-owner-banner');
    const lbl = document.getElementById('alon-returning-owner-label');
    if (lbl) lbl.textContent = lastOwner;
    banner?.classList.remove('hidden');
  }

  document.getElementById('btn-load-returning-owner')?.addEventListener('click', () => {
    const owner = getLastSavedAlonOwner();
    if (!owner) return;
    loadAlonProfileForContact(owner);
    document.getElementById('alon-returning-owner-banner')?.classList.add('hidden');
    updateSaveModeBadge();
    renderAlonBuilderUI();
    showToast(`העלון הקבוע שלך (${owner}) נטען עם פרשת השבוע הנוכחית!`, 'success');
  });

  document.getElementById('btn-dismiss-returning-owner')?.addEventListener('click', () => {
    resetAlonToSystemDefaults();
    document.getElementById('alon-returning-owner-banner')?.classList.add('hidden');
    updateSaveModeBadge();
    renderAlonBuilderUI();
    showToast('התחלת עם הגדרות מערכת נקיות', 'info');
  });

  document.getElementById('btn-load-owner-alon')?.addEventListener('click', () => {
    const raw = document.getElementById('alon-owner-contact-input')?.value?.trim();
    if (!raw) {
      resetAlonToSystemDefaults();
      updateSaveModeBadge();
      renderAlonBuilderUI();
      return showToast('ללא מייל/טלפון ההגדרות אופסו למצב מערכת נקי', 'info');
    }
    const res = loadAlonProfileForContact(raw);
    document.getElementById('alon-returning-owner-banner')?.classList.add('hidden');
    updateSaveModeBadge();
    renderAlonBuilderUI();
    showToast(
      res.found
        ? `העלון הקבוע של ${raw} נטען בהצלחה עם פרשת השבוע הנוכחית!`
        : `נפתח פרופיל עלון קבוע חדש עבור ${raw} (יישמר אוטומטית כל שבוע)!`,
      'success',
    );
  });

  // Undo / Redo & Extract Selection to Floating Box
  document.getElementById('btn-alon-undo')?.addEventListener('click', undoAlonAction);
  document.getElementById('btn-alon-redo')?.addEventListener('click', redoAlonAction);
  document.getElementById('btn-extract-selection')?.addEventListener('mousedown', (e) => e.preventDefault());
  document.getElementById('btn-extract-selection')?.addEventListener('click', extractSelectionToFloatingBox);

  document.addEventListener('keydown', (e) => {
    if (store.activeView !== 'alon-pro') return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      undoAlonAction();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      redoAlonAction();
    }
  });

  // 4 Page Sizes (A4 / A5 / B5 / A3)
  document.querySelectorAll('[data-alon-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setAlonPageSize(btn.getAttribute('data-alon-size'));
      renderAlonBuilderUI();
    });
  });

  // Sticky Word-like Text Formatting Bar
  document.querySelectorAll('[data-rt-scope]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => setSelectionScope(btn.getAttribute('data-rt-scope')));
  });
  document.getElementById('rt-font-family')?.addEventListener('change', (e) => applyRichTextCommand('fontFamily', e.target.value));
  document.getElementById('rt-font-size')?.addEventListener('change', (e) => applyRichTextCommand('fontSize', e.target.value));

  document.querySelectorAll('[data-rt-cmd]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => applyRichTextCommand(btn.getAttribute('data-rt-cmd')));
  });
  document.querySelectorAll('[data-rt-align]').forEach((btn) => {
    btn.addEventListener('click', () => applyRichTextCommand('textAlign', btn.getAttribute('data-rt-align')));
  });
  document.getElementById('rt-text-color')?.addEventListener('input', (e) => applyRichTextCommand('textColor', e.target.value));
  document.getElementById('rt-bg-color')?.addEventListener('input', (e) => applyRichTextCommand('bgColor', e.target.value));
  document.getElementById('btn-rt-clear-colors')?.addEventListener('click', () => applyRichTextCommand('clearColors'));

  // Non-Blocking Side Design Panel ("עצב") live controls
  document.getElementById('btn-toggle-design-gallery')?.addEventListener('click', () => openDesignGalleryModal());
  document.getElementById('btn-close-design-gallery')?.addEventListener('click', closeDesignGalleryModal);
  document.getElementById('dp-font-family')?.addEventListener('change', (e) => applyRichTextCommand('fontFamily', e.target.value, 'block'));
  document.getElementById('dp-font-size')?.addEventListener('change', (e) => applyRichTextCommand('fontSize', e.target.value, 'block'));
  document.getElementById('dp-text-color')?.addEventListener('input', (e) => applyRichTextCommand('textColor', e.target.value, 'block'));
  document.getElementById('dp-bg-color')?.addEventListener('input', (e) => applyRichTextCommand('bgColor', e.target.value, 'block'));
  document.querySelectorAll('[data-dp-bg]').forEach((btn) => {
    btn.addEventListener('click', () => applyRichTextCommand('bgColor', btn.getAttribute('data-dp-bg'), 'block'));
  });
  document.getElementById('btn-dp-undo-bg')?.addEventListener('click', undoSelectedBlockBg);
  document.getElementById('alon-frame-palette-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-frame]');
    if (btn) applyFrameToSelectedBlock(btn.getAttribute('data-pick-frame'));
  });
  document.getElementById('alon-page-layouts-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-apply-page-layout]');
    if (btn) applyPageLayoutPreset(btn.getAttribute('data-apply-page-layout'));
  });

  // AI Quality Alert & Non-Destructive Alternative Preview Modal
  document.getElementById('btn-open-ai-alt')?.addEventListener('click', openAiAlternativeDesignModal);
  const closeAltModal = () => {
    document.getElementById('alon-ai-alt-modal')?.classList.add('hidden');
    document.getElementById('alon-ai-alt-modal')?.classList.remove('flex');
  };
  document.getElementById('btn-close-ai-alt')?.addEventListener('click', closeAltModal);
  document.getElementById('btn-cancel-ai-alt')?.addEventListener('click', closeAltModal);
  document.getElementById('btn-apply-ai-alt')?.addEventListener('click', applyPendingAiAlternative);

  // Page Background Color Picker, Swatches & Undo
  document.getElementById('alon-page-bg-color')?.addEventListener('input', (e) => {
    setAlonPageBgColor(e.target.value);
  });
  document.querySelectorAll('[data-page-bg-swatch]').forEach((btn) => {
    btn.addEventListener('click', () => setAlonPageBgColor(btn.getAttribute('data-page-bg-swatch')));
  });
  document.getElementById('btn-undo-page-bg')?.addEventListener('click', undoAlonPageBgColor);

  // Page Frame selector & AI Advisor
  document.getElementById('alon-page-frame-select')?.addEventListener('change', (e) => {
    store.alonConfig.pageFrameStyle = e.target.value;
    persistState();
    renderLiveA4Canvas();
  });
  document.querySelectorAll('[data-ai-advisor]').forEach((btn) => {
    btn.addEventListener('click', () => runAiAlonAdvisor(btn.getAttribute('data-ai-advisor')));
  });

  // Live A4 Canvas Toolbar (Pages + Add Blocks + Quick Image)
  document.getElementById('alon-canvas-page-tabs')?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-cv-filter-page]');
    if (tab) setCanvasFilterPage(tab.getAttribute('data-cv-filter-page'));
  });
  document.getElementById('btn-cv-add-page')?.addEventListener('click', addCanvasPage);
  document.getElementById('btn-cv-remove-page')?.addEventListener('click', removeCanvasLastPage);
  document.querySelectorAll('[data-cv-add-block]').forEach((btn) => {
    btn.addEventListener('click', () => addBlockToActivePage(btn.getAttribute('data-cv-add-block')));
  });
  document.getElementById('cv-quick-image-input')?.addEventListener('change', (e) => {
    addQuickImageToActivePage(e.target.files?.[0]);
    e.target.value = '';
  });

  // Live Free-2D Canvas Block Controls & Inline Editing (delegated)
  const reviewContainer = document.getElementById('alon-review-container');
  reviewContainer?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-cv-delete]');
    if (delBtn) return handleCanvasBlockAction('delete', delBtn.getAttribute('data-cv-delete'));

    const layerBtn = e.target.closest('[data-cv-layer]');
    if (layerBtn) return handleCanvasBlockAction('layer', layerBtn.getAttribute('data-cv-layer'));

    const dupBtn = e.target.closest('[data-cv-duplicate]');
    if (dupBtn) return duplicateCanvasBlock(dupBtn.getAttribute('data-cv-duplicate'));

    const openFramesBtn = e.target.closest('[data-cv-open-frames]');
    if (openFramesBtn) return handleCanvasBlockAction('open-frames', openFramesBtn.getAttribute('data-cv-open-frames'));

    const addTitleBtn = e.target.closest('[data-cv-add-title]');
    if (addTitleBtn) return handleCanvasBlockAction('add-title', addTitleBtn.getAttribute('data-cv-add-title'));

    const selBgBtn = e.target.closest('[data-cv-select-block]');
    if (selBgBtn) return selectBlockById(selBgBtn.getAttribute('data-cv-select-block'));

    const addCityBtn = e.target.closest('[data-cv-add-city]');
    if (addCityBtn) return handleCanvasBlockAction('add-city', addCityBtn.getAttribute('data-cv-add-city'));

    const delCityBtn = e.target.closest('[data-cv-del-city]');
    if (delCityBtn) {
      const [id, ci] = delCityBtn.getAttribute('data-cv-del-city').split('|');
      return handleCanvasBlockAction('del-city', id, ci);
    }

    const aiBtn = e.target.closest('[data-cv-ai-improve]');
    if (aiBtn) return improveCanvasBlockWithAI(aiBtn.getAttribute('data-cv-ai-improve'));
  });

  reviewContainer?.addEventListener('input', (e) => {
    const opRange = e.target.closest('[data-cv-opacity]');
    if (opRange) return handleCanvasBlockAction('opacity', opRange.getAttribute('data-cv-opacity'), opRange.value);
  });

  reviewContainer?.addEventListener('change', (e) => {
    const pageSel = e.target.closest('[data-cv-page]');
    if (pageSel) return handleCanvasBlockAction('page', pageSel.getAttribute('data-cv-page'), pageSel.value);

    const layoutSel = e.target.closest('[data-cv-layout]');
    if (layoutSel) return handleCanvasBlockAction('layout', layoutSel.getAttribute('data-cv-layout'), layoutSel.value);
  });

  reviewContainer?.addEventListener('blur', (e) => {
    const footerEl = e.target.closest('[data-cv-footer]');
    if (footerEl) {
      return handleFooterEdit(footerEl.getAttribute('data-cv-footer'), footerEl.innerText);
    }
    const cityCell = e.target.closest('[data-cv-city-edit]');
    if (cityCell) {
      const [id, ci, field] = cityCell.getAttribute('data-cv-city-edit').split('|');
      return handleShabbatCityEdit(id, Number(ci), field, cityCell.innerText);
    }
    const editable = e.target.closest('[data-cv-edit]');
    if (!editable) return;
    const [id, field] = editable.getAttribute('data-cv-edit').split('|');
    handleCanvasInlineEdit(id, field, editable);
  }, true);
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

  // Audio Studio (Single + Batch / MP3 Folder)
  document.getElementById('btn-mic-record')?.addEventListener('click', toggleAudioRecording);
  document.getElementById('audio-file-input')?.addEventListener('change', (e) => {
    loadAudioFiles(e.target.files);
  });
  document.getElementById('audio-folder-input')?.addEventListener('change', (e) => {
    loadAudioFiles(e.target.files);
  });
  setupDropzone(document.getElementById('audio-dropzone'), loadAudioFiles, { multiple: true });
  document.getElementById('btn-clear-audio')?.addEventListener('click', clearAudioSelection);
  document.getElementById('btn-run-audio-ai')?.addEventListener('click', runRealAudioTranscription);

  document.querySelectorAll('[data-pronunciation]').forEach((btn) => {
    btn.addEventListener('click', () => selectPronunciation(btn.getAttribute('data-pronunciation')));
  });

  document.querySelectorAll('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => loadSampleAudioTranscript(btn.getAttribute('data-sample')));
  });

  // OCR Studio (Multi-page Batch + Side-by-Side Proofing)
  document.getElementById('ocr-file-input')?.addEventListener('change', (e) => {
    loadOcrFiles(e.target.files);
  });
  setupDropzone(document.getElementById('ocr-dropzone'), loadOcrFiles, { multiple: true });
  document.getElementById('btn-clear-ocr')?.addEventListener('click', clearOcrSelection);
  document.getElementById('btn-run-ocr-ai')?.addEventListener('click', runRealHandwritingOCR);
  document.getElementById('btn-toggle-ocr-proof')?.addEventListener('click', () => toggleOcrProofPanel());
  document.getElementById('btn-ocr-proof-prev')?.addEventListener('click', () => stepOcrProofPage(-1));
  document.getElementById('btn-ocr-proof-next')?.addEventListener('click', () => stepOcrProofPage(1));
  document.getElementById('btn-ocr-zoom-out')?.addEventListener('click', () => zoomOcrProofImage(-0.25));
  document.getElementById('btn-ocr-zoom-in')?.addEventListener('click', () => zoomOcrProofImage(0.25));
  document.getElementById('btn-ocr-zoom-reset')?.addEventListener('click', () => zoomOcrProofImage(0));
  document.getElementById('btn-jump-unclear')?.addEventListener('click', jumpToNextUnclearToken);

  // Audio Timestamps Jump & 1-Click Speaker Rename
  document.getElementById('timestamp-jump-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-seek-sec]');
    if (btn) seekAudioToTimestamp(Number(btn.getAttribute('data-seek-sec')));
  });
  document.getElementById('btn-apply-speaker-rename')?.addEventListener('click', applySpeakerRename);

  // "Ask the Shiur" Q&A
  document.getElementById('shiur-qa-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    askTheShiur();
  });
  document.getElementById('btn-append-shiur-answer')?.addEventListener('click', appendShiurAnswerToEditor);
  document.getElementById('btn-close-shiur-answer')?.addEventListener('click', () => {
    document.getElementById('shiur-qa-result')?.classList.add('hidden');
  });

  // Home Savings Calculator
  document.getElementById('calc-hours-slider')?.addEventListener('input', (e) => {
    updateSavingsCalculator(e.target.value);
  });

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
    const txt = editor.innerText;
    updateEditorStats();
    extractAndRenderSefariaLinks(txt);
    renderTimestampJumpBar(txt);
    renderSpeakerRenameBar(txt);
  });
  document.addEventListener('editor:content-updated', (e) => {
    const txt = e.detail?.text || '';
    renderTimestampJumpBar(txt);
    renderSpeakerRenameBar(txt);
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
  document.getElementById('btn-send-wa-kollel')?.addEventListener('click', sendKollelWhatsAppSummary);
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

  // Public Kiosk Mode, Kosher Voice OTP Auth & Delayed Pickup
  document.getElementById('btn-kiosk-mode')?.addEventListener('click', () => toggleKioskMode());
  document.getElementById('btn-usb-download-wipe')?.addEventListener('click', downloadToUsbAndWipe);
  document.getElementById('btn-open-voice-auth')?.addEventListener('click', openVoiceAuthModal);
  document.getElementById('btn-close-voice-auth')?.addEventListener('click', closeVoiceAuthModal);
  document.getElementById('voice-auth-step-1')?.addEventListener('submit', requestVoiceOtpCall);
  document.getElementById('voice-auth-step-2')?.addEventListener('submit', verifyVoiceOtpCode);
  document.getElementById('btn-voice-logout')?.addEventListener('click', logoutVoiceAuth);
  document.getElementById('btn-save-delayed-pickup')?.addEventListener('click', createDelayedPickupCode);
  document.getElementById('btn-retrieve-pickup')?.addEventListener('click', () => {
    retrieveDelayedPickupJob(() => switchView('studio'));
  });

  // Free Community & Personal Torah Library (אוצר הקהילה + אוצר אישי)
  document.getElementById('btn-share-to-library')?.addEventListener('click', () => {
    openPublishToLibraryModal({ prefillFromEditor: true });
  });
  document.getElementById('btn-share-alon-to-library')?.addEventListener('click', () => {
    openPublishToLibraryModal({ prefillFromAlon: true });
  });
  document.getElementById('btn-open-lib-upload')?.addEventListener('click', () => {
    openPublishToLibraryModal({ prefillFromEditor: false });
  });
  document.getElementById('btn-close-lib-upload')?.addEventListener('click', closePublishToLibraryModal);
  document.getElementById('lib-up-file')?.addEventListener('change', (e) => {
    handleLibraryFileImport(e.target.files?.[0]);
    e.target.value = '';
  });
  document.getElementById('library-upload-form')?.addEventListener('submit', publishToCommunityLibrary);
  document.getElementById('library-search-input')?.addEventListener('input', () => renderLibraryGrid());
  document.querySelectorAll('[data-lib-cat]').forEach((btn) => {
    btn.addEventListener('click', () => setLibraryCategory(btn.getAttribute('data-lib-cat')));
  });
  const libGrid = document.getElementById('library-items-grid');
  libGrid?.addEventListener('click', (e) => {
    const readerBtn = e.target.closest('[data-lib-open-reader]');
    if (readerBtn) return openLibraryReader(readerBtn.getAttribute('data-lib-open-reader'));
    const pdfBtn = e.target.closest('[data-lib-download-pdf]');
    if (pdfBtn) return downloadLibraryItemPdf(pdfBtn.getAttribute('data-lib-download-pdf'));
    const wordBtn = e.target.closest('[data-lib-download-word]');
    if (wordBtn) return downloadLibraryItemWord(wordBtn.getAttribute('data-lib-download-word'));
    const delBtn = e.target.closest('[data-lib-delete]');
    if (delBtn) return deleteLibraryItemWithConfirm(delBtn.getAttribute('data-lib-delete'));
    const visBtn = e.target.closest('[data-lib-toggle-vis]');
    if (visBtn) {
      const [id, nextVis] = visBtn.getAttribute('data-lib-toggle-vis').split('|');
      return toggleLibraryItemVisibility(id, nextVis);
    }
    const voiceBtn = e.target.closest('[data-lib-voice-rec]');
    if (voiceBtn) return toggleVoiceCommentRecording(voiceBtn.getAttribute('data-lib-voice-rec'));
    const delCmtBtn = e.target.closest('[data-lib-del-comment]');
    if (delCmtBtn) {
      const [cid, iid] = delCmtBtn.getAttribute('data-lib-del-comment').split('|');
      return deleteLibraryComment(cid, iid);
    }
    const moreBtn = e.target.closest('[data-lib-load-more]');
    if (moreBtn) return loadMoreComments(moreBtn.getAttribute('data-lib-load-more'));
    const repBtn = e.target.closest('[data-lib-report]');
    if (repBtn) return reportLibraryItem(repBtn.getAttribute('data-lib-report'));
    const authorBtn = e.target.closest('[data-lib-author]');
    if (authorBtn) return filterLibraryByAuthor(authorBtn.getAttribute('data-lib-author'));
    const openBtn = e.target.closest('[data-lib-open-editor]');
    if (openBtn) {
      const item = getLibraryItemById(openBtn.getAttribute('data-lib-open-editor'));
      if (item) {
        setEditorContent(item.title, item.content);
        switchView('studio');
        showToast('המסמך נטען לעורך מהאוצר!', 'info');
      }
    }
  });
  libGrid?.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-lib-note-form]');
    if (!form) return;
    e.preventDefault();
    const id = form.getAttribute('data-lib-note-form');
    const sender = form.querySelector('[name="senderName"]')?.value || '';
    const msg = form.querySelector('[name="message"]')?.value || '';
    submitLibraryNote(id, sender, msg);
  });

  // Auth Gate (Two-Tab Login / Register / Forgot Password), Full Personal Area, Language Toggle, Pre-Gen Modal
  document.getElementById('btn-open-auth-gate')?.addEventListener('click', () => openAuthGateModal());
  document.getElementById('btn-close-auth-gate')?.addEventListener('click', closeAuthGateModal);
  document.getElementById('auth-gate-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAuthGateModal();
  });
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAuthModalTab(btn.getAttribute('data-auth-tab')));
  });
  document.getElementById('auth-login-form')?.addEventListener('submit', submitLoginForm);
  document.getElementById('auth-register-form')?.addEventListener('submit', submitRegisterForm);
  document.getElementById('btn-toggle-login-method')?.addEventListener('click', () => toggleLoginMethod());
  document.getElementById('btn-open-forgot-pwd')?.addEventListener('click', openForgotPassword);
  document.getElementById('btn-cancel-forgot')?.addEventListener('click', closeForgotPassword);
  document.getElementById('btn-send-reset-code')?.addEventListener('click', requestForgotPasswordCode);
  document.getElementById('auth-forgot-form')?.addEventListener('submit', submitForgotPasswordReset);
  document.getElementById('btn-auth-logout')?.addEventListener('click', logoutUserAccount);
  document.getElementById('btn-open-personal-inbox')?.addEventListener('click', () => openPersonalInboxModal('inbox'));
  document.getElementById('btn-open-pa-from-name')?.addEventListener('click', () => openPersonalInboxModal('profile'));
  document.getElementById('auth-billing-badge')?.addEventListener('click', () => openPersonalInboxModal('billing'));
  document.getElementById('btn-close-personal-inbox')?.addEventListener('click', closePersonalInboxModal);
  document.querySelectorAll('[data-pa-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchPersonalAreaTab(btn.getAttribute('data-pa-tab')));
  });
  document.getElementById('pa-profile-form')?.addEventListener('submit', savePersonalProfileEdit);
  document.getElementById('pa-change-password-form')?.addEventListener('submit', submitChangePasswordFromProfile);
  document.getElementById('pa-dedication-form')?.addEventListener('submit', saveDailyDedication);
  document.getElementById('btn-pa-open-pricing')?.addEventListener('click', () => {
    closePersonalInboxModal();
    switchView('pricing');
  });
  document.getElementById('btn-pa-update-card')?.addEventListener('click', () => {
    closePersonalInboxModal();
    openAuthGateModal({ reason: 'עדכן כאן את פרטי אמצעי התשלום (דמו).' });
  });
  document.getElementById('btn-open-donate-modal')?.addEventListener('click', () => openPersonalInboxModal('donate'));
  document.getElementById('donate-resource-type')?.addEventListener('change', updateDonationCostPreview);
  document.getElementById('donate-amount-input')?.addEventListener('input', updateDonationCostPreview);
  document.getElementById('donate-pool-form')?.addEventListener('submit', submitSponsoredDonation);

  // Centered Donation Modal (click outside card, X, Later, or Escape to dismiss) + Holiday Gift
  document.getElementById('btn-dismiss-floating-donation')?.addEventListener('click', dismissFloatingDonation);
  document.getElementById('btn-later-floating-donation')?.addEventListener('click', dismissFloatingDonation);
  document.getElementById('floating-donation-banner')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      dismissFloatingDonation();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('floating-donation-banner');
      if (modal && !modal.classList.contains('hidden')) {
        dismissFloatingDonation();
      }
    }
  });
  document.getElementById('btn-claim-floating-donation')?.addEventListener('click', () => {
    claimFloatingDonation((target) => {
      if (target === 'alon-pro') {
        switchView('alon-pro');
      } else {
        switchView('studio');
        if (target === 'audio' || target === 'ocr') switchStudioTab(target);
      }
    });
  });
  document.getElementById('btn-claim-holiday-gift')?.addEventListener('click', claimHolidayGift);

  // Top Dedication Bar CTA -> Logged-in goes to Personal Area; Guests get dedicated Guest Modal (zero data leakage!)
  document.getElementById('btn-top-dedicate-cta')?.addEventListener('click', () => {
    if (isUserLoggedIn()) {
      openPersonalInboxModal('profile');
      setTimeout(() => {
        document.getElementById('pa-dedication-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    } else {
      openGuestDedicationModal();
    }
  });

  // Guest Dedication Modal events
  document.getElementById('btn-close-guest-ded')?.addEventListener('click', closeGuestDedicationModal);
  document.getElementById('guest-dedication-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeGuestDedicationModal();
  });
  ['gd-type', 'gd-text', 'gd-qty', 'gd-unit'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateGuestDedicationPreview);
    document.getElementById(id)?.addEventListener('change', updateGuestDedicationPreview);
  });
  document.getElementById('guest-dedication-form')?.addEventListener('submit', submitGuestDedication);

  // Admin Broadcast Popup Modal events
  document.getElementById('btn-dismiss-broadcast')?.addEventListener('click', dismissAdminBroadcast);
  document.getElementById('btn-bc-ok')?.addEventListener('click', dismissAdminBroadcast);
  document.getElementById('admin-broadcast-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) dismissAdminBroadcast();
  });
  document.getElementById('btn-bc-claim-gift')?.addEventListener('click', claimAdminBroadcastGift);

  // Navbar Balance Pill & Personal Area Upgrade Button -> Floating Quick Top-Up Modal
  document.getElementById('nav-balance-btn')?.addEventListener('click', openQuickTopUpModal);
  document.getElementById('btn-pa-quick-topup')?.addEventListener('click', openQuickTopUpModal);
  document.getElementById('btn-close-quick-topup')?.addEventListener('click', closeQuickTopUpModal);
  document.getElementById('quick-topup-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeQuickTopUpModal();
  });
  document.getElementById('qt-minutes-slider')?.addEventListener('input', () => {
    updateOneTimeMinutesSlider('qt-minutes-slider', 'qt-slider-mins', 'qt-slider-price');
  });
  document.getElementById('btn-buy-qt-slider')?.addEventListener('click', () => {
    buyOneTimeMinutesFromSlider('qt-minutes-slider');
    closeQuickTopUpModal();
  });
  document.getElementById('btn-qt-open-pricing')?.addEventListener('click', () => {
    closeQuickTopUpModal();
    switchView('pricing');
  });

  // Persistent Auth Code Send & Permanent Account Delete
  document.getElementById('btn-send-auth-code')?.addEventListener('click', requestAuthLoginCode);
  document.getElementById('btn-delete-user-account')?.addEventListener('click', deleteUserAccountWithConfirm);
  document.getElementById('donate-source-select')?.addEventListener('change', updateDonationCostPreview);

  // Personal Area History Tab Actions (Edit, PDF, Word, Share, Delete)
  document.getElementById('pa-history-search')?.addEventListener('input', (e) => {
    renderPersonalHistoryTab(e.target.value);
  });
  document.getElementById('pa-history-list')?.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-pa-hist-edit]');
    if (editBtn) {
      const rec = store.history.find((h) => h.id === editBtn.getAttribute('data-pa-hist-edit'));
      if (rec) {
        setEditorContent(rec.title, rec.text);
        switchView('studio');
        showToast('היצירה נטענה לעורך להמשך עריכה!', 'info');
      }
      return;
    }
    const pdfBtn = e.target.closest('[data-pa-hist-pdf]');
    if (pdfBtn) {
      const rec = store.history.find((h) => h.id === pdfBtn.getAttribute('data-pa-hist-pdf'));
      if (rec) {
        setEditorContent(rec.title, rec.text);
        openPdfModal();
      }
      return;
    }
    const wordBtn = e.target.closest('[data-pa-hist-word]');
    if (wordBtn) {
      const rec = store.history.find((h) => h.id === wordBtn.getAttribute('data-pa-hist-word'));
      if (rec) {
        setEditorContent(rec.title, rec.text);
        exportToWord();
      }
      return;
    }
    const shareBtn = e.target.closest('[data-pa-hist-share]');
    if (shareBtn) {
      const rec = store.history.find((h) => h.id === shareBtn.getAttribute('data-pa-hist-share'));
      if (rec) {
        setEditorContent(rec.title, rec.text);
        openPublishToLibraryModal({ prefillFromEditor: true });
      }
      return;
    }
    const delBtn = e.target.closest('[data-pa-hist-del]');
    if (delBtn) {
      if (window.confirm('למחוק יצירה זו מההיסטוריה האישית?')) {
        deleteHistoryRecord(delBtn.getAttribute('data-pa-hist-del'));
        renderPersonalHistoryTab(document.getElementById('pa-history-search')?.value || '');
      }
    }
  });

  // Personal Inbox -> Open Library Comment Thread Directly
  document.getElementById('personal-inbox-list')?.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-lib-reader]');
    if (openBtn) {
      const id = openBtn.getAttribute('data-open-lib-reader');
      switchView('library');
      openLibraryReader(id);
    }
  });

  // Library Full-Screen Reader Modal, Book Page Slider & Per-Page Comments
  document.getElementById('library-date-from')?.addEventListener('change', loadLibraryItems);
  document.getElementById('library-date-to')?.addEventListener('change', loadLibraryItems);
  document.getElementById('btn-reader-prev-page')?.addEventListener('click', () => {
    const s = document.getElementById('reader-page-slider');
    if (s) goToReaderPage(Number(s.value) - 1);
  });
  document.getElementById('btn-reader-next-page')?.addEventListener('click', () => {
    const s = document.getElementById('reader-page-slider');
    if (s) goToReaderPage(Number(s.value) + 1);
  });
  document.getElementById('reader-page-slider')?.addEventListener('input', (e) => goToReaderPage(Number(e.target.value)));
  document.getElementById('btn-reader-cmt-scope')?.addEventListener('click', toggleReaderCommentsPageFilter);
  document.getElementById('reader-pager-bar')?.addEventListener('click', (e) => {
    const jmp = e.target.closest('[data-jump-reader-page]');
    if (jmp) goToReaderPage(Number(jmp.getAttribute('data-jump-reader-page')));
  });
  document.getElementById('btn-close-lib-reader')?.addEventListener('click', closeLibraryReader);
  document.getElementById('btn-reader-fullscreen')?.addEventListener('click', toggleReaderFullscreen);
  document.getElementById('library-reader-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeLibraryReader();
  });
  document.getElementById('reader-comment-form')?.addEventListener('submit', submitReaderComment);
  document.getElementById('reader-comments-list')?.addEventListener('click', (e) => {
    const jmp = e.target.closest('[data-jump-reader-page]');
    if (jmp) {
      goToReaderPage(Number(jmp.getAttribute('data-jump-reader-page')));
      document.getElementById('reader-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const repBtn = e.target.closest('[data-reader-reply]');
    if (repBtn) {
      const [cid, num, sender] = repBtn.getAttribute('data-reader-reply').split('|');
      setReaderReplyTarget(cid, Number(num), sender);
      return;
    }
    const editBtn = e.target.closest('[data-reader-edit-comment]');
    if (editBtn) {
      editReaderCommentPrompt(editBtn.getAttribute('data-reader-edit-comment'));
      return;
    }
    const delBtn = e.target.closest('[data-reader-del-comment]');
    if (delBtn) {
      const [cid, iid] = delBtn.getAttribute('data-reader-del-comment').split('|');
      deleteReaderComment(cid, iid);
    }
  });
  document.getElementById('reader-actions')?.addEventListener('click', (e) => {
    const pdfBtn = e.target.closest('[data-lib-download-pdf]');
    if (pdfBtn) return downloadLibraryItemPdf(pdfBtn.getAttribute('data-lib-download-pdf'));
    const wordBtn = e.target.closest('[data-lib-download-word]');
    if (wordBtn) return downloadLibraryItemWord(wordBtn.getAttribute('data-lib-download-word'));
    const openBtn = e.target.closest('[data-lib-open-editor]');
    if (openBtn) {
      const item = getLibraryItemById(openBtn.getAttribute('data-lib-open-editor'));
      if (item) {
        closeLibraryReader();
        setEditorContent(item.title, item.content);
        switchView('studio');
        showToast('המסמך נטען לעורך!', 'info');
      }
    }
  });

  // Alon Shabbat Sponsorship Modal, Embedded Locked Dedication, Studio Jump & Personal-Area Publish
  document.getElementById('btn-open-alon-sponsor')?.addEventListener('click', openSponsorAlonModal);
  document.getElementById('btn-close-alon-sponsor')?.addEventListener('click', closeSponsorAlonModal);
  document.getElementById('alon-sponsor-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeSponsorAlonModal();
  });
  document.getElementById('alon-sponsor-search')?.addEventListener('input', filterAlonSponsorSelectOptions);
  ['alon-sponsor-target-select', 'alon-sponsor-ded-type', 'alon-sponsor-ded-text', 'alon-sponsor-donor', 'alon-sponsor-scope', 'alon-sponsor-week', 'alon-sponsor-issues'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', updateAlonSponsorPricePreview);
    document.getElementById(id)?.addEventListener('change', updateAlonSponsorPricePreview);
  });
  document.getElementById('alon-sponsor-form')?.addEventListener('submit', submitAlonSponsorship);
  document.getElementById('alon-pending-sponsors-box')?.addEventListener('click', (e) => {
    const emb = e.target.closest('[data-embed-sponsor]');
    if (emb) embedSponsorBlockIntoAlon(emb.getAttribute('data-embed-sponsor'));
  });
  document.getElementById('btn-alon-jump-studio')?.addEventListener('click', () => {
    document.querySelector('[data-alon-studio-tab="canvas"]')?.click();
    document.getElementById('alon-review-anchor')?.scrollIntoView({ behavior: 'smooth' });
  });
  // Switch between Studio AI Generator Tab and Live A4 Canvas Tab
  document.querySelectorAll('[data-alon-studio-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-alon-studio-tab');
      document.querySelectorAll('[data-alon-studio-tab]').forEach((b) => {
        const active = b.getAttribute('data-alon-studio-tab') === tab;
        b.classList.toggle('bg-midnight', active);
        b.classList.toggle('text-gold-light', active);
        b.classList.toggle('text-slate-600', !active);
      });
      document.getElementById('alon-studio-panel-generator')?.classList.toggle('hidden', tab !== 'generator');
      document.getElementById('alon-studio-panel-canvas')?.classList.toggle('hidden', tab !== 'canvas');
    });
  });
  // Copy all generated & manually arranged Alon content with 1 click!
  document.getElementById('btn-copy-all-alon-gen')?.addEventListener('click', async () => {
    const cfg = store.alonConfig || {};
    const blocks = Array.isArray(cfg.blocks) && cfg.blocks.length ? cfg.blocks : cfg.generatedSections || [];
    const lines = blocks
      .filter((b) => b && (b.title || b.content))
      .map((b) => `${b.tag ? `[${b.tag}]\n` : ''}${b.title ? `${b.title}\n` : ''}${b.content || ''}`.trim());
    const fullText = lines.join('\n\n────────────────\n\n');
    if (!fullText) {
      return showToast('אין עדיין תוכן מגונרט בעלון להעתקה. גנרט תחילה בלשונית מחולל הנושאים!', 'error');
    }
    try {
      await navigator.clipboard.writeText(fullText);
      showToast('כל תוכן העלון המגונרט והמסודר הועתק ללוח! ניתן להדביק בכל מקום.', 'success');
    } catch {
      showToast('לא ניתן להעתיק אוטומטית בדפדפן זה', 'error');
    }
  });
  document.querySelectorAll('[data-cv-add-shape]').forEach((b) => {
    b.addEventListener('click', () => addShapeOrIconBlock('shape', b.getAttribute('data-cv-add-shape')));
  });
  document.querySelectorAll('[data-cv-add-icon]').forEach((b) => {
    b.addEventListener('click', () => addShapeOrIconBlock('icon', b.getAttribute('data-cv-add-icon')));
  });
  document.querySelectorAll('[data-alon-ai-tool]').forEach((b) => {
    b.addEventListener('click', () => runAlonStudioAiTool(b.getAttribute('data-alon-ai-tool')));
  });
  updateAlonAiQuotaBadge();
  document.getElementById('btn-pa-publish-alon-lib')?.addEventListener('click', () => {
    openPublishToLibraryModal({ prefillFromAlon: true });
  });
  document.getElementById('btn-post-draft-export')?.addEventListener('click', exportApprovedAlonPdf);
  document.getElementById('btn-post-draft-edit')?.addEventListener('click', closeAlonPostDraftModal);
  document.getElementById('btn-alon-fullscreen')?.addEventListener('click', () => {
    const el = document.getElementById('alon-review-anchor');
    if (!el) return;
    if (!document.fullscreenElement) {
      el.classList.add('bg-[#f8fafc]', 'p-5', 'overflow-y-auto');
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Paid Timed Dedication Presets & Live Preview
  document.querySelectorAll('[data-ded-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [unit, qty] = (btn.getAttribute('data-ded-preset') || 'days|1').split('|');
      applyDedicationPreset(unit, Number(qty));
    });
  });
  document.getElementById('pa-ded-duration-unit')?.addEventListener('change', updateDedicationPricePreview);
  document.getElementById('pa-ded-duration-qty')?.addEventListener('input', updateDedicationPricePreview);
  document.getElementById('pa-dedication-text')?.addEventListener('input', updateDedicationPricePreview);
  document.getElementById('pa-dedication-custom-type')?.addEventListener('input', updateDedicationPricePreview);

  // Custom events from auth-billing & toast progress loader
  document.addEventListener('app:pa-rendered', () => {
    renderPersonalDedicationStatus();
    updateDedicationPricePreview();
  });
  document.addEventListener('app:progress-dedication', (e) => {
    if (e.detail?.slotId) {
      renderLoadingDedicationSlot(e.detail.slotId, e.detail.contextKey);
    }
  });

  // Free-Topic Studio Generator + Post-Gen Assist (Upload to Library & AI Feedback)
  document.getElementById('btn-run-free-gen')?.addEventListener('click', () => {
    const mode = document.getElementById('free-gen-mode-select')?.value || 'chiddushim';
    runAiTextTransform(mode);
  });
  document.getElementById('btn-postgen-upload-lib')?.addEventListener('click', () => {
    openPublishToLibraryModal({ prefillFromEditor: true });
  });
  document.getElementById('ai-feedback-form')?.addEventListener('submit', submitAiImprovementFeedback);

  document.getElementById('btn-lang-toggle')?.addEventListener('click', toggleSiteLanguage);
  bindPreGenModalEvents();

  document.getElementById('btn-clear-author-filter')?.addEventListener('click', () => filterLibraryByAuthor(''));
  document.addEventListener('app:navigate-view', (e) => {
    if (e.detail?.view) switchView(e.detail.view);
  });

  // One-Time Minutes Slider (Pricing page + Low-Balance modal)
  document.getElementById('pricing-minutes-slider')?.addEventListener('input', () => {
    updateOneTimeMinutesSlider('pricing-minutes-slider', 'pricing-slider-mins', 'pricing-slider-price');
  });
  document.getElementById('btn-buy-pricing-slider')?.addEventListener('click', () => {
    buyOneTimeMinutesFromSlider('pricing-minutes-slider');
  });
  document.getElementById('lb-minutes-slider')?.addEventListener('input', () => {
    updateOneTimeMinutesSlider('lb-minutes-slider', 'lb-slider-mins', 'lb-slider-price');
  });
  document.getElementById('btn-buy-lb-slider')?.addEventListener('click', () => {
    buyOneTimeMinutesFromSlider('lb-minutes-slider', { closeLowBalance: true });
  });
  document.getElementById('btn-close-low-balance')?.addEventListener('click', closeLowBalanceModal);
  document.querySelectorAll('[data-lb-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [m, p, price, label] = btn.getAttribute('data-lb-quick').split('|');
      buyQuickLowBalancePack(Number(m), Number(p), Number(price), label);
    });
  });

  // Free Custom Dedication Type Toggle + Live Preview
  document.getElementById('pa-dedication-type')?.addEventListener('change', (e) => {
    document.getElementById('pa-dedication-custom-wrap')?.classList.toggle('hidden', e.target.value !== '__custom__');
    updateDedicationPricePreview();
  });

  // Regular Studio AI Automatic Document Designer (3 free proposals, pay only if chosen!)
  document.getElementById('btn-open-ai-doc-designer')?.addEventListener('click', openAiDocDesignerModal);
  document.getElementById('btn-close-ai-doc-designer')?.addEventListener('click', closeAiDocDesignerModal);
  document.getElementById('ai-doc-designer-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAiDocDesignerModal();
  });
  document.getElementById('aidoc-config-form')?.addEventListener('submit', generateAiDocDesignProposals);
  document.getElementById('aidoc-proposals-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-aidoc-pick]');
    if (card) selectAiDocProposal(card.getAttribute('data-aidoc-pick'));
  });
  document.getElementById('btn-aidoc-pay-ils')?.addEventListener('click', () => purchaseAndDownloadSelectedAiDesign('ils'));
  document.getElementById('btn-aidoc-pay-mins')?.addEventListener('click', () => purchaseAndDownloadSelectedAiDesign('minutes'));

  // Contact Us (Admin dashboard is now standalone at /dashbord)
  document.getElementById('contact-us-form')?.addEventListener('submit', submitContactInquiry);
}

function init() {
  loadState();
  applyLanguage(store.lang || 'he');
  applyAccessibility();
  updateBalanceUI();
  renderParashaBar();
  renderProfileGlossaryUI();
  renderAlonBuilderUI();
  renderKosherUI();
  renderVoiceAuthBadge();
  renderAuthNavbarUI();
  renderDedicationMarquee();
  renderPersonalDedicationStatus();
  updateDedicationPricePreview();
  renderHolidayOfferBanner();
  updateDonationCostPreview();
  loadAndRenderFloatingDonation();
  startAdminBroadcastPolling();
  startPresenceHeartbeat();
  checkImpersonateLoginFromUrl();
  renderHistoryDrawer();
  selectPronunciation(store.pronunciation);
  updateSavingsCalculator(document.getElementById('calc-hours-slider')?.value || 8);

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
