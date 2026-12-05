import { MEMES_BILI } from './memes/bili.js';
import { MEMES_ABSTRACT } from './memes/abstract.js';
import { MEMES_FILM } from './memes/film.js';
import { MEMES_GAME } from './memes/game.js';
import { MEMES_ACGN } from './memes/acgn.js';
import { MEMES_DAILY } from './memes/daily.js';

const VALID_RARITIES = new Set(['N', 'R', 'SR', 'SSR', 'UR']);

function expandMemeDomain(list, category, startIndex) {
  return list.map((row, i) => {
    const [title, rawRarity, rawTier, icon, fact, mindBlown, region] = row;
    const rarity = VALID_RARITIES.has(rawRarity) ? rawRarity : 'N';
    const tier = rawTier === 1 || rawTier === 2 || rawTier === 3 ? rawTier : 2;
    return {
      id: `MM-${String(startIndex + i).padStart(4, '0')}`,
      title: String(title || '').trim(),
      rarity,
      tier,
      category,
      icon: icon || '🤡',
      fact: String(fact || title || '').trim(),
      mindBlown: String(mindBlown || '蚌埠住了！').trim(),
      region: String(region || '冲浪热梗').trim(),
      weirdness: rarity === 'UR' ? 5 : rarity === 'SSR' ? 5 : rarity === 'SR' ? 4 : rarity === 'R' ? 3 : 2,
    };
  });
}

let cursor = 1;
const biliCards = expandMemeDomain(MEMES_BILI, 'bili', cursor);
cursor += biliCards.length;
const abstractCards = expandMemeDomain(MEMES_ABSTRACT, 'abstract', cursor);
cursor += abstractCards.length;
const filmCards = expandMemeDomain(MEMES_FILM, 'film', cursor);
cursor += filmCards.length;
const gameCards = expandMemeDomain(MEMES_GAME, 'game', cursor);
cursor += gameCards.length;
const acgnCards = expandMemeDomain(MEMES_ACGN, 'acgn', cursor);
cursor += acgnCards.length;
const dailyCards = expandMemeDomain(MEMES_DAILY, 'daily', cursor);

const RAW_ALL = [
  ...biliCards,
  ...abstractCards,
  ...filmCards,
  ...gameCards,
  ...acgnCards,
  ...dailyCards,
];

// Deduplicate by normalized title while re-indexing sequential MM-0001..MM-XXXX IDs cleanly!
const seenNormTitles = new Set();
export const ALL_TRIVIA_CARDS = [];

for (const item of RAW_ALL) {
  if (!item.title) continue;
  const norm = item.title.replace(/[\s，。！？：；、“”‘’（）()【】·—\-]/g, '').toLowerCase();
  if (!norm || seenNormTitles.has(norm)) continue;
  seenNormTitles.add(norm);
  const seqIdx = ALL_TRIVIA_CARDS.length + 1;
  ALL_TRIVIA_CARDS.push({
    ...item,
    id: `MM-${String(seqIdx).padStart(4, '0')}`,
  });
}

// Strict 3-tier familiarity buckets so players ALWAYS meet household-famous & funniest memes first!
export const TIER1_MEME_CARDS = ALL_TRIVIA_CARDS.filter((c) => c.tier === 1);
export const TIER2_MEME_CARDS = ALL_TRIVIA_CARDS.filter((c) => c.tier === 2);
export const TIER3_MEME_CARDS = ALL_TRIVIA_CARDS.filter((c) => c.tier === 3);
export const CORE_TRIVIA_CARDS = [...ALL_TRIVIA_CARDS];

export const CARD_BY_ID = new Map(ALL_TRIVIA_CARDS.map((c) => [c.id, c]));

export function getTotalCatalogSize() {
  return ALL_TRIVIA_CARDS.length;
}

/**
 * Deterministic exclusive meme search code:
 * MM-0001..MM-9999 -> MG00001..MG09999
 */
export function getCardShareCode(cardOrId) {
  const id = typeof cardOrId === 'string' ? cardOrId : cardOrId?.id || '';
  const mm = /^MM-(\d+)$/.exec(id);
  if (mm) {
    return `MG${String(Number(mm[1])).padStart(5, '0')}`;
  }
  return id || 'MG00001';
}

/**
 * Resolves any user-pasted meme code (e.g. "MG00061", "#MG-61", "LZ00061", or "61")
 */
export async function resolveCardByShareCode(rawInput) {
  const txt = String(rawInput || '').trim().toUpperCase();
  if (!txt) return null;

  if (CARD_BY_ID.has(txt)) return CARD_BY_ID.get(txt);

  const codeMatch =
    /(?:MG|LZ)[-\s]*(\d{1,5})/.exec(txt) ||
    /(?:^|\D)(\d{1,5})(?:\D|$)/.exec(txt);
  if (!codeMatch) return null;

  const num = Number(codeMatch[1]);
  if (!Number.isFinite(num) || num <= 0) return null;

  const mmId = `MM-${String(num).padStart(4, '0')}`;
  return CARD_BY_ID.get(mmId) || null;
}

export async function initChunkedCatalog() {
  return 0;
}

export async function ensureRandomChunkLoaded() {
  return 0;
}
