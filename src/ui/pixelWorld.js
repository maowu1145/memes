// 64x64 Animated Minecraft + Pokémon Style Pixel Art World Renderer (Lv.0 -> Lv.11)
// Renders crisp integer-scaled 2D pixel sprites with authentic outlines, Bayer dithering, and animated pixel frames.

const GRID = 64;
const CX = 32;
const CY = 32;

// Deterministic hash for pixel textures (craters, continents, trees, stars)
function hash2(x, y, seed = 1) {
  let n = Math.imul(x + 37, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Smooth value noise on pixel grid for continents & clouds
function valueNoise(x, y, scale, seed) {
  const sx = x / scale;
  const sy = y / scale;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// 2x2 Bayer dither threshold for authentic 16-bit pixel shading
function bayer2(x, y) {
  const m = [
    [0.0, 0.5],
    [0.75, 0.25],
  ];
  return m[y & 1][x & 1];
}

export class PixelWorldRenderer {
  constructor() {
    this.off = document.createElement('canvas');
    this.off.width = GRID;
    this.off.height = GRID;
    this.octx = this.off.getContext('2d');
    this.octx.imageSmoothingEnabled = false;
    this.lastKey = '';
  }

  _px(x, y, color) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= GRID || iy < 0 || iy >= GRID) return;
    this.octx.fillStyle = color;
    this.octx.fillRect(ix, iy, 1, 1);
  }

  _star(x, y, color, big = false) {
    this._px(x, y, '#FFFFFF');
    this._px(x - 1, y, color);
    this._px(x + 1, y, color);
    this._px(x, y - 1, color);
    this._px(x, y + 1, color);
    if (big) {
      this._px(x - 2, y, color);
      this._px(x + 2, y, color);
      this._px(x, y - 2, color);
      this._px(x, y + 2, color);
    }
  }

  _miniSphere(cx, cy, r, palette, outline = '#262B44') {
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist > r + 0.65) continue;
        const x = Math.round(cx + dx);
        const y = Math.round(cy + dy);
        if (dist > r - 0.35) {
          this._px(x, y, outline);
        } else {
          // Top-left sunlight shading with pixel dithering
          const light = (-dx * 0.65 - dy * 0.75) / Math.max(1, r);
          const shade = light + (bayer2(x, y) - 0.375) * 0.35;
          const col =
            shade > 0.38
              ? palette[0]
              : shade > -0.15
              ? palette[1]
              : shade > -0.58
              ? palette[2]
              : palette[3] || palette[2];
          this._px(x, y, col);
        }
      }
    }
  }

  _drawPlanetRings(frame, behind, rPlanet, tiltY, rInner, rOuter, colA, colB) {
    const octx = this.octx;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const dx = x - CX;
        const dy = y - CY;
        // Slight tilt rotation (-18 deg)
        const cosA = 0.951;
        const sinA = -0.309;
        const rx = dx * cosA - dy * sinA;
        const ry = (dx * sinA + dy * cosA) / tiltY;
        const dist = Math.hypot(rx, ry);
        if (dist < rInner || dist > rOuter) continue;

        const isBack = ry < 0;
        if (behind !== isBack) continue;

        // If behind planet, skip pixels occluded by planet sphere
        if (isBack && Math.hypot(dx, dy) < rPlanet - 0.3) continue;

        // Crisp 1px outer/inner outline + banded pastel shimmer
        if (dist < rInner + 0.9 || dist > rOuter - 0.9) {
          octx.fillStyle = '#334155';
        } else {
          const band = Math.floor((dist - rInner) * 1.15);
          const sparkle = (x + y + frame) % 11 === 0;
          octx.fillStyle = sparkle ? '#FFFFFF' : band % 2 === 0 ? colA : colB;
        }
        octx.fillRect(x, y, 1, 1);
      }
    }
  }

  _renderFrame(lv, frame) {
    const ctx = this.octx;
    ctx.clearRect(0, 0, GRID, GRID);

    // ================= LV.11: GRAND 4-ARM PIXEL SPIRAL GALAXY =================
    if (lv >= 11) {
      const rot = frame * 0.14;
      for (let y = 2; y < GRID - 2; y++) {
        for (let x = 2; x < GRID - 2; x++) {
          const dx = x - CX;
          const dy = (y - CY) * 1.42; // tilted disk
          const dist = Math.hypot(dx, dy);
          if (dist > 29) continue;

          const angle = Math.atan2(dy, dx) - rot;
          const spiral = Math.sin(angle * 4 - dist * 0.38);
          const armStrength = spiral * (1 - dist / 30);
          const dither = bayer2(x, y) * 0.25;

          if (dist < 5.5) {
            this._px(x, y, dist < 2.6 ? '#FFFFFF' : '#FEF08A');
          } else if (armStrength + dither > 0.36) {
            const band = Math.floor(angle * 2 + dist * 0.2) & 3;
            const col =
              dist < 10
                ? '#FDE047'
                : band === 0
                ? '#FB7299'
                : band === 1
                ? '#00AEEC'
                : band === 2
                ? '#A855F7'
                : '#F472B6';
            this._px(x, y, col);
          } else if (armStrength + dither > 0.16 && dist < 24) {
            this._px(x, y, dist % 2 < 1 ? '#FBCFE8' : '#BAE6FD');
          }
        }
      }
      // Crisp pixel outline stars & diamond glints
      const starCoords = [
        [12, 16, '#FB7299', true],
        [52, 18, '#00AEEC', true],
        [16, 48, '#A855F7', false],
        [50, 46, '#F59E0B', true],
        [32, 10, '#00AEEC', false],
        [30, 54, '#FB7299', false],
      ];
      starCoords.forEach(([sx, sy, col, big], idx) => {
        if ((frame + idx) % 3 !== 0) this._star(sx, sy, col, big);
      });
      return;
    }

    // ================= LV.10: PASTEL PIXEL NEBULA & STAR CLUSTER =================
    if (lv === 10) {
      for (let y = 4; y < GRID - 4; y++) {
        for (let x = 4; x < GRID - 4; x++) {
          const dx = x - CX;
          const dy = y - CY;
          const dist = Math.hypot(dx, dy);
          if (dist > 27) continue;
          const n1 = valueNoise(x + frame * 0.25, y, 9, 41);
          const n2 = valueNoise(x, y - frame * 0.2, 6, 83);
          const density = (1 - dist / 27) * 0.85 + n1 * 0.45 + n2 * 0.25 - 0.55;
          const d = density + (bayer2(x, y) - 0.35) * 0.18;
          if (d < 0.12) continue;

          if (d < 0.22) {
            this._px(x, y, '#4C1D95'); // subtle dark pixel contour
          } else if (n1 > 0.6) {
            this._px(x, y, d > 0.55 ? '#FDE047' : '#FB7299');
          } else if (n2 > 0.52) {
            this._px(x, y, d > 0.55 ? '#E0F2FE' : '#00AEEC');
          } else {
            this._px(x, y, d > 0.5 ? '#E9D5FF' : '#A855F7');
          }
        }
      }
      // Twinkling baby stars inside the pixel nebula
      const cluster = [
        [32, 30, '#FDE047', true],
        [23, 25, '#FB7299', false],
        [41, 24, '#00AEEC', true],
        [27, 40, '#A855F7', false],
        [39, 39, '#FDE047', false],
        [15, 19, '#00AEEC', false],
        [49, 44, '#FB7299', false],
      ];
      cluster.forEach(([sx, sy, col, big], i) => {
        this._star(sx, sy, col, big && (frame + i) % 2 === 0);
      });
      return;
    }

    // ================= LV.8 & LV.9: PIXEL SOLAR SYSTEM DIORAMA =================
    if (lv === 8 || lv === 9) {
      const orbits = lv === 9 ? [13, 19, 25] : [14, 22];
      // Dotted pixel orbital tracks
      orbits.forEach((or, oi) => {
        const steps = or * 4;
        for (let i = 0; i < steps; i += 2) {
          const a = (i / steps) * Math.PI * 2;
          const ox = CX + Math.cos(a) * or;
          const oy = CY + Math.sin(a) * or * 0.62;
          this._px(ox, oy, oi % 2 === 0 ? '#BAE6FD' : '#FBCFE8');
        }
      });

      const drawCentralSun = () => {
        const sunR = 7;
        this._miniSphere(CX, CY, sunR, ['#FFFBEB', '#FDE047', '#F59E0B', '#EA580C'], '#7C2D12');
        const flareDirs = [
          [0, -9],
          [0, 9],
          [-9, 0],
          [9, 0],
          [-7, -7],
          [7, -7],
          [-7, 7],
          [7, 7],
        ];
        flareDirs.forEach(([fx, fy], idx) => {
          if ((frame + idx) % 2 === 0) {
            this._px(CX + fx, CY + fy, '#FDE047');
          }
        });
      };

      // Orbiting pixel planets sorted by 3D depth (back half behind Sun, front half in front of Sun)
      const planets =
        lv === 9
          ? [
              { r: 13, speed: 0.22, phase: 0.4, size: 3, pal: ['#FDA4AF', '#FB7299', '#BE185D'] },
              { r: 19, speed: 0.16, phase: 2.1, size: 4, pal: ['#6EE7B7', '#10B981', '#047857'] },
              { r: 19, speed: 0.16, phase: 5.0, size: 3, pal: ['#7DD3FC', '#00AEEC', '#0369A1'] },
              { r: 25, speed: 0.11, phase: 1.1, size: 4, pal: ['#E9D5FF', '#A855F7', '#6B21A8'], ring: true },
              { r: 25, speed: 0.11, phase: 4.2, size: 3, pal: ['#FDE68A', '#F59E0B', '#B45309'] },
            ]
          : [
              { r: 14, speed: 0.2, phase: 0.6, size: 3, pal: ['#FDA4AF', '#FB7299', '#BE185D'] },
              { r: 22, speed: 0.14, phase: 2.8, size: 4, pal: ['#7DD3FC', '#00AEEC', '#0369A1'] },
              { r: 22, speed: 0.14, phase: 5.4, size: 3, pal: ['#6EE7B7', '#10B981', '#047857'] },
            ];

      const positioned = planets
        .map((p) => {
          const a = frame * p.speed + p.phase;
          return {
            ...p,
            px: CX + Math.cos(a) * p.r,
            py: CY + Math.sin(a) * p.r * 0.62,
          };
        })
        .sort((a, b) => a.py - b.py);

      const drawOrbitPlanet = (p) => {
        this._miniSphere(p.px, p.py, p.size, p.pal);
        if (p.ring) {
          for (let rx = -6; rx <= 6; rx++) {
            if (Math.abs(rx) > 3) this._px(p.px + rx, p.py + Math.round(rx * 0.25), '#F9A8D4');
          }
        }
      };

      positioned.filter((p) => p.py < CY).forEach(drawOrbitPlanet);
      drawCentralSun();
      positioned.filter((p) => p.py >= CY).forEach(drawOrbitPlanet);

      // Lv.9 cute pixel comet with sparkling tail
      if (lv === 9) {
        const ca = -frame * 0.22 + 0.9;
        const cx2 = CX + Math.cos(ca) * 28;
        const cy2 = CY + Math.sin(ca) * 19;
        this._star(cx2, cy2, '#00AEEC', false);
        this._px(cx2 - Math.cos(ca - 0.3) * 3, cy2 - Math.sin(ca - 0.3) * 2, '#7DD3FC');
        this._px(cx2 - Math.cos(ca - 0.5) * 5, cy2 - Math.sin(ca - 0.5) * 3, '#FB7299');
      }
      return;
    }

    // ================= LV.0 -> LV.7: PIXEL PLANET SPHERE + MINECRAFT/POKÉMON DETAILS =================
    const r = lv >= 6 ? 15 : 18;
    const spin = frame * 0.42;

    // Precompute 3D tilted orbital position & front/back depth for Lv.4/Lv.5 Moon and Lv.7 Companion Sun
    const ma = frame * 0.19;
    const mOrbX = Math.cos(ma) * 25;
    const mOrbY = Math.sin(ma) * 8.5; // < 0 = far side (behind Earth), >= 0 = near side (in front of Earth)
    const moonX = CX + mOrbX * 0.961 - mOrbY * -0.276;
    const moonY = CY + mOrbX * -0.276 + mOrbY * 0.961;
    const moonBehind = mOrbY < 0;

    const ba = -frame * 0.15 + 0.8;
    const bOrbX = Math.cos(ba) * 23;
    const bOrbY = Math.sin(ba) * 10;
    const compX = CX + bOrbX * 0.951 - bOrbY * -0.309;
    const compY = CY + bOrbX * -0.309 + bOrbY * 0.951;
    const compBehind = bOrbY < 0;

    const drawMoon = () => {
      this._miniSphere(moonX, moonY, 4, ['#F8FAFC', '#E2E8F0', '#94A3B8'], '#334155');
    };

    const drawCompanionSun = () => {
      for (let s = 1; s <= 3; s++) {
        const t = s / 4;
        const sx = CX + (compX - CX) * t;
        const sy = CY + (compY - CY) * t + Math.sin(frame + s) * 1.5;
        this._px(sx, sy, s % 2 === 0 ? '#FB7299' : '#FDE047');
      }
      this._miniSphere(compX, compY, 5, ['#FFFBEB', '#FDE047', '#F59E0B'], '#9A3412');
    };

    // Draw far-side orbiting bodies BEFORE the planet sphere so the planet naturally occludes them!
    if ((lv === 4 || lv === 5) && moonBehind) {
      drawMoon();
    }
    if (lv === 7 && compBehind) {
      drawCompanionSun();
    }

    // Back half of planetary rings for Lv.6 & Lv.7
    if (lv === 6 || lv === 7) {
      this._drawPlanetRings(frame, true, r, 0.36, r + 4, r + 11, '#F9A8D4', '#7DD3FC');
    }

    // Polar Aurora crown above Lv.5 planet
    if (lv === 5) {
      for (let ax = -11; ax <= 11; ax++) {
        const wave = Math.round(Math.sin(ax * 0.35 + frame * 0.5) * 1.5);
        const ay = CY - r - 5 + wave;
        this._px(CX + ax, ay, (ax + frame) % 3 === 0 ? '#00AEEC' : '#FB7299');
        this._px(CX + ax, ay - 1, (ax + frame) % 2 === 0 ? '#BAE6FD' : '#FBCFE8');
      }
    }

    // Main Pixel Planet Sphere (64x64 pixel-by-pixel with crisp 1px dark outline + dithering)
    for (let y = CY - r - 1; y <= CY + r + 1; y++) {
      for (let x = CX - r - 1; x <= CX + r + 1; x++) {
        const dx = x - CX;
        const dy = y - CY;
        const dist = Math.hypot(dx, dy);
        if (dist > r + 0.65) continue;

        // Crisp 1px Pokémon-style dark pixel outline
        if (dist > r - 0.45) {
          this._px(x, y, '#262B44');
          continue;
        }

        // Top-left sunlight factor + Bayer 2x2 pixel dithering
        const light = (-dx * 0.62 - dy * 0.72) / r;
        const shade = light + (bayer2(x, y) - 0.375) * 0.28;
        const lon = x + spin;

        let col = '#94A3B8';

        if (lv === 0) {
          // Lv.0: Minecraft Stone & Sandstone Barren Planet with blocky pixel craters
          const crater1 = Math.hypot(dx + 6, dy + 4) < 4.2;
          const crater2 = Math.hypot(dx - 7, dy - 3) < 3.5;
          const crater3 = Math.hypot(dx + 1, dy - 8) < 2.8;
          const crack = Math.abs(dx - dy * 0.6 + Math.sin(dy * 0.4) * 2) < 0.75 && dy > -6;
          if (crack) {
            col = '#475569';
          } else if (crater1 || crater2 || crater3) {
            col = shade > 0.1 ? '#94A3B8' : '#64748B';
          } else {
            col = shade > 0.42 ? '#E2E8F0' : shade > -0.1 ? '#CBD5E1' : shade > -0.52 ? '#94A3B8' : '#64748B';
          }
        } else if (lv === 1) {
          // Lv.1: Obsidian-Basalt Planet with animated Minecraft Lava Fissures!
          const n = valueNoise(lon * 0.85, y * 0.85, 5.5, 19);
          const isLava = Math.abs(n - 0.5) < 0.065;
          if (isLava) {
            const pulse = (x + y + frame) % 3 === 0;
            col = pulse ? '#FEF08A' : '#FB923C';
          } else {
            col = shade > 0.38 ? '#64748B' : shade > -0.12 ? '#475569' : shade > -0.52 ? '#334155' : '#1E293B';
          }
        } else if (lv === 2) {
          // Lv.2: Sky-Blue Atmosphere Planet + Drifting White Pixel Clouds
          const cloud = valueNoise(lon * 1.15, y * 1.35, 6.5, 27) > 0.61;
          if (cloud) {
            col = shade > -0.2 ? '#FFFFFF' : '#E0F2FE';
          } else {
            col = shade > 0.42 ? '#BAE6FD' : shade > -0.12 ? '#38BDF8' : shade > -0.52 ? '#00AEEC' : '#0284C7';
          }
        } else if (lv === 3) {
          // Lv.3: Crystal Turquoise Ocean Planet + Snowy Ice Caps + Wave Glints
          const isPole = Math.abs(dy) > r * 0.76;
          const waveGlint = hash2(Math.floor(lon), y, 31) > 0.94 && (frame + x) % 2 === 0;
          if (isPole) {
            col = shade > -0.25 ? '#FFFFFF' : '#BAE6FD';
          } else if (waveGlint) {
            col = '#E0F2FE';
          } else {
            col = shade > 0.4 ? '#38BDF8' : shade > -0.1 ? '#00AEEC' : shade > -0.52 ? '#0284C7' : '#1D4ED8';
          }
        } else if (lv === 4 || lv === 5) {
          // Lv.4 & Lv.5: Minecraft-Grass Emerald Continents + Sapphire Ocean + Tiny Trees / Cities!
          const landN = valueNoise(lon * 0.85, y * 0.85, 8.5, 53);
          const isPole = Math.abs(dy) > r * 0.82;
          const isCloud = valueNoise(lon * 1.3 + 12, y * 1.4, 6.0, 71) > 0.72;
          if (isCloud) {
            col = '#FFFFFF';
          } else if (isPole) {
            col = shade > -0.2 ? '#FFFFFF' : '#E0F2FE';
          } else if (landN > 0.5) {
            // Emerald Minecraft Grass Continent!
            const isSakura = lv === 5 && valueNoise(lon, y, 4.5, 97) > 0.68;
            const isCityLight = lv === 5 && hash2(Math.floor(lon), y, 61) > 0.9 && landN > 0.56;
            if (isCityLight) {
              col = (frame + x) % 2 === 0 ? '#FEF08A' : '#F59E0B';
            } else if (isSakura) {
              col = shade > 0 ? '#F9A8D4' : '#FB7299';
            } else {
              col = shade > 0.35 ? '#86EFAC' : shade > -0.15 ? '#22C55E' : shade > -0.55 ? '#16A34A' : '#15803D';
            }
          } else {
            col = shade > 0.38 ? '#38BDF8' : shade > -0.12 ? '#00AEEC' : shade > -0.52 ? '#0284C7' : '#1E40AF';
          }
        } else {
          // Lv.6 & Lv.7: Jewel-like Pastel Sky-Blue & Amethyst Ringed Planet
          const band = Math.sin(dy * 0.48 + valueNoise(lon, y, 7, 11) * 1.6);
          if (band > 0.35) {
            col = shade > 0.25 ? '#FBCFE8' : shade > -0.25 ? '#F472B6' : '#DB2777';
          } else if (band < -0.3) {
            col = shade > 0.25 ? '#E9D5FF' : shade > -0.25 ? '#A855F7' : '#7E22CE';
          } else {
            col = shade > 0.3 ? '#BAE6FD' : shade > -0.2 ? '#00AEEC' : '#0369A1';
          }
        }

        // Crisp 1px top-left glossy anime highlight pixel cluster
        if (dx === -Math.round(r * 0.42) && dy === -Math.round(r * 0.42)) {
          col = '#FFFFFF';
        }

        this._px(x, y, col);
      }
    }

    // Front half of planetary rings for Lv.6 & Lv.7
    if (lv === 6 || lv === 7) {
      this._drawPlanetRings(frame, false, r, 0.36, r + 4, r + 11, '#F9A8D4', '#7DD3FC');
    }

    // Draw near-side orbiting Moon (Lv.4 & Lv.5) and Companion Sun (Lv.7) IN FRONT OF the planet!
    if ((lv === 4 || lv === 5) && !moonBehind) {
      drawMoon();
    }
    if (lv === 7 && !compBehind) {
      drawCompanionSun();
    }

    // Floating pixel sparkles around every planet (Pokémon shiny sprite vibe!)
    const glintColor = lv === 0 ? '#94A3B8' : lv === 1 ? '#FB923C' : lv % 2 === 0 ? '#00AEEC' : '#FB7299';
    if (frame % 2 === 0) {
      this._star(10, 14, glintColor, false);
      this._star(53, 49, '#FDE047', false);
    } else {
      this._star(54, 15, glintColor, false);
      this._star(11, 50, '#FB7299', false);
    }
  }

  /**
   * Draws the crisp 64x64 pixel-art world centered at (ox, oy) at the requested display size.
   */
  draw(ctx, ox, oy, displaySize, lv, time) {
    const frame = Math.floor(time * 4.5); // crisp ~4.5fps retro pixel sprite & orbital animation!
    const key = `${lv}_${frame}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this._renderFrame(lv, frame);
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const drawSize = Math.round(displaySize);
    ctx.drawImage(this.off, Math.round(ox - drawSize / 2), Math.round(oy - drawSize / 2), drawSize, drawSize);
    ctx.restore();
  }
}
