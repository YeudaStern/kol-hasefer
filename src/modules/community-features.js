/**
 * Community & Spiritual Enhancements Module:
 * 1. Golden Running Dedication Marquee Bar (לעילוי נשמת / זיווג הגון / רפואה שלמה / הצלחה)
 * 2. Sponsored Minutes/Pages Donations + Floating Claimable Banner on Site Entry
 * 3. Upcoming Jewish Holiday / Moed Gift & Discounted Bundle Offers
 * 4. Post-Generation AI Improvement Feedback (teaches the prompt not to repeat mistakes)
 */

import { persistState, store, updateBalanceUI } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { getActiveOwnerId } from './auth-billing.js';

const DEDICATION_ICONS = {
  'לעילוי נשמת': '🕯️',
  'לזיווג הגון': '💍',
  'לרפואה שלמה': '💚',
  'להצלחה וברכה': '✨',
  'לזכות כלל ישראל': '📖',
};

let activePools = [];

/* ==================== 1. GOLDEN DEDICATION MARQUEE ==================== */

export function renderDedicationMarquee() {
  const bar = document.getElementById('dedication-marquee-bar');
  const textEl = document.getElementById('dedication-marquee-text');
  if (!bar || !textEl) return;

  const ded = store.dailyDedication;
  if (!ded || !ded.text?.trim()) {
    // Default tasteful fictional running dedication until someone dedicates/donates
    textEl.textContent =
      '🕯️ הלימוד והגינרוטים היום מוקדשים לזכות ולברכת כלל ישראל, להצלחת לומדי התורה ולרפואת כל חולי עמו ישראל ✨   •   💍 ניתן להקדיש את היום לעילוי נשמת, לזיווג הגון או לכל נושא חופשי דרך האזור האישי! 🕯️';
    bar.classList.remove('hidden');
    return;
  }

  const icon = DEDICATION_ICONS[ded.type] || '🕯️';
  const fullLine = `${icon} הלימוד והגינרוטים היום מוקדשים ${ded.type} ${ded.text.trim()} ${icon}   •   יהי רצון שיעמדו הדברים לזכות ולברכה   •   ${icon} ${ded.type} ${ded.text.trim()} ${icon}`;
  textEl.textContent = fullLine;
  bar.classList.remove('hidden');
}

export function saveDailyDedication(ev) {
  ev?.preventDefault();
  const presetType = document.getElementById('pa-dedication-type')?.value || 'לעילוי נשמת';
  const customType = document.getElementById('pa-dedication-custom-type')?.value?.trim() || '';
  const type = presetType === '__custom__' && customType ? customType : presetType;
  const text = document.getElementById('pa-dedication-text')?.value?.trim() || '';

  if (!text) {
    store.dailyDedication = null;
    persistState();
    renderDedicationMarquee();
    showToast('חזרת להקדשת ברירת המחדל בראש האתר.', 'info');
    return;
  }

  store.dailyDedication = { type, text, updatedAt: new Date().toISOString() };
  persistState();
  renderDedicationMarquee();
  showToast(`ההקדשה (${type} ${text}) עלתה לשורה המוזהבת בראש האתר!`, 'success');
}

/* ==================== 2. SPONSORED DONATIONS & FLOATING BANNER ==================== */

export function updateDonationCostPreview() {
  const type = document.getElementById('donate-resource-type')?.value || 'minutes';
  const amount = Math.max(20, Number(document.getElementById('donate-amount-input')?.value) || 500);
  const unitCost = type === 'pages' ? 0.15 : 0.07;
  const cost = Math.max(5, Math.round(amount * unitCost));
  const out = document.getElementById('donate-cost-preview');
  if (out) {
    out.textContent = `עלות משוערת לתרומה: ₪${cost.toLocaleString('he-IL')} (${amount.toLocaleString('he-IL')} ${type === 'pages' ? 'דפי כתב יד' : 'דקות תמלול'})`;
  }
}

export async function submitSponsoredDonation(ev) {
  ev?.preventDefault();
  const donorName = document.getElementById('donate-donor-name')?.value?.trim() || store.authUser?.name || 'נדבן';
  const dedicationType = document.getElementById('donate-ded-type')?.value || 'לעילוי נשמת';
  const dedicationText = document.getElementById('donate-ded-text')?.value?.trim() || 'כלל ישראל';
  const resourceType = document.getElementById('donate-resource-type')?.value || 'minutes';
  const topicSel = document.getElementById('donate-topic-select');
  const topic = topicSel?.options?.[topicSel.selectedIndex]?.text || 'תמלול שיעורי תורה';
  const targetTab = topicSel?.value || (resourceType === 'pages' ? 'ocr' : 'audio');
  const totalAmount = Math.max(20, Number(document.getElementById('donate-amount-input')?.value) || 500);
  const maxPerUser = Math.max(5, Number(document.getElementById('donate-max-per-user')?.value) || 20);

  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'donate',
        donorName,
        dedicationType,
        dedicationText,
        resourceType,
        topic,
        targetTab,
        totalAmount,
        maxPerUser,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'שגיאה ביצירת התרומה');

    // Also reflect dedication on top golden marquee!
    store.dailyDedication = { type: dedicationType, text: dedicationText, updatedAt: new Date().toISOString() };
    store.totalPaidIls = (Number(store.totalPaidIls) || 0) + (Number(data.pool?.costIls) || 0);
    persistState();
    renderDedicationMarquee();

    await loadAndRenderFloatingDonation();
    showToast(`תזכו למצוות! תרמתם ${totalAmount} ${resourceType === 'pages' ? 'דפים' : 'דקות'} (${dedicationType} ${dedicationText}). ההודעה הצפה עלתה לאוויר!`, 'success');
  } catch (err) {
    showToast(err.message || 'שגיאה בשמירת התרומה', 'error');
  }
}

export async function loadAndRenderFloatingDonation() {
  try {
    const res = await fetch('/api/donations');
    const data = await res.json().catch(() => ({}));
    activePools = Array.isArray(data.pools) ? data.pools : [];
  } catch {
    activePools = [];
  }

  const banner = document.getElementById('floating-donation-banner');
  if (!banner) return;

  const userId = getActiveOwnerId();
  const available = activePools.find((p) => p.remainingAmount > 0 && !(p.claimedBy || []).includes(userId));
  if (!available) {
    banner.classList.add('hidden');
    return;
  }

  const unitLabel = available.resourceType === 'pages' ? 'דפי כתב יד' : 'דקות תמלול';
  const icon = DEDICATION_ICONS[available.dedicationType] || '🕯️';
  const msgEl = document.getElementById('floating-donation-msg');
  const subEl = document.getElementById('floating-donation-sub');
  const claimBtn = document.getElementById('btn-claim-floating-donation');

  if (msgEl) {
    msgEl.textContent = `${icon} נותרו ${available.remainingAmount} מתוך ${available.totalAmount} ${unitLabel} בחינם בנושא: ${available.topic}!`;
  }
  if (subEl) {
    subEl.textContent = `הוקדש ${available.dedicationType} ${available.dedicationText} (עד ${available.maxPerUser} לכל לומד)`;
  }
  if (claimBtn) {
    claimBtn.setAttribute('data-claim-pool-id', available.id);
    claimBtn.textContent = `תפוס ${available.maxPerUser} ${available.resourceType === 'pages' ? 'דפים' : 'דקות'} ונצל עכשיו`;
  }

  banner.classList.remove('hidden');
}

export async function claimFloatingDonation(onNavigate) {
  const claimBtn = document.getElementById('btn-claim-floating-donation');
  const poolId = claimBtn?.getAttribute('data-claim-pool-id');
  if (!poolId) return;

  try {
    const res = await fetch('/api/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim', poolId, userId: getActiveOwnerId() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'לא ניתן לממש תרומה זו');

    if (data.resourceType === 'pages') {
      store.pages = (Number(store.pages) || 0) + Number(data.granted || 0);
    } else {
      store.minutes = (Number(store.minutes) || 0) + Number(data.granted || 0);
    }
    persistState();
    updateBalanceUI();

    document.getElementById('floating-donation-banner')?.classList.add('hidden');
    showToast(
      `תפסת ${data.granted} ${data.resourceType === 'pages' ? 'דפי כתב יד' : 'דקות תמלול'} בחינם! מועבר ישירות למקום המימוש.`,
      'success',
    );
    if (typeof onNavigate === 'function') {
      onNavigate(data.targetTab || 'audio');
    }
  } catch (err) {
    showToast(err.message || 'שגיאה במימוש התרומה', 'error');
  }
}

/* ==================== 3. HOLIDAY / MOED GIFT & DISCOUNT BANNER ==================== */

function getUpcomingHolidayOffer() {
  const month = new Date().getMonth() + 1; // 1..12
  if (month === 12 || month === 1) {
    return {
      id: 'chanukah_2026',
      title: 'מבצע חנוכה ומועדי החורף',
      subtitle: 'קבלו 15 דקות תמלול מתנה לכבוד ימי האורה + 30% הנחה על חבילת חורף לכוללים!',
      giftMinutes: 15,
      bundleName: 'חבילת מועד מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת חנוכה מוזלת — ₪39 בלבד',
    };
  }
  if (month === 2 || month === 3) {
    return {
      id: 'purim_pesach',
      title: 'הטבת פורים והכנות לפסח',
      subtitle: '15 דקות מתנה להכנת דרשות והגדות + חבילה מוזלת לחגים!',
      giftMinutes: 15,
      bundleName: 'חבילת חג מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת פסח מוזלת — ₪39 בלבד',
    };
  }
  if (month === 4 || month === 5) {
    return {
      id: 'shavuot',
      title: 'הטבת מתן תורה — חג השבועות',
      subtitle: '15 דקות מתנה להכנת שיעורי תיקון ליל שבועות + חבילת חג מוזלת!',
      giftMinutes: 15,
      bundleName: 'חבילת שבועות מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
      bundleLabel: 'חבילת שבועות — ₪39 בלבד',
    };
  }
  return {
    id: 'chagim_special',
    title: 'הטבת מועד מיוחדת ללומדי תורה',
    subtitle: 'קבלו 15 דקות תמלול מתנה + חבילת מועד מוזלת לשיעורים וחידושי תורה!',
    giftMinutes: 15,
    bundleName: 'חבילת מועד מוזלת (500 דק׳ + 150 דפים)|500|150|39|1',
    bundleLabel: 'חבילת מועד מוזלת — ₪39 בלבד',
  };
}

export function renderHolidayOfferBanner() {
  const offer = getUpcomingHolidayOffer();
  const titleEl = document.getElementById('holiday-offer-title');
  const subEl = document.getElementById('holiday-offer-sub');
  const giftBtn = document.getElementById('btn-claim-holiday-gift');
  const bundleBtn = document.getElementById('btn-holiday-bundle');

  if (titleEl) titleEl.textContent = offer.title;
  if (subEl) subEl.textContent = offer.subtitle;
  if (bundleBtn) {
    bundleBtn.textContent = offer.bundleLabel;
    bundleBtn.setAttribute('data-checkout', offer.bundleName);
  }
  if (giftBtn) {
    const claimed = store.claimedHolidayGift === offer.id;
    giftBtn.disabled = claimed;
    giftBtn.textContent = claimed ? '✓ דקות המתנה כבר נאספו' : `🎁 קבל ${offer.giftMinutes} דקות מתנה`;
  }
}

export function claimHolidayGift() {
  const offer = getUpcomingHolidayOffer();
  if (store.claimedHolidayGift === offer.id) {
    showToast('כבר קיבלת את דקות המתנה למועד זה!', 'info');
    return;
  }
  store.minutes = (Number(store.minutes) || 0) + offer.giftMinutes;
  store.claimedHolidayGift = offer.id;
  persistState();
  updateBalanceUI();
  renderHolidayOfferBanner();
  showToast(`קיבלת ${offer.giftMinutes} דקות תמלול מתנה לכבוד ${offer.title}!`, 'success');
}

/* ==================== 4. POST-GENERATION AI FEEDBACK & LEARNING ==================== */

export function showPostGenerationAssistBar() {
  document.getElementById('post-gen-assist-bar')?.classList.remove('hidden');
}

export async function submitAiImprovementFeedback(ev) {
  ev?.preventDefault();
  const inp = document.getElementById('ai-feedback-input');
  const note = inp?.value?.trim();
  if (!note) {
    showToast('כתוב בקצרה מה לא היה מדויק כדי שה-AI ילמד לפעמים הבאות', 'info');
    return;
  }

  // Save directly into user's active AI learning rules so future prompts obey it immediately!
  store.aiLearningRules = [note, ...(store.aiLearningRules || [])].slice(0, 12);
  persistState();

  try {
    await fetch('/api/ai-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note,
        taskType: 'editor',
        userName: store.authUser?.name || 'משתמש',
      }),
    });
  } catch {
    // Saved locally in aiLearningRules
  }

  if (inp) inp.value = '';
  showToast('תודה! ההערה נשלחה למערכת והתווספה להנחיות המודל כדי שלא יחזור על הטעות.', 'success');
}
