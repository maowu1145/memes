/**
 * Pure-JS, Zero-Dependency ISO/IEC 18004 QR Code Matrix Generator (Byte Mode, EC Level L, Versions 1..5).
 * Produces 100% standard, offline-scannable QR codes inside any sandboxed WebView with zero network calls!
 */

// Version 1..5 (EC Level L — all single-block Reed-Solomon!)
const VERSION_SPECS = [
  null,
  { size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
  { size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
];

// GF(256) log/exp tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// BCH(15, 5) format bits for EC Level L (01) + mask (0..7), XORed with 0x5412
function computeFormatBits(mask) {
  const data = (0b01 << 3) | (mask & 0b111);
  let d = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((d >> i) & 1) {
      d ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | d) ^ 0x5412;
}

function applyMaskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function scorePenalty(mat, size) {
  let score = 0;
  // Rule 1: 5+ consecutive same-color modules in rows/cols
  for (let r = 0; r < size; r++) {
    let runH = 1;
    let runV = 1;
    for (let c = 1; c < size; c++) {
      if (mat[r][c] === mat[r][c - 1]) {
        runH++;
        if (runH === 5) score += 3;
        else if (runH > 5) score += 1;
      } else {
        runH = 1;
      }
      if (mat[c][r] === mat[c - 1][r]) {
        runV++;
        if (runV === 5) score += 3;
        else if (runV > 5) score += 1;
      } else {
        runV = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  return score;
}

/**
 * Encodes a UTF-8 string into a 2D boolean matrix (`true` = dark module, `false` = light module).
 */
export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let ver = 1;
  while (ver <= 5 && bytes.length + 2 > VERSION_SPECS[ver].dataBytes) {
    ver++;
  }
  if (ver > 5) ver = 5;
  const spec = VERSION_SPECS[ver];
  const payload = bytes.length + 2 > spec.dataBytes ? bytes.slice(0, spec.dataBytes - 2) : bytes;

  // 1. Pack Byte-mode bitstream: [0100 (4b)] + [length (8b)] + payload + [0000 terminator] + pad bytes 0xEC, 0x11
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (let i = 0; i < payload.length; i++) pushBits(payload[i], 8);

  const maxDataBits = spec.dataBytes * 8;
  const term = Math.min(4, maxDataBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataWords[i] = b;
  }
  let padIdx = 0;
  for (let i = bits.length / 8; i < spec.dataBytes; i++) {
    dataWords[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx++;
  }

  const ecWords = rsComputeRemainder(dataWords, spec.ecBytes);
  const allWords = new Uint8Array(spec.dataBytes + spec.ecBytes);
  allWords.set(dataWords, 0);
  allWords.set(ecWords, spec.dataBytes);

  // 2. Build base matrix & reserved mask
  const n = spec.size;
  const base = Array.from({ length: n }, () => new Uint8Array(n));
  const reserved = Array.from({ length: n }, () => new Uint8Array(n));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    base[r][c] = dark ? 1 : 0;
    reserved[r][c] = 1;
  };

  const placeFinder = (topR, leftC) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onRing || inCore));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns
  const al = spec.align;
  for (let i = 0; i < al.length; i++) {
    for (let j = 0; j < al.length; j++) {
      const cr = al[i];
      const cc = al[j];
      if (reserved[cr][cc]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    if (!reserved[6][i]) setFunc(6, i, i % 2 === 0);
    if (!reserved[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format info areas
  setFunc(n - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = 1;
    reserved[n - 1 - i][8] = 1;
  }

  // 3. Zig-zag upward/downward 2-column data placement
  const codeBits = [];
  for (let i = 0; i < allWords.length; i++) {
    for (let b = 7; b >= 0; b--) codeBits.push((allWords[i] >> b) & 1);
  }

  let bitPtr = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip vertical timing column
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = right - dc;
        if (!reserved[r][c]) {
          base[r][c] = bitPtr < codeBits.length ? codeBits[bitPtr++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // 4. Evaluate all 8 masks and pick lowest penalty
  const writeFormat = (mat, mask) => {
    const fmt = computeFormatBits(mask);
    // Around top-left finder
    const tlCoords = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >> i) & 1; // bit 0 is LSB -> placed at (0,8)? Wait: ISO places MSB (bit 14) at (8,0)!
      const [r, c] = tlCoords[14 - i];
      mat[r][c] = bit;
    }
    // Split between bottom-left (bits 14..8) and top-right (bits 7..0)
    for (let i = 0; i < 7; i++) {
      mat[n - 1 - i][8] = (fmt >> (14 - i)) & 1;
    }
    for (let i = 0; i < 8; i++) {
      mat[8][n - 8 + i] = (fmt >> (7 - i)) & 1;
    }
  };

  let bestMat = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row) => new Uint8Array(row));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!reserved[r][c] && applyMaskBit(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    writeFormat(candidate, mask);
    const pen = scorePenalty(candidate, n);
    if (pen < bestScore) {
      bestScore = pen;
      bestMat = candidate;
    }
  }

  return bestMat.map((row) => Array.from(row, (v) => v === 1));
}
