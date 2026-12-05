import {
  ALL_TRIVIA_CARDS,
  TIER1_MEME_CARDS,
  TIER2_MEME_CARDS,
  TIER3_MEME_CARDS,
} from '../data/triviaCatalog.js';
import { FAKE_MEMES_LIST } from '../data/memes/fakeMemes.js';
import { CATEGORIES, RARITIES } from '../data/packs.js';
import { WORLD_STAGES } from '../data/worldLevels.js';
import {
  createPixelIconDataUrl,
  createCategoryPixelIconUrl,
  renderCardSceneFrame,
} from './cardArt.js';
import { PixelWorldRenderer } from './pixelWorld.js';
import { shareTfHonorCard } from './shareCard.js';

const FAKE_CAT_KEY_MAP = {
  B站鬼畜: 'bili',
  抽象圣经: 'abstract',
  影视名场面: 'film',
  游戏主播: 'game',
  二次元神梗: 'acgn',
  发疯嘴替: 'daily',
};

const TF_BEST_KEY = 'memes_tf_best_streak_v1';
const TF_HISTORY_KEY = 'memes_tf_last_settled_v1';
const TF_PLANET_LV_KEY = 'memes_tf_planet_level_v1';
const BILI_PROFILE_CACHE_KEY = 'memes_bili_user_v1';
const CUSTOM_PROFILE_KEY = 'memes_custom_profile_v1';
const AVATAR_EMOJIS = ['🤡', '🐒', '🦫', '🍉', '🐱', '👑', '📺', '🔥'];

function buildTrueMemePrompt(card) {
  const rawFact = String(card.fact || '').trim();
  const firstClause = rawFact.split(/[。！？；]/)[0]?.trim() || rawFact;
  if (firstClause.includes(card.title)) {
    return firstClause.length <= 46 ? firstClause : `${firstClause.slice(0, 45)}…`;
  }
  const prefix = `「${card.title}」：`;
  const maxBody = Math.max(18, 46 - prefix.length);
  const body = firstClause.length <= maxBody ? firstClause : `${firstClause.slice(0, maxBody)}…`;
  return `${prefix}${body}`;
}

function normalizeAvatarUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('http://') && typeof location !== 'undefined' && location.protocol === 'https:') {
    return `https://${trimmed.slice(7)}`;
  }
  return trimmed;
}

function getTierInfoByStreak(count) {
  if (count >= 30) {
    return { tierRarity: 'UR', rankTitle: '终极抽象古神', beatPct: 99 };
  }
  if (count >= 15) {
    return {
      tierRarity: 'SSR',
      rankTitle: '十级冲浪懂王',
      beatPct: Math.min(98, 88 + Math.floor((count - 15) * 0.7)),
    };
  }
  if (count >= 5) {
    return {
      tierRarity: 'SR',
      rankTitle: '野生课代表',
      beatPct: Math.min(87, 62 + (count - 5) * 2),
    };
  }
  return {
    tierRarity: 'R',
    rankTitle: '2G网冲浪手',
    beatPct: Math.max(15, count * 14),
  };
}

const MOCK_LEADERBOARD = [
  { name: '十级抽象懂王', avatar: '👑', avatarBg: '#FEF3C7', planetLv: 6, score: 66 },
  { name: '像素猫巫', avatar: '🐱', avatarBg: '#FCE7F3', planetLv: 5, score: 52 },
  { name: '卡皮巴拉本拉', avatar: '🦫', avatarBg: '#FFEDD5', planetLv: 3, score: 36 },
  { name: '吗喽打工人', avatar: '🐒', avatarBg: '#E0F2FE', planetLv: 2, score: 24 },
  { name: '鬼畜全明星', avatar: '📺', avatarBg: '#EDE9FE', planetLv: 1, score: 15 },
  { name: '纯路人萌新', avatar: '🍉', avatarBg: '#DCFCE7', planetLv: 0, score: 6 },
];

const planetPreviewRenderer = new PixelWorldRenderer();
const planetSpriteCache = new Map();

function getPlanetSpriteDataUrl(lv) {
  const safeLv = Math.max(0, Math.min(11, Math.floor(lv || 0)));
  if (planetSpriteCache.has(safeLv)) return planetSpriteCache.get(safeLv);
  planetPreviewRenderer._renderFrame(safeLv, 0);
  const url = planetPreviewRenderer.off.toDataURL('image/png');
  planetSpriteCache.set(safeLv, url);
  return url;
}

export function createTrueFalseMode({ sfx, orbCanvas, getPlayerProfile, onToast, onBackHome, onBoardUpdate }) {
  const overlayEl = document.getElementById('tf-overlay');
  const planetDockEl = overlayEl?.querySelector('.tf-planet-dock');
  const planetLvEl = document.getElementById('tf-planet-lv');
  const chargeHintEl = document.getElementById('tf-charge-hint');
  const starNodesEl = document.getElementById('tf-star-nodes');
  const streakNumEl = document.getElementById('tf-streak-num');
  const bestNumEl = document.getElementById('tf-best-num');
  const cardSlotEl = document.getElementById('tf-card-slot');
  const feedbackEl = document.getElementById('tf-feedback');
  const actionsEl = document.getElementById('tf-actions');
  const btnFalseEl = document.getElementById('btn-tf-false');
  const btnTrueEl = document.getElementById('btn-tf-true');
  const btnEndEl = document.getElementById('btn-tf-end');
  const btnBackEl = document.getElementById('btn-tf-back');
  const rankPanelEl = document.getElementById('tf-rank-panel');
  const rankListEl = document.getElementById('tf-rank-list');
  const rankSummaryEl = document.getElementById('tf-rank-summary');
  const btnRestartEl = document.getElementById('btn-tf-restart');

  // Honor Settlement Card Modal elements
  const honorModalEl = document.getElementById('tf-honor-modal');
  const honorCardSlotEl = document.getElementById('tf-honor-card-slot');
  const btnHonorShareEl = document.getElementById('btn-tf-honor-share');
  const btnHonorRetryEl = document.getElementById('btn-tf-honor-retry');
  const btnHonorRankEl = document.getElementById('btn-tf-honor-rank');
  const btnHonorCloseEl = document.getElementById('btn-tf-honor-close');
  const honorPlanetRenderer = new PixelWorldRenderer();

  let biliUserProfile = (() => {
    try {
      const raw = localStorage.getItem(BILI_PROFILE_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  let customProfile = (() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PROFILE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { nickname: '', avatarIdx: 0 };
  })();

  function resolvePlayerIdentity() {
    if (biliUserProfile?.nickname) {
      return {
        nickname: biliUserProfile.nickname,
        avatarUrl: normalizeAvatarUrl(biliUserProfile.avatar),
        avatarEmoji: AVATAR_EMOJIS[customProfile.avatarIdx % AVATAR_EMOJIS.length],
        isBili: true,
      };
    }
    const baseName = customProfile.nickname?.trim() || getPlayerProfile?.()?.name?.replace(/^我\s*·\s*/, '') || '冲浪手';
    return {
      nickname: baseName,
      avatarUrl: null,
      avatarEmoji: AVATAR_EMOJIS[customProfile.avatarIdx % AVATAR_EMOJIS.length],
      isBili: false,
    };
  }

  // Try fetching real Bilibili Toy user nickname & avatar when available
  (function syncBiliProfile() {
    const saveBili = (body) => {
      if (!body || typeof body !== 'object') return;
      const nick = String(body.nickname || body.uname || body.name || '').trim();
      if (!nick) return;
      biliUserProfile = {
        nickname: nick.slice(0, 20),
        avatar: normalizeAvatarUrl(body.avatar || body.face || null),
      };
      try {
        localStorage.setItem(BILI_PROFILE_CACHE_KEY, JSON.stringify(biliUserProfile));
      } catch {
        // ignore
      }
    };

    const sdk = typeof window !== 'undefined' ? window.toy : null;
    if (sdk && typeof sdk.getUserProfile === 'function') {
      Promise.resolve(sdk.getUserProfile())
        .then((res) => saveBili(res?.data && typeof res.data === 'object' ? res.data : res))
        .catch(() => {});
    }

    let inFrame = false;
    try {
      inFrame = Boolean(window.parent && window.parent !== window);
    } catch {
      inFrame = true;
    }
    if (inFrame) {
      const reqId = `tf_prof_${Date.now()}`;
      const onMsg = (e) => {
        if (e.source !== window.parent || !e.data || e.data.ns !== 'toy-sdk-rpc') return;
        if (e.data.type === 'response' && e.data.id === reqId && e.data.payload?.ok) {
          const d = e.data.payload.data;
          saveBili(d?.data && typeof d.data === 'object' ? d.data : d);
          window.removeEventListener('message', onMsg);
        }
      };
      window.addEventListener('message', onMsg);
      setTimeout(() => {
        try {
          window.parent.postMessage({ ns: 'toy-sdk-rpc', type: 'request', id: reqId, payload: { kind: 'getUserProfile' } }, '*');
        } catch {
          // ignore
        }
      }, 280);
    }
  })();

  let streak = 0;
  let bestScore = (() => {
    try {
      return Number(localStorage.getItem(TF_BEST_KEY) || 0);
    } catch {
      return 0;
    }
  })();
  let tfPlanetLevel = (() => {
    try {
      const raw = Number(localStorage.getItem(TF_PLANET_LV_KEY) || 0);
      return Math.max(0, Math.min(11, Math.floor(raw)));
    } catch {
      return 0;
    }
  })();
  let currentQ = null;
  let locked = false;
  let questionIndex = 0;
  let sceneAnimFrame = 0;
  let honorAnimFrame = 0;
  let lastHonorInfo = null;
  let pendingHonorTimer = null;
  let collectedSlotIcons = [];
  const usedCoreTrueIds = new Set();
  const usedFakeIdxs = new Set();

  // Live pixel landscape & Honor Card rotating planet animation loop
  setInterval(() => {
    if (document.hidden) return;
    if (honorModalEl && !honorModalEl.classList.contains('hidden') && lastHonorInfo) {
      honorAnimFrame += 1;
      const skyCvs = honorCardSlotEl?.querySelector('canvas.tf-hc-sky');
      const skyCtx = skyCvs?.getContext('2d');
      if (skyCtx) {
        renderCardSceneFrame(
          skyCtx,
          {
            id: `HONOR-${lastHonorInfo.planetLv}`,
            category: 'cosmos',
            rarity: lastHonorInfo.tierRarity,
          },
          Math.floor(honorAnimFrame / 2)
        );
      }
      const pCvs = honorCardSlotEl?.querySelector('canvas.tf-hc-planet');
      const pCtx = pCvs?.getContext('2d');
      if (pCtx) {
        pCtx.clearRect(0, 0, pCvs.width, pCvs.height);
        honorPlanetRenderer.draw(pCtx, pCvs.width / 2, pCvs.height / 2, pCvs.width, lastHonorInfo.planetLv, honorAnimFrame * 0.22);
      }
      return;
    }

    if (!overlayEl || overlayEl.classList.contains('hidden') || !currentQ) return;
    const cvs = cardSlotEl?.querySelector('.tf-live-scene');
    const ctx2d = cvs?.getContext('2d');
    if (!ctx2d) return;
    sceneAnimFrame += 1;
    renderCardSceneFrame(
      ctx2d,
      {
        id: `TF-${questionIndex}-${currentQ.catKey}`,
        category: currentQ.catKey || 'cosmos',
        rarity: streak >= 5 ? 'SSR' : 'R',
      },
      sceneAnimFrame
    );
  }, 220);

  function renderHonorCardDom(settledCount, isNewRecord = false) {
    if (!honorCardSlotEl) return;
    const ident = resolvePlayerIdentity();
    const myBest = Math.max(bestScore, settledCount);
    const stageName = WORLD_STAGES[tfPlanetLevel]?.name || '生草荒星';
    const { tierRarity, rankTitle, beatPct } = getTierInfoByStreak(settledCount);
    const r = RARITIES[tierRarity] || RARITIES.SR;
    const fallbackPixelAvatar = createPixelIconDataUrl(ident.avatarEmoji);

    lastHonorInfo = {
      nickname: ident.nickname,
      avatarUrl: ident.avatarUrl,
      avatarEmoji: ident.avatarEmoji,
      streakCount: settledCount,
      bestCount: myBest,
      planetLv: tfPlanetLevel,
      stageName,
      rankTitle,
      tierRarity,
      beatPct,
    };

    honorCardSlotEl.innerHTML = `
      <div class="art-card tf-honor-card rarity-${tierRarity}">
        <div class="art-card-surface tf-hc-surface">
          <div class="card-foil-pattern"></div>
          ${tierRarity !== 'R' ? '<div class="card-foil-beam"></div>' : ''}

          <!-- Player Avatar & Nickname Header -->
          <div class="tf-hc-header">
            <button type="button" class="tf-hc-user-btn" id="btn-tf-hc-profile" title="${ident.isBili ? ident.nickname : '点击切换头像 / 修改昵称'}">
              <span class="tf-hc-avatar-wrap">
                <img
                  class="tf-hc-avatar-img${ident.avatarUrl ? ' is-photo' : ''}"
                  src="${ident.avatarUrl || fallbackPixelAvatar}"
                  alt=""
                />
              </span>
              <span class="tf-hc-user-meta">
                <span class="tf-hc-nickname">${ident.nickname}${ident.isBili ? '' : ' <i class="tf-hc-edit-pen">✎</i>'}</span>
                <span class="tf-hc-rank-tag">✦ ${rankTitle}</span>
              </span>
            </button>
            <span class="tf-hc-mode-chip" style="color:${r.color}">${r.key} · 战绩卡</span>
          </div>

          <!-- Centerpiece: Unlocked Live Rotating Pixel Planet! -->
          <div class="tf-hc-planet-stage">
            <canvas class="tf-hc-sky" width="96" height="72"></canvas>
            <div class="tf-hc-orbit-ring"></div>
            <canvas class="tf-hc-planet" width="128" height="128"></canvas>
            <span class="tf-hc-planet-pill">解锁星球 · LV.${tfPlanetLevel} ${stageName}</span>
          </div>

          <!-- Score Callout: Total Correct Count -->
          <div class="tf-hc-body">
            <div class="card-divider"><span></span><i>✦</i><span></span></div>
            <div class="tf-hc-score-label">
              <span>本局一共答对</span>
              ${isNewRecord ? '<b class="tf-hc-record-badge">破纪录!</b>' : ''}
            </div>
            <div class="tf-hc-score-main">
              <span class="tf-hc-score-num">${settledCount}</span>
              <span class="tf-hc-score-unit">题</span>
            </div>
            <div class="tf-hc-sub-stats">
              <span>历史最高 <b>${myBest}</b> 题</span>
              <span class="tf-hc-sub-sep">·</span>
              <span>超越 <b>${beatPct}%</b> 挑战者</span>
            </div>
          </div>
        </div>
      </div>
    `;

    // Fallback if external Bilibili avatar fails CORS/load
    const avImg = honorCardSlotEl.querySelector('.tf-hc-avatar-img');
    if (avImg && ident.avatarUrl) {
      avImg.addEventListener('error', () => {
        avImg.classList.remove('is-photo');
        avImg.src = fallbackPixelAvatar;
      });
    }

    // Allow standalone players to cycle cute pixel avatars / customize nickname right on the card
    const profBtn = honorCardSlotEl.querySelector('#btn-tf-hc-profile');
    if (profBtn && !ident.isBili) {
      profBtn.addEventListener('click', () => {
        sfx.playTap();
        customProfile.avatarIdx = ((customProfile.avatarIdx || 0) + 1) % AVATAR_EMOJIS.length;
        let entered = null;
        try {
          entered = window.prompt('输入展示在战绩卡片上的昵称（留空仅切换像素头像）：', customProfile.nickname || ident.nickname);
        } catch {
          // strict iframe sandbox without allow-modals
        }
        if (entered !== null && entered.trim()) {
          customProfile.nickname = entered.trim().slice(0, 14);
        }
        try {
          localStorage.setItem(CUSTOM_PROFILE_KEY, JSON.stringify(customProfile));
        } catch {
          // ignore
        }
        renderHonorCardDom(settledCount, isNewRecord);
      });
    }

    // Paint initial frame 0 immediately so there is zero blank flash!
    const skyCvs = honorCardSlotEl.querySelector('canvas.tf-hc-sky');
    const skyCtx = skyCvs?.getContext('2d');
    if (skyCtx) {
      renderCardSceneFrame(skyCtx, { id: `HONOR-${tfPlanetLevel}`, category: 'cosmos', rarity: tierRarity }, 0);
    }
    const pCvs = honorCardSlotEl.querySelector('canvas.tf-hc-planet');
    const pCtx = pCvs?.getContext('2d');
    if (pCtx) {
      honorPlanetRenderer.draw(pCtx, pCvs.width / 2, pCvs.height / 2, pCvs.width, tfPlanetLevel, 0);
    }
  }

  function openHonorCardModal(settledCount, isNewRecord = false) {
    if (!honorModalEl) return;
    renderHonorCardDom(settledCount, isNewRecord);
    honorModalEl.classList.remove('hidden');
    const { tierRarity } = getTierInfoByStreak(settledCount);
    sfx.playFeedRarity?.(tierRarity);
  }

  function closeHonorCardModal() {
    if (pendingHonorTimer) {
      clearTimeout(pendingHonorTimer);
      pendingHonorTimer = null;
    }
    honorModalEl?.classList.add('hidden');
  }

  function saveTfPlanetLevel(lv) {
    tfPlanetLevel = Math.max(0, Math.min(11, Math.floor(lv)));
    try {
      localStorage.setItem(TF_PLANET_LV_KEY, String(tfPlanetLevel));
    } catch {
      // ignore
    }
  }

  let cloudRankItems = null;

  function requestToyRpc(payload, timeoutMs = 2000) {
    return new Promise((resolve) => {
      let inFrame = false;
      try {
        inFrame = Boolean(window.parent && window.parent !== window);
      } catch {
        inFrame = true;
      }
      if (!inFrame) {
        resolve(null);
        return;
      }
      const reqId = `tf_rpc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        clearTimeout(timer);
        resolve(val);
      };
      const onMsg = (e) => {
        if (e.source !== window.parent || !e.data || e.data.ns !== 'toy-sdk-rpc') return;
        if (e.data.type === 'response' && e.data.id === reqId) {
          finish(e.data.payload?.ok ? e.data.payload.data : null);
        }
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      window.addEventListener('message', onMsg);
      try {
        window.parent.postMessage({ ns: 'toy-sdk-rpc', type: 'request', id: reqId, payload }, '*');
      } catch {
        finish(null);
      }
    });
  }

  async function refreshCloudLeaderboard() {
    let rawList = [];
    const sdk = typeof window !== 'undefined' ? window.toy : null;
    if (sdk && typeof sdk.getRankList === 'function') {
      try {
        const res = await Promise.resolve(sdk.getRankList({ board: 1, limit: 30 }));
        rawList = Array.isArray(res) ? res : res?.list || res?.items || res?.ranks || [];
      } catch {
        // fallback below
      }
    }
    if (!rawList.length) {
      const rpcRes = await requestToyRpc({ kind: 'rank', op: 'list', board: 1, period: 1, limit: 30 });
      const inner = rpcRes?.data || rpcRes;
      rawList = Array.isArray(inner) ? inner : inner?.list || inner?.items || [];
    }
    if (Array.isArray(rawList) && rawList.length > 0) {
      cloudRankItems = rawList
        .filter((it) => it && Number.isFinite(Number(it.score)))
        .map((it, idx) => {
          const sc = Math.max(0, Math.round(Number(it.score) || 0));
          const name = String(
            it.nickname || it.uname || it.name || it.user?.nickname || it.user?.uname || `B站玩家${idx + 1}`
          ).trim();
          const av = normalizeAvatarUrl(it.avatar || it.face || it.avatarUrl || it.user?.avatar || it.user?.face);
          return {
            name,
            avatar: AVATAR_EMOJIS[idx % AVATAR_EMOJIS.length],
            avatarUrl: av,
            avatarBg: '#EEF2FF',
            planetLv: Math.min(11, Math.floor(sc / 10)),
            score: sc,
            isMe: Boolean(it.isSelf || it.isMe || (biliUserProfile?.nickname && name === biliUserProfile.nickname)),
          };
        });
      onBoardUpdate?.();
    }
  }

  async function submitCloudScore(scoreVal) {
    const s = Math.max(0, Math.round(Number(scoreVal) || 0));
    if (s <= 0) return;
    const sdk = typeof window !== 'undefined' ? window.toy : null;
    if (sdk && typeof sdk.submitScore === 'function') {
      try {
        await Promise.resolve(sdk.submitScore({ board: 1, score: s }));
        await refreshCloudLeaderboard();
        return;
      } catch {
        // fallback below
      }
    }
    const sub = await requestToyRpc({ kind: 'rank', op: 'submit', board: 1, score: s }, 2200);
    if (sub) {
      await refreshCloudLeaderboard();
    }
  }

  setTimeout(() => refreshCloudLeaderboard(), 450);

  function buildMergedBoard(settled = 0) {
    const ident = resolvePlayerIdentity();
    const myBest = Math.max(bestScore, settled);
    if (Array.isArray(cloudRankItems) && cloudRankItems.length > 0) {
      const list = cloudRankItems.map((r) => ({ ...r }));
      const selfIdx = list.findIndex((x) => x.isMe);
      if (selfIdx >= 0) {
        list[selfIdx].score = Math.max(list[selfIdx].score, myBest);
        list[selfIdx].planetLv = Math.max(list[selfIdx].planetLv, tfPlanetLevel);
      } else {
        list.push({
          name: ident.nickname,
          avatar: ident.avatarEmoji,
          avatarUrl: ident.avatarUrl,
          avatarBg: '#FFE4E6',
          planetLv: tfPlanetLevel,
          score: myBest,
          isMe: true,
        });
      }
      return list.sort((a, b) => b.score - a.score);
    }

    const meEntry = {
      name: ident.nickname,
      avatar: ident.avatarEmoji,
      avatarUrl: ident.avatarUrl,
      avatarBg: '#FFE4E6',
      planetLv: tfPlanetLevel,
      score: myBest,
      isMe: true,
    };
    return [...MOCK_LEADERBOARD, meEntry].sort((a, b) => b.score - a.score);
  }

  function saveBest(val) {
    if (val > bestScore) {
      bestScore = val;
      try {
        localStorage.setItem(TF_BEST_KEY, String(bestScore));
      } catch {
        // ignore
      }
      submitCloudScore(bestScore);
      onBoardUpdate?.();
    }
  }

  function updateHeader(justAddedSlot = -1) {
    const stageName = WORLD_STAGES[tfPlanetLevel]?.name || '生草荒星';
    const filledCount = collectedSlotIcons.length;
    if (planetLvEl) {
      planetLvEl.textContent = `LV.${tfPlanetLevel} · ${stageName}`;
    }
    if (chargeHintEl) {
      chargeHintEl.textContent =
        tfPlanetLevel >= 11 ? '✦ 已演化至终极星系' : `连对 ${filledCount}/10 升下一阶`;
    }
    if (starNodesEl) {
      starNodesEl.innerHTML = Array.from({ length: 10 }, (_, i) => {
        const iconSrc = collectedSlotIcons[i];
        const lit = Boolean(iconSrc);
        const justLit = lit && i === justAddedSlot;
        return `<span class="tf-star-node${lit ? ' is-lit' : ''}${justLit ? ' is-pop' : ''}">${
          lit ? `<img class="tf-slot-sprite" src="${iconSrc}" alt="" />` : ''
        }</span>`;
      }).join('');
    }
    if (streakNumEl) streakNumEl.textContent = String(streak);
    if (bestNumEl) bestNumEl.textContent = String(bestScore);
    if (btnEndEl) {
      btnEndEl.textContent = '结束答题';
      btnEndEl.classList.toggle('has-streak', streak > 0);
    }
  }

  function pickQuestion() {
    const isTrue = Math.random() < 0.5;
    if (isTrue && ALL_TRIVIA_CARDS.length > 0) {
      // Strictly prioritize Tier 1 (familiar top memes) -> Tier 2 -> Tier 3!
      const u1 = TIER1_MEME_CARDS.filter((c) => !usedCoreTrueIds.has(c.id));
      const u2 = u1.length > 0 ? [] : TIER2_MEME_CARDS.filter((c) => !usedCoreTrueIds.has(c.id));
      const u3 = u1.length === 0 && u2.length === 0 ? TIER3_MEME_CARDS.filter((c) => !usedCoreTrueIds.has(c.id)) : [];
      const pool = u1.length > 0 ? u1 : u2.length > 0 ? u2 : u3.length > 0 ? u3 : ALL_TRIVIA_CARDS;
      const card = pool[Math.floor(Math.random() * pool.length)];
      if (card?.id) {
        usedCoreTrueIds.add(card.id);
      }
      const catKey = card.category || 'bili';
      const cat = CATEGORIES[catKey]?.name || '100000个梗';
      return {
        isTrue: true,
        title: buildTrueMemePrompt(card),
        explain: `真的！「${card.title}」——${card.fact}`,
        icon: card.icon || '🤡',
        category: cat,
        catKey,
      };
    }
    let availFakeIdxs = [];
    for (let i = 0; i < FAKE_MEMES_LIST.length; i++) {
      if (!usedFakeIdxs.has(i)) availFakeIdxs.push(i);
    }
    if (availFakeIdxs.length === 0) {
      usedFakeIdxs.clear();
      availFakeIdxs = FAKE_MEMES_LIST.map((_, i) => i);
    }
    const pickIdx = availFakeIdxs[Math.floor(Math.random() * availFakeIdxs.length)];
    usedFakeIdxs.add(pickIdx);
    const fake = FAKE_MEMES_LIST[pickIdx];
    const catKey = fake.catKey || FAKE_CAT_KEY_MAP[fake.category] || 'abstract';
    return {
      isTrue: false,
      title: fake.title,
      explain: fake.debunk,
      icon: fake.icon || '🤡',
      category: fake.category || '真假鉴梗',
      catKey,
    };
  }

  function renderCurrentQuestion(animateEnter = false) {
    locked = false;
    // Start a fresh 10-icon tray after completing a 10-streak planet upgrade
    if (collectedSlotIcons.length >= 10) {
      collectedSlotIcons = [];
    }
    questionIndex += 1;
    currentQ = pickQuestion();
    feedbackEl.classList.add('hidden');
    feedbackEl.innerHTML = '';
    rankPanelEl.classList.add('hidden');
    overlayEl?.classList.remove('is-ranking');
    planetDockEl?.classList.remove('hidden');
    orbCanvas?.setWorldLevel(tfPlanetLevel);
    orbCanvas?.setOrbVisible(true);
    cardSlotEl.classList.remove('hidden');
    actionsEl.classList.remove('hidden');

    // Restore ✗ / ✓ choice buttons
    const choiceRow = actionsEl.querySelector('.tf-choice-row');
    const existingNext = actionsEl.querySelector('.tf-next-main-btn');
    if (existingNext) existingNext.remove();
    if (choiceRow) choiceRow.classList.remove('hidden');

    const iconUrl = createPixelIconDataUrl(currentQ.icon);
    const catPixelUrl = createCategoryPixelIconUrl(currentQ.catKey || 'cosmos');
    cardSlotEl.innerHTML = `
      <div class="tf-card-bundle${animateEnter ? ' tf-arc-enter' : ''}">
        <div class="tf-question-card">
          <div class="tf-q-surface">
            <div class="tf-q-hero">
              <canvas class="tf-live-scene" width="96" height="72"></canvas>
              <div class="tf-q-meta">
                <span class="tf-q-tag"><img class="card-cat-sprite" src="${catPixelUrl}" alt="" />${currentQ.category}</span>
                <span class="tf-q-counter">第 #${questionIndex} 题</span>
              </div>
            </div>
            <div class="tf-q-medallion-wrap">
              <div class="tf-q-halo"></div>
              <div class="tf-q-icon-box">
                <img class="tf-q-sprite" src="${iconUrl}" alt="" />
              </div>
            </div>
            <div class="tf-q-content">
              <div class="card-divider"><span></span><i>✦</i><span></span></div>
              <h3 class="tf-q-title">${currentQ.title}</h3>
              <div class="tf-q-foot">鉴梗成功连胜 +1 · 翻车连胜归零</div>
            </div>
          </div>
        </div>
        <div class="tf-slide-drawer" id="tf-slide-drawer"></div>
      </div>
    `;

    // Immediately paint frame 0 of the pixel landscape
    const cvs = cardSlotEl.querySelector('.tf-live-scene');
    const ctx2d = cvs?.getContext('2d');
    if (ctx2d) {
      renderCardSceneFrame(
        ctx2d,
        {
          id: `TF-${questionIndex}-${currentQ.catKey}`,
          category: currentQ.catKey || 'cosmos',
          rarity: streak >= 5 ? 'SSR' : 'R',
        },
        0
      );
    }

    updateHeader();
  }

  function transitionToNextQuestion() {
    sfx.playTap();
    const bundle = cardSlotEl.querySelector('.tf-card-bundle');
    if (bundle) {
      bundle.classList.remove('tf-arc-enter');
      bundle.classList.add('tf-arc-exit');
      setTimeout(() => {
        renderCurrentQuestion(true);
      }, 270);
    } else {
      renderCurrentQuestion(true);
    }
  }

  function handleAnswer(userSaysTrue) {
    if (locked || !currentQ) return;
    locked = true;
    const correct = userSaysTrue === currentQ.isTrue;
    const drawerEl = cardSlotEl.querySelector('#tf-slide-drawer');

    let addedSlotIdx = -1;
    if (correct) {
      streak += 1;
      if (collectedSlotIcons.length >= 10) {
        collectedSlotIcons = [];
      }
      collectedSlotIcons.push(createPixelIconDataUrl(currentQ.icon));
      addedSlotIdx = collectedSlotIcons.length - 1;

      let evoTip = '';
      if (streak > 0 && streak % 10 === 0 && tfPlanetLevel < 11) {
        saveTfPlanetLevel(tfPlanetLevel + 1);
        orbCanvas?.setWorldLevel(tfPlanetLevel);
        orbCanvas?.triggerBurst('UR', 3);
        sfx.playOrbBurst('UR', 3);
        const newName = WORLD_STAGES[tfPlanetLevel]?.name || '';
        evoTip = ` · 星球升至 LV.${tfPlanetLevel} ${newName}！`;
        onToast?.(`✨ 连对 ${streak} 题！抽象星球进化至 LV.${tfPlanetLevel} · ${newName}`);
      } else {
        sfx.playChargeStep(Math.min(5, streak));
        orbCanvas?.triggerBurst(streak >= 5 ? 'SSR' : 'SR', 1);
      }
      if (drawerEl) {
        drawerEl.className = 'tf-slide-drawer is-correct';
        drawerEl.innerHTML = `
          <div class="tf-fb-head">✓ 回答正确！连胜 ${streak} 点${evoTip}</div>
          <div class="tf-fb-body">${currentQ.explain}</div>
        `;
      }
    } else {
      const lost = streak;
      const isNewRecord = lost > 0 && lost > bestScore;
      if (lost > 0) {
        saveBest(lost);
        try {
          localStorage.setItem(TF_HISTORY_KEY, String(lost));
        } catch {
          // ignore
        }
      }
      streak = 0;
      collectedSlotIcons = [];
      sfx.playTap();
      if (drawerEl) {
        drawerEl.className = 'tf-slide-drawer is-wrong';
        drawerEl.innerHTML = `
          <div class="tf-fb-head">
            <span>✗ 翻车了！${lost > 0 ? `本局共鉴对 ${lost} 个梗` : '连胜归零'}</span>
            ${lost > 0 ? `<button type="button" class="tf-inline-honor-btn" id="btn-tf-reopen-honor">🪪 战绩卡</button>` : ''}
          </div>
          <div class="tf-fb-body">${currentQ.explain}</div>
        `;
        const reopenBtn = drawerEl.querySelector('#btn-tf-reopen-honor');
        reopenBtn?.addEventListener('click', () => {
          sfx.playTap();
          openHonorCardModal(lost, isNewRecord);
        });
      }

      // Automatically generate & pop up the Settlement Honor Card whenever the player had >= 1 correct!
      if (lost >= 1) {
        if (pendingHonorTimer) clearTimeout(pendingHonorTimer);
        pendingHonorTimer = setTimeout(() => {
          pendingHonorTimer = null;
          openHonorCardModal(lost, isNewRecord);
        }, 520);
      }
    }

    // Trigger slide-phone drawer reveal on next frame
    if (drawerEl) {
      requestAnimationFrame(() => drawerEl.classList.add('is-open'));
    }

    // Swap bottom choice buttons to "下一题 →"
    const choiceRow = actionsEl.querySelector('.tf-choice-row');
    if (choiceRow) choiceRow.classList.add('hidden');
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'tf-next-btn tf-next-main-btn';
    nextBtn.textContent = correct ? '下一题 →' : '重新挑战 · 下一题 →';
    nextBtn.addEventListener('click', transitionToNextQuestion);
    actionsEl.insertBefore(nextBtn, btnEndEl);

    updateHeader(addedSlotIdx);
  }

  function finishAndShowRank() {
    sfx.playOrbBurst('SR', 2);
    const settled = streak;
    saveBest(settled);
    try {
      localStorage.setItem(TF_HISTORY_KEY, String(settled));
    } catch {
      // ignore
    }
    streak = 0;
    collectedSlotIcons = [];
    updateHeader();

    // Hide upper planet & 10-slot dock so the Leaderboard has clean, unobstructed full-screen space!
    overlayEl?.classList.add('is-ranking');
    planetDockEl?.classList.add('hidden');
    orbCanvas?.setOrbVisible(false, true);

    cardSlotEl.classList.add('hidden');
    feedbackEl.classList.add('hidden');
    actionsEl.classList.add('hidden');
    rankPanelEl.classList.remove('hidden');

    const ident = resolvePlayerIdentity();
    const myBest = Math.max(bestScore, settled);
    const board = buildMergedBoard(settled);
    const myRank = Math.max(1, board.findIndex((x) => x.isMe) + 1);
    const myPlanetUrl = getPlanetSpriteDataUrl(tfPlanetLevel);
    const myAvatarUrl = ident.avatarUrl || createPixelIconDataUrl(ident.avatarEmoji);

    rankSummaryEl.innerHTML = `
      <div class="tf-my-banner">
        <div class="tf-my-left">
          <div class="tf-avatar-frame is-me-avatar" style="background:#FFE4E6">
            <img class="tf-avatar-img${ident.avatarUrl ? ' is-photo' : ''}" src="${myAvatarUrl}" alt="" />
          </div>
          <div class="tf-my-info">
            <div class="tf-my-name">${ident.nickname} <span class="tf-my-rank-tag">第 #${myRank} 名</span></div>
            <div class="tf-my-meta">本局结算 <b>${settled}</b> 题 · 最高 <b>${myBest}</b> 题</div>
          </div>
        </div>
        <button type="button" class="tf-my-planet-pill tf-my-card-trigger" id="btn-tf-rank-card">
          <img class="tf-planet-mini-img" src="${myPlanetUrl}" alt="" />
          <span>🪪 战绩卡</span>
        </button>
      </div>
    `;
    rankSummaryEl.querySelector('#btn-tf-rank-card')?.addEventListener('click', () => {
      sfx.playTap();
      openHonorCardModal(settled > 0 ? settled : myBest, false);
    });

    rankListEl.innerHTML = board
      .map((row, i) => {
        const pos = i + 1;
        const posClass = pos === 1 ? ' is-top1' : pos === 2 ? ' is-top2' : pos === 3 ? ' is-top3' : '';
        const avatarUrl = row.avatarUrl || createPixelIconDataUrl(row.avatar || '✨');
        const planetUrl = getPlanetSpriteDataUrl(row.planetLv);
        const stageName = WORLD_STAGES[row.planetLv]?.name || '荒芜干星';
        return `
          <div class="tf-rank-row${row.isMe ? ' is-me' : ''}">
            <span class="tf-rank-pos${posClass}">${pos <= 3 ? `NO.${pos}` : `#${pos}`}</span>
            <div class="tf-rank-user">
              <div class="tf-avatar-frame" style="background:${row.avatarBg || '#F1F5F9'}">
                <img class="tf-avatar-img${row.avatarUrl ? ' is-photo' : ''}" src="${avatarUrl}" alt="" />
              </div>
              <div class="tf-rank-user-texts">
                <span class="tf-rank-name">${row.name}</span>
                <span class="tf-rank-planet-sub">LV.${row.planetLv} ${stageName}</span>
              </div>
            </div>
            <div class="tf-rank-right">
              <img class="tf-row-planet-sprite" src="${planetUrl}" alt="" title="LV.${row.planetLv} ${stageName}" />
              <span class="tf-rank-score">${row.score} 连胜</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  btnFalseEl?.addEventListener('click', () => handleAnswer(false));
  btnTrueEl?.addEventListener('click', () => handleAnswer(true));
  btnEndEl?.addEventListener('click', finishAndShowRank);

  btnHonorShareEl?.addEventListener('click', () => {
    sfx.playTap();
    if (lastHonorInfo) {
      shareTfHonorCard(lastHonorInfo, onToast);
    }
  });
  btnHonorRetryEl?.addEventListener('click', () => {
    sfx.playTap();
    closeHonorCardModal();
    streak = 0;
    collectedSlotIcons = [];
    renderCurrentQuestion(true);
  });
  btnHonorRankEl?.addEventListener('click', () => {
    sfx.playTap();
    closeHonorCardModal();
    finishAndShowRank();
  });
  btnHonorCloseEl?.addEventListener('click', () => {
    sfx.playTap();
    closeHonorCardModal();
  });
  honorModalEl?.addEventListener('click', (e) => {
    if (e.target === honorModalEl) {
      sfx.playTap();
      closeHonorCardModal();
    }
  });
  btnRestartEl?.addEventListener('click', () => {
    sfx.playTap();
    streak = 0;
    collectedSlotIcons = [];
    renderCurrentQuestion();
  });
  btnBackEl?.addEventListener('click', () => {
    sfx.playTap();
    overlayEl.classList.add('hidden');
    onBackHome?.();
  });

  return {
    getPlanetLevel() {
      return tfPlanetLevel;
    },
    getHomeLeaderboardHtml() {
      const board = buildMergedBoard(0);
      const top3 = board.slice(0, 3);
      return top3
        .map((row, idx) => {
          const pos = idx + 1;
          const badgeCls = pos === 1 ? 'is-p1' : pos === 2 ? 'is-p2' : 'is-p3';
          const avSrc = row.avatarUrl || createPixelIconDataUrl(row.avatar || '✨');
          const pSrc = getPlanetSpriteDataUrl(row.planetLv);
          return `
            <span class="hlb-row${row.isMe ? ' is-me' : ''}">
              <span class="hlb-left">
                <i class="hlb-pos ${badgeCls}">${pos}</i>
                <img class="hlb-av${row.avatarUrl ? ' is-photo' : ''}" src="${avSrc}" alt="" />
                <span class="hlb-name">${row.name}</span>
              </span>
              <span class="hlb-right">
                <img class="hlb-planet" src="${pSrc}" alt="" />
                <b class="hlb-score">${row.score}题</b>
              </span>
            </span>
          `;
        })
        .join('');
    },
    open() {
      streak = 0;
      questionIndex = 0;
      collectedSlotIcons = [];
      orbCanvas?.setWorldLevel(tfPlanetLevel);
      overlayEl.classList.remove('hidden');
      renderCurrentQuestion();
    },
    openLeaderboard() {
      streak = 0;
      collectedSlotIcons = [];
      overlayEl.classList.remove('hidden');
      finishAndShowRank();
    },
    close() {
      closeHonorCardModal();
      overlayEl.classList.add('hidden');
    },
  };
}
