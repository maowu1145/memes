import { RARITIES, RARITY_ORDER } from '../data/packs.js';
import {
  ALL_TRIVIA_CARDS,
  TIER1_MEME_CARDS,
  TIER2_MEME_CARDS,
  TIER3_MEME_CARDS,
  CARD_BY_ID,
  getTotalCatalogSize,
} from '../data/triviaCatalog.js';
import {
  COINS_PER_DRAW,
  MAX_COINS_PER_MIN,
  CARD_EXP_MAP,
  WORLD_STAGES,
  SR_PLUS_UNLOCK_COINS,
  SR_PLUS_COINS_PER_MIN,
  SOCIAL_TASKS,
  getWorldProgress,
} from '../data/worldLevels.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

const STORAGE_KEY = 'world_memes_cosmos_v1';

const DRAW_RATES = {
  N: 0.55,
  R: 0.30,
  SR: 0.115,
  SSR: 0.03,
  UR: 0.005,
};

const RIVAL_COLLECTORS = [
  { name: '十级抽象古神', count: 860, ur: 18, ssr: 86, score: 63800, worldLevel: 11 },
  { name: '鬼畜区野生课代表', count: 710, ur: 14, ssr: 68, score: 49100, worldLevel: 10 },
  { name: '赛博电子木鱼人', count: 572, ur: 11, ssr: 52, score: 38200, worldLevel: 9 },
  { name: '理塘芝士雪豹', count: 438, ur: 8, ssr: 40, score: 28400, worldLevel: 8 },
  { name: '疯狂星期四V我50', count: 326, ur: 6, ssr: 31, score: 20900, worldLevel: 7 },
  { name: '卡皮巴拉情绪稳定', count: 240, ur: 4, ssr: 22, score: 15100, worldLevel: 6 },
  { name: '吗喽的命也是命', count: 168, ur: 3, ssr: 15, score: 9950, worldLevel: 5 },
  { name: '老默我想吃鱼了', count: 112, ur: 2, ssr: 10, score: 6520, worldLevel: 4 },
  { name: '脆皮大学生早八', count: 66, ur: 1, ssr: 6, score: 3900, worldLevel: 3 },
  { name: '下次一定白嫖党', count: 34, ur: 1, ssr: 3, score: 2150, worldLevel: 2 },
  { name: '2G网刚通网选手', count: 15, ur: 0, ssr: 1, score: 880, worldLevel: 1 },
  { name: '纯路人萌新', count: 4, ur: 0, ssr: 0, score: 160, worldLevel: 0 },
];

function createInitialState() {
  return {
    collection: {},
    worldExp: 0,
    expCards: { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 },
    remainingDraws: 10,
    followedMaowu: false,
    coins: 2400,
    lastPassiveTick: Date.now(),
    socialClaimed: {},
    achievementsClaimed: {},
    soundEnabled: true,
    nickname: '我 · 冲浪手',
    pitySinceSR: 0,
    pitySinceSSR: 0,
    pitySinceUR: 0,
  };
}

export class GameStore {
  constructor() {
    this.state = this._load();
    this.listeners = new Set();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const base = createInitialState();
      return {
        ...base,
        ...parsed,
        remainingDraws: typeof parsed.remainingDraws === 'number' ? parsed.remainingDraws : base.remainingDraws,
        followedMaowu: Boolean(parsed.followedMaowu),
        coins: typeof parsed.coins === 'number' ? parsed.coins : base.coins,
        collection: parsed.collection || {},
        expCards: { ...base.expCards, ...(parsed.expCards || {}) },
        socialClaimed: parsed.socialClaimed || {},
        achievementsClaimed: parsed.achievementsClaimed || {},
      };
    } catch {
      return createInitialState();
    }
  }

  _flushSave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore
    }
  }

  _save() {
    if (!this._boundUnloadFlush && typeof window !== 'undefined') {
      this._boundUnloadFlush = true;
      window.addEventListener('pagehide', () => this._flushSave());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._flushSave();
      });
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._flushSave();
    }, 160);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    this._save();
    this.listeners.forEach((fn) => fn(this.state));
  }

  getCard(id) {
    return CARD_BY_ID.get(id);
  }

  getTotalPoolCount() {
    return getTotalCatalogSize();
  }

  getCollectedCount() {
    return Object.keys(this.state.collection).length;
  }

  getWorldStatus() {
    return getWorldProgress(this.state.worldExp || 0);
  }

  getDraws() {
    return Math.floor(this.getCoins() / COINS_PER_DRAW);
  }

  getCoins() {
    return Math.floor(this.state.coins || 0);
  }

  getExpCardsSummary() {
    const ec = this.state.expCards || { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
    let totalCount = 0;
    let totalExp = 0;
    for (const r of RARITY_ORDER) {
      const c = ec[r] || 0;
      totalCount += c;
      totalExp += c * (CARD_EXP_MAP[r] || 20);
    }
    return { byRarity: { ...ec }, totalCount, totalExp };
  }

  feedExpCards(rarityKey = 'ALL', amount = null) {
    const ec = this.state.expCards;
    const prevLevel = this.getWorldStatus().level;
    let fedCount = 0;
    let expGained = 0;

    if (rarityKey === 'ALL') {
      for (const r of RARITY_ORDER) {
        const c = ec[r] || 0;
        if (c > 0) {
          fedCount += c;
          expGained += c * (CARD_EXP_MAP[r] || 20);
          ec[r] = 0;
        }
      }
    } else if (ec[rarityKey] > 0) {
      const take = amount ? Math.min(ec[rarityKey], amount) : ec[rarityKey];
      fedCount = take;
      expGained = take * (CARD_EXP_MAP[rarityKey] || 20);
      ec[rarityKey] -= take;
    }

    if (fedCount <= 0) return null;

    let nextWorldExp = (this.state.worldExp || 0) + expGained;
    // Before following Maowu, initial 10 draws cap at 1199/1200 EXP
    const lv1Cap = (WORLD_STAGES[1]?.minExp || 1200) - 1;
    let cappedBeforeFollow = false;
    if (!this.state.followedMaowu && nextWorldExp >= lv1Cap) {
      nextWorldExp = lv1Cap;
      cappedBeforeFollow = true;
    }
    this.state.worldExp = nextWorldExp;
    const newStatus = this.getWorldStatus();
    const leveledUp = newStatus.level > prevLevel;

    let levelUpDraws = 0;
    if (leveledUp) {
      const levelsGained = newStatus.level - prevLevel;
      levelUpDraws = levelsGained * 16;
      this.state.remainingDraws = (this.state.remainingDraws || 0) + levelUpDraws;
    }

    this._emit();
    return {
      fedCount,
      expGained,
      leveledUp,
      levelUpDraws,
      cappedBeforeFollow,
      newLevel: newStatus.level,
      newStage: newStatus.stage,
      levelUpCoins: 0,
    };
  }

  getPassiveProductionInfo() {
    const ws = this.getWorldStatus();
    const worldRate = ws.stage.coinsPerMin || 0;

    let srCount = 0;
    let ssrCount = 0;
    let urCount = 0;
    for (const id of Object.keys(this.state.collection)) {
      const c = CARD_BY_ID.get(id);
      if (!c) continue;
      if (c.rarity === 'SR') srCount++;
      else if (c.rarity === 'SSR') ssrCount++;
      else if (c.rarity === 'UR') urCount++;
    }

    const rawAlbumRate =
      srCount * SR_PLUS_COINS_PER_MIN.SR +
      ssrCount * SR_PLUS_COINS_PER_MIN.SSR +
      urCount * SR_PLUS_COINS_PER_MIN.UR;

    const totalRate = Math.min(MAX_COINS_PER_MIN, worldRate + rawAlbumRate);
    return {
      worldLevel: ws.level,
      worldUnlocked: ws.level >= 3,
      worldRate,
      srCount,
      ssrCount,
      urCount,
      albumRate: rawAlbumRate,
      totalRate,
      isCapped: worldRate + rawAlbumRate >= MAX_COINS_PER_MIN,
    };
  }

  tickPassiveProduction() {
    const now = Date.now();
    const last = this.state.lastPassiveTick || now;
    const elapsedMin = Math.min(180, Math.max(0, (now - last) / 60000));
    this.state.lastPassiveTick = now;

    const info = this.getPassiveProductionInfo();
    if (info.totalRate > 0 && elapsedMin > 0) {
      const earned = info.totalRate * elapsedMin;
      this.state.coins = (this.state.coins || 0) + earned;
      this._save();
      return earned;
    }
    return 0;
  }

  getUnclaimedSocialCount() {
    return SOCIAL_TASKS.filter((t) => !this.state.socialClaimed[t.id]).length;
  }

  getResourceBadgeCount() {
    return this.getUnclaimedSocialCount();
  }

  claimSocialTask(taskId) {
    const task = SOCIAL_TASKS.find((t) => t.id === taskId);
    if (!task || this.state.socialClaimed[taskId]) return null;
    this.state.socialClaimed[taskId] = true;
    this.state.coins = (this.state.coins || 0) + task.rewardCoins;
    this._emit();
    return task;
  }

  _rollRarity() {
    if ((this.state.pitySinceUR || 0) >= 119) return 'UR';
    if ((this.state.pitySinceSSR || 0) >= 49) return Math.random() < 0.06 ? 'UR' : 'SSR';
    if ((this.state.pitySinceSR || 0) >= 9) return Math.random() < 0.05 ? 'SSR' : 'SR';
    const r = Math.random();
    let acc = 0;
    for (const key of RARITY_ORDER) {
      acc += DRAW_RATES[key];
      if (r <= acc) return key;
    }
    return 'N';
  }

  _splitBucket(bucket, rarity, excludeIds) {
    const uncollectedInRarity = [];
    const ownedInRarity = [];
    const uncollectedAny = [];
    for (let i = 0; i < bucket.length; i++) {
      const c = bucket[i];
      if (excludeIds.has(c.id)) continue;
      if (this.state.collection[c.id]) {
        if (c.rarity === rarity) ownedInRarity.push(c);
      } else {
        uncollectedAny.push(c);
        if (c.rarity === rarity) uncollectedInRarity.push(c);
      }
    }
    return { uncollectedInRarity, ownedInRarity, uncollectedAny };
  }

  /**
   * STRICT FAMILIARITY & FUN PRIORITY:
   * Tier 1 (国民顶流爆梗 ~300张) -> Tier 2 (高频冲浪热梗 ~400张) -> Tier 3 (圈层经典好梗 ~380张)
   * Every early pull is guaranteed to be a super familiar, hilarious meme!
   */
  _drawSingleInternal(excludeIds = new Set()) {
    const rarity = this._rollRarity();
    if (rarity === 'UR') {
      this.state.pitySinceUR = 0;
      this.state.pitySinceSSR = 0;
      this.state.pitySinceSR = 0;
    } else if (rarity === 'SSR') {
      this.state.pitySinceUR = (this.state.pitySinceUR || 0) + 1;
      this.state.pitySinceSSR = 0;
      this.state.pitySinceSR = 0;
    } else if (rarity === 'SR') {
      this.state.pitySinceUR = (this.state.pitySinceUR || 0) + 1;
      this.state.pitySinceSR = 0;
      this.state.pitySinceSSR = (this.state.pitySinceSSR || 0) + 1;
    } else {
      this.state.pitySinceUR = (this.state.pitySinceUR || 0) + 1;
      this.state.pitySinceSR = (this.state.pitySinceSR || 0) + 1;
      this.state.pitySinceSSR = (this.state.pitySinceSSR || 0) + 1;
    }

    const t1 = this._splitBucket(TIER1_MEME_CARDS, rarity, excludeIds);
    const t2 = this._splitBucket(TIER2_MEME_CARDS, rarity, excludeIds);
    const t3 = this._splitBucket(TIER3_MEME_CARDS, rarity, excludeIds);

    let pickFrom = null;
    if (t1.uncollectedInRarity.length > 0) {
      pickFrom = t1.uncollectedInRarity;
    } else if (t1.uncollectedAny.length > 0 && (rarity === 'N' || rarity === 'R')) {
      pickFrom = t1.uncollectedAny;
    } else if (t2.uncollectedInRarity.length > 0) {
      pickFrom = t2.uncollectedInRarity;
    } else if (t1.uncollectedAny.length > 0) {
      pickFrom = t1.uncollectedAny;
    } else if (t2.uncollectedAny.length > 0 && (rarity === 'N' || rarity === 'R')) {
      pickFrom = t2.uncollectedAny;
    } else if (t3.uncollectedInRarity.length > 0) {
      pickFrom = t3.uncollectedInRarity;
    } else if (t2.uncollectedAny.length > 0) {
      pickFrom = t2.uncollectedAny;
    } else if (t3.uncollectedAny.length > 0) {
      pickFrom = t3.uncollectedAny;
    } else {
      const allSplit = this._splitBucket(ALL_TRIVIA_CARDS, rarity, excludeIds);
      pickFrom =
        allSplit.ownedInRarity.length > 0
          ? allSplit.ownedInRarity
          : ALL_TRIVIA_CARDS;
    }

    const card = pickFrom[Math.floor(Math.random() * pickFrom.length)] || ALL_TRIVIA_CARDS[0];

    const existing = this.state.collection[card.id];
    const isNew = !existing;
    if (isNew) {
      this.state.collection[card.id] = {
        count: 1,
        firstObtainedAt: Date.now(),
        favorite: false,
      };
    } else {
      existing.count += 1;
    }

    this.state.expCards[card.rarity] = (this.state.expCards[card.rarity] || 0) + 1;
    const expValue = CARD_EXP_MAP[card.rarity] || 20;
    const srBonusCoins = isNew ? SR_PLUS_UNLOCK_COINS[card.rarity] || 0 : 0;

    return { card, isNew, expValue, srBonusCoins };
  }

  isUnlimitedDraws() {
    return false;
  }

  getRemainingDraws() {
    return Math.max(0, Math.floor(this.state.remainingDraws ?? 0));
  }

  followMaowu() {
    if (this.state.followedMaowu) return false;
    this.state.followedMaowu = true;
    this.state.remainingDraws = (this.state.remainingDraws || 0) + 100;
    this._emit();
    return true;
  }

  drawBatch(requestedCount = 1) {
    const n = Math.max(1, Math.min(10, Math.round(requestedCount)));
    if (!this.isUnlimitedDraws()) {
      const available = this.getRemainingDraws();
      if (available < n) return null;
      this.state.remainingDraws = Math.max(0, available - n);
    }

    const items = [];
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const drawn = this._drawSingleInternal(seen);
      seen.add(drawn.card.id);
      items.push(drawn);
    }

    items.sort((a, b) => {
      if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
      return RARITY_ORDER.indexOf(b.card.rarity) - RARITY_ORDER.indexOf(a.card.rarity);
    });
    const highestRarity = items[0]?.card.rarity || 'R';

    this._emit();
    return {
      items,
      highestRarity,
      totalSrBonusCoins: 0,
    };
  }

  toggleFavorite(cardId) {
    const entry = this.state.collection[cardId];
    if (!entry) return false;
    entry.favorite = !entry.favorite;
    this._emit();
    return entry.favorite;
  }

  toggleSound() {
    this.state.soundEnabled = !this.state.soundEnabled;
    this._emit();
    return this.state.soundEnabled;
  }

  getRarityInfo(key) {
    return RARITIES[key] || RARITIES.N;
  }

  setNickname(name) {
    const clean = (name || '').trim().slice(0, 14);
    this.state.nickname = clean || '我 · 冲浪手';
    this._emit();
  }

  getCollectionStats() {
    let count = 0;
    let ur = 0;
    let ssr = 0;
    let sr = 0;
    let favCount = 0;
    let score = 0;

    for (const [id, info] of Object.entries(this.state.collection)) {
      const card = CARD_BY_ID.get(id);
      if (!card) continue;
      count += 1;
      if (info.favorite) favCount += 1;
      const r = RARITIES[card.rarity] || RARITIES.N;
      score += r.score + Math.min(info.count - 1, 5) * Math.round(r.score * 0.15);
      if (card.rarity === 'UR') ur += 1;
      else if (card.rarity === 'SSR') ssr += 1;
      else if (card.rarity === 'SR') sr += 1;
    }

    return {
      count,
      total: getTotalCatalogSize(),
      ur,
      ssr,
      sr,
      favCount,
      score,
      worldLevel: this.getWorldStatus().level,
    };
  }

  getAchievementsList() {
    const stats = this.getCollectionStats();
    const claimedMap = this.state.achievementsClaimed || {};
    return ACHIEVEMENTS.map((ach) => {
      const current = Math.min(ach.target, ach.progress(stats));
      const completed = current >= ach.target;
      const claimed = Boolean(claimedMap[ach.id]);
      const claimable = completed && !claimed;
      return {
        ...ach,
        current,
        completed,
        claimed,
        claimable,
        ratio: Math.min(1, current / Math.max(1, ach.target)),
      };
    });
  }

  getClaimableAchievementsCount() {
    return this.getAchievementsList().filter((a) => a.claimable).length;
  }

  claimAchievement(achId) {
    const item = this.getAchievementsList().find((a) => a.id === achId);
    if (!item || !item.claimable) return null;
    if (!this.state.achievementsClaimed) this.state.achievementsClaimed = {};
    this.state.achievementsClaimed[achId] = true;
    this.state.coins = (this.state.coins || 0) + item.rewardCoins;
    this._emit();
    return item;
  }

  claimAllAchievements() {
    const claimable = this.getAchievementsList().filter((a) => a.claimable);
    if (claimable.length === 0) return { count: 0, totalCoins: 0 };
    if (!this.state.achievementsClaimed) this.state.achievementsClaimed = {};
    let totalCoins = 0;
    claimable.forEach((a) => {
      this.state.achievementsClaimed[a.id] = true;
      totalCoins += a.rewardCoins;
    });
    this.state.coins = (this.state.coins || 0) + totalCoins;
    this._emit();
    return { count: claimable.length, totalCoins };
  }

  getLeaderboard(sortBy = 'score') {
    const me = this.getCollectionStats();
    const list = [
      ...RIVAL_COLLECTORS.map((r) => ({ ...r, isMe: false })),
      {
        name: this.state.nickname || '我 · 冲浪手',
        count: me.count,
        ur: me.ur,
        ssr: me.ssr,
        score: me.score,
        worldLevel: me.worldLevel,
        isMe: true,
      },
    ];

    list.sort((a, b) => {
      if (sortBy === 'count') {
        return b.count !== a.count ? b.count - a.count : b.score - a.score;
      }
      return b.score !== a.score ? b.score - a.score : b.count - a.count;
    });

    return list.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }
}

export const store = new GameStore();
