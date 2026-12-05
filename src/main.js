import { RARITIES, RARITY_ORDER, CATEGORIES } from './data/packs.js';
import {
  WORLD_STAGES,
  SOCIAL_TASKS,
  CARD_EXP_MAP,
  COINS_PER_DRAW,
  HOLD_COINS_PER_DRAW,
  MAX_COINS_PER_MIN,
} from './data/worldLevels.js';
import { store } from './game/store.js';
import { getCardShareCode, resolveCardByShareCode } from './data/triviaCatalog.js';
import { sfx } from './audio/sfx.js';
import { BGM_TRACKS } from './audio/bgmTracks.js';
import { LuminousOrbCanvas } from './ui/orbCanvas.js';
import { shareTriviaCard } from './ui/shareCard.js';
import { createTrueFalseMode } from './ui/trueFalseMode.js';
import {
  createCardArtworkDataUrl,
  createPixelIconDataUrl,
  createCategoryPixelIconUrl,
  renderCardSceneFrame,
} from './ui/cardArt.js';
import { PIXEL_ICONS } from './ui/pixelIcons.js';

function pixelHeartSvg(faved) {
  return faved ? PIXEL_ICONS.heartFilled : PIXEL_ICONS.heartOutline;
}

function hydratePixelSlots() {
  document.querySelectorAll('.px-slot[data-px]').forEach((el) => {
    const key = el.dataset.px;
    if (PIXEL_ICONS[key]) {
      el.innerHTML = PIXEL_ICONS[key];
    }
  });
}

const artCache = new Map();
function getCardArt(card) {
  if (!artCache.has(card.id)) {
    artCache.set(card.id, createCardArtworkDataUrl(card));
  }
  return artCache.get(card.id);
}

/**
 * Cleanly condenses long Chinese trivia copy at punctuation boundaries so text NEVER clips!
 */
function shortenTriviaText(text, maxChars) {
  if (!text) return '';
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  // Try to cut cleanly at sentence punctuation if reasonably close to maxChars
  const lastSentence = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('！'), slice.lastIndexOf('？'));
  if (lastSentence >= Math.floor(maxChars * 0.58)) {
    return slice.slice(0, lastSentence + 1);
  }
  const lastComma = Math.max(slice.lastIndexOf('，'), slice.lastIndexOf('：'), slice.lastIndexOf('；'));
  if (lastComma >= Math.floor(maxChars * 0.65)) {
    return `${slice.slice(0, lastComma)}。`;
  }
  return `${slice.slice(0, maxChars - 1)}…`;
}

// ================= STATE =================
let isAnimating = false;
let galleryMode = null; // null | 'reveal' | 'backpack'
let galleryItems = []; // [{ card, isNew }]
let galleryIndex = 0;

// One-by-one reveal state for multi-draws (1..5)
let revealedCount = 1;
let lastRevealAdvanceAt = 0;
let pendingLevelUpStage = null;

// Album (图鉴) filter state
let backpackFilter = 'ALL';

// Leaderboard & World modal state
let rankSortBy = 'score';

// Press-and-hold continuous EXP consumption state
let holdFeedTimeout = null;
let holdFeedInterval = null;
let holdingRarity = null;

const galleryOverlayEl = document.getElementById('gallery-overlay');
const galleryTopBarEl = document.getElementById('gallery-top-bar');
const galleryFiltersEl = document.getElementById('gallery-filters');
const galleryActionsEl = document.getElementById('gallery-actions');
const carouselStageEl = document.getElementById('carousel-stage');
const backpackGridWrapEl = document.getElementById('backpack-grid-wrap');
const backpackGridEl = document.getElementById('backpack-grid');
const galleryEmptyEl = document.getElementById('gallery-empty');
const backOrbBtnEl = document.getElementById('btn-back-orb');
const albumBtnEl = document.getElementById('btn-album');
const expCardBarWrapEl = document.getElementById('exp-card-bar-wrap');
const expCardBarEl = document.getElementById('exp-card-bar');
const rankModalEl = document.getElementById('rank-modal');
const achModalEl = document.getElementById('ach-modal');
const cardZoomOverlayEl = document.getElementById('card-zoom-overlay');
const cardZoomSlotEl = document.getElementById('card-zoom-slot');
const worldModalEl = document.getElementById('world-modal');
const resourceModalEl = document.getElementById('resource-modal');
const evoBannerEl = document.getElementById('evo-banner');

// ================= PRESS-HOLD CONTINUOUS DRAW & TAP SINGLE DRAW ORB =================
const RARITY_CRESTS = {
  N: PIXEL_ICONS.crestN,
  R: PIXEL_ICONS.crestR,
  SR: PIXEL_ICONS.crestSR,
  SSR: PIXEL_ICONS.crestSSR,
  UR: PIXEL_ICONS.crestUR,
};

let holdSessionBonusCoins = 0;
let holdSessionNewItems = [];
let displayedWorldLevel = store.getWorldStatus().level;

const orbCanvas = new LuminousOrbCanvas(document.getElementById('orb-canvas'), {
  onOutOfCoins: () => {
    sfx.playTap();
    openResourceModal();
    showEvolutionBanner('星尘币不足，等待自动产出或领取互动福利！');
  },
  // Horizontal swipe on World stage -> quickly cycle between unlocked World levels!
  onSwipeWorld: (dir) => {
    if (galleryMode || isAnimating) return;
    const maxLv = store.getWorldStatus().level;
    if (maxLv <= 0) {
      sfx.playTap();
      showEvolutionBanner('升级世界后即可左右滑动切换已解锁形态！');
      return;
    }
    displayedWorldLevel = (displayedWorldLevel + dir + (maxLv + 1)) % (maxLv + 1);
    orbCanvas.setWorldLevel(displayedWorldLevel);
    sfx.playTap();
    const st = WORLD_STAGES[displayedWorldLevel];
    showEvolutionBanner(`已切换：Lv.${st.level} · ${st.name}`);
  },
  // Single Click ONLY -> 1x Draw (double-tap 10-pull and hold-draw disabled per design)
  onTapDraw: () => triggerDrawBatch(1),
  onDoubleTapDraw: () => triggerDrawBatch(1),
  onHoldDrawTick: null,
  onHoldDrawEnd: null,
});

let pendingBonusCoinsMsg = '';

function pulseMiniExpCard(rarityKey) {
  const el = expCardBarEl.querySelector(`.exp-pack-card[data-rarity="${rarityKey}"]`);
  if (!el) return;
  el.classList.remove('card-pop');
  void el.offsetWidth;
  el.classList.add('card-pop');
}

function triggerDrawBatch(count = 1) {
  if (isAnimating || galleryMode) return;
  if (store.getRemainingDraws() < count) {
    sfx.playTap();
    openResourceModal();
    showEvolutionBanner('✨ 探索次数已用完！关注猫巫 (+100次) 或升级星球 (+16次) 可继续探索');
    return;
  }
  isAnimating = true;

  const res = store.drawBatch(count);
  if (!res) {
    isAnimating = false;
    openResourceModal();
    return;
  }
  const { items, highestRarity, totalSrBonusCoins } = res;
  pendingBonusCoinsMsg = totalSrBonusCoins > 0 ? ` · 首解获 +${totalSrBonusCoins} 星尘币` : '';

  // Ensure NEW cards are always prominently showcased while keeping World visible behind!
  const revealOrder = [...items].reverse();

  orbCanvas.triggerBurst(highestRarity, Math.min(5, items.length));
  sfx.playOrbBurst(highestRarity, Math.min(5, items.length));

  // Snappy 45ms handoff so the card blooms fluidly right out of the orb burst without lag!
  setTimeout(() => {
    openRevealFlow(revealOrder);
    isAnimating = false;
  }, 45);

  updateTopAndBag();
}

async function copyCardCodeToClipboard(code, btnEl) {
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
      ok = true;
    }
  } catch {
    // fallback below
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      ok = true;
    } catch {
      // ignore
    }
  }
  sfx.playChargeStep(3);
  if (btnEl) {
    const orig = btnEl.dataset.origLabel || btnEl.innerHTML;
    btnEl.dataset.origLabel = orig;
    btnEl.classList.add('is-copied');
    btnEl.textContent = '✓ 已复制';
    setTimeout(() => {
      btnEl.classList.remove('is-copied');
      btnEl.innerHTML = orig;
    }, 1500);
  }
  showEvolutionBanner(`📋 已复制热梗编码 ${code}，发给好友即可召唤神梗！`);
}

// ================= LUXURY CARD BUILDER =================
function buildArtCard(card, { isNew = false } = {}) {
  const r = RARITIES[card.rarity] || RARITIES.N;
  const cat = CATEGORIES[card.category];
  const isFav = Boolean(store.state.collection[card.id]?.favorite);
  const isHighTier = ['SR', 'SSR', 'UR'].includes(card.rarity);
  const isTopTier = card.rarity === 'SSR' || card.rarity === 'UR';
  const pixelIconUrl = createPixelIconDataUrl(card.icon);
  const catPixelUrl = createCategoryPixelIconUrl(card.category);
  const displayTitle = shortenTriviaText(card.title, 24);
  const displayFact = shortenTriviaText(card.fact, 46);
  const displayPunchline = shortenTriviaText(card.mindBlown, 20);
  const shareCode = getCardShareCode(card);

  const sparklesHtml = isHighTier
    ? `
      <span class="card-sparkle" style="top:14%;left:14%;animation-delay:0s">✦</span>
      <span class="card-sparkle" style="top:20%;right:13%;animation-delay:0.8s">✦</span>
      ${isTopTier ? '<span class="card-sparkle" style="bottom:20%;left:16%;animation-delay:1.4s">✧</span>' : ''}
      ${card.rarity === 'UR' ? '<span class="card-sparkle" style="bottom:16%;right:15%;animation-delay:0.4s">✦</span>' : ''}
    `
    : '';

  const ringsHtml =
    card.rarity === 'N'
      ? '<div class="card-art-ring"></div>'
      : card.rarity === 'R'
      ? '<div class="card-art-ring"></div><div class="card-art-ring-inner"></div>'
      : '<div class="card-art-ring"></div><div class="card-art-ring-inner"></div><div class="card-art-ring-outer"></div>';

  const wrapper = document.createElement('div');
  wrapper.className = `art-card rarity-${card.rarity}`;
  wrapper.innerHTML = `
    <div class="art-card-surface">
      <div class="swipe-stamp swipe-stamp-left">老冲浪人懂的</div>
      <div class="swipe-stamp swipe-stamp-right">绷不住了！</div>
      <div class="card-foil-pattern"></div>
      <div class="card-inner-frame"></div>
      ${isHighTier ? '<div class="card-foil-beam"></div>' : ''}

      <div class="card-hero-scene">
        <canvas class="card-live-bg" width="96" height="72" data-card-id="${card.id}"></canvas>
        <div class="card-top">
          <span class="rarity-chip">
            <span class="rarity-dot" style="background:${r.color};box-shadow:0 0 10px ${r.color}"></span>
            <span>${r.key} · ${r.label}</span>
            ${isNew ? '<span class="new-dot">NEW</span>' : ''}
          </span>
          <div class="card-top-actions">
            <button type="button" class="share-icon-btn" aria-label="分享卡片" title="分享卡片">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="3.2" r="2"/>
                <circle cx="4" cy="8" r="2"/>
                <circle cx="12" cy="12.8" r="2"/>
                <path d="M5.8 7l4.4-2.8M5.8 9l4.4 2.8"/>
              </svg>
            </button>
            <button type="button" class="fav-icon-btn ${isFav ? 'faved' : ''}" aria-label="收藏">
              ${pixelHeartSvg(isFav)}
            </button>
          </div>
        </div>

        <div class="card-crest-wrap">
          <div class="card-art-glow" style="background:${r.color}"></div>
          ${ringsHtml}
          ${sparklesHtml}
          <div class="card-medallion">
            <img class="card-pixel-sprite" src="${pixelIconUrl}" alt="" />
          </div>
        </div>
      </div>

      <div class="card-content">
        <div class="card-divider"><span></span><i>✦</i><span></span></div>
        <h2 class="card-title">${displayTitle}</h2>
        <p class="card-fact">${displayFact}</p>
        <div class="card-punchline">${displayPunchline}</div>

        <div class="card-origin">
          <span><img class="card-cat-sprite" src="${catPixelUrl}" alt="" />${cat.name}</span>
          <div class="card-origin-right">
            <button type="button" class="card-code-btn" aria-label="复制热梗编码" title="点击复制专属梗码 ${shareCode}">#${shareCode}<i class="code-copy-tag"> 复制</i></button>
            <button type="button" class="card-expand-btn" aria-label="展开详情">详情</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const liveBgCanvas = wrapper.querySelector('canvas.card-live-bg');
  if (liveBgCanvas) {
    const bgCtx = liveBgCanvas.getContext('2d');
    if (bgCtx) renderCardSceneFrame(bgCtx, card, 0);
  }

  const shareBtn = wrapper.querySelector('.share-icon-btn');
  if (shareBtn) {
    shareBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    shareBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sfx.playTap();
      shareTriviaCard(card, showEvolutionBanner);
    });
  }

  const favBtn = wrapper.querySelector('.fav-icon-btn');
  favBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  favBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const faved = store.toggleFavorite(card.id);
    sfx.playTap();
    favBtn.classList.toggle('faved', faved);
    favBtn.innerHTML = pixelHeartSvg(faved);
  });

  const codeBtn = wrapper.querySelector('.card-code-btn');
  if (codeBtn) {
    codeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    codeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyCardCodeToClipboard(shareCode, codeBtn);
    });
  }

  const expandBtn = wrapper.querySelector('.card-expand-btn');
  expandBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  expandBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openTriviaDetail(card);
  });

  let cachedRect = null;
  let tiltRaf = 0;
  let pendingEvt = null;

  wrapper.addEventListener('pointerenter', () => {
    if (!wrapper.parentElement?.classList.contains('active')) return;
    cachedRect = wrapper.getBoundingClientRect();
  });

  wrapper.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const slot = wrapper.parentElement;
    if (!slot?.classList.contains('active') || slot.classList.contains('is-dragging')) return;
    pendingEvt = { cx: e.clientX, cy: e.clientY };
    if (tiltRaf) return;
    tiltRaf = requestAnimationFrame(() => {
      tiltRaf = 0;
      if (!pendingEvt) return;
      const rect = cachedRect || (cachedRect = wrapper.getBoundingClientRect());
      const x = Math.max(0, Math.min(1, (pendingEvt.cx - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (pendingEvt.cy - rect.top) / Math.max(1, rect.height)));
      const rotY = ((x - 0.5) * 9).toFixed(2);
      const rotX = ((0.5 - y) * 7).toFixed(2);
      wrapper.style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    });
  });

  wrapper.addEventListener('pointerleave', () => {
    cachedRect = null;
    pendingEvt = null;
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = 0;
    }
    wrapper.style.transform = 'rotateX(0deg) rotateY(0deg)';
  });

  return wrapper;
}

let revealBatchExp = 0;

const TUTORIAL_STEP_KEY = 'memes_tutorial_step_v1';
let tutorialStep = (() => {
  try {
    return localStorage.getItem(TUTORIAL_STEP_KEY) || 'tap_orb_1';
  } catch {
    return 'tap_orb_1';
  }
})();
let pendingStepAfterReveal = null;

function setTutorialStep(step) {
  tutorialStep = step;
  try {
    localStorage.setItem(TUTORIAL_STEP_KEY, step);
  } catch {
    // Ignore storage errors
  }
}

function isPlanetModeActive() {
  const homeHidden = document.getElementById('home-hub')?.classList.contains('hidden');
  const tfHidden = document.getElementById('tf-overlay')?.classList.contains('hidden');
  return Boolean(homeHidden && tfHidden);
}

function showOrbGuide(text) {
  if (!isPlanetModeActive()) return;
  dismissOrbGuide(true);
  const tipEl = document.createElement('div');
  tipEl.id = 'orb-guide-tip';
  tipEl.className = 'orb-guide-tip';
  tipEl.innerHTML = `<span class="feed-guide-dot">✦</span><span>${text}</span>`;
  document.querySelector('.app-shell')?.appendChild(tipEl);
}

function dismissOrbGuide(instant = false) {
  const tipEl = document.getElementById('orb-guide-tip');
  if (!tipEl) return;
  if (instant) {
    tipEl.remove();
    return;
  }
  if (tipEl.classList.contains('is-hiding')) return;
  tipEl.classList.add('is-hiding');
  setTimeout(() => tipEl.remove(), 240);
}

function showSideSwipeGuides() {
  let hintEl = document.getElementById('swipe-guide-hint');
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.id = 'swipe-guide-hint';
    hintEl.className = 'swipe-guide-layer';
    hintEl.innerHTML = `
      <div class="swipe-side-cue swipe-side-left">
        <span class="swipe-cue-chevron">‹</span>
        <span class="swipe-cue-dir">左滑</span>
        <span class="swipe-cue-label">早就懂了</span>
      </div>
      <div class="swipe-side-cue swipe-side-right">
        <span class="swipe-cue-chevron">›</span>
        <span class="swipe-cue-dir">右滑</span>
        <span class="swipe-cue-label">绷不住了</span>
      </div>
    `;
    galleryOverlayEl.appendChild(hintEl);
  }
  hintEl.classList.remove('is-hiding');
}

function dismissSwipeGuide() {
  const hintEl = document.getElementById('swipe-guide-hint');
  if (!hintEl || hintEl.classList.contains('is-hiding')) return;
  hintEl.classList.add('is-hiding');
  setTimeout(() => hintEl.remove(), 260);
}

function showFeedGuide() {
  if (!isPlanetModeActive()) return;
  if (document.getElementById('feed-guide-tip')) return;
  const tipEl = document.createElement('div');
  tipEl.id = 'feed-guide-tip';
  tipEl.className = 'feed-guide-tip';
  tipEl.innerHTML = `
    <span class="feed-guide-dot">✦</span>
    <span>点击下方已收到的 <b>N / R / SR / SSR / UR</b> 卡牌，可为星球注入经验升级</span>
  `;
  tipEl.addEventListener('click', () => {
    dismissFeedGuide();
    setTutorialStep('done');
  });
  document.querySelector('.app-shell')?.appendChild(tipEl);
}

function dismissFeedGuide(instant = false) {
  const tipEl = document.getElementById('feed-guide-tip');
  if (!tipEl) return;
  if (instant) {
    tipEl.remove();
    return;
  }
  if (tipEl.classList.contains('is-hiding')) return;
  tipEl.classList.add('is-hiding');
  setTimeout(() => tipEl.remove(), 260);
}

if (expCardBarWrapEl) {
  expCardBarWrapEl.addEventListener('pointerdown', () => {
    if (tutorialStep === 'feed_card') {
      dismissFeedGuide();
      setTutorialStep('done');
    }
  });
}

// ================= ONE-BY-ONE REVEAL FLOW =================
function openRevealFlow(items, totalExp = 0) {
  galleryMode = 'reveal';
  galleryItems = items;
  revealBatchExp = totalExp;
  revealedCount = 1;
  galleryIndex = 0;
  lastRevealAdvanceAt = performance.now();

  stopHoldFeed();
  // Keep World & bottom cards visible behind the drawn card!
  galleryOverlayEl.classList.remove('album-mode');
  galleryTopBarEl.classList.add('hidden');
  backpackGridWrapEl.classList.add('hidden');
  galleryEmptyEl.classList.add('hidden');
  galleryActionsEl.classList.add('hidden');
  backOrbBtnEl.classList.add('hidden');

  carouselStageEl.innerHTML = '';
  carouselStageEl.classList.remove('hidden');
  galleryOverlayEl.classList.remove('hidden');

  appendRevealedCardSlot(0);
  dismissOrbGuide();
  if (tutorialStep === 'tap_orb_1') {
    setTutorialStep('swipe_1');
    showSideSwipeGuides();
  } else if (tutorialStep === 'tap_orb_2') {
    setTutorialStep('swipe_2');
  }
}

function appendRevealedCardSlot(idx) {
  const item = galleryItems[idx];
  const slot = document.createElement('div');
  slot.className = 'carousel-slot pre-deal';
  slot.dataset.index = String(idx);
  slot.appendChild(buildArtCard(item.card, { isNew: item.isNew }));

  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    if (idx !== galleryIndex && !isAnimating) {
      sfx.playTap();
      galleryIndex = idx;
      updateRevealCarouselPositions();
    }
  });

  carouselStageEl.appendChild(slot);
  galleryIndex = idx;
  updateRevealCarouselPositions();

  requestAnimationFrame(() => {
    slot.classList.remove('pre-deal');
    slot.classList.add('just-dealt');
    sfx.playCardDeal(idx);
    if (idx > 0 && (item.card.rarity === 'SSR' || item.card.rarity === 'UR')) {
      orbCanvas.triggerBurst(item.card.rarity, 1);
    }
    setTimeout(() => slot.classList.remove('just-dealt'), 430);
  });
}

function updateRevealCarouselPositions() {
  const slots = carouselStageEl.querySelectorAll('.carousel-slot');
  const posClasses = ['active', 'prev-1', 'next-1', 'prev-2', 'next-2', 'prev-3', 'next-3', 'far-prev', 'far-next'];

  slots.forEach((slot, idx) => {
    slot.classList.remove(...posClasses);
    const d = idx - galleryIndex;
    if (d === 0) slot.classList.add('active');
    else if (d === -1) slot.classList.add('prev-1');
    else if (d === 1) slot.classList.add('next-1');
    else if (d === -2) slot.classList.add('prev-2');
    else if (d === 2) slot.classList.add('next-2');
    else if (d === -3) slot.classList.add('prev-3');
    else if (d === 3) slot.classList.add('next-3');
    else if (d < 0) slot.classList.add('far-prev');
    else slot.classList.add('far-next');
  });
}

function updateRevealHint() {
  // Hint pill removed per user design for pure clean card presentation
}

function advanceRevealOrCollect() {
  if (galleryMode !== 'reveal' || isAnimating) return;
  const now = performance.now();
  if (now - lastRevealAdvanceAt < 120) return;
  lastRevealAdvanceAt = now;

  if (revealedCount < galleryItems.length) {
    const nextIdx = revealedCount;
    revealedCount += 1;
    appendRevealedCardSlot(nextIdx);
    updateRevealHint();
  } else {
    closeGalleryWithAnimation();
  }
}

// ================= UNIFIED ALBUM (图鉴: 3D CAROUSEL + COMPACT GRID TOGETHER) =================
function getCircularDelta(idx, center, total) {
  let d = idx - center;
  if (total > 2) {
    if (d > total / 2) d -= total;
    if (d < -total / 2) d += total;
  }
  return d;
}

function getFilteredBackpackItems() {
  return Object.entries(store.state.collection)
    .map(([id, info]) => ({ card: store.getCard(id), info }))
    .filter((x) => x.card)
    .filter(({ card, info }) => {
      if (backpackFilter === 'FAV') return info.favorite;
      if (backpackFilter !== 'ALL') return card.rarity === backpackFilter;
      return true;
    })
    .sort((a, b) => {
      const rDiff = RARITY_ORDER.indexOf(b.card.rarity) - RARITY_ORDER.indexOf(a.card.rarity);
      return rDiff !== 0 ? rDiff : b.info.firstObtainedAt - a.info.firstObtainedAt;
    })
    .map(({ card, info }) => ({ card, info, isNew: false }));
}

function openBackpackGallery() {
  if (isAnimating) return;
  sfx.playTap();
  stopHoldFeed();
  expCardBarWrapEl.classList.add('hidden');
  orbCanvas.setOrbVisible(false);

  galleryMode = 'backpack';
  galleryItems = getFilteredBackpackItems();
  galleryIndex = 0;

  galleryOverlayEl.classList.add('album-mode');
  galleryTopBarEl.classList.remove('hidden');
  galleryActionsEl.classList.remove('hidden');
  backOrbBtnEl.classList.remove('hidden');
  galleryOverlayEl.classList.remove('hidden');

  renderBackpackView();
}

function renderBackpackView() {
  if (galleryItems.length === 0) {
    carouselStageEl.classList.add('hidden');
    backpackGridWrapEl.classList.add('hidden');
    galleryEmptyEl.classList.remove('hidden');
    return;
  }

  galleryEmptyEl.classList.add('hidden');
  carouselStageEl.classList.remove('hidden');
  backpackGridWrapEl.classList.remove('hidden');

  renderBackpack3DCarousel();
  renderBackpackGrid();
  syncAlbumGridSelection(false);
}

function renderBackpackGrid() {
  renderAlbumActiveCardDetail();
}

function renderAlbumActiveCardDetail() {
  const activeItem = galleryItems[galleryIndex];
  if (!activeItem?.card) {
    backpackGridEl.innerHTML = '';
    return;
  }
  const { card } = activeItem;
  const r = RARITIES[card.rarity] || RARITIES.N;
  const cat = CATEGORIES[card.category];
  const pixelIconUrl = createPixelIconDataUrl(card.icon);
  const catPixelUrl = createCategoryPixelIconUrl(card.category);
  const shareCode = getCardShareCode(card);

  backpackGridEl.innerHTML = `
    <div class="album-detail-panel">
      <div class="album-detail-top">
        <div class="album-detail-icon-box" style="border-color:${r.color}">
          <img class="album-detail-sprite" src="${pixelIconUrl}" alt="" />
        </div>
        <div class="album-detail-meta">
          <div class="album-detail-badges">
            <span class="album-detail-rarity" style="color:${r.color};border-color:${r.color}55;background:${r.color}14">${r.key} · ${r.label}</span>
            <span class="album-detail-pill"><img class="card-cat-sprite" src="${catPixelUrl}" alt="" />${cat.name}</span>
            <button type="button" class="detail-copy-code-btn" id="btn-album-copy-code">#${shareCode} · 复制编码</button>
          </div>
          <div class="album-detail-index">第 ${galleryIndex + 1} / ${galleryItems.length} 张 · ${card.region} · 左右滑动切换</div>
        </div>
      </div>
      <h3 class="album-detail-title">${card.title}</h3>
      <div class="album-detail-fact-box">
        <div class="album-detail-label">名场面与出处科普</div>
        <p class="album-detail-fact">${card.fact}</p>
      </div>
      <div class="album-detail-punchline">
        <span class="album-detail-punchline-tag">灵魂锐评</span>
        <span>${card.mindBlown}</span>
      </div>
    </div>
  `;
  const albumCopyBtn = backpackGridEl.querySelector('#btn-album-copy-code');
  albumCopyBtn?.addEventListener('click', () => copyCardCodeToClipboard(shareCode, albumCopyBtn));
}

function syncAlbumGridSelection() {
  renderAlbumActiveCardDetail();
}

function openAlbumCardZoom(card) {
  sfx.playTap();
  cardZoomSlotEl.innerHTML = '';
  const el = buildArtCard(card, { isNew: false });
  cardZoomSlotEl.appendChild(el);
  cardZoomOverlayEl.classList.remove('hidden');
}

function closeAlbumCardZoom() {
  if (cardZoomOverlayEl.classList.contains('hidden')) return;
  sfx.playTap();
  cardZoomOverlayEl.classList.add('hidden');
  cardZoomSlotEl.innerHTML = '';
}

const triviaDetailModalEl = document.getElementById('trivia-detail-modal');
const triviaDetailBodyEl = document.getElementById('trivia-detail-body');
const btnCloseTriviaDetailEl = document.getElementById('btn-close-trivia-detail');

function openTriviaDetail(card) {
  if (!triviaDetailModalEl || !triviaDetailBodyEl) return;
  const r = RARITIES[card.rarity] || RARITIES.N;
  const cat = CATEGORIES[card.category];
  const pixelIconUrl = createPixelIconDataUrl(card.icon);
  const catPixelUrl = createCategoryPixelIconUrl(card.category);
  const shareCode = getCardShareCode(card);

  sfx.playTap();
  triviaDetailBodyEl.innerHTML = `
    <div class="trivia-detail-hero">
      <div class="trivia-detail-icon-wrap" style="border-color:${r.color}55;background:${r.color}14">
        <img class="trivia-detail-sprite" src="${pixelIconUrl}" alt="" />
      </div>
      <div class="trivia-detail-badges">
        <span class="trivia-detail-rarity" style="color:${r.color};border-color:${r.color}44;background:${r.color}14">
          ${r.key} · ${r.label}
        </span>
        <span class="trivia-detail-meta-pill">
          <img class="card-cat-sprite" src="${catPixelUrl}" alt="" />${cat.name}
        </span>
        <span class="trivia-detail-meta-pill">${card.region}</span>
        <button type="button" class="detail-copy-code-btn" id="btn-modal-copy-code">#${shareCode} · 复制编码</button>
      </div>
    </div>
    <h3 class="trivia-detail-title">${card.title}</h3>
    <div class="trivia-detail-section">
      <div class="trivia-detail-label">热梗来源与用法</div>
      <p class="trivia-detail-fact">${card.fact}</p>
    </div>
    <div class="trivia-detail-punchline">
      <span class="trivia-detail-punchline-tag">灵魂锐评</span>
      <span>${card.mindBlown}</span>
    </div>
  `;
  triviaDetailModalEl.classList.remove('hidden');
  const modalCopyBtn = triviaDetailBodyEl.querySelector('#btn-modal-copy-code');
  modalCopyBtn?.addEventListener('click', () => copyCardCodeToClipboard(shareCode, modalCopyBtn));
}

function closeTriviaDetail() {
  if (!triviaDetailModalEl || triviaDetailModalEl.classList.contains('hidden')) return;
  sfx.playTap();
  triviaDetailModalEl.classList.add('hidden');
}

if (btnCloseTriviaDetailEl) {
  btnCloseTriviaDetailEl.addEventListener('click', closeTriviaDetail);
}
if (triviaDetailModalEl) {
  triviaDetailModalEl.addEventListener('click', (e) => {
    if (e.target === triviaDetailModalEl) closeTriviaDetail();
  });
}

const ONBOARDING_STORAGE_KEY = 'memes_onboarding_seen_v1';
const onboardingModalEl = document.getElementById('onboarding-modal');
const btnGuideEl = document.getElementById('btn-guide');
const btnCloseOnboardingEl = document.getElementById('btn-close-onboarding');
const btnStartOnboardingEl = document.getElementById('btn-start-onboarding');

function openOnboardingModal() {
  if (!onboardingModalEl) return;
  sfx.playTap();
  onboardingModalEl.classList.remove('hidden');
}

function closeOnboardingModal() {
  if (!onboardingModalEl || onboardingModalEl.classList.contains('hidden')) return;
  sfx.playTap();
  onboardingModalEl.classList.add('hidden');
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

if (btnGuideEl) btnGuideEl.addEventListener('click', openOnboardingModal);
if (btnCloseOnboardingEl) btnCloseOnboardingEl.addEventListener('click', closeOnboardingModal);
if (btnStartOnboardingEl) btnStartOnboardingEl.addEventListener('click', closeOnboardingModal);
if (onboardingModalEl) {
  onboardingModalEl.addEventListener('click', (e) => {
    if (e.target === onboardingModalEl) closeOnboardingModal();
  });
}

function buildPlaceholderCard() {
  const wrapper = document.createElement('div');
  wrapper.className = 'art-card placeholder-card';
  wrapper.innerHTML = `
    <div class="art-card-surface placeholder-surface">
      <div class="placeholder-frame">
        <span class="placeholder-crest">${PIXEL_ICONS.crestN}</span>
        <span class="placeholder-label">待解锁</span>
      </div>
    </div>
  `;
  return wrapper;
}

function renderBackpack3DCarousel() {
  carouselStageEl.innerHTML = '';
  galleryItems.forEach((item, idx) => {
    const slot = document.createElement('div');
    slot.className = 'carousel-slot real-slot';
    slot.dataset.index = String(idx);
    slot.appendChild(buildArtCard(item.card, { isNew: false }));

    slot.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isAnimating) return;
      if (idx === galleryIndex) {
        // Clicking the active center card in Album zooms it to full drawn-card size!
        openAlbumCardZoom(item.card);
        return;
      }
      sfx.playTap();
      galleryIndex = idx;
      updateBackpack3DClasses();
      syncAlbumGridSelection(true);
    });

    carouselStageEl.appendChild(slot);
  });

  // When fewer than 5 cards exist in current filter, pad missing flanking slots with default card-backs!
  const missingCount = Math.max(0, 5 - galleryItems.length);
  for (let p = 0; p < missingCount; p++) {
    const ph = document.createElement('div');
    ph.className = 'carousel-slot placeholder-slot';
    ph.appendChild(buildPlaceholderCard());
    carouselStageEl.appendChild(ph);
  }

  updateBackpack3DClasses();
}

function updateBackpack3DClasses() {
  const realSlots = Array.from(carouselStageEl.querySelectorAll('.carousel-slot.real-slot'));
  const phSlots = Array.from(carouselStageEl.querySelectorAll('.carousel-slot.placeholder-slot'));
  const total = realSlots.length;
  if (total === 0) return;

  const posClasses = ['active', 'prev-1', 'next-1', 'prev-2', 'next-2', 'prev-3', 'next-3', 'far-prev', 'far-next'];
  const occupied = new Set();

  realSlots.forEach((slot, idx) => {
    slot.classList.remove(...posClasses);
    const d = getCircularDelta(idx, galleryIndex, total);
    let cls = d < 0 ? 'far-prev' : 'far-next';
    if (d === 0) cls = 'active';
    else if (d === -1) cls = 'prev-1';
    else if (d === 1) cls = 'next-1';
    else if (d === -2) cls = 'prev-2';
    else if (d === 2) cls = 'next-2';
    else if (d === -3) cls = 'prev-3';
    else if (d === 3) cls = 'next-3';
    slot.classList.add(cls);
    occupied.add(cls);
  });

  // Assign any remaining empty flanking positions symmetrically to default placeholder cards
  const desiredFlanks = ['prev-1', 'next-1', 'prev-2', 'next-2'].filter((c) => !occupied.has(c));
  phSlots.forEach((slot, i) => {
    slot.classList.remove(...posClasses);
    if (desiredFlanks[i]) {
      slot.classList.add(desiredFlanks[i]);
    } else {
      slot.classList.add('far-next');
    }
  });
}

function nextCard() {
  if (galleryMode !== 'backpack' || galleryItems.length <= 1) return;
  sfx.playTap();
  galleryIndex = (galleryIndex + 1) % galleryItems.length;
  updateBackpack3DClasses();
  syncAlbumGridSelection(true);
}

function prevCard() {
  if (galleryMode !== 'backpack' || galleryItems.length <= 1) return;
  sfx.playTap();
  galleryIndex = (galleryIndex - 1 + galleryItems.length) % galleryItems.length;
  updateBackpack3DClasses();
  syncAlbumGridSelection(true);
}

// ================= STAGGERED FLY-TO-EXP-BAR COLLECT ANIMATION =================
function closeGalleryWithAnimation() {
  if (!galleryMode || isAnimating) return;
  dismissSwipeGuide();
  if (galleryMode === 'reveal' && pendingStepAfterReveal) {
    const nextStep = pendingStepAfterReveal;
    pendingStepAfterReveal = null;
    setTutorialStep(nextStep);
    setTimeout(() => {
      if (nextStep === 'tap_orb_2') {
        showOrbGuide('再点一次星球，继续抽下一个顶流热梗');
      } else if (nextStep === 'feed_card') {
        showFeedGuide();
      }
    }, 460);
  }
  isAnimating = true;

  const isReveal = galleryMode === 'reveal';

  // Closing Unified Album returns swiftly to World Stage
  if (!isReveal) {
    sfx.playTap();
    galleryOverlayEl.classList.add('hidden');
    galleryOverlayEl.classList.remove('album-mode');
    galleryMode = null;
    isAnimating = false;
    orbCanvas.setOrbVisible(true);
    renderExpCardBar();
    return;
  }

  const visibleSlots = Array.from(carouselStageEl.querySelectorAll('.carousel-slot')).filter((el) =>
    ['active', 'prev-1', 'next-1', 'prev-2', 'next-2', 'prev-3', 'next-3'].some((c) => el.classList.contains(c))
  );
  visibleSlots.sort((a, b) => (a.classList.contains('active') ? 1 : b.classList.contains('active') ? -1 : 0));

  const stagger = visibleSlots.length > 1 ? 35 : 0;
  visibleSlots.forEach((slot, idx) => {
    const tilt = idx % 2 === 0 ? '-10deg' : '10deg';
    slot.style.setProperty('--fly-rot', tilt);
    setTimeout(() => {
      slot.classList.add('flying-to-bag');
      if (idx === 0 || idx === visibleSlots.length - 1) {
        sfx.playCollectSwoosh();
      }
    }, idx * stagger);
  });

  const totalAnimMs = Math.max(300, visibleSlots.length * stagger + 300);

  setTimeout(() => {
    galleryOverlayEl.classList.add('hidden');
    galleryMode = null;
    isAnimating = false;

    const worldStatus = store.getWorldStatus();
    orbCanvas.setWorldLevel(worldStatus.level);
    orbCanvas.setOrbVisible(true);
    renderExpCardBar();

    if (galleryItems[0]?.card?.rarity) {
      pulseMiniExpCard(galleryItems[0].card.rarity);
    }
  }, totalAnimMs);
}

function showEvolutionBanner(text) {
  evoBannerEl.textContent = text;
  evoBannerEl.classList.remove('hidden');
  clearTimeout(showEvolutionBanner._t);
  showEvolutionBanner._t = setTimeout(() => {
    evoBannerEl.classList.add('hidden');
  }, 3200);
}

// ================= WORLD EVOLUTION & MANUAL EXP FEEDING MODAL =================
function handleManualFeed(rarityKey = 'ALL') {
  const res = store.feedExpCards(rarityKey);
  if (!res) return;

  const rCol = rarityKey === 'ALL' ? '#FDE047' : RARITIES[rarityKey]?.color || '#FDE047';
  orbCanvas.setWorldLevel(res.newLevel);
  orbCanvas.triggerFeedAnimation(rCol, Math.min(30, 10 + res.fedCount * 3));

  if (res.leveledUp) {
    sfx.playOrbBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 3);
    orbCanvas.triggerBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 2);
    const coinTip = res.levelUpDraws > 0 ? ` · 奖励 +${res.levelUpDraws} 次探索！` : '';
    showEvolutionBanner(`✨ 世界进化：Lv.${res.newLevel} · ${res.newStage.name}${coinTip}`);
  } else if (res.cappedBeforeFollow) {
    sfx.playChargeStep(3);
    showEvolutionBanner('✨ 距离进化仅差一步！关注猫巫领取 +100 次即可突破 Lv.1');
  } else {
    sfx.playChargeStep(3);
    showEvolutionBanner(`⚡ 已注入 ${res.fedCount} 张经验卡（+${res.expGained} EXP）`);
  }

  renderWorldModal();
  updateTopAndBag();
}

function renderWorldModal() {
  const status = store.getWorldStatus();
  const listEl = document.getElementById('world-stage-list');
  listEl.innerHTML = '';
  WORLD_STAGES.forEach((st) => {
    const unlocked = status.level >= st.level;
    const isCurrent = status.level === st.level;
    const row = document.createElement('div');
    row.className = `rank-row${isCurrent ? ' is-me' : ''}${unlocked ? '' : ' stage-row-locked'}`;
    row.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal" style="color:${st.accent}">Lv.${st.level}</div>
        <div>
          <div class="rank-name">${st.name}</div>
        </div>
      </div>
      <button type="button" class="stage-preview-btn" data-lv="${st.level}">预览</button>
    `;
    row.querySelector('button').addEventListener('click', () => {
      sfx.playTap();
      orbCanvas.setWorldLevel(st.level);
      worldModalEl.classList.add('hidden');
      showEvolutionBanner(`🔭 预览形态：Lv.${st.level} · ${st.name}`);
    });
    listEl.appendChild(row);
  });
}

// ================= COLLECTION LEADERBOARD MODAL =================
function renderLeaderboard() {
  const list = store.getLeaderboard(rankSortBy);
  const me = list.find((r) => r.isMe);
  const totalPool = store.getTotalPoolCount();

  const banner = document.getElementById('rank-my-banner');
  banner.innerHTML = `
    <div class="rank-me-left">
      <div class="rank-me-name">
        <span>${me.name}</span>
        <button type="button" class="rank-edit-btn" id="btn-edit-nick">改名</button>
      </div>
      <div class="rank-me-sub">已收集 ${me.count}/${totalPool} · UR ${me.ur} · 收集分 ${me.score}</div>
    </div>
    <div class="rank-me-pos">#${me.rank}</div>
  `;

  banner.querySelector('#btn-edit-nick').addEventListener('click', () => {
    const next = window.prompt('输入你的排行榜昵称（最多 14 字）：', store.state.nickname);
    if (next !== null) {
      store.setNickname(next);
      renderLeaderboard();
    }
  });

  const listEl = document.getElementById('rank-list');
  listEl.innerHTML = '';
  list.forEach((row) => {
    const el = document.createElement('div');
    el.className = `rank-row${row.isMe ? ' is-me' : ''}`;
    const medalClass = row.rank === 1 ? 'top-1' : row.rank === 2 ? 'top-2' : row.rank === 3 ? 'top-3' : '';
    const medalHtml =
      row.rank === 1
        ? PIXEL_ICONS.crown
        : row.rank === 2
        ? PIXEL_ICONS.silver
        : row.rank === 3
        ? PIXEL_ICONS.bronze
        : `#${row.rank}`;

    el.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal ${medalClass}">${medalHtml}</div>
        <div>
          <div class="rank-name">${row.name}</div>
          <div class="rank-meta">图鉴 ${row.count}/${totalPool} · UR ${row.ur} · SSR ${row.ssr}</div>
        </div>
      </div>
      <div class="rank-val">${rankSortBy === 'score' ? `${row.score} 分` : `${row.count} 张`}</div>
    `;
    listEl.appendChild(el);
  });
}

function openLeaderboard() {
  sfx.playTap();
  renderLeaderboard();
  rankModalEl.classList.remove('hidden');
}

// ================= ACHIEVEMENTS MODAL (AWARDS STARDUST COINS) =================
function renderAchievementsModal() {
  const list = store.getAchievementsList();
  const completedCount = list.filter((a) => a.completed).length;
  const claimableList = list.filter((a) => a.claimable);
  const claimableCoins = claimableList.reduce((sum, a) => sum + a.rewardCoins, 0);

  const summaryEl = document.getElementById('ach-summary-bar');
  summaryEl.innerHTML = `
    <div class="ach-sum-left">
      <div class="ach-sum-title">已达成 ${completedCount} / ${list.length} 项成就</div>
      <div class="ach-sum-sub">完成成就可领取大量星尘币奖励</div>
    </div>
    <button type="button" class="ach-claim-all-btn" id="btn-ach-claim-all" ${claimableList.length === 0 ? 'disabled' : ''}>
      ${claimableList.length > 0 ? `一键领 +${claimableCoins} 币` : '暂无可领'}
    </button>
  `;

  summaryEl.querySelector('#btn-ach-claim-all')?.addEventListener('click', () => {
    const res = store.claimAllAchievements();
    if (res.count > 0) {
      sfx.playOrbBurst('SSR', 3);
      showEvolutionBanner(`🏅 已领取 ${res.count} 项成就奖励 +${res.totalCoins} 星尘币！`);
      renderAchievementsModal();
      updateTopAndBag();
    }
  });

  // Sort: claimable first -> in progress -> already claimed
  const sorted = [...list].sort((a, b) => {
    const scoreA = a.claimable ? 0 : !a.claimed ? 1 : 2;
    const scoreB = b.claimable ? 0 : !b.claimed ? 1 : 2;
    return scoreA !== scoreB ? scoreA - scoreB : b.ratio - a.ratio;
  });

  const listEl = document.getElementById('ach-list');
  listEl.innerHTML = '';
  sorted.forEach((ach) => {
    const row = document.createElement('div');
    row.className = `rank-row ach-row${ach.claimable ? ' is-claimable' : ''}${ach.claimed ? ' is-claimed' : ''}`;
    const btnText = ach.claimed ? '已领取' : ach.claimable ? `领 +${ach.rewardCoins}币` : `+${ach.rewardCoins}币`;
    row.innerHTML = `
      <div class="rank-row-left">
        <div class="rank-medal"><img class="px-list-sprite" src="${createPixelIconDataUrl(ach.icon)}" alt="" /></div>
        <div style="flex:1;min-width:0">
          <div class="rank-name">${ach.title}</div>
          <div class="rank-meta">${ach.desc}</div>
          <div class="ach-prog-wrap">
            <div class="ach-prog-bar"><i style="width:${Math.round(ach.ratio * 100)}%"></i></div>
            <span class="ach-prog-txt">${ach.current}/${ach.target}</span>
          </div>
        </div>
      </div>
      <button type="button" class="social-claim-btn ach-btn${ach.claimed ? ' claimed' : ''}" ${!ach.claimable ? 'disabled' : ''}>
        ${btnText}
      </button>
    `;

    if (ach.claimable) {
      row.querySelector('button').addEventListener('click', () => {
        const ok = store.claimAchievement(ach.id);
        if (ok) {
          sfx.playOrbBurst('SR', 2);
          showEvolutionBanner(`🏅 达成「${ok.title}」· 获得 +${ok.rewardCoins} 星尘币！`);
          renderAchievementsModal();
          updateTopAndBag();
        }
      });
    }
    listEl.appendChild(row);
  });
}

function openAchievements() {
  sfx.playTap();
  renderAchievementsModal();
  achModalEl.classList.remove('hidden');
}

// ================= BOTTOM 5-RARITY EXP CARD BAR (CLICK=1, HOLD=CONTINUOUS) =================
function consumeOneExpCard(rarityKey) {
  const res = store.feedExpCards(rarityKey, 1);
  if (!res) {
    stopHoldFeed();
    return false;
  }

  const slotIdx = Math.max(0, RARITY_ORDER.indexOf(rarityKey));
  if (res.leveledUp) {
    displayedWorldLevel = res.newLevel;
    orbCanvas.setWorldLevel(res.newLevel);
  }
  orbCanvas.triggerFeedRarity?.(rarityKey, slotIdx, res.expGained);

  if (res.leveledUp) {
    sfx.playOrbBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 3);
    orbCanvas.triggerBurst(res.newLevel >= 10 ? 'UR' : res.newLevel >= 6 ? 'SSR' : 'SR', 2);
    const coinTip = res.levelUpDraws > 0 ? ` · 奖励 +${res.levelUpDraws} 次探索！` : '';
    showEvolutionBanner(`✨ 世界进化：Lv.${res.newLevel} · ${res.newStage.name}${coinTip}`);
  } else {
    sfx.playFeedRarity?.(rarityKey);
  }

  // Update count in-place while holding so pointer stays attached smoothly
  const remaining = store.state.expCards[rarityKey] || 0;
  const activeBtn = expCardBarEl.querySelector(`.exp-pack-card[data-rarity="${rarityKey}"]`);
  if (remaining <= 0) {
    stopHoldFeed();
    renderExpCardBar();
  } else if (activeBtn) {
    const cntEl = activeBtn.querySelector('.exp-pack-count');
    if (cntEl) cntEl.textContent = `×${remaining}`;
  }

  return true;
}

function stopHoldFeed() {
  if (holdFeedTimeout) {
    clearTimeout(holdFeedTimeout);
    holdFeedTimeout = null;
  }
  if (holdFeedInterval) {
    clearInterval(holdFeedInterval);
    holdFeedInterval = null;
  }
  if (holdingRarity) {
    expCardBarEl.querySelectorAll('.exp-pack-card.holding').forEach((b) => b.classList.remove('holding'));
    holdingRarity = null;
    renderExpCardBar();
  }
}

function startHoldFeed(rarityKey, btnEl) {
  stopHoldFeed();
  holdingRarity = rarityKey;
  btnEl.classList.add('holding');

  // Consume 1 immediately on click/press
  const ok = consumeOneExpCard(rarityKey);
  if (!ok) return;

  // If still holding after 260ms, continuously consume every 85ms
  holdFeedTimeout = setTimeout(() => {
    holdFeedInterval = setInterval(() => {
      if (!holdingRarity) {
        stopHoldFeed();
        return;
      }
      consumeOneExpCard(holdingRarity);
    }, 85);
  }, 260);
}

let lastExpBarSig = '';
function renderExpCardBar() {
  if (galleryMode === 'backpack') {
    expCardBarWrapEl.classList.add('hidden');
    lastExpBarSig = 'hidden';
    return;
  }

  const summary = store.getExpCardsSummary();
  const nextSig = RARITY_ORDER.map((rKey) => `${rKey}:${summary.byRarity[rKey] || 0}`).join('|');
  expCardBarWrapEl.classList.remove('hidden');
  if (nextSig === lastExpBarSig && expCardBarEl.children.length === RARITY_ORDER.length) {
    return;
  }
  lastExpBarSig = nextSig;
  expCardBarEl.innerHTML = '';

  // Always display all 5 fixed tarot card slots (N, R, SR, SSR, UR) with no EXP text
  RARITY_ORDER.forEach((rKey) => {
    const cnt = summary.byRarity[rKey] || 0;
    const r = RARITIES[rKey];
    const crest = RARITY_CRESTS[rKey] || '✦';
    const isEmpty = cnt <= 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `exp-pack-card rarity-${rKey}${isEmpty ? ' is-empty' : ''}`;
    btn.dataset.rarity = rKey;
    btn.disabled = isEmpty;
    btn.innerHTML = `
      <span class="exp-pack-inner">
        <span class="exp-pack-tier" style="color:${r.color}">${rKey}</span>
        <span class="exp-pack-crest" style="color:${r.color}">${crest}</span>
        <span class="exp-pack-count">${isEmpty ? '0' : `×${cnt}`}</span>
      </span>
    `;

    if (!isEmpty) {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        startHoldFeed(rKey, btn);
      });
      btn.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        stopHoldFeed();
      });
      btn.addEventListener('pointercancel', () => stopHoldFeed());
      btn.addEventListener('pointerleave', () => {
        if (holdingRarity === rKey) stopHoldFeed();
      });
    }

    expCardBarEl.appendChild(btn);
  });
}

// ================= DRAW LIMIT & FOLLOW MAOWU +100 MODAL =================
function renderResourceModal() {
  const followed = Boolean(store.state.followedMaowu);
  const remaining = store.getRemainingDraws();

  const passiveEl = document.getElementById('res-passive-card');
  const listEl = document.getElementById('res-social-list');
  listEl.innerHTML = '';

  passiveEl.innerHTML = `
    <div class="follow-maowu-card">
      <div class="follow-maowu-count">当前剩余 <b>${remaining}</b> 次</div>
      <div class="follow-maowu-title">${followed ? '已关注猫巫（已领 +100 次）' : '关注猫巫，立送 +100 次探索'}</div>
      <div class="follow-maowu-desc">点击下方收集到的 N / R / SR / SSR / UR 梗卡为星球注入抽象能量，<b>星球每升 1 级再送 +16 次</b>！</div>
      ${
        followed
          ? '<button type="button" class="follow-maowu-btn" disabled style="opacity:0.6;cursor:default">已关注猫巫 ✓</button>'
          : '<button type="button" class="follow-maowu-btn" id="btn-follow-maowu">关注猫巫 · 领取 +100 次</button>'
      }
    </div>
  `;

  const followBtn = passiveEl.querySelector('#btn-follow-maowu');
  if (followBtn) {
    followBtn.addEventListener('click', () => {
      if (store.followMaowu()) {
        sfx.playOrbBurst('SSR', 2);
        showEvolutionBanner('🎉 已关注猫巫！获赠 +100 次探索机会');
        renderResourceModal();
        updateTopAndBag();
      }
    });
  }
}

function openResourceModal() {
  renderResourceModal();
  resourceModalEl.classList.remove('hidden');
}

function updateTopAndBag() {
  const btnSoundTopEl = document.getElementById('btn-sound');
  if (btnSoundTopEl) {
    btnSoundTopEl.innerHTML = store.state.soundEnabled ? PIXEL_ICONS.soundOn : PIXEL_ICONS.soundOff;
  }

  const unlimited = store.isUnlimitedDraws();
  const remaining = store.getRemainingDraws();
  const drawsPillEl = document.getElementById('btn-resources');
  const coinsCountEl = document.getElementById('coins-count');
  if (coinsCountEl) {
    coinsCountEl.textContent = unlimited ? '∞' : `剩余 ${remaining} 次`;
  }
  if (drawsPillEl) {
    drawsPillEl.classList.toggle('is-unlimited', unlimited);
  }
  orbCanvas.setMaxChargeTier(unlimited ? 10 : Math.min(10, remaining));
  orbCanvas.setCanHoldDraw(unlimited || remaining >= 1);

  document.getElementById('resources-dot').classList.toggle('hidden', unlimited || remaining > 0);

  const achClaimable = store.getClaimableAchievementsCount();
  document.getElementById('ach-dot')?.classList.toggle('hidden', achClaimable <= 0);

  const ws = store.getWorldStatus();
  document.getElementById('ws-lv').textContent = `LV.${ws.level}`;
  document.getElementById('ws-name').textContent = ws.stage.name;
  document.getElementById('ws-bar-fill').style.width = `${Math.round(ws.progress * 100)}%`;

  // Refresh bottom 5-rarity EXP card bar (skip DOM rebuild while actively holding)
  if (!holdingRarity) {
    renderExpCardBar();
  }
}

// ================= EVENTS =================
function bindEvents() {
  albumBtnEl.addEventListener('click', () => {
    if (galleryMode === 'backpack') {
      closeGalleryWithAnimation();
    } else if (galleryMode === 'reveal') {
      closeGalleryWithAnimation();
    } else {
      openBackpackGallery();
    }
  });

  backOrbBtnEl.addEventListener('click', () => closeGalleryWithAnimation());

  // Clicking empty space in Reveal mode reveals EXACTLY ONE next card, then collects!
  galleryOverlayEl.addEventListener('click', (e) => {
    if (galleryMode === 'reveal') {
      if (e.target.closest('.art-card') || e.target.closest('button')) return;
      advanceRevealOrCollect();
    } else if (galleryMode === 'backpack') {
      if (e.target === galleryOverlayEl) {
        closeGalleryWithAnimation();
      }
    }
  });

  // Safety stop for press-and-hold if pointer lifts anywhere on window
  window.addEventListener('pointerup', () => stopHoldFeed());
  window.addEventListener('blur', () => stopHoldFeed());

  // Resource & Social Growth modal events
  document.getElementById('btn-resources').addEventListener('click', () => {
    sfx.playTap();
    openResourceModal();
  });
  document.getElementById('btn-close-resource').addEventListener('click', () => {
    sfx.playTap();
    resourceModalEl.classList.add('hidden');
  });
  resourceModalEl.addEventListener('click', (e) => {
    if (e.target === resourceModalEl) resourceModalEl.classList.add('hidden');
  });

  // World evolution modal events
  document.getElementById('btn-world-stage').addEventListener('click', () => {
    sfx.playTap();
    renderWorldModal();
    worldModalEl.classList.remove('hidden');
  });
  document.getElementById('btn-close-world').addEventListener('click', () => {
    sfx.playTap();
    worldModalEl.classList.add('hidden');
    orbCanvas.setWorldLevel(store.getWorldStatus().level);
  });
  worldModalEl.addEventListener('click', (e) => {
    if (e.target === worldModalEl) {
      worldModalEl.classList.add('hidden');
      orbCanvas.setWorldLevel(store.getWorldStatus().level);
    }
  });

  // Mobile swipe-offset & swipe-down-to-dismiss gesture on 3D card stage
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeStartTime = 0;
  let swiping = false;
  let draggedSlot = null;

  carouselStageEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || isAnimating) return;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
    swipeStartTime = performance.now();
    swiping = true;
    draggedSlot = carouselStageEl.querySelector('.carousel-slot.active');
  });

  window.addEventListener('pointermove', (e) => {
    if (!swiping || !draggedSlot || isAnimating) return;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.hypot(dx, dy) < 6) return;

    draggedSlot.classList.add('is-dragging');
    const offsetX = dx * 0.52;
    const offsetY = dy > 0 ? dy * 0.72 : dy * 0.24;
    const rotZ = Math.max(-15, Math.min(15, dx * 0.06));
    const rotY = Math.max(-16, Math.min(16, dx * 0.08));
    const scale = dy > 0 ? Math.max(0.78, 1 - dy * 0.0012) : 1;
    draggedSlot.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0) rotateZ(${rotZ.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;

    // Show live "我早就知道了" (left) / "涨知识了！" (right) stamps during Reveal mode!
    if (galleryMode === 'reveal') {
      const stampLeft = draggedSlot.querySelector('.swipe-stamp-left');
      const stampRight = draggedSlot.querySelector('.swipe-stamp-right');
      if (stampLeft && stampRight) {
        const isHoriz = Math.abs(dx) > Math.abs(dy) * 0.7;
        stampLeft.style.opacity = isHoriz && dx < -14 ? String(Math.min(1, (-dx - 14) / 56)) : '0';
        stampRight.style.opacity = isHoriz && dx > 14 ? String(Math.min(1, (dx - 14) / 56)) : '0';
      }
    }
  });

  const finishCardSwipe = (e) => {
    if (!swiping) return;
    swiping = false;
    const slot = draggedSlot;
    draggedSlot = null;

    const dx = (e?.clientX ?? swipeStartX) - swipeStartX;
    const dy = (e?.clientY ?? swipeStartY) - swipeStartY;
    const elapsed = Math.max(1, performance.now() - swipeStartTime);
    const vx = dx / elapsed;
    const vy = dy / elapsed;

    const resetStamps = (target) => {
      const sl = target?.querySelector('.swipe-stamp-left');
      const sr = target?.querySelector('.swipe-stamp-right');
      if (sl) sl.style.opacity = '0';
      if (sr) sr.style.opacity = '0';
    };

    if (slot) {
      slot.classList.remove('is-dragging');
      slot.style.transform = '';
    }

    // Swipe down -> dismiss / collect!
    if ((dy > 76 || (dy > 40 && vy > 0.45)) && dy > Math.abs(dx) * 0.9) {
      resetStamps(slot);
      if (galleryMode === 'reveal' || galleryMode === 'backpack') {
        lastRevealAdvanceAt = performance.now();
        closeGalleryWithAnimation();
      }
      return;
    }

    // Horizontal swipe -> Left ("我早就知道了") / Right ("涨知识了！") in Reveal, or Prev/Next in Album
    const swipedLeft = (dx < -58 || (dx < -34 && vx < -0.4)) && Math.abs(dx) > Math.abs(dy) * 0.85;
    const swipedRight = (dx > 58 || (dx > 34 && vx > 0.4)) && Math.abs(dx) > Math.abs(dy) * 0.85;

    if (galleryMode === 'reveal' && (swipedLeft || swipedRight)) {
      dismissSwipeGuide();
      if (tutorialStep === 'swipe_1') {
        pendingStepAfterReveal = 'tap_orb_2';
      } else if (tutorialStep === 'swipe_2') {
        pendingStepAfterReveal = 'feed_card';
      }
      lastRevealAdvanceAt = performance.now();
      if (swipedLeft) {
        const sl = slot?.querySelector('.swipe-stamp-left');
        if (sl) sl.style.opacity = '1';
        slot?.classList.add('flying-left');
        sfx.playTap();
        showEvolutionBanner('😎 老冲浪人，这梗熟得很！');
      } else {
        const sr = slot?.querySelector('.swipe-stamp-right');
        if (sr) sr.style.opacity = '1';
        slot?.classList.add('flying-right');
        sfx.playChargeStep(4);
        showEvolutionBanner('🤣 蚌埠住了！今日功德 -1');
      }

      isAnimating = true;
      setTimeout(() => {
        isAnimating = false;
        if (revealedCount < galleryItems.length) {
          const nextIdx = revealedCount;
          revealedCount += 1;
          appendRevealedCardSlot(nextIdx);
          updateRevealHint();
        } else {
          // Last card swiped left/right -> cleanly finish and return to World!
          galleryOverlayEl.classList.add('hidden');
          galleryMode = null;
          const worldStatus = store.getWorldStatus();
          orbCanvas.setWorldLevel(worldStatus.level);
          orbCanvas.setOrbVisible(true);
          renderExpCardBar();
          if (galleryItems[0]?.card?.rarity) {
            pulseMiniExpCard(galleryItems[0].card.rarity);
          }
          if (pendingStepAfterReveal) {
            const nextStep = pendingStepAfterReveal;
            pendingStepAfterReveal = null;
            setTutorialStep(nextStep);
            setTimeout(() => {
              if (nextStep === 'tap_orb_2') {
                showOrbGuide('再点一次星球，继续抽下一个顶流热梗');
              } else if (nextStep === 'feed_card') {
                showFeedGuide();
              }
            }, 320);
          }
        }
      }, 240);
      return;
    }

    resetStamps(slot);

    if (galleryMode === 'backpack' && (swipedLeft || swipedRight)) {
      if (swipedLeft) nextCard();
      else prevCard();
    }
  };

  window.addEventListener('pointerup', finishCardSwipe);
  window.addEventListener('pointercancel', finishCardSwipe);

  // Album filter pills
  galleryFiltersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.f-pill[data-filter]');
    if (!btn) return;
    e.stopPropagation();
    sfx.playTap();
    backpackFilter = btn.dataset.filter;
    galleryFiltersEl.querySelectorAll('.f-pill[data-filter]').forEach((p) => p.classList.toggle('active', p === btn));
    galleryItems = getFilteredBackpackItems();
    galleryIndex = 0;
    renderBackpackView();
  });

  // Album Card Zoom overlay dismiss
  cardZoomOverlayEl.addEventListener('click', (e) => {
    if (e.target === cardZoomOverlayEl) closeAlbumCardZoom();
  });

  // Achievements modal events
  document.getElementById('btn-ach').addEventListener('click', openAchievements);
  document.getElementById('btn-close-ach').addEventListener('click', () => {
    sfx.playTap();
    achModalEl.classList.add('hidden');
  });
  achModalEl.addEventListener('click', (e) => {
    if (e.target === achModalEl) achModalEl.classList.add('hidden');
  });

  document.getElementById('btn-sound')?.addEventListener('click', () => {
    const on = store.toggleSound();
    sfx.setEnabled(on);
    if (on) sfx.playTap();
    updateTopAndBag();
  });

  // Exclusive Card ID Lookup Modal wiring
  const lookupModalEl = document.getElementById('code-lookup-modal');
  const lookupInputEl = document.getElementById('lookup-code-input');
  const lookupErrorEl = document.getElementById('lookup-error');
  const btnLookupSubmitEl = document.getElementById('btn-lookup-submit');
  const btnLookupPasteEl = document.getElementById('btn-lookup-paste');
  const btnCloseLookupEl = document.getElementById('btn-close-lookup');

  const openCodeLookupModal = (e) => {
    e?.stopPropagation?.();
    sfx.playTap();
    lookupErrorEl?.classList.add('hidden');
    lookupModalEl?.classList.remove('hidden');
    setTimeout(() => lookupInputEl?.focus(), 60);
  };

  const closeCodeLookupModal = () => {
    if (!lookupModalEl || lookupModalEl.classList.contains('hidden')) return;
    sfx.playTap();
    lookupModalEl.classList.add('hidden');
  };

  const submitCodeLookup = async () => {
    const val = lookupInputEl?.value || '';
    if (!val.trim()) {
      lookupErrorEl?.classList.remove('hidden');
      if ( lookupErrorEl) lookupErrorEl.textContent = '请先输入热梗编码（例如 MG00008）';
      return;
    }
    if (btnLookupSubmitEl) {
      btnLookupSubmitEl.disabled = true;
      btnLookupSubmitEl.textContent = '正在召唤神梗…';
    }
    const found = await resolveCardByShareCode(val);
    if (btnLookupSubmitEl) {
      btnLookupSubmitEl.disabled = false;
      btnLookupSubmitEl.textContent = '立即召唤神梗 ▸';
    }
    if (!found) {
      sfx.playTap();
      lookupErrorEl?.classList.remove('hidden');
      if (lookupErrorEl) lookupErrorEl.textContent = '未找到该梗码对应的卡片，请核对梗码是否正确';
      return;
    }
    lookupErrorEl?.classList.add('hidden');
    lookupModalEl?.classList.add('hidden');
    sfx.playOrbBurst(found.rarity === 'UR' || found.rarity === 'SSR' ? found.rarity : 'SR', 2);
    openAlbumCardZoom(found);
  };

  document.getElementById('btn-home-lookup')?.addEventListener('click', openCodeLookupModal);
  document.getElementById('btn-top-lookup')?.addEventListener('click', openCodeLookupModal);
  document.getElementById('btn-album-lookup')?.addEventListener('click', openCodeLookupModal);
  btnCloseLookupEl?.addEventListener('click', closeCodeLookupModal);
  lookupModalEl?.addEventListener('click', (e) => {
    if (e.target === lookupModalEl) closeCodeLookupModal();
  });
  btnLookupSubmitEl?.addEventListener('click', submitCodeLookup);
  lookupInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitCodeLookup();
  });
  btnLookupPasteEl?.addEventListener('click', async () => {
    sfx.playTap();
    try {
      const clip = await navigator.clipboard?.readText?.();
      if (clip && lookupInputEl) {
        lookupInputEl.value = clip.trim();
        lookupErrorEl?.classList.add('hidden');
      }
    } catch {
      lookupInputEl?.focus();
    }
  });
  lookupModalEl?.querySelectorAll('.lookup-sample-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      sfx.playTap();
      if (lookupInputEl) {
        lookupInputEl.value = chip.dataset.sample || 'MG00008';
        lookupErrorEl?.classList.add('hidden');
        submitCodeLookup();
      }
    });
  });

  // Auto-start cozy Famicom BGM immediately on open, with instant fallback unlock on any touch/click
  const unlockAndStartBgm = () => {
    if (sfx.getBgmTrackId() !== 'off') {
      sfx.unlockAudio();
    }
  };
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, unlockAndStartBgm, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      sfx.stopBgm();
    } else if (sfx.getBgmTrackId() !== 'off') {
      sfx.startBgm();
    }
  });

  // Famicom BGM Jukebox Modal wiring
  const bgmModalEl = document.getElementById('bgm-modal');
  const bgmTrackListEl = document.getElementById('bgm-track-list');
  const btnBgmLoopModeEl = document.getElementById('btn-bgm-loop-mode');
  const homeMusicLabelEl = document.getElementById('home-music-label');

  const syncMusicUi = () => {
    const curId = sfx.getBgmTrackId();
    const loopMode = sfx.getBgmLoopMode();
    const meta = sfx.getCurrentTrackMeta();
    if (homeMusicLabelEl) {
      homeMusicLabelEl.textContent = curId === 'off' ? '音乐:关' : meta?.name || '音乐';
    }
    const topMusicBtn = document.getElementById('btn-top-music');
    if (topMusicBtn) {
      topMusicBtn.style.opacity = curId === 'off' ? '0.5' : '1';
    }
    if (btnBgmLoopModeEl) {
      btnBgmLoopModeEl.textContent = loopMode === 'playlist' ? '🔄 五首顺序循环' : '🔂 单曲循环';
      btnBgmLoopModeEl.classList.toggle('is-single', loopMode === 'single');
    }
    if (!bgmTrackListEl || bgmModalEl?.classList.contains('hidden')) return;

    const rowsHtml = BGM_TRACKS.map((tr, i) => {
      const active = curId === tr.id;
      const iconUrl = createPixelIconDataUrl(tr.icon);
      return `
        <button type="button" class="bgm-track-row${active ? ' is-active' : ''}" data-track-id="${tr.id}">
          <span class="bgm-track-idx">0${i + 1}</span>
          <span class="bgm-track-icon"><img src="${iconUrl}" alt="" /></span>
          <span class="bgm-track-info">
            <span class="bgm-track-name">${tr.name}</span>
            <span class="bgm-track-tag">${tr.tag}</span>
          </span>
          <span class="bgm-track-status">
            ${
              active
                ? '<span class="bgm-eq"><i></i><i></i><i></i></span><span>播放中</span>'
                : '<span>播放</span>'
            }
          </span>
        </button>
      `;
    }).join('');

    const offActive = curId === 'off';
    const offHtml = `
      <button type="button" class="bgm-track-row is-off-row${offActive ? ' is-active' : ''}" data-track-id="off">
        <span class="bgm-track-idx">--</span>
        <span class="bgm-track-icon is-mute-icon">✕</span>
        <span class="bgm-track-info">
          <span class="bgm-track-name">关闭背景音乐</span>
          <span class="bgm-track-tag">静音背景音乐（保留点击音效）</span>
        </span>
        <span class="bgm-track-status">${offActive ? '已关闭' : '关闭'}</span>
      </button>
    `;

    bgmTrackListEl.innerHTML = rowsHtml + offHtml;
    bgmTrackListEl.querySelectorAll('.bgm-track-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.trackId || 'off';
        if (tid !== 'off') sfx.playTap();
        sfx.setBgmTrack(tid);
        syncMusicUi();
      });
    });
  };

  const openBgmModal = () => {
    sfx.playTap();
    bgmModalEl?.classList.remove('hidden');
    syncMusicUi();
  };

  const closeBgmModal = () => {
    sfx.playTap();
    bgmModalEl?.classList.add('hidden');
  };

  document.getElementById('btn-home-music')?.addEventListener('click', openBgmModal);
  document.getElementById('btn-top-music')?.addEventListener('click', openBgmModal);
  document.getElementById('btn-close-bgm')?.addEventListener('click', closeBgmModal);
  bgmModalEl?.addEventListener('click', (e) => {
    if (e.target === bgmModalEl) closeBgmModal();
  });
  btnBgmLoopModeEl?.addEventListener('click', () => {
    sfx.playTap();
    sfx.setBgmLoopMode(sfx.getBgmLoopMode() === 'playlist' ? 'single' : 'playlist');
    syncMusicUi();
  });
  sfx.onBgmChange(() => syncMusicUi());
  syncMusicUi();

  // Home Hub & True/False Mode wiring
  const homeHubEl = document.getElementById('home-hub');
  const btnModePlanetEl = document.getElementById('btn-mode-planet');
  const btnModeTfEl = document.getElementById('btn-mode-tf');
  const btnHomeEl = document.getElementById('btn-home');

  const appShellEl = document.querySelector('.app-shell');

  // Hydrate live animated pixel-art scenes & interactive 3-card fan on the Start Screen
  const homeCanvases = Array.from(document.querySelectorAll('.home-live-scene'));
  let homeAnimFrame = 0;
  const renderHomeCanvases = () => {
    if (document.hidden || homeHubEl?.classList.contains('hidden')) return;
    homeAnimFrame += 1;
    for (const cvs of homeCanvases) {
      const ctx2d = cvs.getContext('2d');
      if (!ctx2d) continue;
      renderCardSceneFrame(
        ctx2d,
        {
          id: cvs.dataset.seed || 'HOME',
          category: cvs.dataset.cat || 'cosmos',
          rarity: cvs.dataset.rarity || 'R',
        },
        homeAnimFrame
      );
    }
  };
  renderHomeCanvases();
  setInterval(renderHomeCanvases, 520);

  const FAN_ICON_SETS = [
    ['🤡', '🍉', '🐒'],
    ['📺', '🧀', '🦫'],
    ['🎮', '🐟', '🌸'],
    ['🪵', '🔥', '🐱'],
  ];
  let fanSetIdx = 0;
  const applyFanIcons = (idx) => {
    const [a, b, c] = FAN_ICON_SETS[idx % FAN_ICON_SETS.length];
    const fanIconLeft = document.getElementById('fan-icon-left');
    const fanIconCenter = document.getElementById('fan-icon-center');
    const fanIconRight = document.getElementById('fan-icon-right');
    if (fanIconLeft) fanIconLeft.src = createPixelIconDataUrl(a);
    if (fanIconCenter) fanIconCenter.src = createPixelIconDataUrl(b);
    if (fanIconRight) fanIconRight.src = createPixelIconDataUrl(c);
  };
  applyFanIcons(0);

  const homeFanEl = document.getElementById('home-card-fan');
  homeFanEl?.addEventListener('click', () => {
    sfx.playChargeStep(3);
    fanSetIdx = (fanSetIdx + 1) % FAN_ICON_SETS.length;
    applyFanIcons(fanSetIdx);
    homeFanEl.classList.remove('is-popping');
    void homeFanEl.offsetWidth;
    homeFanEl.classList.add('is-popping');
  });

  const HOME_TEASERS = [
    '哥们，这瓜保熟吗？——鬼畜宇宙万恶之源',
    '宫廷玉液酒，一百八一杯！刻进DNA的国民暗号',
    '吗喽的命也是命，卡皮巴拉今天情绪依然稳定',
    '犹豫就会败北，菜就多练，以前是以前现在是现在',
    '世界是一个巨大的草台班子，已老实求放过',
    '告诉老默，我想吃鱼了！风浪越大鱼越贵',
  ];
  let teaserIdx = 0;
  const tickerTextEl = document.getElementById('home-ticker-text');
  setInterval(() => {
    if (!tickerTextEl || homeHubEl?.classList.contains('hidden')) return;
    tickerTextEl.classList.add('is-fading');
    setTimeout(() => {
      teaserIdx = (teaserIdx + 1) % HOME_TEASERS.length;
      tickerTextEl.textContent = HOME_TEASERS[teaserIdx];
      tickerTextEl.classList.remove('is-fading');
    }, 220);
  }, 4400);

  let tfModeRef = null;
  const syncHomeStats = () => {
    const cardsEl = document.getElementById('home-stat-cards');
    const lvEl = document.getElementById('home-stat-lv');
    const streakEl = document.getElementById('home-stat-streak');
    const soundLabelEl = document.getElementById('home-sound-label');
    const homeLbRowsEl = document.getElementById('home-lb-rows');
    if (cardsEl) cardsEl.textContent = String(store.getCollectedCount());
    if (lvEl) lvEl.textContent = `LV.${store.getWorldStatus().level}`;
    if (streakEl) {
      let best = 0;
      try {
        best = Number(localStorage.getItem('memes_tf_best_streak_v1') || 0);
      } catch {
        // ignore
      }
      streakEl.textContent = String(best);
    }
    if (soundLabelEl) {
      soundLabelEl.textContent = store.state.soundEnabled ? '音效:开' : '音效:关';
    }
    const homeSoundIconSlot = document.querySelector('#btn-home-sound .px-slot');
    if (homeSoundIconSlot) {
      homeSoundIconSlot.innerHTML = store.state.soundEnabled ? PIXEL_ICONS.soundOn : PIXEL_ICONS.soundOff;
    }
    if (homeLbRowsEl && tfModeRef?.getHomeLeaderboardHtml) {
      homeLbRowsEl.innerHTML = tfModeRef.getHomeLeaderboardHtml();
    }
  };

  const openHomeHub = () => {
    stopHoldFeed();
    dismissOrbGuide(true);
    dismissFeedGuide(true);
    orbCanvas.setLayoutMode?.('home');
    orbCanvas.setOrbVisible(false);
    syncHomeStats();
    appShellEl?.classList.remove('is-tf');
    appShellEl?.classList.add('is-home');
    homeHubEl?.classList.remove('hidden');
  };
  orbCanvas.setLayoutMode?.('home');
  orbCanvas.setOrbVisible(false);
  syncHomeStats();
  appShellEl?.classList.add('is-home');

  document.getElementById('btn-home-sound')?.addEventListener('click', () => {
    const on = store.toggleSound();
    sfx.setEnabled(on);
    if (on) sfx.playTap();
    updateTopAndBag();
    syncHomeStats();
  });
  document.getElementById('btn-home-guide')?.addEventListener('click', openOnboardingModal);

  const tfMode = createTrueFalseMode({
    sfx,
    orbCanvas,
    getPlayerProfile: () => ({
      name: store.state.nickname || '探索者',
    }),
    onToast: showEvolutionBanner,
    onBackHome: openHomeHub,
    onBoardUpdate: syncHomeStats,
  });
  tfModeRef = tfMode;
  syncHomeStats();

  document.getElementById('btn-home-rank')?.addEventListener('click', () => {
    sfx.playTap();
    dismissOrbGuide(true);
    dismissFeedGuide(true);
    appShellEl?.classList.remove('is-home');
    appShellEl?.classList.add('is-tf');
    orbCanvas.setWorldLevel(tfMode.getPlanetLevel());
    orbCanvas.setLayoutMode?.('tf');
    orbCanvas.setOrbVisible(false, true);
    homeHubEl?.classList.add('hidden');
    tfMode.openLeaderboard();
  });

  btnModePlanetEl?.addEventListener('click', () => {
    sfx.playTap();
    appShellEl?.classList.remove('is-home', 'is-tf');
    orbCanvas.setWorldLevel(store.getWorldStatus().level);
    orbCanvas.setLayoutMode?.('planet');
    orbCanvas.setOrbVisible(true);
    homeHubEl?.classList.add('hidden');
    if (tutorialStep === 'tap_orb_1') {
      showOrbGuide('点击中间的星球，抽取你的第一张顶流热梗');
    } else if (tutorialStep === 'tap_orb_2') {
      showOrbGuide('再点一次星球，继续抽下一个顶流热梗');
    } else if (tutorialStep === 'feed_card') {
      showFeedGuide();
    }
  });

  btnModeTfEl?.addEventListener('click', () => {
    sfx.playTap();
    dismissOrbGuide(true);
    dismissFeedGuide(true);
    appShellEl?.classList.remove('is-home');
    appShellEl?.classList.add('is-tf');
    orbCanvas.setWorldLevel(tfMode.getPlanetLevel());
    orbCanvas.setLayoutMode?.('tf');
    orbCanvas.setOrbVisible(true);
    homeHubEl?.classList.add('hidden');
    tfMode.open();
  });

  btnHomeEl?.addEventListener('click', () => {
    sfx.playTap();
    openHomeHub();
  });

  // Keyboard shortcuts
  const hasOpenModal = () =>
    [
      rankModalEl,
      achModalEl,
      worldModalEl,
      resourceModalEl,
      triviaDetailModalEl,
      onboardingModalEl,
      cardZoomOverlayEl,
      document.getElementById('code-lookup-modal'),
      document.getElementById('bgm-modal'),
      document.getElementById('poster-preview-modal'),
    ].some((el) => el && !el.classList.contains('hidden'));

  window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      if (e.code === 'Escape') {
        document.getElementById('code-lookup-modal')?.classList.add('hidden');
      }
      return;
    }

    if (e.code === 'Escape' && !cardZoomOverlayEl.classList.contains('hidden')) {
      closeAlbumCardZoom();
      return;
    }

    if (hasOpenModal()) {
      if (e.code === 'Escape') {
        document.getElementById('poster-preview-modal')?.classList.add('hidden');
      }
      return;
    }

    if (e.code === 'ArrowLeft' && galleryMode === 'backpack') {
      prevCard();
    } else if (e.code === 'ArrowRight' && galleryMode === 'backpack') {
      nextCard();
    } else if (e.code === 'Escape' && galleryMode) {
      closeGalleryWithAnimation();
    } else if (e.code === 'Space' && !e.repeat && isPlanetModeActive()) {
      e.preventDefault();
      if (galleryMode === 'reveal') {
        advanceRevealOrCollect();
      } else if (!galleryMode) {
        orbCanvas.startCharge();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    if (e.code === 'Space' && isPlanetModeActive() && !galleryMode && !hasOpenModal()) {
      e.preventDefault();
      orbCanvas.releaseCharge();
    }
  });
}

function setupToySafeArea() {
  const root = document.documentElement;
  const style = root.style;
  const BILI_HOST_RE = /(^|\.)(bilibili\.com|bilibilitoy\.com|hdslb\.com|biligame\.com)$/i;
  let hasSdkSafeArea = false;

  const isToyHost = () => {
    const ua = navigator.userAgent || '';
    const host = location.hostname || '';
    if (location.search.includes('toy=1')) return true;
    if (/BiliApp|BiliHarmony|bili(?:droid|ios)/i.test(ua)) return true;
    if (BILI_HOST_RE.test(host)) return true;
    if (location.protocol === 'blob:' || location.protocol === 'about:' || !host) return true;
    try {
      if (window.parent && window.parent !== window) return true;
    } catch {
      return true;
    }
    return false;
  };

  const isMobileFrame = () => {
    const ua = navigator.userAgent || '';
    return window.innerWidth <= 600 || /BiliApp|BiliHarmony|Mobile|Android|iPhone/i.test(ua);
  };

  const syncCanvasInsetsFromCss = () => {
    const cs = getComputedStyle(root);
    const topPx = parseFloat(cs.getPropertyValue('--safe-top')) || 0;
    const botPx = parseFloat(cs.getPropertyValue('--safe-bottom')) || 0;
    orbCanvas.setSafeInsets?.(topPx, botPx);
  };

  const syncBaselineFallback = () => {
    if (hasSdkSafeArea) return;
    style.removeProperty('--toy-safe-top');
    style.removeProperty('--toy-safe-bottom');
    requestAnimationFrame(syncCanvasInsetsFromCss);
  };

  syncBaselineFallback();
  window.addEventListener('resize', syncBaselineFallback);

  const applySafeArea = (containerState) => {
    if (!containerState || typeof containerState !== 'object') return;
    const safe = containerState.safeArea;
    if (!safe || typeof safe !== 'object') return;

    let top = Math.max(0, Math.round(Number(safe.top) || 0));
    let bottom = Math.max(0, Math.round(Number(safe.bottom) || 0));
    const isDesktop = containerState.deviceType === 'desktop' && !isMobileFrame();

    if (isDesktop) {
      top = 0;
      bottom = 0;
    } else if (containerState.immersive === true) {
      if (top < 88) top = Math.max(92, top + 48);
      bottom = Math.max(24, bottom);
    }

    hasSdkSafeArea = true;
    style.setProperty('--toy-safe-top', `${top}px`);
    style.setProperty('--toy-safe-bottom', `${bottom}px`);
    if (containerState.viewport && Number(containerState.viewport.height) > 0) {
      style.setProperty('--toy-vh', `${Math.round(Number(containerState.viewport.height))}px`);
    }
    requestAnimationFrame(syncCanvasInsetsFromCss);
  };

  const bindSdk = (sdk) => {
    if (!sdk) return;
    try {
      sdk.onContainerChange?.(applySafeArea);
    } catch {}
    try {
      Promise.resolve(sdk.getContainerState?.()).then(applySafeArea).catch(() => {});
    } catch {}
    try {
      sdk.onPageClose?.(() => sfx.stopBgm());
    } catch {}
  };

  if (window.toy) bindSdk(window.toy);
  window.addEventListener('load', () => {
    if (window.toy) bindSdk(window.toy);
  });

  let inParentFrame = false;
  try {
    inParentFrame = Boolean(window.parent && window.parent !== window);
  } catch {
    inParentFrame = true;
  }

  if (inParentFrame) {
    let parentOrigin = null;
    let reqSeq = 9000;
    const requestContainerFromParent = (origin) => {
      if (hasSdkSafeArea) return;
      const targetOrigin = !origin || origin === 'null' ? '*' : origin;
      try {
        window.parent.postMessage(
          { ns: 'toy-sdk-rpc', type: 'request', id: `safe_${++reqSeq}`, payload: { kind: 'containerSubscribe', op: 'add' } },
          targetOrigin
        );
        window.parent.postMessage(
          { ns: 'toy-sdk-rpc', type: 'request', id: `safe_${++reqSeq}`, payload: { kind: 'jsb', method: 'toy.getContainerState' } },
          targetOrigin
        );
      } catch {}
    };

    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
      const d = e.data;
      if (d.ns === 'toy-sdk-rpc') {
        if (d.type === 'hello') {
          parentOrigin = e.origin;
          setTimeout(() => requestContainerFromParent(parentOrigin), 50);
        } else if (d.type === 'event' && d.payload?.event === 'containerChange') {
          applySafeArea(d.payload.state);
        } else if (d.type === 'response' && d.payload?.ok && d.payload.data) {
          const inner = d.payload.data.data || d.payload.data;
          if (inner?.safeArea) applySafeArea(inner);
        }
      } else if (d.safeArea && typeof d.safeArea === 'object') {
        applySafeArea(d);
      }
    });

    let tries = 0;
    const pingReady = () => {
      if (parentOrigin !== null || hasSdkSafeArea || tries++ >= 6) return;
      try {
        window.parent.postMessage({ ns: 'toy-sdk-rpc', type: 'ready' }, '*');
      } catch {}
      setTimeout(pingReady, 250);
    };
    pingReady();
  }

  window.addEventListener('pagehide', () => sfx.stopBgm());
}

function boot() {
  setupToySafeArea();
  hydratePixelSlots();
  sfx.setEnabled(store.state.soundEnabled);
  if (sfx.getBgmTrackId() !== 'off') {
    sfx.startBgm();
  }
  orbCanvas.setWorldLevel(store.getWorldStatus().level);
  bindEvents();
  store.tickPassiveProduction();
  updateTopAndBag();
  store.subscribe(() => updateTopAndBag());

  // Auto-claim passive Stardust Coins every 5 seconds without rebuilding unchanged DOM
  setInterval(() => {
    if (store.tickPassiveProduction() > 0) {
      updateTopAndBag();
    }
    if (!resourceModalEl.classList.contains('hidden')) {
      renderResourceModal();
    }
  }, 5000);

  // Live retro 5.5fps pixel-art animation loop for active card & zoomed card backgrounds (skip during drag!)
  let cardBgFrame = 0;
  setInterval(() => {
    const zoomCanvas = !cardZoomOverlayEl.classList.contains('hidden')
      ? cardZoomSlotEl.querySelector('canvas.card-live-bg')
      : null;
    const activeSlot = galleryMode ? carouselStageEl.querySelector('.carousel-slot.active') : null;
    if (activeSlot?.classList.contains('is-dragging')) return;
    const activeCanvas = activeSlot ? activeSlot.querySelector('canvas.card-live-bg') : null;
    const target = zoomCanvas || activeCanvas;
    if (!target) return;
    cardBgFrame += 1;
    const card = store.getCard(target.dataset.cardId);
    if (!card) return;
    const ctx = target.getContext('2d');
    if (ctx) {
      renderCardSceneFrame(ctx, card, cardBgFrame);
    }
  }, 180);
}

boot();
