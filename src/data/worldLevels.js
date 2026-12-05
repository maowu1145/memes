export const COINS_PER_DRAW = 200;
export const HOLD_COINS_PER_DRAW = 100;
export const MAX_COINS_PER_MIN = 2000;

export const CARD_EXP_MAP = {
  N: 20,
  R: 50,
  SR: 140,
  SSR: 420,
  UR: 1200,
};

export const SR_PLUS_UNLOCK_COINS = {
  SR: 120,
  SSR: 350,
  UR: 1000,
};

export const SR_PLUS_COINS_PER_MIN = {
  SR: 0.2,
  SSR: 0.9,
  UR: 4,
};

export const SOCIAL_TASKS = [
  {
    id: 'first_follow',
    icon: '➕',
    title: '首次关注猫巫',
    desc: '关注后第一时间获取最新抽象热梗卡池更新',
    rewardCoins: 2400,
    actionLabel: '关注领 2400 币',
    toast: '感谢关注！已发放 +2400 快乐币（可抽 12 次）',
  },
  {
    id: 'repost_feed',
    icon: '🔁',
    title: '转发动态安利',
    desc: '复制抽象安利文案，喊群友一起来鉴梗养星球',
    rewardCoins: 1600,
    actionLabel: '转发领 1600 币',
    copyText: '我在「100000个梗」抽卡养抽象星球！海量爆笑神梗与真假热梗冲榜，从生草荒星一路进化到终极抽象宇宙，快来抽 UR 镇站神卡！',
    toast: '安利文案已复制！已发放 +1600 快乐币',
  },
  {
    id: 'share_link',
    icon: '🔗',
    title: '分享专属链接',
    desc: '一键复制专属链接邀请好友比拼十级冲浪含金量',
    rewardCoins: 1600,
    actionLabel: '分享领 1600 币',
    toast: '专属分享链接已复制！已发放 +1600 快乐币',
  },
];

// 12 Stages of Abstract Meme Planet Evolution: Lv.0 -> Lv.11
export const WORLD_STAGES = [
  { level: 0, name: '生草荒星', subtitle: '寸草初生 · 万梗沉睡的原初岩核', minExp: 0, accent: '#64748B', coinsPerMin: 0, levelUpCoins: 0 },
  { level: 1, name: '弹幕星核', subtitle: '裂谷涌出 2333 炽热电波脉络', minExp: 1200, accent: '#F97316', coinsPerMin: 0, levelUpCoins: 0 },
  { level: 2, name: '高能大气', subtitle: '前方高能气晕与第一缕弹幕云', minExp: 3000, accent: '#00AEEC', coinsPerMin: 0, levelUpCoins: 0 },
  { level: 3, name: '芝士海洋', subtitle: '浓醇芝士海漫过陨坑 · 雪豹凝望', minExp: 6000, accent: '#2563EB', coinsPerMin: 30, levelUpCoins: 300 },
  { level: 4, name: '野生生草洲', subtitle: '满山遍野生草大陆 · 鬼畜伴月入轨', minExp: 10000, accent: '#10B981', coinsPerMin: 60, levelUpCoins: 450 },
  { level: 5, name: '赛博功德城', subtitle: '晨昏线敲响电子木鱼 · 功德灯火通明', minExp: 16000, accent: '#F59E0B', coinsPerMin: 100, levelUpCoins: 600 },
  { level: 6, name: '回旋镖星环', subtitle: '多层璀璨回旋镖冰晶环绕行星飞旋', minExp: 24000, accent: '#8B5CF6', coinsPerMin: 160, levelUpCoins: 800 },
  { level: 7, name: '双厨狂喜星', subtitle: '鬼畜金伴星与二次元蔚蓝环星共舞', minExp: 35000, accent: '#EC4899', coinsPerMin: 240, levelUpCoins: 1000 },
  { level: 8, name: '全明星恒星系', subtitle: '高能恒星点燃 · 三大名场面行星环轨', minExp: 50000, accent: '#FBBF24', coinsPerMin: 340, levelUpCoins: 1200 },
  { level: 9, name: '万梗蹦迪星系', subtitle: '五行星齐跳新宝岛 · 弹幕彗星划破夜空', minExp: 68000, accent: '#38BDF8', coinsPerMin: 460, levelUpCoins: 1600 },
  { level: 10, name: '破壁次元星云', subtitle: '七彩抽象创生星云 · 跨次元神梗共鸣', minExp: 90000, accent: '#A855F7', coinsPerMin: 600, levelUpCoins: 2000 },
  { level: 11, name: '终极抽象宇宙', subtitle: '终极演化 · 十万热梗旋转的快乐星系', minExp: 120000, accent: '#FB7299', coinsPerMin: 800, levelUpCoins: 3000 },
];

export function getWorldProgress(totalExp) {
  let stage = WORLD_STAGES[0];
  for (let i = WORLD_STAGES.length - 1; i >= 0; i--) {
    if (totalExp >= WORLD_STAGES[i].minExp) {
      stage = WORLD_STAGES[i];
      break;
    }
  }
  const next = WORLD_STAGES[stage.level + 1] || null;
  if (!next) {
    return {
      stage,
      next: null,
      level: stage.level,
      currentInLevel: totalExp - stage.minExp,
      neededInLevel: 0,
      progress: 1,
      isMax: true,
    };
  }
  const currentInLevel = totalExp - stage.minExp;
  const neededInLevel = next.minExp - stage.minExp;
  return {
    stage,
    next,
    level: stage.level,
    currentInLevel,
    neededInLevel,
    progress: Math.min(1, currentInLevel / Math.max(1, neededInLevel)),
    isMax: false,
  };
}
