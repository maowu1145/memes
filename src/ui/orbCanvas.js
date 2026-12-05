import { WORLD_STAGES } from '../data/worldLevels.js';
import { PixelWorldRenderer } from './pixelWorld.js';

const RARITY_PALETTES = {
  N: { core: '#94A3B8', primary: '#64748B', secondary: '#00AEEC', colors: ['#94A3B8', '#CBD5E1', '#38BDF8', '#64748B'] },
  R: { core: '#00AEEC', primary: '#00AEEC', secondary: '#3B82F6', colors: ['#00AEEC', '#60A5FA', '#38BDF8', '#818CF8'] },
  SR: { core: '#A855F7', primary: '#A855F7', secondary: '#FB7299', colors: ['#A855F7', '#E879F9', '#FB7299', '#818CF8'] },
  SSR: { core: '#F59E0B', primary: '#F59E0B', secondary: '#FB7299', colors: ['#F59E0B', '#FBBF24', '#FB923C', '#FB7299'] },
  UR: { core: '#FB7299', primary: '#FB7299', secondary: '#00AEEC', colors: ['#FB7299', '#A855F7', '#00AEEC', '#F59E0B', '#10B981'] },
};

const CHARGE_TIER_COLORS = ['#94A3B8', '#00AEEC', '#A855F7', '#F59E0B', '#FB7299'];

export class LuminousOrbCanvas {
  constructor(canvas, { onTapDraw, onDoubleTapDraw, onHoldDrawTick, onHoldDrawEnd, onOutOfCoins, onSwipeWorld }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTapDraw = onTapDraw;
    this.onDoubleTapDraw = onDoubleTapDraw;
    this.onHoldDrawTick = onHoldDrawTick;
    this.onHoldDrawEnd = onHoldDrawEnd;
    this.onOutOfCoins = onOutOfCoins;
    this.onSwipeWorld = onSwipeWorld;

    this.swipeActive = false;
    this.swipeStart = { x: 0, y: 0 };
    this.swipeDraggingWorld = false;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.safeTop = 0;
    this.safeBottom = 0;
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    this.orbRadius = 86;

    // World evolution level (0..11: Desiccated Planet -> Grand Spiral Galaxy)
    this.worldLevel = 0;
    this.layoutMode = 'home'; // 'home' | 'planet' | 'tf'

    this.time = 0;
    this.lastTime = performance.now();
    this.lastRenderAt = 0;
    this.canvasRect = null;
    this._lastCursor = 'default';
    this.staticSkyCanvas = document.createElement('canvas');
    this.pointer = { x: this.cx, y: this.cy, hovered: false };
    this.orbOffset = { x: 0, y: 0 };
    this.orbScale = 1;
    this.orbOpacity = 0;
    this.targetOrbOpacity = 0;
    this.hoverEnergy = 0;

    // Gesture state: Single Click (1x), Double Click (10x), Press-and-Hold (100 coins/draw)
    this.isCharging = false;
    this.chargeTime = 0;
    this.holdNextTickAt = 0.23;
    this.holdDrawCount = 0;
    this.pendingTapTimer = null;
    this.chargeTier = 1;
    this.canHoldDraw = true;
    this.maxChargeTier = 5;

    // Multi-layer burst effects & flying luminous cards during continuous hold-draw
    this.shockwaves = [];
    this.rays = [];
    this.particles = [];
    this.flyingCards = [];
    this.flashAlpha = 0;
    this.flashColor = '#FFFFFF';
    this.shakeTime = 0;

    // 64x64 Animated Minecraft + Pokémon Pixel Art World Renderer
    this.pixelWorld = new PixelWorldRenderer();

    // Light-mode Bilibili pastel pixel sparkles (pink, sky-blue, soft gold, lavender)
    const starPalette = ['#FB7299', '#00AEEC', '#A855F7', '#F59E0B', '#38BDF8', '#F472B6'];
    this.bgStars = Array.from({ length: 58 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: i % 5 === 0 ? 2.6 + Math.random() * 1.8 : 1.0 + Math.random() * 1.5,
      a: 0.16 + Math.random() * 0.34,
      depth: 0.25 + Math.random() * 0.75,
      color: starPalette[i % starPalette.length],
      phase: Math.random() * Math.PI * 2,
      isFlare: i % 4 === 0,
    }));

    // Soft airy pastel watercolor clouds on pure white background
    this.nebulaClouds = [
      { x: 0.16, y: 0.18, rx: 0.62, color: 'rgba(251, 114, 153, 0.10)', speed: 0.08, phase: 0.4 },
      { x: 0.86, y: 0.22, rx: 0.66, color: 'rgba(0, 174, 236, 0.10)', speed: -0.07, phase: 1.9 },
      { x: 0.8, y: 0.78, rx: 0.6, color: 'rgba(168, 85, 247, 0.07)', speed: 0.06, phase: 3.1 },
      { x: 0.18, y: 0.74, rx: 0.58, color: 'rgba(0, 174, 236, 0.08)', speed: -0.09, phase: 4.7 },
    ];

    // Live shooting stars / meteors
    this.meteors = [];
    this.nextMeteorIn = 1.6;

    // Pre-seeded galaxy spiral stars for Lv.11 (4 sweeping arms)
    this.galaxyStars = Array.from({ length: 320 }, (_, i) => {
      const arm = i % 4;
      const dist = Math.pow(Math.random(), 0.72);
      const baseAngle = (arm * Math.PI) / 2 + dist * 4.1 + (Math.random() - 0.5) * (0.4 + dist * 0.55);
      const colors = ['#FEF08A', '#F9A8D4', '#7DD3FC', '#C084FC', '#FFFFFF', '#6EE7B7'];
      return {
        dist,
        angle: baseAngle,
        size: 0.8 + Math.random() * 2.1,
        color: colors[i % colors.length],
        alpha: 0.35 + Math.random() * 0.65,
        isKnot: i % 29 === 0,
      };
    });

    // Pre-seeded asteroid belt rocks for Lv.9
    this.asteroids = Array.from({ length: 56 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 56 + (Math.random() - 0.5) * 0.15,
      distOffset: (Math.random() - 0.5) * 0.14,
      size: 1.0 + Math.random() * 1.8,
      alpha: 0.35 + Math.random() * 0.45,
    }));

    // Energy wisps flying UP from bottom dock into the World when feeding EXP cards
    this.feedWisps = [];
    this.pendingImpacts = [];
    this.floatingTexts = [];
    this.vitalityTimer = 0;
    this.vitalityRarity = 'N';

    // Orbiting stardust motes
    this.motes = Array.from({ length: 44 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 44 + Math.random() * 0.4,
      dist: 118 + Math.random() * 145,
      speed: (0.14 + Math.random() * 0.25) * (i % 2 === 0 ? 1 : -1),
      size: 1.1 + Math.random() * 2.1,
      alpha: 0.25 + Math.random() * 0.6,
      tilt: 0.36 + Math.random() * 0.45,
      rot: Math.random() * Math.PI,
    }));

    this.resize();
    this._bindEvents();
    this._loop(performance.now());
  }

  setWorldLevel(level) {
    this.worldLevel = Math.max(0, Math.min(11, level));
  }

  setMaxChargeTier(maxTier) {
    this.maxChargeTier = Math.max(0, Math.min(10, Math.floor(maxTier)));
  }

  setCanHoldDraw(canHold) {
    this.canHoldDraw = Boolean(canHold);
  }

  /**
   * 5-Tier Escalating Planet Vitality Infusion Spectacle (N -> R -> SR -> SSR -> UR)!
   * Launches rarity-themed energy streams & glowing tarot cards from the tapped bottom slot
   * and triggers a delayed tier-scaled planet awakening impact!
   */
  triggerFeedRarity(rarity = 'N', slotIndex = 0, expGained = 20) {
    const pal = RARITY_PALETTES[rarity] || RARITY_PALETTES.N;
    const slotSpacing = Math.min(74, (this.width - 40) / 5);
    const startX = this.cx + (slotIndex - 2) * slotSpacing;
    const startY = this.height - this.safeBottom - 62;
    const ox = this.cx + this.orbOffset.x;
    const oy = this.cy + this.orbOffset.y;

    const wispCountMap = { N: 6, R: 15, SR: 28, SSR: 52, UR: 84 };
    const cardCountMap = { N: 0, R: 1, SR: 2, SSR: 3, UR: 5 };
    const wispCount = wispCountMap[rarity] || 8;
    const cardCount = cardCountMap[rarity] || 0;

    // 1. Ascending glowing comet wisps from slot (UR also converges from across the cosmos!)
    for (let i = 0; i < wispCount; i++) {
      const fromSky = rarity === 'UR' && i % 3 === 0;
      const sx = fromSky
        ? Math.random() * this.width
        : startX + (Math.random() - 0.5) * (rarity === 'N' ? 28 : 54);
      const sy = fromSky
        ? Math.random() * this.height * 0.85
        : startY + (Math.random() - 0.5) * 18;
      const spread = rarity === 'UR' ? 320 : rarity === 'SSR' ? 250 : rarity === 'SR' ? 190 : 110;
      const sideSign = i % 2 === 0 ? 1 : -1;
      this.feedWisps.push({
        sx,
        sy,
        cpx: (sx + ox) * 0.5 + sideSign * (35 + Math.random() * spread * 0.55),
        cpy: (sy + oy) * 0.5 + (Math.random() - 0.5) * 80,
        t: -i * (rarity === 'UR' ? 0.008 : 0.014),
        speed: rarity === 'N' ? 2.2 : 2.5 + Math.random() * 0.7,
        size: rarity === 'UR' ? 4.2 + Math.random() * 4 : rarity === 'SSR' ? 3.5 + Math.random() * 3.5 : 2.4 + Math.random() * 2.4,
        color: pal.colors[i % pal.colors.length],
        hasTail: rarity !== 'N',
      });
    }

    // 2. Ascending luminous tarot cards soaring UP from the slot into the Planet!
    for (let c = 0; c < cardCount; c++) {
      const side = (c % 2 === 0 ? 1 : -1) * (40 + c * 32);
      this.flyingCards.push({
        sx: startX,
        sy: startY,
        cpx: startX + side,
        cpy: (startY + oy) * 0.5,
        tx: ox,
        ty: oy,
        t: -c * 0.06,
        speed: 2.7,
        spin: (c % 2 === 0 ? 1 : -1) * (1.2 + c * 0.4),
        color: pal.primary,
        secondary: pal.secondary,
        isRainbow: rarity === 'UR',
      });
    }

    // 3. Schedule Planet Awakening Impact right as the stream slams into the core (~0.26s)
    this.pendingImpacts.push({
      delay: 0.24,
      rarity,
      expGained,
    });
  }

  _detonateFeedImpact(rarity, expGained) {
    const pal = RARITY_PALETTES[rarity] || RARITY_PALETTES.N;
    const ox = this.cx + this.orbOffset.x;
    const oy = this.cy + this.orbOffset.y;

    if (rarity === 'N') {
      this.orbScale = Math.max(this.orbScale, 1.07);
      this.shockwaves.push({
        x: ox, y: oy, r: this.orbRadius * 0.7, maxR: this.orbRadius * 1.45,
        delay: 0, age: 0, duration: 0.34, color: pal.primary, lineWidth: 2,
      });
      this.floatingTexts.push({
        x: ox + (Math.random() - 0.5) * 24, y: oy - this.orbRadius * 0.85,
        vy: -52, text: `+${expGained}`, color: '#64748B', size: 15, life: 1, decay: 1.35,
      });
      return;
    }

    if (rarity === 'R') {
      this.orbScale = Math.max(this.orbScale, 1.14);
      this.flashAlpha = Math.max(this.flashAlpha, 0.14);
      this.flashColor = pal.core;
      for (let w = 0; w < 2; w++) {
        this.shockwaves.push({
          x: ox, y: oy, r: this.orbRadius * 0.65, maxR: this.orbRadius * (1.85 + w * 0.45),
          delay: w * 0.07, age: 0, duration: 0.44, color: pal.colors[w], lineWidth: 2.8,
        });
      }
      for (let i = 0; i < 18; i++) {
        const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
        const sp = 120 + Math.random() * 210;
        this.particles.push({
          x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.92,
          size: i % 3 === 0 ? 4.8 : 3.2, life: 1, decay: 1.25,
          color: pal.colors[i % pal.colors.length], kind: i % 3 === 0 ? 'star' : 'bokeh', twinklePhase: i,
        });
      }
      this.floatingTexts.push({
        x: ox, y: oy - this.orbRadius * 0.95,
        vy: -64, text: `+${expGained} 活力`, color: '#0284C7', size: 18, life: 1, decay: 1.15,
      });
      return;
    }

    if (rarity === 'SR') {
      this.orbScale = Math.max(this.orbScale, 1.23);
      this.flashAlpha = Math.max(this.flashAlpha, 0.25);
      this.flashColor = pal.core;
      this.shakeTime = Math.max(this.shakeTime, 0.09);
      this.vitalityTimer = Math.max(this.vitalityTimer, 1.3);
      this.vitalityRarity = 'SR';

      for (let r = 0; r < 8; r++) {
        this.rays.push({
          x: ox, y: oy, angle: (Math.PI * 2 * r) / 8, spin: 0.28,
          length: 0, maxLength: this.orbRadius * 2.4, width: 12, life: 1, decay: 1.7,
          color: pal.colors[r % pal.colors.length],
        });
      }
      for (let w = 0; w < 2; w++) {
        this.shockwaves.push({
          x: ox, y: oy, r: this.orbRadius * 0.6, maxR: this.orbRadius * (2.3 + w * 0.55),
          delay: w * 0.08, age: 0, duration: 0.52, color: pal.colors[w], lineWidth: 3.5,
        });
      }
      for (let i = 0; i < 42; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 150 + Math.random() * 340;
        this.particles.push({
          x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.92,
          size: i % 2 === 0 ? 5.5 : 3.5, life: 1, decay: 0.95,
          color: pal.colors[i % pal.colors.length], kind: i % 3 === 0 ? 'star' : 'comet', twinklePhase: i,
        });
      }
      this.floatingTexts.push({
        x: ox, y: oy - this.orbRadius * 1.05,
        vy: -74, text: `✦ SR +${expGained} 活力！`, color: '#9333EA', size: 21, life: 1, decay: 0.95,
      });
      return;
    }

    if (rarity === 'SSR') {
      // GOLDEN SOLAR OVERDRIVE!
      this.orbScale = Math.max(this.orbScale, 1.36);
      this.flashAlpha = Math.max(this.flashAlpha, 0.42);
      this.flashColor = '#FDE047';
      this.shakeTime = Math.max(this.shakeTime, 0.22);
      this.vitalityTimer = Math.max(this.vitalityTimer, 2.6);
      this.vitalityRarity = 'SSR';

      for (let r = 0; r < 14; r++) {
        this.rays.push({
          x: ox, y: oy, angle: (Math.PI * 2 * r) / 14, spin: r % 2 === 0 ? 0.36 : -0.36,
          length: 0, maxLength: Math.max(this.width, this.height) * 0.55,
          width: 14 + (r % 3) * 6, life: 1, decay: 1.25,
          color: pal.colors[r % pal.colors.length],
        });
      }
      for (let w = 0; w < 3; w++) {
        this.shockwaves.push({
          x: ox, y: oy, r: this.orbRadius * 0.55, maxR: this.orbRadius * (2.8 + w * 0.7),
          delay: w * 0.08, age: 0, duration: 0.62,
          color: w === 1 ? '#FB7299' : '#F59E0B', lineWidth: 4.5,
        });
      }
      for (let i = 0; i < 88; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 180 + Math.random() * 520;
        const kind = i % 3 === 0 ? 'star' : i % 2 === 0 ? 'comet' : 'bokeh';
        this.particles.push({
          x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.93,
          size: kind === 'star' ? 6.5 + Math.random() * 5 : 3.8 + Math.random() * 3,
          life: 1, decay: 0.68 + Math.random() * 0.4,
          color: pal.colors[i % pal.colors.length], kind, twinklePhase: i,
        });
      }
      this.floatingTexts.push({
        x: ox, y: oy - this.orbRadius * 1.15,
        vy: -84, text: `★ SSR 暴击 +${expGained} 活力！`, color: '#D97706', size: 25, life: 1, decay: 0.78,
      });
      return;
    }

    // UR: COSMIC RAINBOW SUPERNOVA MIRACLE!
    this.orbScale = Math.max(this.orbScale, 1.48);
    this.flashAlpha = Math.max(this.flashAlpha, 0.58);
    this.flashColor = '#FB7299';
    this.shakeTime = Math.max(this.shakeTime, 0.35);
    this.vitalityTimer = Math.max(this.vitalityTimer, 4.0);
    this.vitalityRarity = 'UR';

    const urCols = ['#FB7299', '#00AEEC', '#FDE047', '#A855F7', '#10B981'];
    for (let r = 0; r < 20; r++) {
      this.rays.push({
        x: ox, y: oy, angle: (Math.PI * 2 * r) / 20, spin: r % 2 === 0 ? 0.45 : -0.45,
        length: 0, maxLength: Math.max(this.width, this.height) * 0.78,
        width: 16 + (r % 4) * 6, life: 1, decay: 0.95,
        color: urCols[r % urCols.length],
      });
    }
    for (let w = 0; w < 5; w++) {
      this.shockwaves.push({
        x: ox, y: oy, r: this.orbRadius * 0.5, maxR: this.orbRadius * (3.2 + w * 0.65),
        delay: w * 0.065, age: 0, duration: 0.74,
        color: urCols[w % urCols.length], lineWidth: 5.2,
      });
    }
    for (let i = 0; i < 145; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 210 + Math.random() * 660;
      const kind = i % 2 === 0 ? 'star' : i % 3 === 0 ? 'comet' : 'bokeh';
      this.particles.push({
        x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.935,
        size: kind === 'star' ? 7 + Math.random() * 6.5 : 4 + Math.random() * 4,
        life: 1, decay: 0.55 + Math.random() * 0.4,
        color: urCols[i % urCols.length], kind, twinklePhase: i,
      });
    }
    this.floatingTexts.push({
      x: ox, y: oy - this.orbRadius * 1.22,
      vy: -92, text: `✦ UR 神迹 +${expGained} 活力！！✦`, color: '#DB2777', size: 27, life: 1, decay: 0.65,
    });
  }

  /**
   * Launches glowing energy wisps from bottom dock straight into the World when manually feeding EXP cards!
   */
  triggerFeedAnimation(color = '#FDE047', count = 18) {
    const startX = this.cx;
    const startY = this.height - this.safeBottom - 60;
    for (let i = 0; i < count; i++) {
      this.feedWisps.push({
        sx: startX + (Math.random() - 0.5) * 110,
        sy: startY + (Math.random() - 0.5) * 20,
        cpx: this.cx + (Math.random() - 0.5) * 260,
        cpy: this.cy + 130 + (Math.random() - 0.5) * 90,
        t: -i * 0.03,
        speed: 1.7 + Math.random() * 0.6,
        size: 2.8 + Math.random() * 3.5,
        color: i % 3 === 0 ? '#FFFFFF' : color,
      });
    }
    this.orbScale = 1.16;
  }

  setLayoutMode(mode) {
    this.layoutMode = mode || 'planet';
    if (this.layoutMode === 'home') {
      this.orbOpacity = 0;
      this.targetOrbOpacity = 0;
    }
    this._applyLayoutMetrics();
  }

  setSafeInsets(top = 0, bottom = 0) {
    this.safeTop = Math.max(0, Number(top) || 0);
    this.safeBottom = Math.max(0, Number(bottom) || 0);
    this._applyLayoutMetrics();
  }

  _applyLayoutMetrics() {
    const usableH = Math.max(400, this.height - this.safeTop - this.safeBottom);
    this.cx = this.width / 2;
    if (this.layoutMode === 'tf') {
      this.cy = this.safeTop + Math.max(96, usableH * 0.148);
      this.orbRadius = Math.min(58, Math.max(45, Math.min(this.width * 0.145, usableH * 0.082)));
    } else if (this.layoutMode === 'home') {
      this.cy = this.safeTop + usableH * 0.44;
      this.orbRadius = Math.min(126, Math.max(92, Math.min(this.width * 0.29, usableH * 0.175)));
    } else {
      // Lowered comfortably into the natural one-handed thumb arc (~0.585 of usable height)
      const ratio = usableH <= 685 ? 0.565 : 0.585;
      this.cy = this.safeTop + usableH * ratio;
      this.orbRadius = Math.min(122, Math.max(90, Math.min(this.width * 0.285, usableH * 0.17)));
    }
  }

  _rebuildStaticSky() {
    const sw = Math.max(160, Math.round(this.width * 0.5));
    const sh = Math.max(240, Math.round(this.height * 0.5));
    this.staticSkyCanvas.width = sw;
    this.staticSkyCanvas.height = sh;
    const sctx = this.staticSkyCanvas.getContext('2d');
    if (!sctx) return;
    sctx.clearRect(0, 0, sw, sh);

    for (const nc of this.nebulaClouds) {
      const nx = nc.x * sw;
      const ny = nc.y * sh;
      const rad = Math.max(sw, sh) * nc.rx;
      const ng = sctx.createRadialGradient(nx, ny, 0, nx, ny, rad);
      ng.addColorStop(0, nc.color);
      ng.addColorStop(0.55, nc.color.replace(/[\d.]+\)$/, '0.04)'));
      ng.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = ng;
      sctx.fillRect(0, 0, sw, sh);
    }

    sctx.save();
    sctx.translate(sw / 2, sh / 2);
    sctx.rotate(-0.42);
    const mw = sctx.createLinearGradient(0, -sh * 0.24, 0, sh * 0.24);
    mw.addColorStop(0, 'rgba(0, 174, 236, 0)');
    mw.addColorStop(0.35, 'rgba(0, 174, 236, 0.04)');
    mw.addColorStop(0.5, 'rgba(251, 114, 153, 0.055)');
    mw.addColorStop(0.65, 'rgba(139, 92, 246, 0.035)');
    mw.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = mw;
    sctx.fillRect(-sw, -sh * 0.24, sw * 2, sh * 0.48);
    sctx.restore();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    this.canvasRect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(480, Math.round(rect.height || window.innerHeight));
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._applyLayoutMetrics();
    this._rebuildStaticSky();
  }

  setOrbVisible(visible, instant = false) {
    this.targetOrbOpacity = visible ? 1 : 0;
    if (instant) {
      this.orbOpacity = this.targetOrbOpacity;
    }
    if (!visible) {
      if (this.pendingTapTimer) {
        clearTimeout(this.pendingTapTimer);
        this.pendingTapTimer = null;
      }
      if (this.isCharging) {
        this.isCharging = false;
        this.chargeTime = 0;
        this.holdDrawCount = 0;
      }
    }
  }

  isPointInOrb(x, y) {
    const dx = x - (this.cx + this.orbOffset.x);
    const dy = y - (this.cy + this.orbOffset.y);
    return Math.hypot(dx, dy) <= this.orbRadius * 1.55;
  }

  startCharge() {
    if (this.layoutMode !== 'planet') return;
    if (this.targetOrbOpacity < 0.5 || this.isCharging) return;
    if (!this.canHoldDraw) {
      this.onOutOfCoins?.();
      return;
    }
    this.isCharging = true;
    this.chargeTime = 0;
    this.holdNextTickAt = 0.24;
    this.holdDrawCount = 0;
    this.chargeTier = 1;
  }

  releaseCharge() {
    if (!this.isCharging) return;
    this.isCharging = false;
    this.chargeTime = 0;
    this.holdDrawCount = 0;
    if (this.pendingTapTimer) {
      clearTimeout(this.pendingTapTimer);
      this.pendingTapTimer = null;
    }
    if (this.targetOrbOpacity >= 0.5 && this.layoutMode === 'planet') {
      this.onTapDraw?.();
    }
  }

  /**
   * Fires a radiant pulse + graceful arcing luminous card from the World down to the 5-card hand!
   */
  triggerDrawPulse(rarity = 'R', targetSlotIndex = 1) {
    const pal = RARITY_PALETTES[rarity] || RARITY_PALETTES.R;
    const ox = this.cx + this.orbOffset.x;
    const oy = this.cy + this.orbOffset.y;

    this.orbScale = 1.22;
    this.flashAlpha = Math.max(this.flashAlpha, rarity === 'UR' || rarity === 'SSR' ? 0.22 : 0.11);
    this.flashColor = pal.core;
    this.shakeTime = Math.max(this.shakeTime, rarity === 'UR' ? 0.22 : rarity === 'SSR' ? 0.14 : 0.07);

    // Crisp expanding shockwave ring
    this.shockwaves.push({
      x: ox,
      y: oy,
      r: this.orbRadius * 0.55,
      maxR: this.orbRadius * (rarity === 'UR' ? 3.8 : 2.9),
      delay: 0,
      age: 0,
      duration: 0.46,
      color: pal.primary,
      lineWidth: rarity === 'UR' || rarity === 'SSR' ? 4.2 : 2.8,
    });

    // Radiant stardust spray
    const pCount = rarity === 'UR' ? 34 : rarity === 'SSR' ? 24 : 16;
    for (let i = 0; i < pCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 150 + Math.random() * 340;
      const kind = i % 4 === 0 ? 'star' : i % 2 === 0 ? 'comet' : 'bokeh';
      this.particles.push({
        x: ox + Math.cos(angle) * 14,
        y: oy + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.92,
        size: kind === 'star' ? 4.5 + Math.random() * 5.5 : 2 + Math.random() * 3.5,
        life: 1,
        decay: 1.1 + Math.random() * 0.8,
        color: pal.colors[i % pal.colors.length],
        kind,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }

    // Arcing glowing tarot card soaring out of the orb toward its bottom rarity slot!
    const slotSpacing = Math.min(74, (this.width - 40) / 5);
    const tx = this.cx + (targetSlotIndex - 2) * slotSpacing;
    const ty = this.height - this.safeBottom - 62;
    const arcSide = (targetSlotIndex - 2) * 55 + (Math.random() - 0.5) * 90;
    this.flyingCards.push({
      sx: ox,
      sy: oy,
      cpx: ox + arcSide * 1.4,
      cpy: oy - 110 - Math.random() * 65,
      tx,
      ty,
      t: 0,
      speed: 2.15,
      spin: (Math.random() - 0.5) * 1.4,
      color: pal.primary,
      secondary: pal.secondary,
      isRainbow: rarity === 'UR',
    });
  }

  _getLocalPoint(e) {
    const rect = this.canvasRect || (this.canvasRect = this.canvas.getBoundingClientRect());
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('scroll', () => {
      this.canvasRect = this.canvas.getBoundingClientRect();
    }, { passive: true });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.targetOrbOpacity < 0.5 && !this.swipeActive) return;
      const pt = this._getLocalPoint(e);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.hovered = this.targetOrbOpacity > 0.5 && this.isPointInOrb(pt.x, pt.y);
      const nextCursor = this.pointer.hovered || this.isCharging ? 'pointer' : 'default';
      if (nextCursor !== this._lastCursor) {
        this._lastCursor = nextCursor;
        this.canvas.style.cursor = nextCursor;
      }

      // Horizontal swipe detection on World stage -> cancel tap/hold and follow finger gently
      if (this.swipeActive && this.holdDrawCount === 0) {
        const dx = pt.x - this.swipeStart.x;
        const dy = pt.y - this.swipeStart.y;
        if (Math.abs(dx) > 22 && Math.abs(dx) > Math.abs(dy) * 1.1) {
          this.swipeDraggingWorld = true;
          if (this.isCharging) {
            this.isCharging = false;
            this.chargeTime = 0;
          }
          if (this.pendingTapTimer) {
            clearTimeout(this.pendingTapTimer);
            this.pendingTapTimer = null;
          }
          this.orbOffset.x = Math.max(-90, Math.min(90, dx * 0.42));
        }
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.targetOrbOpacity < 0.5) return;
      this.canvasRect = this.canvas.getBoundingClientRect();
      const pt = this._getLocalPoint(e);
      this.swipeActive = true;
      this.swipeStart = pt;
      this.swipeDraggingWorld = false;
      this.canvas.setPointerCapture?.(e.pointerId);
      if (this.isPointInOrb(pt.x, pt.y)) {
        this.startCharge();
      }
    });

    const handleRelease = (e) => {
      const wasSwiping = this.swipeActive;
      const draggedWorld = this.swipeDraggingWorld;
      this.swipeActive = false;
      this.swipeDraggingWorld = false;

      if (wasSwiping && e && this.holdDrawCount === 0) {
        const pt = this._getLocalPoint(e);
        const dx = pt.x - this.swipeStart.x;
        const dy = pt.y - this.swipeStart.y;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.1) {
          if (this.isCharging) {
            this.isCharging = false;
            this.chargeTime = 0;
          }
          if (this.pendingTapTimer) {
            clearTimeout(this.pendingTapTimer);
            this.pendingTapTimer = null;
          }
          const dir = dx < 0 ? 1 : -1;
          this.orbOffset.x = dir * 86;
          this.orbScale = 0.72;
          this.onSwipeWorld?.(dir);
          return;
        }
      }

      if (draggedWorld) return;

      if (this.isCharging) {
        this.releaseCharge();
      }
    };
    window.addEventListener('pointerup', handleRelease);
    window.addEventListener('pointercancel', handleRelease);
  }

  triggerBurst(rarity = 'R', count = 1) {
    const pal = RARITY_PALETTES[rarity] || RARITY_PALETTES.R;
    const ox = this.cx + this.orbOffset.x;
    const oy = this.cy + this.orbOffset.y;

    this.flashAlpha = rarity === 'UR' || rarity === 'SSR' || count >= 4 ? 0.56 : 0.34;
    this.flashColor = pal.core;
    this.shakeTime = Math.min(0.4, (rarity === 'UR' ? 0.3 : 0.14) + count * 0.035);
    this.orbScale = 1.44;

    const maxR = Math.hypot(this.width, this.height) * 0.56;
    const ringCount = count >= 3 ? 4 : 3;
    for (let idx = 0; idx < ringCount; idx++) {
      this.shockwaves.push({
        x: ox,
        y: oy,
        r: this.orbRadius * 0.45,
        maxR: maxR * (0.68 + idx * 0.18),
        delay: idx * 0.055,
        age: 0,
        duration: 0.72 + idx * 0.12,
        color: idx === 0 ? '#FFFFFF' : idx % 2 === 1 ? pal.primary : pal.secondary,
        lineWidth: 5.5 - idx * 1.1,
      });
    }

    const rayCount = (rarity === 'UR' ? 12 : 8) + count;
    for (let i = 0; i < rayCount; i++) {
      this.rays.push({
        x: ox,
        y: oy,
        angle: (Math.PI * 2 * i) / rayCount + (Math.random() - 0.5) * 0.14,
        spin: (Math.random() - 0.5) * 0.38,
        length: 0,
        maxLength: Math.max(this.width, this.height) * (0.45 + Math.random() * 0.38),
        width: 8 + Math.random() * 24,
        life: 1,
        decay: 1.55 + Math.random() * 0.5,
        color: pal.colors[i % pal.colors.length],
      });
    }

    const pCount = 46 + count * 10 + (rarity === 'UR' ? 22 : 0);
    for (let i = 0; i < pCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 180 + Math.random() * (560 + count * 55);
      const kind = i % 5 === 0 ? 'star' : i % 3 === 0 ? 'comet' : 'bokeh';
      this.particles.push({
        x: ox + Math.cos(angle) * (Math.random() * 22),
        y: oy + Math.sin(angle) * (Math.random() * 22),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: kind === 'comet' ? 0.94 : 0.92 + Math.random() * 0.04,
        size: kind === 'star' ? 5 + Math.random() * 8 : kind === 'comet' ? 2.5 + Math.random() * 2.5 : 2 + Math.random() * 6,
        life: 1,
        decay: 0.52 + Math.random() * 0.72,
        color: pal.colors[Math.floor(Math.random() * pal.colors.length)],
        kind,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  _drawStar(ctx, x, y, r, color, alpha) {
    // Crisp 8-bit pixel cross star (no smooth diagonal anti-aliased paths)
    const ix = Math.round(x);
    const iy = Math.round(y);
    const s = Math.max(2, Math.round(r * 0.45));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(ix - s, iy - Math.round(s / 2), s * 2 + s, s);
    ctx.fillRect(ix - Math.round(s / 2), iy - s, s, s * 2 + s);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(ix - Math.round(s / 2), iy - Math.round(s / 2), s, s);
    ctx.restore();
  }

  /**
   * Renders the Player's Evolving World (Lv.0 Rich Barren Rock -> Lv.11 Grand 4-Arm Spiral Galaxy)
   */
  _drawEvolvingWorld(ctx, ox, oy, r, t, lv) {
    // === LV.11: GRAND 4-ARM BARRED SPIRAL GALAXY ===
    if (lv >= 11) {
      const galHalo = ctx.createRadialGradient(ox, oy, 8, ox, oy, r * 3.1);
      galHalo.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
      galHalo.addColorStop(0.2, 'rgba(244, 114, 182, 0.44)');
      galHalo.addColorStop(0.48, 'rgba(56, 189, 248, 0.25)');
      galHalo.addColorStop(0.76, 'rgba(139, 92, 246, 0.14)');
      galHalo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = galHalo;
      ctx.beginPath();
      ctx.arc(ox, oy, r * 3.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(1, 0.54);
      ctx.rotate(t * 0.24);

      // Soft layered glowing nebula dust puffs along 4 sweeping spiral arms
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let arm = 0; arm < 4; arm++) {
        const armOffset = (arm * Math.PI) / 2;
        const armColor =
          arm === 0 ? '244, 114, 182' : arm === 1 ? '56, 189, 248' : arm === 2 ? '253, 224, 71' : '168, 85, 247';
        for (let s = 1; s <= 18; s++) {
          const p = s / 18;
          const a = armOffset + p * 3.9;
          const rad = p * r * 2.25;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          const puffR = r * (0.46 - p * 0.2);
          const pg = ctx.createRadialGradient(px, py, 1, px, py, puffR);
          pg.addColorStop(0, `rgba(${armColor}, ${0.2 * (1 - p * 0.55)})`);
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(px, py, puffR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 320 twinkling spiral stars & bright H-II star-forming knots
      for (const gs of this.galaxyStars) {
        const rad = gs.dist * r * 2.35;
        const gx = Math.cos(gs.angle) * rad;
        const gy = Math.sin(gs.angle) * rad;
        ctx.fillStyle = gs.color;
        ctx.globalAlpha = gs.alpha * (0.65 + 0.35 * Math.sin(t * 3 + gs.angle * 4));
        ctx.beginPath();
        ctx.arc(gx, gy, gs.isKnot ? gs.size * 1.7 : gs.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Luminous barred galactic bulge core
      ctx.save();
      ctx.scale(1.45, 0.72);
      const core = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.62);
      core.addColorStop(0, '#FFFFFF');
      core.addColorStop(0.32, '#FEF08A');
      core.addColorStop(0.68, 'rgba(244, 114, 182, 0.48)');
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      return;
    }

    // === LV.10: COSMIC NEBULA PILLARS & STAR CLUSTER ===
    if (lv === 10) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const nebColors = [
        [ox - r * 0.75, oy - r * 0.35, r * 1.9, 'rgba(168, 85, 247, 0.38)'],
        [ox + r * 0.78, oy + r * 0.38, r * 1.85, 'rgba(56, 189, 248, 0.34)'],
        [ox + r * 0.15, oy - r * 0.55, r * 1.5, 'rgba(244, 114, 182, 0.32)'],
        [ox - r * 0.35, oy + r * 0.55, r * 1.4, 'rgba(245, 158, 11, 0.24)'],
      ];
      nebColors.forEach(([nx, ny, nr, col]) => {
        const g = ctx.createRadialGradient(nx, ny, 4, nx, ny, nr);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(nx, ny, nr, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Newborn twinkling diffraction-spiked stars
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2 + t * (0.1 + (i % 4) * 0.045);
        const rad = r * (0.55 + ((i * 37) % 100) / 58);
        const sx = ox + Math.cos(a) * rad;
        const sy = oy + Math.sin(a) * rad * 0.72;
        this._drawStar(ctx, sx, sy, 2.5 + (i % 5) * 1.5, i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#7DD3FC' : '#F9A8D4', 0.85);
      }
    }

    // === LV.8 ~ LV.10: SOLAR STAR SYSTEM WITH CORONA FLARES, ASTEROID BELT & COMET ===
    if (lv >= 8) {
      const sunR = r * (lv === 8 ? 0.54 : 0.58);

      // Animated solar prominence arcs
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = 2.2;
      for (let f = 0; f < 4; f++) {
        const fa = t * 0.4 + (f * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(ox + Math.cos(fa) * sunR * 0.85, oy + Math.sin(fa) * sunR * 0.85, sunR * 0.34, fa - 0.9, fa + 0.9);
        ctx.stroke();
      }
      ctx.restore();

      const sunHalo = ctx.createRadialGradient(ox, oy, sunR * 0.3, ox, oy, sunR * 2.8);
      sunHalo.addColorStop(0, '#FFFFFF');
      sunHalo.addColorStop(0.25, '#FDE047');
      sunHalo.addColorStop(0.55, 'rgba(245, 158, 11, 0.42)');
      sunHalo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sunHalo;
      ctx.beginPath();
      ctx.arc(ox, oy, sunR * 2.8, 0, Math.PI * 2);
      ctx.fill();

      const sunBody = ctx.createRadialGradient(ox - sunR * 0.22, oy - sunR * 0.22, 2, ox, oy, sunR);
      sunBody.addColorStop(0, '#FFFFFF');
      sunBody.addColorStop(0.52, '#FEF08A');
      sunBody.addColorStop(0.84, '#F59E0B');
      sunBody.addColorStop(1, '#C2410C');
      ctx.fillStyle = sunBody;
      ctx.beginPath();
      ctx.arc(ox, oy, sunR, 0, Math.PI * 2);
      ctx.fill();

      // Asteroid belt at Lv.9+
      if (lv >= 9) {
        const beltD = r * 1.48;
        for (const ast of this.asteroids) {
          const ang = ast.angle + t * 0.16;
          const d = beltD * (1 + ast.distOffset);
          const ax = ox + Math.cos(ang) * d * Math.cos(-0.18) - Math.sin(ang) * d * 0.44 * Math.sin(-0.18);
          const ay = oy + Math.cos(ang) * d * Math.sin(-0.18) + Math.sin(ang) * d * 0.44 * Math.cos(-0.18);
          ctx.fillStyle = `rgba(203, 213, 225, ${ast.alpha})`;
          ctx.beginPath();
          ctx.arc(ax, ay, ast.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const planets =
        lv === 8
          ? [
              { d: r * 1.15, sp: 0.9, pr: 8.5, col: '#38BDF8' },
              { d: r * 1.56, sp: 0.55, pr: 11.5, col: '#34D399' },
              { d: r * 1.98, sp: 0.34, pr: 9.5, col: '#F472B6' },
            ]
          : [
              { d: r * 0.98, sp: 1.15, pr: 6.5, col: '#CBD5E1' },
              { d: r * 1.28, sp: 0.78, pr: 9.5, col: '#38BDF8' },
              { d: r * 1.72, sp: 0.52, pr: 13, col: '#F59E0B', ringed: true },
              { d: r * 2.08, sp: 0.36, pr: 9.5, col: '#A855F7' },
              { d: r * 2.4, sp: 0.24, pr: 7.5, col: '#22D3EE' },
            ];

      planets.forEach((pl, idx) => {
        const tilt = 0.44;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(ox, oy, pl.d, pl.d * tilt, -0.18, 0, Math.PI * 2);
        ctx.stroke();

        const ang = t * pl.sp + idx * 1.7;
        const px = ox + Math.cos(ang) * pl.d * Math.cos(-0.18) - Math.sin(ang) * pl.d * tilt * Math.sin(-0.18);
        const py = oy + Math.cos(ang) * pl.d * Math.sin(-0.18) + Math.sin(ang) * pl.d * tilt * Math.cos(-0.18);

        // Shaded planet sphere
        const pg = ctx.createRadialGradient(px - pl.pr * 0.3, py - pl.pr * 0.3, 1, px, py, pl.pr);
        pg.addColorStop(0, '#FFFFFF');
        pg.addColorStop(0.4, pl.col);
        pg.addColorStop(1, '#0F172A');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, pl.pr, 0, Math.PI * 2);
        ctx.fill();

        if (pl.ringed) {
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.8)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(px, py, pl.pr * 2.0, pl.pr * 0.56, -0.3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      });

      // Sweeping comet with glowing cyan tail at Lv.9+
      if (lv >= 9) {
        const ca = -t * 0.45 + 0.6;
        const cd = r * 2.25;
        const cxp = ox + Math.cos(ca) * cd;
        const cyp = oy + Math.sin(ca) * cd * 0.62;
        const tx = cxp + Math.sin(ca) * 44;
        const ty = cyp - Math.cos(ca) * 28;
        const cg = ctx.createLinearGradient(cxp, cyp, tx, ty);
        cg.addColorStop(0, 'rgba(125, 211, 252, 0.9)');
        cg.addColorStop(1, 'rgba(125, 211, 252, 0)');
        ctx.strokeStyle = cg;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cxp, cyp, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // === LV.0 ~ LV.7: HIGH-DETAIL PLANET EVOLUTION ===
    // 1. Back half of multi-band planetary ring (Lv.6 & Lv.7)
    if (lv >= 6) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(-0.28);
      ctx.strokeStyle = lv === 7 ? 'rgba(244, 114, 182, 0.42)' : 'rgba(196, 181, 253, 0.46)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.72, r * 0.44, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      // Outer ring band separated by Cassini gap
      ctx.strokeStyle = 'rgba(224, 231, 255, 0.34)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.98, r * 0.51, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Atmospheric Rayleigh Fresnel Halo (Lv.2+)
    if (lv >= 2) {
      const atmoColor =
        lv === 2 ? 'rgba(56, 189, 248, 0.36)'
        : lv === 3 ? 'rgba(37, 99, 235, 0.46)'
        : lv === 4 ? 'rgba(16, 185, 129, 0.44)'
        : lv === 5 ? 'rgba(245, 158, 11, 0.42)'
        : lv === 6 ? 'rgba(168, 85, 247, 0.48)'
        : 'rgba(236, 72, 153, 0.5)';
      const atmo = ctx.createRadialGradient(ox, oy, r * 0.82, ox, oy, r * 1.62);
      atmo.addColorStop(0, atmoColor);
      atmo.addColorStop(0.55, 'rgba(56, 189, 248, 0.08)');
      atmo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = atmo;
      ctx.beginPath();
      ctx.arc(ox, oy, r * 1.62, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Planet Sphere Body
    const planetR = lv === 0 ? r * 0.84 : lv === 1 ? r * 0.88 : r * 0.96;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ox, oy, planetR, 0, Math.PI * 2);
    ctx.clip();

    const bodyGrad = ctx.createRadialGradient(ox - planetR * 0.34, oy - planetR * 0.34, planetR * 0.06, ox, oy, planetR);
    if (lv === 0) {
      bodyGrad.addColorStop(0, '#B5A898');
      bodyGrad.addColorStop(0.48, '#6B6054');
      bodyGrad.addColorStop(0.85, '#332C26');
      bodyGrad.addColorStop(1, '#1A1613');
    } else if (lv === 1) {
      bodyGrad.addColorStop(0, '#8C624D');
      bodyGrad.addColorStop(0.48, '#4A2C22');
      bodyGrad.addColorStop(0.85, '#241411');
      bodyGrad.addColorStop(1, '#120908');
    } else if (lv === 2) {
      bodyGrad.addColorStop(0, '#93C5FD');
      bodyGrad.addColorStop(0.52, '#3B5C7A');
      bodyGrad.addColorStop(1, '#101B2B');
    } else {
      bodyGrad.addColorStop(0, '#67E8F9');
      bodyGrad.addColorStop(0.35, '#2563EB');
      bodyGrad.addColorStop(0.75, '#1E3A8A');
      bodyGrad.addColorStop(1, '#080E29');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(ox - planetR, oy - planetR, planetR * 2, planetR * 2);

    // Lv.0 & Lv.1: 3D rim-lit craters + tectonic cracks + volcanic fissures
    if (lv <= 1) {
      const craters = [
        [-0.34, -0.2, 0.2],
        [0.26, 0.16, 0.17],
        [-0.08, 0.4, 0.14],
        [0.24, -0.38, 0.12],
        [-0.45, 0.24, 0.1],
        [0.44, -0.06, 0.09],
      ];
      craters.forEach(([dx, dy, cr]) => {
        const cxp = ox + dx * planetR;
        const cyp = oy + dy * planetR;
        const rad = cr * planetR;
        // Bright sunlit rim edge
        ctx.strokeStyle = 'rgba(255, 245, 230, 0.22)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cxp + 1, cyp + 1, rad, -0.4, 2.2);
        ctx.stroke();
        // Dark crater basin
        ctx.fillStyle = 'rgba(18, 14, 11, 0.45)';
        ctx.beginPath();
        ctx.arc(cxp, cyp, rad, 0, Math.PI * 2);
        ctx.fill();
      });

      // Dry surface cracks (Lv.0) or glowing magma veins (Lv.1)
      ctx.strokeStyle =
        lv === 1
          ? `rgba(251, 146, 60, ${0.72 + 0.28 * Math.sin(t * 3.4)})`
          : 'rgba(20, 16, 12, 0.42)';
      ctx.lineWidth = lv === 1 ? 2.6 : 1.4;
      if (lv === 1) {
        ctx.shadowColor = '#F97316';
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.moveTo(ox - planetR * 0.56, oy - planetR * 0.08);
      ctx.lineTo(ox - planetR * 0.12, oy + planetR * 0.06);
      ctx.lineTo(ox + planetR * 0.42, oy - planetR * 0.22);
      ctx.moveTo(ox - planetR * 0.12, oy + planetR * 0.06);
      ctx.lineTo(ox + planetR * 0.14, oy + planetR * 0.48);
      ctx.lineTo(ox + planetR * 0.48, oy + planetR * 0.36);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Lv.4+: Sculpted continents with turquoise coastal shelves & polar ice caps
    if (lv >= 4) {
      const drift = Math.sin(t * 0.32) * planetR * 0.15;
      // Coastal shelf glow
      ctx.fillStyle = 'rgba(45, 212, 191, 0.42)';
      ctx.beginPath();
      ctx.ellipse(ox - planetR * 0.28 + drift, oy - planetR * 0.12, planetR * 0.48, planetR * 0.32, -0.28, 0, Math.PI * 2);
      ctx.fill();
      // Emerald landmass
      ctx.fillStyle = lv >= 6 ? '#34D399' : '#22C55E';
      ctx.beginPath();
      ctx.ellipse(ox - planetR * 0.28 + drift, oy - planetR * 0.12, planetR * 0.42, planetR * 0.26, -0.28, 0, Math.PI * 2);
      ctx.fill();
      // Second continent
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.ellipse(ox + planetR * 0.36 + drift * 0.8, oy + planetR * 0.16, planetR * 0.34, planetR * 0.42, 0.32, 0, Math.PI * 2);
      ctx.fill();
      // Golden savanna highlight
      ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
      ctx.beginPath();
      ctx.ellipse(ox - planetR * 0.24 + drift, oy - planetR * 0.08, planetR * 0.2, planetR * 0.11, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Polar ice caps (Lv.2+)
    if (lv >= 2) {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
      ctx.beginPath();
      ctx.ellipse(ox, oy - planetR * 0.94, planetR * 0.56, planetR * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ox, oy + planetR * 0.95, planetR * 0.48, planetR * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting layered cloud swirls (Lv.2+)
    if (lv >= 2) {
      const cShift = Math.sin(t * 0.48) * planetR * 0.2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
      ctx.beginPath();
      ctx.ellipse(ox - planetR * 0.14 + cShift, oy - planetR * 0.42, planetR * 0.54, planetR * 0.11, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ox + planetR * 0.2 - cShift * 0.75, oy + planetR * 0.32, planetR * 0.48, planetR * 0.095, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.ellipse(ox - planetR * 0.05 - cShift * 0.5, oy + planetR * 0.02, planetR * 0.38, planetR * 0.07, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Realistic 3D Day/Night Terminator Shadow (crescent depth on lower-right)
    const term = ctx.createRadialGradient(
      ox - planetR * 0.42,
      oy - planetR * 0.42,
      planetR * 0.45,
      ox + planetR * 0.15,
      oy + planetR * 0.15,
      planetR * 1.12
    );
    term.addColorStop(0, 'rgba(0,0,0,0)');
    term.addColorStop(0.65, 'rgba(5, 8, 22, 0.24)');
    term.addColorStop(1, 'rgba(4, 6, 18, 0.78)');
    ctx.fillStyle = term;
    ctx.fillRect(ox - planetR, oy - planetR, planetR * 2, planetR * 2);

    // Lv.5+: Glowing Golden City Lights on the night hemisphere + Polar Aurora!
    if (lv >= 5) {
      ctx.fillStyle = '#FDE047';
      const cities = [
        [0.18, 0.12], [0.28, 0.22], [0.36, 0.16], [0.22, 0.34], [0.44, 0.28], [0.12, 0.46], [0.32, 0.44],
      ];
      cities.forEach(([dx, dy], idx) => {
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 4.2 + idx * 1.3);
        ctx.beginPath();
        ctx.arc(ox + dx * planetR, oy + dy * planetR, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Polar Aurora Borealis shimmer ribbon
      ctx.strokeStyle = `rgba(52, 211, 153, ${0.45 + 0.25 * Math.sin(t * 2.6)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(ox, oy - planetR * 0.82, planetR * 0.36, planetR * 0.08, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lv.6+: Subtle ring shadow band across planet equator
    if (lv >= 6) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(-0.28);
      ctx.strokeStyle = 'rgba(4, 6, 16, 0.32)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-planetR, 6);
      ctx.lineTo(planetR, 6);
      ctx.stroke();
      ctx.restore();
    }

    // Specular lighting highlight
    const gloss = ctx.createRadialGradient(ox - planetR * 0.38, oy - planetR * 0.38, 2, ox - planetR * 0.3, oy - planetR * 0.3, planetR * 0.65);
    gloss.addColorStop(0, lv === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.52)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(ox - planetR, oy - planetR, planetR * 2, planetR * 2);
    ctx.restore();

    // Rim Fresnel stroke
    ctx.strokeStyle = lv === 0 ? 'rgba(180,170,155,0.28)' : lv >= 2 ? 'rgba(125,211,252,0.55)' : 'rgba(251,146,60,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ox, oy, planetR, 0, Math.PI * 2);
    ctx.stroke();

    // 4. Front half of multi-band crystalline planetary ring (Lv.6 & Lv.7)
    if (lv >= 6) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(-0.28);
      ctx.strokeStyle = lv === 7 ? 'rgba(244, 114, 182, 0.72)' : 'rgba(221, 214, 254, 0.82)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.72, r * 0.44, 0, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.98, r * 0.51, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Shaded Orbiting Moon (Lv.4+) & Binary Golden Companion Star (Lv.7)
    if (lv >= 4) {
      const ma = t * 0.72;
      const mx = ox + Math.cos(ma) * r * 1.52;
      const my = oy + Math.sin(ma) * r * 0.56;
      const mg = ctx.createRadialGradient(mx - 3, my - 3, 1, mx, my, 10);
      mg.addColorStop(0, '#F8FAFC');
      mg.addColorStop(0.65, '#94A3B8');
      mg.addColorStop(1, '#1E293B');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    if (lv === 7) {
      const ba = -t * 0.46 + 1.2;
      const bx = ox + Math.cos(ba) * r * 2.02;
      const by = oy + Math.sin(ba) * r * 0.96;
      const bg = ctx.createRadialGradient(bx, by, 2, bx, by, 32);
      bg.addColorStop(0, '#FFFFFF');
      bg.addColorStop(0.35, '#FDE047');
      bg.addColorStop(0.68, 'rgba(245,158,11,0.45)');
      bg.addColorStop(1, 'rgba(245,158,11,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, by, 32, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    if (document.hidden) {
      this.lastTime = now;
      return;
    }

    const hasActiveFx =
      this.particles.length > 0 ||
      this.shockwaves.length > 0 ||
      this.rays.length > 0 ||
      this.flyingCards.length > 0 ||
      this.feedWisps.length > 0 ||
      this.floatingTexts.length > 0 ||
      this.vitalityTimer > 0 ||
      this.flashAlpha > 0.005;

    // Throttle cleanly: 60fps cap on high-refresh PC monitors (120Hz/144Hz/240Hz),
    // and ultra-light 10fps ambient idle when the planet is hidden behind Start Screen / Album / Leaderboard!
    const isOrbHiddenIdle = this.targetOrbOpacity === 0 && this.orbOpacity < 0.015 && !hasActiveFx;
    const minIntervalMs = isOrbHiddenIdle ? 100 : 15.8;
    if (now - this.lastRenderAt < minIntervalMs) {
      return;
    }
    this.lastRenderAt = now;

    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.time += dt;

    let chargeProgress = 0;
    if (this.isCharging) {
      this.chargeTime += dt;
      chargeProgress = Math.min(0.35, this.chargeTime * 1.8);
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeTime * 22;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Pre-baked Soft Cosmic Nebulae + Milky Way Band (1 single GPU blit instead of 5 full-screen gradients!)
    ctx.save();
    if (this.staticSkyCanvas.width > 0) {
      ctx.drawImage(this.staticSkyCanvas, 0, 0, this.width, this.height);
    }

    const px = this.orbOpacity > 0.05 ? ((this.pointer.x - this.cx) / Math.max(1, this.width)) * 22 : 0;
    const py = this.orbOpacity > 0.05 ? ((this.pointer.y - this.cy) / Math.max(1, this.height)) * 16 : 0;

    // 2. Crisp Pixel Starfield (fast integer fillRect instead of 58 arc() paths per frame!)
    for (const st of this.bgStars) {
      const sx = (st.x * this.width - px * st.depth + this.width) % this.width;
      const sy = (st.y * this.height - py * st.depth + this.height) % this.height;
      const twinkle = 0.55 + 0.45 * Math.sin(this.time * (1.4 + st.depth) + st.phase);
      const alpha = st.a * twinkle;
      if (st.isFlare) {
        this._drawStar(ctx, sx, sy, st.r * 2.4, st.color, alpha);
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = st.color;
        const d = Math.max(2, Math.round(st.r * 1.6));
        ctx.fillRect(Math.round(sx), Math.round(sy), d, d);
      }
    }
    ctx.globalAlpha = 1;

    // 3. Periodic Shooting Stars / Meteors (only while planet mode is visible)
    if (!isOrbHiddenIdle) {
      this.nextMeteorIn -= dt;
      if (this.nextMeteorIn <= 0) {
        this.nextMeteorIn = 2.8 + Math.random() * 4.2;
        const fromLeft = Math.random() < 0.55;
        this.meteors.push({
          x: fromLeft ? Math.random() * this.width * 0.65 : this.width * (0.35 + Math.random() * 0.65),
          y: Math.random() * this.height * 0.4,
          vx: (fromLeft ? 1 : -1) * (420 + Math.random() * 280),
          vy: 190 + Math.random() * 140,
          len: 75 + Math.random() * 75,
          life: 1,
          color: Math.random() < 0.5 ? '#FB7299' : '#00AEEC',
        });
      }
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt * 1.15;
      if (m.life <= 0) {
        this.meteors.splice(i, 1);
        continue;
      }
      const mag = Math.hypot(m.vx, m.vy) || 1;
      const tx = m.x - (m.vx / mag) * m.len;
      const ty = m.y - (m.vy / mag) * m.len;
      const mg = ctx.createLinearGradient(m.x, m.y, tx, ty);
      mg.addColorStop(0, '#FFFFFF');
      mg.addColorStop(0.25, m.color);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalAlpha = Math.sin(m.life * Math.PI) * 0.85;
      ctx.strokeStyle = mg;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    this.orbOpacity += (this.targetOrbOpacity - this.orbOpacity) * Math.min(1, dt * 8);
    this.hoverEnergy += ((this.pointer.hovered || this.isCharging ? 1 : 0) - this.hoverEnergy) * Math.min(1, dt * 7);

    const desiredScale = this.isCharging ? 0.88 - chargeProgress * 0.14 : 1 + this.hoverEnergy * 0.06;
    this.orbScale += (desiredScale - this.orbScale) * Math.min(1, dt * 11);

    const chargeJitter = this.isCharging ? (this.chargeTier - 1) * 1.4 : 0;
    const targetOffX = this.isCharging
      ? (Math.random() - 0.5) * chargeJitter * 2
      : this.pointer.hovered
      ? (this.pointer.x - this.cx) * 0.1
      : 0;
    const targetOffY = this.isCharging
      ? (Math.random() - 0.5) * chargeJitter * 2
      : this.pointer.hovered
      ? (this.pointer.y - this.cy) * 0.1
      : Math.sin(this.time * 1.5) * 6;

    this.orbOffset.x += (targetOffX - this.orbOffset.x) * Math.min(1, dt * 12);
    this.orbOffset.y += (targetOffY - this.orbOffset.y) * Math.min(1, dt * 12);

    const ox = this.cx + this.orbOffset.x;
    const oy = this.cy + this.orbOffset.y;

    const stageAccent = WORLD_STAGES[this.worldLevel]?.accent || '#6366F1';
    const tierCol = this.isCharging ? CHARGE_TIER_COLORS[this.chargeTier - 1] : stageAccent;

    // Localized backdrop aura around planet only when planet is visible
    if (this.orbOpacity > 0.02) {
      const auraR = this.orbRadius * 1.95;
      const aura = ctx.createRadialGradient(ox, oy, 8, ox, oy, auraR);
      aura.addColorStop(0, `${tierCol}${this.isCharging ? '24' : '15'}`);
      aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(ox - auraR, oy - auraR, auraR * 2, auraR * 2);
    }

    // Draw Pixel-Art Evolving World + Orbital Pixel Rings
    if (this.orbOpacity > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.orbOpacity;

      // Subtle crisp pixel-style orbital rings behind the pixel planet
      ctx.save();
      ctx.translate(ox, oy);
      const astroR1 = this.orbRadius * 1.24;
      const astroR2 = this.orbRadius * 1.56;

      ctx.save();
      ctx.rotate(this.time * 0.08);
      ctx.strokeStyle = 'rgba(0, 174, 236, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, astroR2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let n = 0; n < 3; n++) {
        const na = (n * Math.PI * 2) / 3;
        ctx.fillStyle = n === 0 ? '#FB7299' : '#00AEEC';
        ctx.fillRect(Math.round(Math.cos(na) * astroR2) - 3, Math.round(Math.sin(na) * astroR2) - 3, 6, 6);
      }
      ctx.restore();

      ctx.save();
      ctx.rotate(-this.time * 0.14);
      ctx.strokeStyle = 'rgba(251, 114, 153, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, astroR1, 0.25, 1.85);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0, 174, 236, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, astroR1, Math.PI + 0.25, Math.PI + 1.85);
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Orbiting pixel motes (square pixel blocks!)
      const speedMult = this.isCharging ? 2.5 + this.chargeTier * 1.4 : 1 + this.hoverEnergy * 1.4;
      const pullFactor = this.isCharging ? 1 - chargeProgress * 0.42 : 1;
      const moteCount = Math.min(this.motes.length, 10 + this.worldLevel * 2);
      for (let i = 0; i < moteCount; i++) {
        const m = this.motes[i];
        m.angle += m.speed * speedMult * dt;
        const d = m.dist * 0.85 * pullFactor;
        const mx = ox + Math.cos(m.angle) * d * Math.cos(m.rot) - Math.sin(m.angle) * d * m.tilt * Math.sin(m.rot);
        const my = oy + Math.cos(m.angle) * d * Math.sin(m.rot) + Math.sin(m.angle) * d * m.tilt * Math.cos(m.rot);
        const s = Math.max(3, Math.round(m.size * 1.6));
        ctx.fillStyle = this.isCharging ? tierCol : i % 2 === 0 ? `rgba(251, 114, 153, ${m.alpha})` : `rgba(0, 174, 236, ${m.alpha})`;
        ctx.fillRect(Math.round(mx - s / 2), Math.round(my - s / 2), s, s);
      }

      // Crisp 64x64 Animated Minecraft + Pokémon Pixel Art World Sprite!
      const vitBoost = this.vitalityTimer > 0 ? 1 + Math.sin(this.time * 22) * 0.045 : 1;
      const vitTime = this.vitalityTimer > 0 ? this.time * 2.4 : this.time;
      const pixelDisplaySize = Math.round(this.orbRadius * 2.35 * this.orbScale * vitBoost);
      this.pixelWorld.draw(ctx, ox, oy, pixelDisplaySize, this.worldLevel, vitTime);

      // High-tier (SR / SSR / UR) temporary Planet Vitality Overdrive Aura Rings!
      if (this.vitalityTimer > 0) {
        this.vitalityTimer = Math.max(0, this.vitalityTimer - dt);
        const vAlpha = Math.min(1, this.vitalityTimer * 1.2);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(this.time * (this.vitalityRarity === 'UR' ? 3.4 : 2.2));
        ctx.globalAlpha = vAlpha * 0.85;
        ctx.lineWidth = this.vitalityRarity === 'UR' ? 4 : 3;
        ctx.strokeStyle =
          this.vitalityRarity === 'UR' ? '#FB7299' : this.vitalityRarity === 'SSR' ? '#F59E0B' : '#A855F7';
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, this.orbRadius * 1.22, 0, Math.PI * 2);
        ctx.stroke();
        if (this.vitalityRarity === 'SSR' || this.vitalityRarity === 'UR') {
          ctx.rotate(-this.time * 4.1);
          ctx.strokeStyle = this.vitalityRarity === 'UR' ? '#00AEEC' : '#FDE047';
          ctx.beginPath();
          ctx.arc(0, 0, this.orbRadius * 1.38, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Hold-to-Draw Pulsing Aura Ring Overlay
      if (this.isCharging) {
        const pulse = 1 + Math.sin(this.time * 16) * 0.05;
        const ringR = this.orbRadius * 1.16 * pulse;
        ctx.strokeStyle = `${tierCol}cc`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(ox, oy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (this.holdDrawCount > 0) {
          ctx.fillStyle = '#FB7299';
          ctx.font = '800 20px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 4;
          ctx.strokeText(`✦ ×${this.holdDrawCount}`, ox, oy - this.orbRadius * 1.24);
          ctx.fillText(`✦ ×${this.holdDrawCount}`, ox, oy - this.orbRadius * 1.24);
        }
      }

      ctx.restore();
    }

    // Burst Layers (source-over so particles & pixel blocks pop vividly on pure white!)
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    // Trigger delayed Planet Vitality Impacts right as soaring streams arrive!
    for (let i = this.pendingImpacts.length - 1; i >= 0; i--) {
      const imp = this.pendingImpacts[i];
      imp.delay -= dt;
      if (imp.delay <= 0) {
        this.pendingImpacts.splice(i, 1);
        this._detonateFeedImpact(imp.rarity, imp.expGained);
      }
    }

    // Update & render glowing EXP feed wisps flying UP into the World!
    for (let i = this.feedWisps.length - 1; i >= 0; i--) {
      const wisp = this.feedWisps[i];
      const prevT = Math.max(0, wisp.t);
      wisp.t += wisp.speed * dt;
      if (wisp.t < 0) continue;
      if (wisp.t >= 1) {
        this.feedWisps.splice(i, 1);
        continue;
      }
      const u = 1 - wisp.t;
      const wx = u * u * wisp.sx + 2 * u * wisp.t * wisp.cpx + wisp.t * wisp.t * ox;
      const wy = u * u * wisp.sy + 2 * u * wisp.t * wisp.cpy + wisp.t * wisp.t * oy;
      if (wisp.hasTail) {
        const pu = 1 - Math.max(0, prevT - 0.06);
        const pt = Math.max(0, prevT - 0.06);
        const px = pu * pu * wisp.sx + 2 * pu * pt * wisp.cpx + pt * pt * ox;
        const py = pu * pu * wisp.sy + 2 * pu * pt * wisp.cpy + pt * pt * oy;
        ctx.save();
        ctx.globalAlpha = Math.sin(wisp.t * Math.PI) * 0.75;
        ctx.strokeStyle = wisp.color;
        ctx.lineWidth = wisp.size * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(wx, wy);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = wisp.color;
      ctx.globalAlpha = Math.sin(wisp.t * Math.PI);
      const s = Math.max(3, Math.round(wisp.size * (1.3 - wisp.t * 0.4)));
      ctx.fillRect(Math.round(wx - s / 2), Math.round(wy - s / 2), s, s);
    }

    // Update & render glowing tarot cards arcing gracefully from orb to bottom 5-card hand!
    for (let i = this.flyingCards.length - 1; i >= 0; i--) {
      const fc = this.flyingCards[i];
      fc.t += fc.speed * dt;
      if (fc.t >= 1) {
        this.flyingCards.splice(i, 1);
        continue;
      }
      const p = fc.t;
      const u = 1 - p;
      const x = u * u * fc.sx + 2 * u * p * fc.cpx + p * p * fc.tx;
      const y = u * u * fc.sy + 2 * u * p * fc.cpy + p * p * fc.ty;
      const scale = Math.sin(p * Math.PI) * 0.85 + 0.35;
      const alpha = p < 0.85 ? 0.95 : (1 - p) / 0.15;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(fc.spin * (1 - p * 0.65));
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;

      const cw = 32;
      const ch = 54;
      ctx.fillStyle = '#262B44';
      ctx.fillRect(-cw / 2 - 2, -ch / 2 - 2, cw + 4, ch + 4);
      ctx.fillStyle = fc.color;
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-cw / 2 + 3, -ch / 2 + 3, cw - 6, ch - 6);
      // Inner pixel star crest
      this._drawStar(ctx, 0, 0, 7, fc.color, alpha);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (let i = this.rays.length - 1; i >= 0; i--) {
      const ray = this.rays[i];
      ray.life -= ray.decay * dt;
      if (ray.life <= 0) {
        this.rays.splice(i, 1);
        continue;
      }
      ray.angle += ray.spin * dt;
      ray.length += (ray.maxLength - ray.length) * Math.min(1, dt * 11);
      ctx.save();
      ctx.translate(ray.x, ray.y);
      ctx.rotate(ray.angle);
      const rg = ctx.createLinearGradient(0, 0, ray.length, 0);
      rg.addColorStop(0, `${ray.color}88`);
      rg.addColorStop(0.5, `${ray.color}22`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = ray.life * 0.65;
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, -ray.width * 0.15);
      ctx.lineTo(ray.length, -ray.width);
      ctx.lineTo(ray.length, ray.width);
      ctx.lineTo(0, ray.width * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      if (sw.delay > 0) {
        sw.delay -= dt;
        continue;
      }
      sw.age += dt;
      const p = sw.age / sw.duration;
      if (p >= 1) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - p, 3);
      const curR = sw.r + (sw.maxR - sw.r) * ease;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, curR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const prevX = p.x;
      const prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.vy -= 18 * dt;

      if (p.kind === 'star') {
        const twinkle = 0.65 + 0.35 * Math.sin(this.time * 16 + p.twinklePhase);
        this._drawStar(ctx, p.x, p.y, p.size * twinkle, p.color, p.life);
      } else if (p.kind === 'comet') {
        ctx.save();
        ctx.globalAlpha = p.life * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prevX - p.vx * 0.032, prevY - p.vy * 0.032);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = p.life * 0.85;
        ctx.fillStyle = p.color;
        const ps = Math.max(3, Math.round(p.size * (0.5 + p.life * 0.6)));
        ctx.fillRect(Math.round(p.x - ps / 2), Math.round(p.y - ps / 2), ps, ps);
        ctx.restore();
      }
    }

    // Floating Pixel Vitality Callout Popups (+20 .. ✦ UR +1200 活力！！)
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= ft.decay * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.92, dt * 60);
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = `800 ${ft.size}px 'DotGothic16', 'Silkscreen', 'Zpix', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    if (this.flashAlpha > 0.005) {
      this.flashAlpha *= Math.pow(0.08, dt);
      const fg = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(this.width, this.height) * 0.65);
      fg.addColorStop(0, this.flashColor);
      fg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
    ctx.restore();
  }
}
