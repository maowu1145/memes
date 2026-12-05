import { RARITIES, CATEGORIES } from '../data/packs.js';
import { getCardShareCode } from '../data/triviaCatalog.js';
import { createPixelIconDataUrl, renderCardSceneFrame } from './cardArt.js';
import { PixelWorldRenderer } from './pixelWorld.js';
import { encodeQrMatrix } from './qrEncoder.js';

// Dynamic Toy URL (automatically uses live Bilibili Toy URL when hosted on bilibili.com, or Bilibili Toy portal fallback)
export const TOY_SHARE_URL =
  typeof location !== 'undefined' && /bilibili\.com\/toy\//i.test(location.href)
    ? location.href.split('?')[0].split('#')[0]
    : 'https://www.bilibili.com';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth, maxLines = 6) {
  const lines = [];
  let line = '';
  for (const ch of String(text || '')) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Draws a 100% genuine, offline-scannable ISO/IEC 18004 QR code for `url` directly onto `ctx`
 * with crisp integer pixel modules and a clean white quiet zone.
 */
async function drawQrCode(ctx, url, x, y, size) {
  const mat = encodeQrMatrix(url);
  const n = mat.length;
  const quiet = 3;
  const totalMods = n + quiet * 2;

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#dbe4f3';
  ctx.lineWidth = 2;
  ctx.stroke();

  const cell = Math.max(2, Math.floor(size / totalMods));
  const used = cell * totalMods;
  const ox = Math.round(x + (size - used) / 2 + quiet * cell);
  const oy = Math.round(y + (size - used) / 2 + quiet * cell);

  ctx.fillStyle = '#18191c';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  }
  ctx.restore();
}

export async function generateSharePosterBlob(card, shareUrl = TOY_SHARE_URL) {
  const W = 720;
  const H = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const r = RARITIES[card.rarity] || RARITIES.N;
  const cat = CATEGORIES[card.category] || { name: '热梗' };
  const font = "'DotGothic16', 'Silkscreen', 'PingFang SC', 'Microsoft YaHei', sans-serif";

  // Outer clean light background
  ctx.fillStyle = '#f6f7f9';
  ctx.fillRect(0, 0, W, H);

  // Main Card Frame (Top area)
  const cardX = 36;
  const cardY = 36;
  const cardW = W - 72;
  const cardH = 748;

  // Hard pixel shadow
  drawRoundedRect(ctx, cardX, cardY + 8, cardW, cardH, 24);
  ctx.fillStyle = '#262b44';
  ctx.fill();

  // Card surface
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#262b44';
  ctx.stroke();

  // Hero banner inside card
  const heroH = 220;
  ctx.save();
  drawRoundedRect(ctx, cardX + 3, cardY + 3, cardW - 6, heroH, 20);
  ctx.clip();
  const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + heroH);
  grad.addColorStop(0, '#e0f2fe');
  grad.addColorStop(1, '#fce7f3');
  ctx.fillStyle = grad;
  ctx.fillRect(cardX, cardY, cardW, heroH);
  ctx.restore();

  // Rarity badge
  drawRoundedRect(ctx, cardX + 26, cardY + 24, 152, 42, 21);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = r.color;
  ctx.stroke();
  ctx.fillStyle = r.color;
  ctx.font = `700 22px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${r.key} · ${r.label}`, cardX + 102, cardY + 46);

  // Pixel sprite icon centered in hero
  const spriteImg = await loadImage(createPixelIconDataUrl(card.icon));
  drawRoundedRect(ctx, W / 2 - 56, cardY + 84, 112, 112, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#262b44';
  ctx.stroke();
  if (spriteImg) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spriteImg, W / 2 - 38, cardY + 102, 76, 76);
  }

  // Title
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#18191c';
  ctx.font = `800 32px ${font}`;
  const titleLines = wrapText(ctx, card.title, cardW - 64, 3);
  let curY = cardY + heroH + 28;
  for (const line of titleLines) {
    ctx.fillText(line, cardX + 32, curY);
    curY += 44;
  }

  // Divider
  curY += 8;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(cardX + 32, curY, cardW - 64, 2);
  curY += 20;

  // Fact body
  ctx.fillStyle = '#334155';
  ctx.font = `500 24px ${font}`;
  const factLines = wrapText(ctx, card.fact, cardW - 64, 5);
  for (const line of factLines) {
    ctx.fillText(line, cardX + 32, curY);
    curY += 36;
  }

  // Punchline box
  const punchY = cardY + cardH - 122;
  drawRoundedRect(ctx, cardX + 28, punchY, cardW - 56, 56, 14);
  ctx.fillStyle = '#fffbeb';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#f59e0b';
  ctx.stroke();
  ctx.fillStyle = '#92400e';
  ctx.font = `700 22px ${font}`;
  ctx.textBaseline = 'middle';
  const punchText = card.mindBlown.length > 24 ? card.mindBlown.slice(0, 23) + '…' : card.mindBlown;
  ctx.fillText(`✦ ${punchText}`, cardX + 46, punchY + 29);

  // Category, exclusive code & region footer inside card
  const shareCode = getCardShareCode(card);
  ctx.fillStyle = '#64748b';
  ctx.font = `600 20px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${cat.name} · 编码 #${shareCode}`, cardX + 32, cardY + cardH - 36);
  ctx.textAlign = 'right';
  ctx.fillText(`${card.region || '世界'}`, cardX + cardW - 32, cardY + cardH - 36);

  // Bottom White QR Footer Area (as requested: left text, right small QR code)
  const footY = cardY + cardH + 28;
  const footH = H - footY - 32;
  drawRoundedRect(ctx, cardX, footY, cardW, footH, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  // Left text: "扫码打开" + "100000冷知识"
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fb7299';
  ctx.font = `700 24px ${font}`;
  ctx.fillText('扫码打开 · Bilibili Toy', cardX + 32, footY + 42);

  ctx.fillStyle = '#18191c';
  ctx.font = `800 34px ${font}`;
  ctx.fillText('100000个梗', cardX + 32, footY + 80);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 19px ${font}`;
  ctx.fillText('抽热梗养抽象星球 · 真假热梗懂王冲榜', cardX + 32, footY + 130);

  // Right small QR code
  const qrSize = 148;
  const qrX = cardX + cardW - qrSize - 28;
  const qrY = footY + Math.floor((footH - qrSize) / 2);
  await drawQrCode(ctx, shareUrl, qrX, qrY, qrSize);

  return safeCanvasToBlob(canvas);
}

function safeCanvasToBlob(canvas) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

function showPosterPreviewModal(dataUrl, downloadFilename, onToast) {
  const shell = document.getElementById('app-shell') || document.body;
  let modal = document.getElementById('poster-preview-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'poster-preview-modal';
    modal.className = 'rank-backdrop poster-preview-backdrop';
    modal.innerHTML = `
      <div class="poster-preview-box">
        <div class="poster-preview-tip">📱 手机端请<b>长按下方图片</b>保存或转发 · 电脑端可点击保存</div>
        <img class="poster-preview-img" id="poster-preview-img" alt="分享海报" />
        <div class="poster-preview-actions">
          <a class="poster-save-btn" id="poster-download-link">💾 下载高清图片</a>
          <button type="button" class="poster-close-btn" id="poster-close-btn">关闭</button>
        </div>
      </div>
    `;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
    modal.querySelector('#poster-close-btn')?.addEventListener('click', () => {
      modal.classList.add('hidden');
    });
    shell.appendChild(modal);
  }
  const imgEl = modal.querySelector('#poster-preview-img');
  const dlLink = modal.querySelector('#poster-download-link');
  if (imgEl) imgEl.src = dataUrl;
  if (dlLink) {
    dlLink.href = dataUrl;
    dlLink.download = downloadFilename;
  }
  modal.classList.remove('hidden');
  onToast?.('📸 海报已生成！长按图片即可保存或分享');
}

async function deliverPosterBlob(blob, { filename, shareTitle, shareText, onToast }) {
  const file = new File([blob], filename, { type: 'image/png' });

  // 1. Try native OS share sheet when supported (not inside restricted WebViews that silently drop it)
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isInAppWebView = /BiliApp|BiliHarmony|MicroMessenger|QQ\//i.test(ua);
  if (!isInAppWebView && navigator.share) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: shareTitle,
          text: shareText,
        });
        onToast?.('✨ 分享成功！');
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  // 2. Always open crisp DataURL preview modal (essential for Bilibili App / iOS / Android WebView long-press save!)
  const dataUrl = await blobToDataUrl(blob);
  if (dataUrl) {
    showPosterPreviewModal(dataUrl, filename, onToast);
  }

  // 3. On desktop non-touch browsers, also trigger automatic PNG download for convenience
  const isTouchMobile = /Mobile|Android|iPhone|iPad|BiliApp|BiliHarmony/i.test(ua);
  if (!isTouchMobile) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export async function shareTriviaCard(card, onToast) {
  onToast?.('🎨 正在生成分享海报…');
  const blob = await generateSharePosterBlob(card);
  if (!blob) {
    onToast?.('生成分享图片失败，请重试');
    return;
  }
  await deliverPosterBlob(blob, {
    filename: `100000个梗-${getCardShareCode(card)}.png`,
    shareTitle: '100000个梗',
    shareText: `${card.title} — 扫码打开「100000个梗」`,
    onToast,
  });
}


export async function generateTfHonorPosterBlob(info, shareUrl = TOY_SHARE_URL) {
  const {
    nickname = '探索者',
    avatarUrl = null,
    avatarEmoji = '⭐',
    streakCount = 0,
    bestCount = 0,
    planetLv = 0,
    stageName = '生草荒星',
    rankTitle = '十级冲浪懂王',
    tierRarity = 'SR',
    beatPct = 80,
  } = info || {};

  const W = 720;
  const H = 1060;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Soft Twilight-Mist Anti-Glare Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#dce6f7');
  bgGrad.addColorStop(0.5, '#e5e3f4');
  bgGrad.addColorStop(1, '#ede4f1');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const r = RARITIES[tierRarity] || RARITIES.SR;
  const cardX = 56;
  const cardY = 48;
  const cardW = W - 112;
  const cardH = 742;

  // 2. Outer Tarot Rarity Gradient Frame + 3D Lip
  ctx.save();
  ctx.shadowColor = 'rgba(24, 25, 28, 0.14)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 38);
  const borderGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  if (tierRarity === 'UR') {
    borderGrad.addColorStop(0, '#38bdf8');
    borderGrad.addColorStop(0.5, '#c084fc');
    borderGrad.addColorStop(1, '#fb7299');
  } else if (tierRarity === 'SSR') {
    borderGrad.addColorStop(0, '#fde047');
    borderGrad.addColorStop(0.5, '#f59e0b');
    borderGrad.addColorStop(1, '#fb7299');
  } else if (tierRarity === 'SR') {
    borderGrad.addColorStop(0, '#a855f7');
    borderGrad.addColorStop(1, '#ec4899');
  } else {
    borderGrad.addColorStop(0, '#38bdf8');
    borderGrad.addColorStop(1, '#00aeec');
  }
  ctx.fillStyle = borderGrad;
  ctx.fill();
  ctx.restore();

  // Inner cloud-paper surface
  const pad = 8;
  const inX = cardX + pad;
  const inY = cardY + pad;
  const inW = cardW - pad * 2;
  const inH = cardH - pad * 2;
  drawRoundedRect(ctx, inX, inY, inW, inH, 31);
  ctx.fillStyle = '#f6f8fc';
  ctx.fill();

  const font = `'DotGothic16', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif`;

  // 3. Top Player Avatar + Nickname Header
  const headY = inY + 24;
  const avSize = 72;
  const avX = inX + 28;
  drawRoundedRect(ctx, avX, headY, avSize, avSize, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d8b4fe';
  ctx.stroke();

  let loadedAvatar = avatarUrl ? await loadImage(avatarUrl) : null;
  if (!loadedAvatar) {
    loadedAvatar = await loadImage(createPixelIconDataUrl(avatarEmoji));
  }
  if (loadedAvatar) {
    ctx.save();
    drawRoundedRect(ctx, avX + 4, headY + 4, avSize - 8, avSize - 8, 14);
    ctx.clip();
    ctx.imageSmoothingEnabled = Boolean(avatarUrl);
    ctx.drawImage(loadedAvatar, avX + 4, headY + 4, avSize - 8, avSize - 8);
    ctx.restore();
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#18191c';
  ctx.font = `800 28px ${font}`;
  ctx.fillText(String(nickname).slice(0, 14), avX + avSize + 18, headY + 6);

  ctx.fillStyle = '#7c3aed';
  ctx.font = `700 20px ${font}`;
  ctx.fillText(`✦ ${rankTitle}`, avX + avSize + 18, headY + 44);

  // Top-right mode badge
  const modeLabel = `${r.key} · 懂王战绩`;
  ctx.font = `800 20px ${font}`;
  const modeW = ctx.measureText(modeLabel).width + 32;
  drawRoundedRect(ctx, inX + inW - modeW - 26, headY + 14, modeW, 40, 20);
  ctx.fillStyle = '#fce7f3';
  ctx.fill();
  ctx.fillStyle = '#db2777';
  ctx.fillText(modeLabel, inX + inW - modeW - 10, headY + 24);

  // 4. Centerpiece Pixel Cosmic Landscape + Unlocked Pixel Planet!
  const skyX = inX + 24;
  const skyY = headY + avSize + 22;
  const skyW = inW - 48;
  const skyH = 310;

  const skyOff = document.createElement('canvas');
  skyOff.width = 96;
  skyOff.height = 72;
  renderCardSceneFrame(
    skyOff.getContext('2d'),
    { id: `HONOR-${planetLv}`, category: 'cosmos', rarity: tierRarity },
    2
  );

  ctx.save();
  drawRoundedRect(ctx, skyX, skyY, skyW, skyH, 24);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(skyOff, skyX, skyY, skyW, skyH);

  // Dashed orbital ring around planet
  const pCx = skyX + skyW / 2;
  const pCy = skyY + skyH * 0.46;
  ctx.strokeStyle = 'rgba(124, 58, 237, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(pCx, pCy, 118, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Render exact unlocked 64x64 pixel planet sprite!
  const pw = new PixelWorldRenderer();
  pw._renderFrame(Math.max(0, Math.min(11, planetLv)), 4);
  ctx.imageSmoothingEnabled = false;
  const planetDrawSize = 204;
  ctx.drawImage(pw.off, Math.round(pCx - planetDrawSize / 2), Math.round(pCy - planetDrawSize / 2), planetDrawSize, planetDrawSize);

  // Planet Level Pill at bottom of sky stage
  const lvLabel = `解锁星球 · LV.${planetLv} ${stageName}`;
  ctx.font = `800 21px ${font}`;
  const lvW = ctx.measureText(lvLabel).width + 40;
  const lvX = pCx - lvW / 2;
  const lvY = skyY + skyH - 52;
  drawRoundedRect(ctx, lvX, lvY, lvW, 38, 19);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0284c7';
  ctx.fillText(lvLabel, pCx, lvY + 8);
  ctx.restore();

  // 5. Score Callout Section ("一共答对 X 题")
  const scoreTop = skyY + skyH + 26;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = `700 22px ${font}`;
  ctx.fillText('✦ 真假热梗 · 本局一共鉴对 ✦', W / 2, scoreTop);

  ctx.fillStyle = '#fb7299';
  ctx.font = `800 84px ${font}`;
  const numStr = `${streakCount}`;
  const numW = ctx.measureText(numStr).width;
  ctx.fillText(numStr, W / 2 - 22, scoreTop + 36);

  ctx.fillStyle = '#18191c';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('题', W / 2 + numW / 2 + 4, scoreTop + 78);

  // Sub-stats pill
  const subText = `历史最高 ${bestCount} 题  ·  超越 ${beatPct}% 挑战者`;
  ctx.font = `700 21px ${font}`;
  drawRoundedRect(ctx, inX + 36, cardY + cardH - 76, inW - 72, 48, 16);
  ctx.fillStyle = '#eef3fb';
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillText(subText, W / 2, cardY + cardH - 64);

  // 6. Bottom Brand + QR Footer
  const footY = cardY + cardH + 26;
  const footH = 192;
  drawRoundedRect(ctx, cardX, footY, cardW, footH, 28);
  ctx.fillStyle = '#f6f8fc';
  ctx.fill();
  ctx.strokeStyle = '#cfd9ec';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fb7299';
  ctx.font = `700 23px ${font}`;
  ctx.fillText('扫码来战 · 测测你的十级冲浪含金量', cardX + 30, footY + 38);

  ctx.fillStyle = '#18191c';
  ctx.font = `800 34px ${font}`;
  ctx.fillText('100000个梗', cardX + 30, footY + 78);

  ctx.fillStyle = '#64748b';
  ctx.font = `600 19px ${font}`;
  ctx.fillText('抽卡养抽象星球 · 真假热梗懂王冲榜', cardX + 30, footY + 130);

  const qrSize = 144;
  const qrX = cardX + cardW - qrSize - 26;
  const qrY = footY + Math.floor((footH - qrSize) / 2);
  await drawQrCode(ctx, shareUrl, qrX, qrY, qrSize);

  const blob = await safeCanvasToBlob(canvas);
  if (!blob && avatarUrl) {
    return generateTfHonorPosterBlob({ ...info, avatarUrl: null }, shareUrl);
  }
  return blob;
}

export async function shareTfHonorCard(info, onToast) {
  onToast?.('🎨 正在生成真假战绩卡片…');
  const blob = await generateTfHonorPosterBlob(info);
  if (!blob) {
    onToast?.('生成战绩图片失败，请重试');
    return;
  }
  await deliverPosterBlob(blob, {
    filename: `100000个梗-连对${info?.streakCount || 0}题战绩卡.png`,
    shareTitle: '100000个梗 · 懂王战绩卡',
    shareText: `我在「100000个梗」一口气鉴对 ${info?.streakCount || 0} 个梗！快来挑战我！`,
    onToast,
  });
}
