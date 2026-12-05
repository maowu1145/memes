/**
 * Authentic 8-Bit Famicom / NES APU Chiptune Sound Engine (红白机风格音效)
 * Uses pure square pulse waves, triangle bass, stepped discrete pitch notes,
 * and 8-bit quantized noise bursts — zero smooth sine waves.
 */

import { BGM_TRACKS } from './bgmTracks.js';

const BGM_STORAGE_KEY = 'trivia_bgm_track_v1';
const BGM_MODE_STORAGE_KEY = 'trivia_bgm_loop_mode_v1'; // 'playlist' (5-track cycle) | 'single'

// MIDI-style note name -> Hz helper for Famicom sequencer
const NOTE_SEMITONES = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

function noteToFreq(name) {
  if (!name || name === '_' || name === '~') return 0;
  const m = /^([A-G][b#]?)(\d)$/.exec(name);
  if (!m) return 0;
  const semi = NOTE_SEMITONES[m[1]];
  const oct = Number(m[2]);
  const midi = (oct + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.noiseBuffer = null;
    this.pulse25Wave = null;
    this.pulse12Wave = null;
    this.bgmBus = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmNextTime = 0;
    this.bgmPlaying = false;
    this.bgmTrackId = (() => {
      try {
        return localStorage.getItem(BGM_STORAGE_KEY) || 'sunny';
      } catch {
        return 'sunny';
      }
    })();
    this.bgmLoopMode = (() => {
      try {
        return localStorage.getItem(BGM_MODE_STORAGE_KEY) || 'playlist';
      } catch {
        return 'playlist';
      }
    })();
    this.bgmLoopsCompleted = 0;
    this.bgmListeners = new Set();
  }

  _ensureCtx(allowForBgm = false) {
    if (!this.enabled && !allowForBgm) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.ctx.addEventListener('statechange', () => {
        if (this.ctx && this.ctx.state === 'running' && this.bgmPlaying && this.bgmTrackId !== 'off') {
          this.bgmNextTime = Math.max(this.ctx.currentTime + 0.02, this.bgmNextTime);
          this._scheduleBgm();
        }
      });
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer) {
      // Classic NES LFSR-like stepped 8-bit noise buffer
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.25);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let hold = 0;
      for (let i = 0; i < len; i++) {
        if (i % 6 === 0) hold = Math.random() > 0.5 ? 0.8 : -0.8;
        data[i] = hold;
      }
      this.noiseBuffer = buf;
    }
    if (!this.pulse25Wave) {
      // Authentic Famicom 25% & 12.5% duty-cycle pulse waves (sweet, woody, never harsh!)
      const n = 32;
      const real25 = new Float32Array(n);
      const imag25 = new Float32Array(n);
      const real12 = new Float32Array(n);
      const imag12 = new Float32Array(n);
      for (let k = 1; k < n; k++) {
        imag25[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
        imag12[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.125);
      }
      this.pulse25Wave = this.ctx.createPeriodicWave(real25, imag25);
      this.pulse12Wave = this.ctx.createPeriodicWave(real12, imag12);
    }
    if (!this.bgmBus) {
      // Highpass cuts ear-fatiguing sub-bass rumble (<185Hz); lowpass keeps highs sweet & warm
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 185;
      hp.Q.value = 0.5;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2650;
      lp.Q.value = 0.5;

      const master = this.ctx.createGain();
      master.gain.value = 0.58;
      hp.connect(lp).connect(master).connect(this.ctx.destination);
      this.bgmBus = hp;
    }
    return this.ctx;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  onBgmChange(fn) {
    this.bgmListeners.add(fn);
    return () => this.bgmListeners.delete(fn);
  }

  _emitBgmChange() {
    this.bgmListeners.forEach((fn) => fn(this.bgmTrackId, this.bgmLoopMode));
  }

  getBgmLoopMode() {
    return this.bgmLoopMode || 'playlist';
  }

  setBgmLoopMode(mode) {
    this.bgmLoopMode = mode === 'single' ? 'single' : 'playlist';
    try {
      localStorage.setItem(BGM_MODE_STORAGE_KEY, this.bgmLoopMode);
    } catch {
      // ignore
    }
    this._emitBgmChange();
  }

  getBgmTrackId() {
    return this.bgmTrackId || 'sunny';
  }

  getCurrentTrackMeta() {
    if (this.bgmTrackId === 'off') return null;
    return BGM_TRACKS.find((t) => t.id === this.bgmTrackId) || BGM_TRACKS[0];
  }

  setBgmTrack(trackId) {
    this.bgmTrackId = trackId || 'off';
    this.bgmLoopsCompleted = 0;
    try {
      localStorage.setItem(BGM_STORAGE_KEY, this.bgmTrackId);
    } catch {
      // ignore
    }
    this.stopBgm();
    this.bgmStep = 0;
    if (this.bgmTrackId !== 'off') {
      this.startBgm();
    }
    this._emitBgmChange();
  }

  unlockAudio() {
    const ctx = this._ensureCtx(true);
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (this.bgmTrackId !== 'off') {
            if (!this.bgmPlaying) {
              this.startBgm();
            } else {
              this.bgmNextTime = ctx.currentTime + 0.02;
              this._scheduleBgm();
            }
          }
        })
        .catch(() => {});
      // Play a 1-frame silent buffer inside the user gesture to unlock iOS WKWebView / Mobile Safari
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // ignore
      }
    } else if (this.bgmTrackId !== 'off' && !this.bgmPlaying) {
      this.startBgm();
    }
  }

  startBgm() {
    if (this.bgmTrackId === 'off') return;
    const ctx = this._ensureCtx(true);
    if (!ctx) return;
    if (this.bgmPlaying) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return;
    }
    this.bgmPlaying = true;
    this.bgmNextTime = ctx.currentTime + 0.03;
    if (ctx.state === 'running') {
      this._scheduleBgm();
    }
    if (this.bgmTimer) clearInterval(this.bgmTimer);
    this.bgmTimer = setInterval(() => this._scheduleBgm(), 80);
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _bgmPulseNote(ctx, wave, freq, start, duration, volume) {
    if (!freq || !this.bgmBus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.setValueAtTime(volume * 0.78, start + duration * 0.68);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain).connect(this.bgmBus);
    osc.start(start);
    osc.stop(start + duration + 0.015);
  }

  _bgmTriNote(ctx, freq, start, duration, volume) {
    if (!freq || !this.bgmBus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.setValueAtTime(volume * 0.82, start + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain).connect(this.bgmBus);
    osc.start(start);
    osc.stop(start + duration + 0.015);
  }

  _scheduleBgm() {
    if (!this.bgmPlaying || this.bgmTrackId === 'off' || !this.ctx) return;
    if (this.ctx.state === 'suspended') return;

    const track = this.getCurrentTrackMeta();
    if (!track) return;

    const stepDur = 60 / (track.bpm || 116) / 2;
    const totalSteps = track.melody.length;

    while (this.bgmNextTime < this.ctx.currentTime + 0.24) {
      const idx = this.bgmStep % totalSteps;
      const t = this.bgmNextTime;

      // 1. Lead Melody (25% pulse, bouncy staccato or held sustain '~')
      const mToken = track.melody[idx];
      if (mToken && mToken !== '_' && mToken !== '~') {
        let holdSteps = 1;
        while (idx + holdSteps < totalSteps && track.melody[idx + holdSteps] === '~') {
          holdSteps += 1;
        }
        const gate = holdSteps > 1 ? holdSteps * stepDur * 0.88 : stepDur * 0.68;
        this._bgmPulseNote(this.ctx, this.pulse25Wave, noteToFreq(mToken), t, gate, 0.026);
      }

      // 2. Twinkling Harmony Arpeggio (12.5% pulse, whisper-soft)
      const aToken = track.arp[idx % track.arp.length];
      if (aToken && aToken !== '_') {
        this._bgmPulseNote(this.ctx, this.pulse12Wave, noteToFreq(aToken), t, stepDur * 0.56, 0.012);
      }

      // 3. Light Plucked Mid-Register Triangle Bass (zero sub-bass ear pressure!)
      const bToken = track.bass[idx % track.bass.length];
      if (bToken && bToken !== '_') {
        this._bgmTriNote(this.ctx, noteToFreq(bToken), t, stepDur * 0.45, 0.016);
      }

      // 4. Optional whisper-light Famicom off-beat hi-hat tick
      if (track.shaker && idx % 2 === 1 && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(5200, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.005, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);
        src.connect(hp).connect(g).connect(this.bgmBus);
        src.start(t);
        src.stop(t + 0.03);
      }

      this.bgmNextTime += stepDur;
      const nextStep = this.bgmStep + 1;
      if (nextStep >= totalSteps) {
        this.bgmStep = 0;
        this.bgmLoopsCompleted += 1;
        // In 'playlist' mode, advance to the next of the 5 BGM tracks after 2 full passes (~55s)
        if (this.bgmLoopMode === 'playlist' && this.bgmLoopsCompleted >= 2) {
          this.bgmLoopsCompleted = 0;
          const curIdx = BGM_TRACKS.findIndex((tr) => tr.id === this.bgmTrackId);
          const nextTrack = BGM_TRACKS[(curIdx + 1) % BGM_TRACKS.length];
          if (nextTrack) {
            this.bgmTrackId = nextTrack.id;
            try {
              localStorage.setItem(BGM_STORAGE_KEY, this.bgmTrackId);
            } catch {
              // ignore
            }
            this._emitBgmChange();
            break;
          }
        }
      } else {
        this.bgmStep = nextStep;
      }
    }
  }

  // Helper: single crisp 8-bit note (square or triangle)
  _note(ctx, type, freq, start, duration, volume = 0.07) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.setValueAtTime(volume, start + 0.004);
    gain.gain.setValueAtTime(volume * 0.72, start + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  // Helper: short 8-bit noise snare/sparkle burst
  _noise(ctx, start, duration, volume = 0.045, hpFreq = 1800) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(hpFreq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(start);
    src.stop(start + duration + 0.01);
  }

  // Classic NES menu cursor blip (two crisp square steps)
  playTap() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._note(ctx, 'square', 880, now, 0.032, 0.045);
    this._note(ctx, 'square', 1318.51, now + 0.03, 0.04, 0.04);
  }

  // 5-Tier Escalating Planet Vitality Infusion SFX (N -> UR)
  playFeedRarity(rarity = 'N') {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (rarity === 'N') {
      // Tier 1 (N): Light, subtle 2-note 8-bit stardust droplet
      this._note(ctx, 'square', 659.25, now, 0.04, 0.042);
      this._note(ctx, 'square', 783.99, now + 0.038, 0.065, 0.045);
      return;
    }

    if (rarity === 'R') {
      // Tier 2 (R): Brisk 4-note azure rising triad + warm bass root
      const notes = [523.25, 659.25, 783.99, 1046.5];
      this._note(ctx, 'triangle', 261.63, now, 0.16, 0.065);
      notes.forEach((f, i) => {
        this._note(ctx, 'square', f, now + i * 0.042, i === 3 ? 0.14 : 0.045, 0.055);
      });
      return;
    }

    if (rarity === 'SR') {
      // Tier 3 (SR): Energetic dual-voice purple crystal power-up + sparkle burst
      this._noise(ctx, now + 0.16, 0.07, 0.045, 2400);
      this._note(ctx, 'triangle', 146.83, now, 0.12, 0.09);
      this._note(ctx, 'triangle', 293.66, now + 0.11, 0.2, 0.085);
      const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
      notes.forEach((f, i) => {
        const t = now + i * 0.045;
        this._note(ctx, 'square', f, t, i === 4 ? 0.22 : 0.05, 0.062);
        if (i >= 2) {
          this._note(ctx, 'triangle', f * 0.5, t, 0.12, 0.055);
        }
      });
      return;
    }

    if (rarity === 'SSR') {
      // Tier 4 (SSR): Heroic Golden Solar Fanfare — bass drop + rapid shimmering cascade + impact chord!
      this._noise(ctx, now, 0.06, 0.055, 1600);
      this._note(ctx, 'triangle', 196.0, now, 0.1, 0.12);
      this._note(ctx, 'triangle', 130.81, now + 0.1, 0.14, 0.12);
      this._note(ctx, 'triangle', 261.63, now + 0.24, 0.36, 0.11);

      const cascade = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98, 1975.53];
      cascade.forEach((f, i) => {
        const t = now + i * 0.036;
        const isEnd = i === cascade.length - 1;
        this._note(ctx, 'square', f, t, isEnd ? 0.36 : 0.042, isEnd ? 0.078 : 0.064);
        if (i % 2 === 1 || isEnd) {
          this._note(ctx, 'square', f * 0.75, t + 0.012, isEnd ? 0.32 : 0.04, 0.044);
        }
      });
      this._noise(ctx, now + 0.26, 0.14, 0.06, 2800);
      return;
    }

    // Tier 5 (UR): Grand 8-Bit Cosmic Miracle Symphony — timpani roll + 2-octave rainbow cascade + celestial echo!
    this._noise(ctx, now, 0.1, 0.07, 1200);
    this._noise(ctx, now + 0.28, 0.22, 0.075, 2600);
    this._note(ctx, 'triangle', 130.81, now, 0.11, 0.14);
    this._note(ctx, 'triangle', 196.0, now + 0.11, 0.11, 0.14);
    this._note(ctx, 'triangle', 261.63, now + 0.22, 0.52, 0.13);

    const miracle = [
      523.25, 659.25, 783.99, 1046.5,
      987.77, 1174.66, 1318.51, 1567.98,
      1318.51, 1567.98, 2093.0, 2637.02,
    ];
    miracle.forEach((f, i) => {
      const t = now + i * 0.035;
      const isLast = i === miracle.length - 1;
      this._note(ctx, 'square', f, t, isLast ? 0.48 : 0.042, isLast ? 0.085 : 0.068);
      if (i % 2 === 0 || isLast) {
        this._note(ctx, 'square', f * 0.5, t + 0.01, isLast ? 0.45 : 0.045, 0.048);
      }
    });
    // Shimmering stardust echo tail
    this._note(ctx, 'square', 2093.0, now + 0.52, 0.16, 0.042);
    this._note(ctx, 'square', 2637.02, now + 0.64, 0.24, 0.036);
  }

  // Classic Mario-Coin / Pokémon EXP-Gain 8-bit chime (rising by tier 1..5)
  playChargeStep(tier = 1) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pairs = [
      [783.99, 1046.5],   // G5 -> C6
      [880.0, 1174.66],   // A5 -> D6
      [987.77, 1318.51],  // B5 -> E6 (iconic Mario coin!)
      [1174.66, 1567.98], // D6 -> G6
      [1318.51, 2093.0],  // E6 -> C7
    ];
    const [f1, f2] = pairs[Math.min(4, Math.max(0, tier - 1))];
    this._note(ctx, 'square', f1, now, 0.055, 0.058);
    this._note(ctx, 'square', f2, now + 0.055, 0.14, 0.062);
    this._note(ctx, 'triangle', f1 * 0.5, now, 0.12, 0.05);
  }

  // Snappy 8-bit card pop / item-appear arpeggio
  playCardDeal(index = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const baseScale = [523.25, 587.33, 659.25, 783.99, 880.0];
    const root = baseScale[index % baseScale.length];
    this._note(ctx, 'square', root, now, 0.038, 0.05);
    this._note(ctx, 'square', root * 1.25, now + 0.036, 0.038, 0.052);
    this._note(ctx, 'square', root * 1.5, now + 0.072, 0.065, 0.055);
  }

  // Retro 8-bit pipe/pocket-store descending blip + tiny coin confirm
  playCollectSwoosh() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const steps = [1046.5, 880, 659.25, 523.25];
    steps.forEach((f, i) => {
      this._note(ctx, 'square', f, now + i * 0.028, 0.03, 0.042);
    });
    // Tiny landing 8-bit ping
    this._note(ctx, 'triangle', 1318.51, now + 0.12, 0.08, 0.055);
  }

  // Iconic 8-bit Famicom Gacha / Pokémon Fanfare scaled by rarity (N -> UR)
  playOrbBurst(rarity = 'R', count = 1) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 8-bit percussion pop + triangle bass thump
    this._noise(ctx, now, 0.075, 0.05, 1400);
    this._note(ctx, 'triangle', 196, now, 0.09, 0.11);
    this._note(ctx, 'triangle', 130.81, now + 0.085, 0.14, 0.1);

    // Classic 8-bit chiptune arpeggio melodies per rarity
    const melodies = {
      N: [523.25, 659.25, 783.99],
      R: [523.25, 659.25, 783.99, 1046.5],
      SR: [587.33, 739.99, 880.0, 1174.66, 1479.98],
      SSR: [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51],
      UR: [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0],
    };
    const notes = melodies[rarity] || melodies.R;
    const step = rarity === 'UR' || rarity === 'SSR' ? 0.055 : 0.05;

    notes.forEach((freq, i) => {
      const t = now + 0.02 + i * step;
      const isLast = i === notes.length - 1;
      const dur = isLast ? (rarity === 'UR' ? 0.34 : 0.22) : step * 0.95;
      this._note(ctx, 'square', freq, t, dur, isLast ? 0.07 : 0.058);
      // Harmony 2nd pulse channel an octave / fifth below for SSR & UR!
      if ((rarity === 'SSR' || rarity === 'UR' || count >= 5) && i % 2 === 0) {
        this._note(ctx, 'triangle', freq * 0.5, t, dur * 1.1, 0.055);
      }
    });
  }
}

export const sfx = new SoundEngine();
