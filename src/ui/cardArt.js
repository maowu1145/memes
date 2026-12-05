/**
 * Rich Pastel Pixel-Art Card Banner & Sprite Generator (Minecraft + Pokémon + Bilibili Palette)
 * Renders lush 96x72 category-themed pixel-art scenes + bespoke 100%-clean pixel category icons
 * and crisp 16-bit pixelated card sprites!
 */

function seededRandom(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bayer2(x, y) {
  const m = [
    [0.0, 0.5],
    [0.75, 0.25],
  ];
  return m[y & 1][x & 1];
}

const CATEGORY_PIXEL_THEMES = {
  bili: { sky: ['#C9E6FB', '#B5D6F8', '#E2D4F8'], hill1: '#4BA8F5', hill2: '#A9B5F8', accent: '#00AEEC', sparkle: '#FB7299' },
  abstract: { sky: ['#DBD2FA', '#CEDDF9', '#EAD5F7'], hill1: '#8D72F3', hill2: '#BFAEF8', accent: '#7C3AED', sparkle: '#EC4899' },
  film: { sky: ['#F6E7B8', '#F7DEC2', '#F8EFE0'], hill1: '#EAB308', hill2: '#F5DC7A', accent: '#B45309', sparkle: '#FB7299' },
  game: { sky: ['#CEE7F8', '#CEDBF6', '#DFE5FA'], hill1: '#589BF2', hill2: '#9BA9F6', accent: '#2563EB', sparkle: '#9333EA' },
  acgn: { sky: ['#F6D4E8', '#F7D8DF', '#E9D8F7'], hill1: '#EC68AC', hill2: '#F4BEDB', accent: '#DB2777', sparkle: '#9333EA' },
  daily: { sky: ['#CBEEDB', '#B2DDF5', '#DDF3E8'], hill1: '#45C978', hill2: '#7DDF9E', accent: '#059669', sparkle: '#0284C7' },
  cosmos: { sky: ['#CEDDF6', '#B3D4F5', '#DDD0F5'], hill1: '#86B8F4', hill2: '#B8AAF5', accent: '#0284C7', sparkle: '#FB7299' },
  nature: { sky: ['#CBEEDB', '#B2DDF5', '#DDF3E8'], hill1: '#45C978', hill2: '#7DDF9E', accent: '#15803D', sparkle: '#0284C7' },
  history: { sky: ['#F6E7B8', '#F7DEC2', '#F8EFE0'], hill1: '#EAB308', hill2: '#F5DC7A', accent: '#B45309', sparkle: '#FB7299' },
  science: { sky: ['#CEE7F8', '#CEDBF6', '#DFE5FA'], hill1: '#589BF2', hill2: '#9BA9F6', accent: '#0284C7', sparkle: '#9333EA' },
  human: { sky: ['#F4D5E8', '#F6D5DA', '#E8D9F6'], hill1: '#EC68AC', hill2: '#F4BEDB', accent: '#E11D48', sparkle: '#9333EA' },
  culture: { sky: ['#DFD8F7', '#F3D6E8', '#F5E7BE'], hill1: '#9D7FF2', hill2: '#CFC6F7', accent: '#6D28D9', sparkle: '#FB7299' },
};

const RARITY_SKY_OVERRIDES = {
  SSR: ['#F6EBB4', '#F5DC7E', '#F7E0C4'],
  UR: ['#F3D5E7', '#CEE6F8', '#DFD7F7'],
};

const skyCanvasCache = new Map();
function getDitheredSkyCanvas(gw, gh, skyCols) {
  const key = skyCols.join('|');
  if (skyCanvasCache.has(key)) return skyCanvasCache.get(key);
  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const ctx = c.getContext('2d');
  for (let y = 0; y < gh; y++) {
    const t = y / gh;
    for (let x = 0; x < gw; x++) {
      const d = (bayer2(x, y) - 0.35) * 0.18;
      const v = t + d;
      if (v > 0.86) ctx.fillStyle = '#F6F8FC';
      else if (v > 0.56) ctx.fillStyle = skyCols[2];
      else if (v > 0.28) ctx.fillStyle = skyCols[1];
      else ctx.fillStyle = skyCols[0];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  skyCanvasCache.set(key, c);
  return c;
}

/**
 * Renders one crisp 96x72 pixel-art frame of a card's scenic background.
 * Pass `frame` (0, 1, 2, ...) to animate clouds, shooting stars, sakura petals,
 * bobbing crystals, swaying lanterns, and twinkling sparkles!
 */
export function renderCardSceneFrame(octx, card, frame = 0) {
  const gw = 96;
  const gh = 72;
  octx.imageSmoothingEnabled = false;
  octx.clearRect(0, 0, gw, gh);

  const rand = seededRandom(card.id + card.rarity);
  const theme = CATEGORY_PIXEL_THEMES[card.category] || CATEGORY_PIXEL_THEMES.cosmos;
  const skyCols = RARITY_SKY_OVERRIDES[card.rarity] || theme.sky;

  const px = (x, y, col) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= gw || iy < 0 || iy >= gh) return;
    octx.fillStyle = col;
    octx.fillRect(ix, iy, 1, 1);
  };

  const star = (x, y, col, big = false) => {
    px(x, y, '#FFFFFF');
    px(x - 1, y, col);
    px(x + 1, y, col);
    px(x, y - 1, col);
    px(x, y + 1, col);
    if (big) {
      px(x - 2, y, col);
      px(x + 2, y, col);
      px(x, y - 2, col);
      px(x, y + 2, col);
    }
  };

  // 1. Dithered Bright Pastel Pixel Sky (blitted from cached offscreen sky in 1 drawImage call!)
  octx.drawImage(getDitheredSkyCanvas(gw, gh, skyCols), 0, 0);

  // 2. Soft Pixel Sun / Moon Disk in upper corner (gentle breathing shimmer)
  const sunX = rand() > 0.5 ? 74 : 20;
  const sunY = 16;
  const sunCol = card.category === 'cosmos' ? '#FEF08A' : card.category === 'human' ? '#FBCFE8' : '#FEF9C3';
  const sunPulse = frame % 4 === 0 ? 5.9 : 5.4;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const dd = Math.hypot(dx, dy);
      if (dd <= sunPulse) px(sunX + dx, sunY + dy, dd < 3.5 ? '#FFFFFF' : sunCol);
    }
  }

  // 3. Drifting Blocky Minecraft Pixel Clouds (3 animated parallax layers!)
  const drawPixelCloud = (cx, cy, w) => {
    const wrapX = ((Math.round(cx) % (gw + w * 2)) + (gw + w * 2)) % (gw + w * 2) - w;
    for (let dx = -w; dx <= w; dx++) {
      px(wrapX + dx, cy, '#FFFFFF');
      px(wrapX + dx, cy + 1, '#FFFFFF');
      if (Math.abs(dx) < w - 1) px(wrapX + dx, cy - 1, '#FFFFFF');
      if (Math.abs(dx) < w - 3) px(wrapX + dx, cy - 2, '#FFFFFF');
    }
  };
  const c1x = 14 + Math.floor(rand() * 14) + frame * 0.65;
  const c1y = 17 + Math.floor(rand() * 6);
  const c2x = 70 + Math.floor(rand() * 12) + frame * 0.45;
  const c2y = 20 + Math.floor(rand() * 8);
  const c3x = 44 + Math.floor(rand() * 10) + frame * 0.3;
  const c3y = 11 + Math.floor(rand() * 5);
  drawPixelCloud(c1x, c1y, 8);
  drawPixelCloud(c2x, c2y, 7);
  drawPixelCloud(c3x, c3y, 5);

  // 4. Back Distant Pixel Mountain Ridge
  const phaseBack = rand() * Math.PI * 2;
  for (let x = 0; x < gw; x++) {
    const hY = Math.round(42 + Math.sin(x * 0.065 + phaseBack) * 6 + Math.cos(x * 0.14) * 3);
    for (let y = hY; y < gh - 10; y++) {
      px(x, y, y === hY ? '#FFFFFF' : theme.hill2);
    }
  }

  // 5. Category-Rich Animated Pixel Scenery Props
  if (card.category === 'nature' || card.category === 'daily') {
    const treeXs = [12, 24, 74, 85];
    treeXs.forEach((tx, idx) => {
      const ty = 46 + (idx % 2) * 3;
      const sway = (frame + idx) % 6 === 0 ? 1 : 0;
      px(tx, ty, '#92400E');
      px(tx, ty + 1, '#92400E');
      px(tx, ty + 2, '#78350F');
      for (let ly = -4; ly <= -1; ly++) {
        for (let lx = -2; lx <= 2; lx++) {
          if (Math.abs(lx) === 2 && ly === -4) continue;
          px(tx + lx + (ly < -2 ? sway : 0), ty + ly, ly < -2 ? '#4ADE80' : '#16A34A');
        }
      }
    });
    // Rising glowing pixel fireflies
    for (let f = 0; f < 4; f++) {
      const fx = 16 + f * 21 + Math.round(Math.sin(frame * 0.6 + f) * 2);
      const fy = 48 - ((frame * 2 + f * 9) % 24);
      px(fx, fy, f % 2 === 0 ? '#FEF08A' : '#FFFFFF');
    }
  } else if (card.category === 'cosmos' || card.category === 'bili') {
    // Bobbing ringed pixel planet + flying danmaku streaks!
    const pyOff = Math.round(Math.sin(frame * 0.5) * 1.2);
    for (let rx = -7; rx <= 7; rx++) px(22 + rx, 26 + pyOff + Math.round(rx * 0.25), '#F9A8D4');
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (Math.hypot(dx, dy) <= 3.1) px(22 + dx, 26 + pyOff + dy, dx < 0 ? '#7DD3FC' : '#00AEEC');
      }
    }
    const stPhase = frame % 14;
    if (stPhase < 9) {
      const sx0 = 86 - stPhase * 4;
      const sy0 = 8 + stPhase * 2;
      for (let s = 0; s < 6; s++) px(sx0 + s, sy0 - Math.floor(s * 0.5), s < 2 ? '#FFFFFF' : '#FB7299');
    }
  } else if (card.category === 'history' || card.category === 'film') {
    const px0 = 18;
    for (let row = 0; row < 12; row++) {
      for (let dx = -row; dx <= row; dx++) {
        px(px0 + dx, 36 + row, dx < 0 ? '#FDE68A' : '#F59E0B');
      }
    }
    for (let y = 39; y < 50; y++) {
      for (let x = 76; x <= 82; x++) px(x, y, x === 79 && (y + frame) % 3 === 0 ? '#FEF08A' : '#D97706');
    }
    for (let m = 0; m < 4; m++) {
      const mx = (10 + m * 24 + frame * 2) % gw;
      const my = 32 + Math.round(Math.sin(frame * 0.5 + m) * 4);
      px(mx, my, '#FEF08A');
    }
  } else if (card.category === 'science' || card.category === 'game') {
    const crystals = [
      [16, 36, '#38BDF8', 0],
      [80, 34, '#A855F7', 2],
      [25, 42, '#00AEEC', 4],
    ];
    crystals.forEach(([cx, cy, col, ph]) => {
      const bob = Math.round(Math.sin(frame * 0.65 + ph) * 1.6);
      const y0 = cy + bob;
      px(cx, y0 - 3, '#FFFFFF');
      for (let dx = -1; dx <= 1; dx++) px(cx + dx, y0 - 2, col);
      for (let dx = -2; dx <= 2; dx++) px(cx + dx, y0 - 1, dx < 0 ? '#E0F2FE' : col);
      for (let dx = -1; dx <= 1; dx++) px(cx + dx, y0, col);
      px(cx, y0 + 1, '#0284C7');
    });
  } else if (card.category === 'human' || card.category === 'acgn') {
    for (let p = 0; p < 7; p++) {
      const px0 = (12 + p * 13 + frame * 1.4) % gw;
      const py0 = (8 + p * 7 + frame * 1.8) % 46;
      px(px0, py0, '#FB7299');
      px(px0 + 1, py0, '#FBCFE8');
      px(px0, py0 + 1, '#F9A8D4');
    }
  } else if (card.category === 'culture' || card.category === 'abstract') {
    // Gently swaying festival lanterns + rising golden sparks
    [14, 82].forEach((lx, idx) => {
      const sway = Math.round(Math.sin(frame * 0.55 + idx * 2) * 1);
      for (let y = 10; y < 22; y++) px(lx + (y > 16 ? sway : 0), y, '#A78BFA');
      for (let dy = 0; dy < 6; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) === 2 && (dy === 0 || dy === 5)) continue;
          px(lx + sway + dx, 22 + dy, dx === 0 ? '#FEF08A' : '#FB7299');
        }
      }
      px(lx + sway, 28, '#F59E0B');
    });
    for (let sp = 0; sp < 3; sp++) {
      const sy = 44 - ((frame * 2 + sp * 11) % 30);
      px(26 + sp * 22, sy, '#FEF08A');
    }
  }

  // 6. Foreground Stepped Pixel Horizon Hills
  const hillPhase = rand() * Math.PI * 2;
  for (let x = 0; x < gw; x++) {
    const hY = Math.round(52 + Math.sin(x * 0.08 + hillPhase) * 3.5 + Math.cos(x * 0.16) * 1.8);
    for (let y = hY; y < gh - 6; y++) {
      const fade = (y - hY) / Math.max(1, gh - 6 - hY);
      if (fade + bayer2(x, y) * 0.55 < 0.9) {
        px(x, y, y === hY ? theme.accent : theme.hill1);
      }
    }
  }

  // 7. Twinkling 4-Point Pixel Sparkles & Rarity Flairs
  const starCount = card.rarity === 'UR' ? 16 : card.rarity === 'SSR' ? 12 : 8;
  for (let i = 0; i < starCount; i++) {
    const sx = 7 + Math.floor(rand() * (gw - 14));
    const sy = 6 + Math.floor(rand() * 40);
    const scol = card.rarity === 'UR' && i % 2 === 0 ? '#FB7299' : i % 2 === 0 ? theme.accent : theme.sparkle;
    const blinkPhase = (frame + i) % 4;
    if (blinkPhase === 0) {
      star(sx, sy, scol, card.rarity === 'UR' && i < 4);
    } else if (blinkPhase !== 3) {
      px(sx, sy, scol);
    }
  }

  // Seamless fade to transparent at the bottom so card body stays pure #FFFFFF
  octx.save();
  octx.globalCompositeOperation = 'destination-out';
  const fade = octx.createLinearGradient(0, gh * 0.74, 0, gh);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  octx.fillStyle = fade;
  octx.fillRect(0, gh * 0.74, gw, gh * 0.26);
  octx.restore();
}

export function createCardArtworkDataUrl(card) {
  const gw = 96;
  const gh = 72;
  const off = document.createElement('canvas');
  off.width = gw;
  off.height = gh;
  const octx = off.getContext('2d');
  renderCardSceneFrame(octx, card, 0);

  const outW = 384;
  const outH = 288;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, outW, outH);
  return canvas.toDataURL('image/png');
}

// Bespoke 100%-clean 9x9 Pixel-Art Category Icons (zero square emoji backgrounds!)
const CATEGORY_PIXEL_GRIDS = {
  bili: {
    colors: { '#': '#262B44', B: '#00AEEC', L: '#BAE6FD', P: '#FB7299' },
    rows: [
      '.#.....#.',
      '..#...#..',
      '.#######.',
      '#LBBBBBL#',
      '#B#BBB#B#',
      '#BBBBBBB#',
      '#BBPPPBB#',
      '.#######.',
      '..#...#..',
    ],
  },
  abstract: {
    colors: { '#': '#262B44', V: '#8B5CF6', P: '#FB7299', Y: '#FDE047', W: '#FFFFFF' },
    rows: [
      '.##...##.',
      '#VV###PP#',
      '.#YYYYY#.',
      '#WWWWWWW#',
      '#W#WWW#W#',
      '#WWWPWWW#',
      '.#WPPP##.',
      '..#####..',
      '.........',
    ],
  },
  film: {
    colors: { '#': '#262B44', Y: '#F59E0B', W: '#FFFFFF', D: '#334155' },
    rows: [
      '.#######.',
      '#Y#W#Y#W#',
      '.#######.',
      '#DDDDDDD#',
      '#DYYYYYD#',
      '#DDDDDDD#',
      '#DWWWWWD#',
      '.#######.',
      '.........',
    ],
  },
  game: {
    colors: { '#': '#262B44', B: '#3B82F6', L: '#93C5FD', P: '#FB7299', Y: '#FDE047' },
    rows: [
      '.........',
      '.#######.',
      '#LLBBBLL#',
      '#B#BBBP#B',
      '###BBBYB#',
      '#B#BBBBB#',
      '#BB###BB#',
      '.##...##.',
      '.........',
    ],
  },
  acgn: {
    colors: { '#': '#262B44', P: '#FB7299', L: '#FBCFE8', Y: '#FDE047' },
    rows: [
      '...###...',
      '..#LPL#..',
      '.###P###.',
      '#LPPYPPL#',
      '.#PPYPP#.',
      '..#P#P#..',
      '.#LP.PL#.',
      '..##.##..',
      '.........',
    ],
  },
  daily: {
    colors: { '#': '#262B44', G: '#22C55E', L: '#86EFAC', D: '#15803D' },
    rows: [
      '.##...##.',
      '#LG#.#GL#',
      '#LGG#GGL#',
      '.##GGG##.',
      '...#D#...',
      '..#####..',
      '...#D#...',
      '..#####..',
      '.........',
    ],
  },
  cosmos: {
    colors: { '#': '#262B44', B: '#00AEEC', L: '#7DD3FC', P: '#FB7299' },
    rows: [
      '....##...',
      '..##LB#P.',
      '.#LLB#P..',
      '#LLBBP##.',
      '#LBBPBB#.',
      '.#PBB#...',
      '.P#B#....',
      '..##.....',
      '.........',
    ],
  },
  nature: {
    colors: { '#': '#262B44', G: '#22C55E', L: '#86EFAC', D: '#15803D' },
    rows: [
      '....####.',
      '..##LLG#.',
      '.#LLGGG#.',
      '.#LGGDD#.',
      '..#GGD#..',
      '..##D#...',
      '.#D##....',
      '.#.......',
      '.........',
    ],
  },
  history: {
    colors: { '#': '#262B44', Y: '#F59E0B', L: '#FDE047', D: '#B45309' },
    rows: [
      '...###...',
      '..#LYY#..',
      '.#######.',
      '..#Y#Y#..',
      '..#L#Y#..',
      '..#L#Y#..',
      '.#######.',
      '#DDDDDDD#',
      '.........',
    ],
  },
  science: {
    colors: { '#': '#262B44', C: '#00AEEC', L: '#BAE6FD', W: '#FFFFFF' },
    rows: [
      '..#####..',
      '...#W#...',
      '...#W#...',
      '..#WWW#..',
      '.#LLCCC#.',
      '#LLCCCC#.',
      '#CCCCCC#.',
      '.######..',
      '.........',
    ],
  },
  human: {
    colors: { '#': '#262B44', P: '#FB7299', L: '#FBCFE8' },
    rows: [
      '.##...##.',
      '#LP#.#PP#',
      '#LPP#PPP#',
      '#PPPPPPP#',
      '.#PPPPP#.',
      '..#PPP#..',
      '...#P#...',
      '....#....',
      '.........',
    ],
  },
  culture: {
    colors: { '#': '#262B44', V: '#A855F7', L: '#E9D5FF', Y: '#FDE047' },
    rows: [
      '....#....',
      '...#Y#...',
      '..#LVV#..',
      '#LLVVVVL#',
      '.#VVVVV#.',
      '..#VYV#..',
      '.#V#.#V#.',
      '.##...##.',
      '.........',
    ],
  },
};

const catIconCache = new Map();

export function createCategoryPixelIconUrl(categoryKey) {
  if (catIconCache.has(categoryKey)) return catIconCache.get(categoryKey);
  const spec = CATEGORY_PIXEL_GRIDS[categoryKey] || CATEGORY_PIXEL_GRIDS.cosmos;
  const g = 9;
  const scale = 4;
  const c = document.createElement('canvas');
  c.width = g * scale;
  c.height = g * scale;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  spec.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const col = spec.colors[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  });
  const url = c.toDataURL('image/png');
  catIconCache.set(categoryKey, url);
  return url;
}

const pixelIconCache = new Map();

/**
 * Converts any emoji into an authentic crisp 20x20 Pokémon/Minecraft pixel-art sprite
 * with hard alpha quantization and a 1px dark charcoal sprite outline!
 */
export function createPixelIconDataUrl(emoji) {
  if (pixelIconCache.has(emoji)) return pixelIconCache.get(emoji);

  const grid = 20;
  const src = document.createElement('canvas');
  src.width = grid;
  src.height = grid;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.clearRect(0, 0, grid, grid);
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.font = '14px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  sctx.fillText(emoji || '✦', grid / 2, grid / 2 + 1);

  const imgData = sctx.getImageData(0, 0, grid, grid);
  const d = imgData.data;

  // Hard alpha threshold + 4-level color quantization for authentic 16-bit pixel feel
  const opaque = new Uint8Array(grid * grid);
  for (let i = 0; i < grid * grid; i++) {
    const a = d[i * 4 + 3];
    if (a > 110) {
      opaque[i] = 1;
      d[i * 4] = Math.min(255, Math.round(d[i * 4] / 36) * 36);
      d[i * 4 + 1] = Math.min(255, Math.round(d[i * 4 + 1] / 36) * 36);
      d[i * 4 + 2] = Math.min(255, Math.round(d[i * 4 + 2] / 36) * 36);
      d[i * 4 + 3] = 255;
    } else {
      d[i * 4 + 3] = 0;
    }
  }

  // Add crisp 1px dark Pokémon-style pixel outline (#262B44) around opaque sprite pixels
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const idx = y * grid + x;
      if (opaque[idx]) continue;
      const hasNeighbor =
        (x > 0 && opaque[idx - 1]) ||
        (x < grid - 1 && opaque[idx + 1]) ||
        (y > 0 && opaque[idx - grid]) ||
        (y < grid - 1 && opaque[idx + grid]);
      if (hasNeighbor) {
        d[idx * 4] = 38;
        d[idx * 4 + 1] = 43;
        d[idx * 4 + 2] = 68;
        d[idx * 4 + 3] = 255;
      }
    }
  }
  sctx.putImageData(imgData, 0, 0);

  // Integer upscale 4x -> 80x80 razor-sharp pixel sprite
  const out = document.createElement('canvas');
  out.width = grid * 4;
  out.height = grid * 4;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(src, 0, 0, out.width, out.height);

  const url = out.toDataURL('image/png');
  pixelIconCache.set(emoji, url);
  return url;
}
