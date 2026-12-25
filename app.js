// 《2027 跨年许愿烟花》独立网页版
// 功能：动态年份 / Safari 100dvh + visualViewport 动态防重叠布局 / 3 首随机可选新年 BGM /
//       自由放花与流星雨 / 5 彩蛋 localStorage 持久化 / 10 秒三幕式烟花秀 /
//       实体票根（静态首页二维码 + 朱砂印章动效） / 好友拆礼物开场与署名 (?f=&h=&r=&from=&play=1) /
//       一键发到 X / 1080×1920 PNG / 4s GIF / 10s 带配乐视频

import { createFireworksEngine, drawRoundRectPath, paintCityBackdrop } from './fireworks-core.js';
import { GifEncoder } from './gif-encoder.js';
import { getTheme } from './themes.js';
import { createWebAudio } from './web-audio.js';

const W = 720;
const H = 1560;
const SHOW_DURATION = 10.0;
const STORAGE_KEY = 'newyear_firework_progress_v1';
const SENDER_STORAGE_KEY = 'newyear_firework_sender_v1';
const BASE_SHARE_URL = 'https://sonic0828.github.io/newyear-firework-2027/';

const theme = getTheme();
document.title = `告别 ${theme.prevYearLabel}，放一场 ${theme.yearLabel} 许愿烟花`;

const canvas = document.getElementById('firework-canvas');
const ctx = canvas.getContext('2d');
const toastEl = document.getElementById('status-toast');
const actionsEl = document.getElementById('ticket-actions');
const btnCopy = document.getElementById('btn-copy-link');
const btnShareX = document.getElementById('btn-share-x');
const btnPng = document.getElementById('btn-save-png');
const btnGif = document.getElementById('btn-export-gif');
const gifBtnLabel = document.getElementById('gif-btn-label');
const btnVideo = document.getElementById('btn-record-video');

const bgmPopover = document.getElementById('bgm-popover');
const bgmItemBtns = Array.from(bgmPopover.querySelectorAll('[data-bgm]'));
const btnBgmMute = document.getElementById('btn-bgm-mute');

const giftOverlay = document.getElementById('gift-overlay');
const giftTitleEl = document.getElementById('gift-title');
const giftSubEl = document.getElementById('gift-sub');
const btnOpenGift = document.getElementById('btn-open-gift');

const shareModal = document.getElementById('share-modal');
const shareSenderInput = document.getElementById('share-sender-input');
const shareUrlPreview = document.getElementById('share-url-preview');
const btnShareCancel = document.getElementById('btn-share-cancel');
const btnShareConfirm = document.getElementById('btn-share-confirm');

const audio = createWebAudio();
const engine = createFireworksEngine(theme);
let announcedInitialBgm = false;

// 预加载静态首页二维码（方案 A：疏朗易扫，同时遮住底层摩天楼微光）
const qrImg = new Image();
qrImg.decoding = 'async';
qrImg.src = 'assets/qr-home.png';

// 读取 localStorage 彩蛋进度
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved) engine.restoreSnapshot(saved);
} catch (_) {}

function persistProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(engine.exportSnapshot()));
  } catch (_) {}
}
engine.setHooks({ onProgressChange: persistProgress });

// 持久化发送者署名
let savedSender = '';
try {
  savedSender = String(localStorage.getItem(SENDER_STORAGE_KEY) || '').trim().slice(0, 8);
} catch (_) {}
shareSenderInput.value = savedSender;

// 解析 URL 分享参数 (?f=0&h=0&r=0&from=Sonic&play=1)
const params = new URLSearchParams(window.location.search);
let openedAsGift = false;
let giftSenderName = '';
{
  const f = parseInt(params.get('f') || '', 10);
  const h = parseInt(params.get('h') || '', 10);
  const r = parseInt(params.get('r') || '', 10);
  if (Number.isInteger(f) && f >= 0 && f < theme.farewellWords.length) {
    engine.progress.lastSelection.farewellIdx = f;
  }
  if (Number.isInteger(h) && h >= 0 && h < theme.hopeWords.length) {
    engine.progress.lastSelection.hopeIdx = h;
  }
  if (Number.isInteger(r) && r >= 0 && r < theme.recipients.length) {
    engine.progress.lastSelection.recipientIdx = r;
  }
  const fromParam = String(params.get('from') || '').trim().slice(0, 8);
  if (params.get('play') === '1') {
    openedAsGift = true;
    giftSenderName = fromParam;
  }
}

let toastTimer = null;
function showToast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function unlockWithNotice() {
  audio.unlock();
  if (!announcedInitialBgm && !audio.isBgmMuted()) {
    announcedInitialBgm = true;
    const spec = audio.getCurrentBgm();
    if (spec && spec.name) {
      showToast(`正在播放配乐：${spec.name}（点顶部 ♪ 可切换）`, 2800);
    }
  }
}

function syncBgmPopover() {
  const curIdx = audio.getCurrentBgmIndex();
  const muted = audio.isBgmMuted();
  bgmItemBtns.forEach((btn) => {
    const idx = parseInt(btn.dataset.bgm || '0', 10);
    btn.classList.toggle('active', !muted && idx === curIdx);
  });
  btnBgmMute.classList.toggle('active', muted);
  btnBgmMute.textContent = muted ? '恢复背景音乐' : '静音背景音乐';
}

function closeBgmPopover() {
  bgmPopover.classList.add('hidden');
}

bgmItemBtns.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const idx = parseInt(btn.dataset.bgm || '0', 10);
    const spec = audio.selectBgm(idx);
    announcedInitialBgm = true;
    syncBgmPopover();
    closeBgmPopover();
    showToast(`已切换配乐：${spec.name}`);
  });
});

btnBgmMute.addEventListener('click', (e) => {
  e.stopPropagation();
  const muted = audio.toggleBgm();
  announcedInitialBgm = true;
  syncBgmPopover();
  closeBgmPopover();
  showToast(muted ? '已静音背景音乐' : `背景音乐已开启：${audio.getCurrentBgm().name}`);
});

document.addEventListener('pointerdown', (e) => {
  if (!bgmPopover.classList.contains('hidden') && !bgmPopover.contains(e.target) && e.target !== canvas) {
    closeBgmPopover();
  }
});

// 字体加载
let font = '"WishFont", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
if (document.fonts && typeof document.fonts.load === 'function') {
  document.fonts.load('700 32px "WishFont"').then(() => {
    font = '"WishFont", -apple-system, sans-serif';
  }).catch(() => {});
}

// 切后台自动暂停 BGM / 回前台恢复
document.addEventListener('visibilitychange', () => {
  audio.setSuspended(document.hidden);
});

// 离屏背景缓存
const bgCanvas = document.createElement('canvas');
const bgCtx = bgCanvas.getContext('2d');
let view = { dpr: 1, scale: 1, ox: 0, oy: 0 };

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width === w && canvas.height === h && view.dpr === dpr) return;
  canvas.width = w;
  canvas.height = h;
  view.dpr = dpr;
  view.scale = Math.min(w / W, h / H);
  view.ox = (w - W * view.scale) / 2;
  view.oy = (h - H * view.scale) / 2;

  bgCanvas.width = w;
  bgCanvas.height = h;
  bgCtx.setTransform(1, 0, 0, 1, 0, 0);
  paintCityBackdrop(bgCtx, w, h, theme, true);
}

function designRectFromViewport() {
  return {
    left: -view.ox / view.scale,
    top: -view.oy / view.scale,
    right: (canvas.width - view.ox) / view.scale,
    bottom: (canvas.height - view.oy) / view.scale,
  };
}

function clientToDesign(e) {
  const rect = canvas.getBoundingClientRect();
  const u = (e.clientX - rect.left) / Math.max(1, rect.width);
  const v = (e.clientY - rect.top) / Math.max(1, rect.height);
  return {
    x: (u * canvas.width - view.ox) / view.scale,
    y: (v * canvas.height - view.oy) / view.scale,
  };
}

// 精确换算 DOM #ticket-actions 顶边在设计坐标系中的 Y（彻底杜绝 Safari 地址栏伸缩导致的重叠）
function getActionBarTopDesign() {
  const cRect = canvas.getBoundingClientRect();
  const vr = designRectFromViewport();
  if (!actionsEl.classList.contains('hidden')) {
    const aRect = actionsEl.getBoundingClientRect();
    if (aRect.height > 10 && cRect.height > 10) {
      const v = (aRect.top - cRect.top) / cRect.height;
      return (v * canvas.height - view.oy) / view.scale;
    }
  }
  const fallbackCssReserve = Math.max(58, actionsEl.offsetHeight || 58) + 18;
  return vr.bottom - (fallbackCssReserve * view.dpr) / view.scale;
}

function drawFittedText(c, text, cx, cy, maxW, maxH, opts = {}) {
  const str = String(text || '');
  let fs = opts.fontSize || 28;
  const minFs = opts.minFontSize || 16;
  const weight = opts.fontWeight || '500';
  const fam = opts.fontFamily || font;
  const align = opts.textAlign || 'center';
  const maxLines = opts.maxLines || 1;
  const lh = opts.lineHeight || 1.32;

  c.textAlign = align;
  c.textBaseline = 'middle';

  const wrap = (size) => {
    c.font = `${weight} ${size}px ${fam}`;
    if (maxLines === 1) return [str];
    const lines = [];
    let cur = '';
    for (const ch of str) {
      const next = cur + ch;
      if (c.measureText(next).width > maxW && cur) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  let lines = wrap(fs);
  while (fs > minFs) {
    const tooWide = maxLines === 1 && c.measureText(str).width > maxW;
    const tooTall = lines.length > maxLines || lines.length * fs * lh > maxH;
    if (!tooWide && !tooTall) break;
    fs -= 1;
    lines = wrap(fs);
  }
  c.font = `${weight} ${fs}px ${fam}`;
  const step = fs * lh;
  const startY = cy - ((lines.length - 1) * step) / 2;
  for (let i = 0; i < lines.length; i++) {
    c.fillText(lines[i], cx, startY + i * step, maxW + 2);
  }
}

function drawFourPointStar(c, cx, cy, outerR, filled, color) {
  const innerR = outerR * 0.34;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
  if (filled) {
    c.fillStyle = color;
    c.fill();
  } else {
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.stroke();
  }
}

function drawSwapIcon(c, cx, cy, r, color) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.arc(cx, cy, r, -Math.PI * 0.85, Math.PI * 0.15);
  c.stroke();
  c.beginPath();
  c.moveTo(cx + r * 0.9, cy - 1);
  c.lineTo(cx + r * 0.45, cy - 5);
  c.moveTo(cx + r * 0.9, cy - 1);
  c.lineTo(cx + r * 1.25, cy - 6);
  c.stroke();
  c.restore();
}

function drawMusicIcon(c, cx, cy, muted, color) {
  c.save();
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 2.1;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (muted) c.globalAlpha = 0.55;
  c.beginPath();
  c.ellipse(cx - 4, cy + 7, 5, 3.8, -0.35, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(cx + 0.5, cy + 6);
  c.lineTo(cx + 0.5, cy - 9);
  c.quadraticCurveTo(cx + 8, cy - 7, cx + 8, cy - 1);
  c.stroke();
  if (muted) {
    c.globalAlpha = 0.9;
    c.strokeStyle = '#ff988a';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(cx - 10, cy - 10);
    c.lineTo(cx + 10, cy + 10);
    c.stroke();
  }
  c.restore();
}

function traceTicketPath(c, x, y, w, h, r, notchY, notchR) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, notchY - notchR);
  c.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
  c.lineTo(x + w, y + h - r);
  c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h);
  c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, notchY + notchR);
  c.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
  c.lineTo(x, y + r);
  c.arcTo(x, y, x + r, y, r);
  c.closePath();
}

function drawVermilionSeal(c, cx, cy, r, label, fontFam, color, scale = 1, alpha = 0.92) {
  if (alpha <= 0.01) return;
  c.save();
  c.translate(cx, cy);
  c.scale(scale, scale);
  c.rotate(-0.21);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.globalAlpha = alpha;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(0, 0, r - 6, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.round(r * 0.48)}px ${fontFam}`;
  const s = String(label || '大吉');
  if (s.length === 4) {
    const dx = r * 0.27;
    const dy = r * 0.27;
    c.fillText(s[0], -dx, -dy);
    c.fillText(s[1], dx, -dy);
    c.fillText(s[2], -dx, dy);
    c.fillText(s[3], dx, dy);
  } else {
    c.fillText(s, 0, 0);
  }
  c.restore();
}

// 场景状态
let mode = 'free'; // 'free' | 'show' | 'card'
let showTime = 0;
let cardElapsed = 0;
let stampPlayed = false;
let pureModeLeft = 0;
let showFired = Object.create(null);
let showTitleText = '';
let showTitleAlpha = 0;
let isDawnSpecial = false;
let pointer = null;
let lastTicketRect = null;
let recorder = null;
let recordingChunks = [];
let isRecording = false;
let isExportingGif = false;

let showSnapshot = {
  farewell: theme.farewellWords[0],
  hope: theme.hopeWords[0],
  recipientId: theme.recipients[0].id,
  cardTo: theme.recipients[0].cardTo,
  message: '',
  stamp: '重启大吉',
  yi: '宜：轻装重启',
  ticketNo: 'NO.0001',
};

const appBridge = {
  canvas,
  theme,
  engine,
  audio,
  get font() { return font; },
  get safe() { return { left: 26, top: 32, right: W - 26, bottom: H - 32 }; },
  drawFittedText,
  applyDesignTransform(c) {
    c.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  },
  vibrate() {
    if (navigator.vibrate) {
      try { navigator.vibrate(16); } catch (_) {}
    }
  },
};

function currentWords() {
  const ls = engine.progress.lastSelection;
  return {
    farewell: theme.farewellWords[ls.farewellIdx] || theme.farewellWords[0],
    hope: theme.hopeWords[ls.hopeIdx] || theme.hopeWords[0],
    recipient: theme.recipients[ls.recipientIdx] || theme.recipients[0],
  };
}

function buildShareUrl(senderName = savedSender) {
  const ls = engine.progress.lastSelection;
  const q = new URLSearchParams();
  q.set('f', String(ls.farewellIdx));
  q.set('h', String(ls.hopeIdx));
  q.set('r', String(ls.recipientIdx));
  const cleanFrom = String(senderName || '').trim().slice(0, 8);
  if (cleanFrom) q.set('from', cleanFrom);
  q.set('play', '1');
  return `${BASE_SHARE_URL}?${q.toString()}`;
}

function getMetrics() {
  const vr = designRectFromViewport();
  const bx = Math.max(24, vr.left + 28);
  const right = Math.min(W - 24, vr.right - 28);
  const bw = Math.max(280, right - bx);
  const bt = Math.max(20, vr.top + 22);
  const bb = Math.min(H - 20, vr.bottom - 22);
  const bh = Math.max(560, bb - bt);
  const cx = (bx + right) / 2;

  const topBarY = bt + 4;
  const topBarH = 74;
  const recBtnW = 140;
  const bgmSize = 54;
  const recBtn = { x: right - recBtnW, y: topBarY, w: recBtnW, h: topBarH };
  const bgmBtn = { x: recBtn.x - 10 - bgmSize, y: topBarY + 10, w: bgmSize, h: bgmSize };
  const eggInfo = { x: bx, y: topBarY, w: bgmBtn.x - 10 - bx, h: topBarH };

  const showBtnH = 82;
  const showBtnW = Math.min(460, bw - 16);
  const showBtn = { x: cx - showBtnW / 2, y: bb - showBtnH - 8, w: showBtnW, h: showBtnH };

  const labelH = 38;
  const rowGap = 10;
  const colGap = 10;
  const groupGap = 18;
  const pillH = Math.min(78, Math.max(58, Math.floor(bh * 0.062)));
  const hopeTop = showBtn.y - groupGap - (labelH + pillH * 2 + rowGap);
  const farewellTop = hopeTop - groupGap - (labelH + pillH * 2 + rowGap);
  const pillW = Math.floor((bw - colGap * 2) / 3);
  const gx = cx - (pillW * 3 + colGap * 2) / 2;

  const farewellButtons = theme.farewellWords.map((word, idx) => ({
    idx, word,
    x: gx + (idx % 3) * (pillW + colGap),
    y: farewellTop + labelH + Math.floor(idx / 3) * (pillH + rowGap),
    w: pillW, h: pillH,
  }));
  const hopeButtons = theme.hopeWords.map((word, idx) => ({
    idx, word,
    x: gx + (idx % 3) * (pillW + colGap),
    y: hopeTop + labelH + Math.floor(idx / 3) * (pillH + rowGap),
    w: pillW, h: pillH,
  }));

  const skyTop = topBarY + topBarH + 10;
  const skyBottom = Math.max(skyTop + 150, farewellTop - 16);

  // 主体组：将「票根 + 紧贴正下方的 再放一场 / 换组词」作为整体在顶栏与底部单行 Dock 之间偏上居中
  const barTopDesign = getActionBarTopDesign();
  const availTop = bt + 90;
  const availBottom = (pureModeLeft > 0 || isRecording) ? (bb - 28) : (barTopDesign - 24);
  const availH = Math.max(430, availBottom - availTop);

  const tw = Math.min(520, bw - 8);
  const cardBtnH = 64;
  const btnGapTop = 22;
  const cardBtnGap = 16;
  const showCardBtns = pureModeLeft <= 0 && !isRecording;
  const groupBtnSpace = showCardBtns ? (cardBtnH + btnGapTop) : 0;
  const th = Math.min(516, Math.max(380, availH - groupBtnSpace - 16));
  const totalGroupH = th + groupBtnSpace;
  const ty = availTop + Math.max(0, (availH - totalGroupH) * 0.42);
  const tx = cx - tw / 2;
  const ticketRect = { x: tx, y: ty, w: tw, h: th };

  const cardBtnW = Math.floor((tw - cardBtnGap) / 2);
  const cardBtnY = ty + th + btnGapTop;
  const replayBtn = { x: tx, y: cardBtnY, w: cardBtnW, h: cardBtnH };
  const editBtn = { x: tx + tw - cardBtnW, y: cardBtnY, w: cardBtnW, h: cardBtnH };

  return {
    bx, bw, right, bt, bb, bh, cx,
    eggInfo, bgmBtn, recBtn,
    farewellLabelY: farewellTop + 16,
    hopeLabelY: hopeTop + 16,
    farewellButtons, hopeButtons,
    showBtn, ticketRect, replayBtn, editBtn,
    skyTop, skyBottom, skyCenterY: (skyTop + skyBottom) / 2,
  };
}

function inRect(p, r) {
  return r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function syncActionBar() {
  const showBar = mode === 'card' && pureModeLeft <= 0 && !isRecording;
  actionsEl.classList.toggle('hidden', !showBar);
}

function fireAt(p, power = 1.05, playSound = true) {
  const tx = Math.max(70, Math.min(650, p.x));
  const ty = Math.max(180, Math.min(790, p.y));
  const { hope } = currentWords();
  const meta = theme.hopeMeta[hope] || { style: 'chrysanthemum', colorKey: 'gold' };
  const colorPool = [meta.colorKey, 'gold', 'amber', 'pink', 'cyan', 'violet', 'mint'];
  const stylePool = [meta.style, 'chrysanthemum', 'willow', 'crossette', 'floral', 'crackle', 'strobe', 'palm', 'ring'];
  const colorKey = colorPool[Math.floor(Math.random() * colorPool.length)];
  const style = stylePool[Math.floor(Math.random() * stylePool.length)];

  if (playSound) audio.playLaunch(0.68);
  engine.recordLaunch('web_free', tx);
  engine.launchShell({
    startX: tx + (Math.random() - 0.5) * 60,
    startY: 1320,
    tx, ty,
    duration: 0.44 + Math.random() * 0.14,
    colorKey, style, power,
    maxStars: engine.detailCap,
    maxSparks: engine.detailSparkCap,
    fontFamily: font,
    onBurst() {
      if (playSound) audio.playBoom(0.88);
      if ((style === 'willow' || style === 'crackle') && playSound) {
        engine.schedule(0.24, () => audio.play('crackle', 0.72));
      }
    },
  });
}

function startShow() {
  closeBgmPopover();
  unlockWithNotice();
  engine.clearPendingBursts();
  engine.clearFloatingTexts();
  engine.clearDawnGlow();
  engine.clearTrails();
  engine.setSkyDim(0.28);

  const { farewell, hope, recipient } = currentWords();
  const msg = (theme.cardMessages[recipient.id] || {})[hope] || `旧章翻篇，${theme.yearLabel} 愿你所求皆如愿。`;
  const meta = theme.hopeMeta[hope] || { style: 'willow', colorKey: 'gold', stamp: '重启大吉', yi: '宜：轻装重启' };
  const no = String(Math.max(1, engine.progress.totalLaunched + 1)).padStart(4, '0');

  showSnapshot = {
    farewell, hope,
    recipientId: recipient.id,
    cardTo: recipient.cardTo,
    message: msg,
    stamp: meta.stamp || '重启大吉',
    yi: meta.yi || '宜：轻装重启',
    ticketNo: `NO.${no}`,
  };
  isDawnSpecial = (farewell === '失业' || farewell === '内耗') && (hope === '重新开始' || hope === '迎财神');

  mode = 'show';
  showTime = 0;
  cardElapsed = 0;
  stampPlayed = false;
  pureModeLeft = 0;
  showFired = Object.create(null);
  showTitleText = theme.showIntroText;
  showTitleAlpha = 0;
  engine.setAmbient(false);
  if (hope === '脱单' || hope === '遇良人') engine.unlockEgg('egg_hearts', 360);
  syncActionBar();
}

function tickShow(dt) {
  showTime += dt;
  const m = getMetrics();
  const cx = m.cx;
  const burstY = Math.max(330, Math.min(540, m.bt + m.bh * 0.30));

  if (showTime < 1.35) {
    showTitleText = theme.showIntroText;
    showTitleAlpha = Math.min(1, showTime / 0.45);
  } else if (showTime < 2.2) {
    showTitleAlpha = Math.max(0, 1 - (showTime - 1.35) / 0.55);
  } else {
    showTitleAlpha = 0;
  }

  if (!showFired.farewell && showTime >= 0.95) {
    showFired.farewell = true;
    audio.playLaunch(0.88);
    engine.launchShell({
      startX: cx - 35, startY: 1320, tx: cx, ty: burstY,
      duration: 0.44, colorKey: 'ice', word: showSnapshot.farewell, dissolve: true,
      wordWidth: showSnapshot.farewell.length >= 4 ? 410 : 300,
      maxStars: engine.detailCap, maxSparks: engine.detailSparkCap, fontFamily: font,
      onBurst() {
        audio.play('fade_pop', 0.96);
        engine.burstStandard(cx - 210, burstY - 120, 'ring', 'ice', engine.detailCap, 0.82, engine.detailSparkCap);
        engine.burstStandard(cx + 210, burstY - 110, 'strobe', 'ice', engine.detailCap, 0.78, engine.detailSparkCap);
      },
    });
  }

  if (!showFired.hopeMain && showTime >= 3.45) {
    showFired.hopeMain = true;
    const meta = theme.hopeMeta[showSnapshot.hope] || { style: 'willow', colorKey: 'gold' };
    engine.setSkyDim(0);
    audio.playLaunch(1);
    engine.recordLaunch('show_main', cx);
    engine.launchShell({
      startX: cx + 25, startY: 1320, tx: cx, ty: burstY - 8,
      duration: 0.48, colorKey: meta.colorKey, word: showSnapshot.hope,
      wordWidth: showSnapshot.hope.length >= 4 ? 520 : 360,
      maxStars: engine.detailCap, maxSparks: engine.detailSparkCap, fontFamily: font,
      onBurst() {
        audio.playBoom(1);
        engine.triggerShake(5);
        engine.burstStandard(cx - 215, burstY - 140, meta.style, 'gold', engine.detailCap, 1.08, engine.detailSparkCap);
        engine.burstStandard(cx + 215, burstY - 125, 'floral', meta.colorKey, engine.detailCap, 1.05, engine.detailSparkCap);
        engine.addFloatingText(`${theme.hopePrefix} · ${showSnapshot.hope}`, cx, burstY + 135, 30, '#ffe8a8', 2.9, 'blessing');
      },
    });
  }

  if (!showFired.hopeSide && showTime >= 4.45) {
    showFired.hopeSide = true;
    audio.playBoom(0.95);
    engine.burstStandard(cx - 205, burstY + 60, 'crossette', 'amber', engine.detailCap, 0.98, engine.detailSparkCap);
    engine.burstStandard(cx + 205, burstY + 55, 'crackle', 'gold', engine.detailCap, 0.98, engine.detailSparkCap);
    if (isDawnSpecial) {
      engine.triggerDawnGlow();
      engine.burstStandard(cx, burstY - 145, 'willow', 'gold', engine.detailCap, 1.32, engine.detailSparkCap);
      engine.unlockEgg('egg_dawn', cx);
      engine.addFloatingText(theme.dawnEggLine, cx, burstY + 195, 28, '#ffe399', 2.4, 'blessing');
    }
  }

  if (!showFired.finale && showTime >= 6.75) {
    showFired.finale = true;
    audio.play('finale', 1);
    engine.triggerShake(6);
    engine.burstWord(cx, burstY, theme.yearLabel, font, 'gold', engine.detailCap, { width: 450, holdDur: 2.5, totalLife: 3.4 });
    engine.burstStandard(cx - 210, burstY - 120, 'willow', 'gold', engine.detailCap, 1.25, engine.detailSparkCap);
    engine.burstStandard(cx + 210, burstY - 115, 'willow', 'amber', engine.detailCap, 1.25, engine.detailSparkCap);
    engine.burstStandard(cx, burstY - 190, 'floral', 'pink', engine.detailCap, 1.15, engine.detailSparkCap);
    engine.triggerMeteorShower(16);
    engine.schedule(0.6, () => audio.play('crackle', 0.85));
  }

  if (showTime >= SHOW_DURATION) {
    engine.unlockEgg('egg_2027', cx);
    engine.clearFloatingTexts();
    engine.setSkyDim(0);
    mode = 'card';
    cardElapsed = 0;
    stampPlayed = false;
    pureModeLeft = 0;
    showTime = SHOW_DURATION;
    engine.setAmbient(true, cx, burstY - 80, font);
    syncActionBar();
    if (isRecording && recorder && recorder.state === 'recording') {
      setTimeout(() => {
        try {
          if (recorder && recorder.state === 'recording') recorder.stop();
        } catch (_) {}
      }, 950);
    }
  }
}

function drawTicketStub(c, cx, ty, tw, th, snap, sealScale = 1, sealAlpha = 0.92) {
  const pal = theme.palette;
  const tx = cx - tw / 2;
  const notchY = ty + th * 0.70;
  const notchR = 14;
  const k = Math.min(1, Math.max(0.76, th / 520));
  lastTicketRect = { x: tx, y: ty, w: tw, h: th };

  c.save();
  c.fillStyle = 'rgba(0, 0, 0, 0.48)';
  traceTicketPath(c, tx + 6, ty + 10, tw, th, 20, notchY, notchR);
  c.fill();

  traceTicketPath(c, tx, ty, tw, th, 20, notchY, notchR);
  c.fillStyle = 'rgba(9, 13, 28, 0.92)';
  c.fill();
  c.strokeStyle = 'rgba(242, 199, 110, 0.74)';
  c.lineWidth = 2;
  c.stroke();

  c.strokeStyle = 'rgba(255, 240, 196, 0.36)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(tx + 24, ty + 12);
  c.lineTo(tx + tw - 24, ty + 12);
  c.stroke();

  c.strokeStyle = 'rgba(242, 199, 110, 0.42)';
  c.lineWidth = 1.5;
  c.setLineDash([7, 7]);
  c.beginPath();
  c.moveTo(tx + notchR + 10, notchY);
  c.lineTo(tx + tw - notchR - 10, notchY);
  c.stroke();
  c.setLineDash([]);

  const padL = tx + 34;
  const textMaxW = tw - 68;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(242, 199, 110, 0.82)';
  c.font = `600 ${Math.round(18 * k)}px ${font}`;
  c.fillText(`${snap.ticketNo}  ·  ${theme.prevYearLabel} → ${theme.yearLabel}`, padL, ty + 36 * k);

  c.fillStyle = 'rgba(244, 232, 204, 0.64)';
  c.font = `500 ${Math.round(18 * k)}px ${font}`;
  c.fillText(`${theme.dateStamp}  ·  ${snap.yi}`, padL, ty + 66 * k);

  drawVermilionSeal(c, tx + tw - 82, ty + 92 * k, Math.round(46 * k), snap.stamp, font, pal.stampRed, sealScale, sealAlpha);

  c.fillStyle = pal.accentGoldBright;
  drawFittedText(c, snap.cardTo, padL, ty + 116 * k, textMaxW - 110, 34 * k, {
    fontSize: Math.round(26 * k), minFontSize: 18, fontWeight: '600', textAlign: 'left', maxLines: 1,
  });

  const byeLabel = `${theme.farewellPrefix} 的「${snap.farewell}」`;
  c.fillStyle = 'rgba(168, 212, 255, 0.72)';
  c.font = `500 ${Math.round(22 * k)}px ${font}`;
  const byeW = Math.min(textMaxW - 110, c.measureText(byeLabel).width);
  drawFittedText(c, byeLabel, padL, ty + 156 * k, textMaxW - 110, 30 * k, {
    fontSize: Math.round(22 * k), minFontSize: 15, textAlign: 'left', maxLines: 1,
  });
  c.strokeStyle = 'rgba(168, 212, 255, 0.65)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(padL, ty + 156 * k);
  c.lineTo(padL + Math.max(40, byeW - 4), ty + 156 * k);
  c.stroke();

  c.fillStyle = pal.accentGold;
  drawFittedText(c, `${theme.hopePrefix} · ${snap.hope}`, padL, ty + 212 * k, textMaxW - 16, 54 * k, {
    fontSize: Math.round(40 * k), minFontSize: 24, fontWeight: '700', textAlign: 'left', maxLines: 1,
  });

  const msgTop = ty + 254 * k;
  const msgH = Math.max(52, notchY - msgTop - 16 * k);
  c.fillStyle = pal.accentGold;
  c.fillRect(padL, msgTop + 6, 3, Math.max(24, msgH - 12));
  c.fillStyle = pal.paperText;
  drawFittedText(c, snap.message, padL + 18, msgTop + msgH / 2, textMaxW - 22, msgH, {
    fontSize: Math.round(24 * k), minFontSize: 16, lineHeight: 1.4, textAlign: 'left', maxLines: 3,
  });

  // --- 下半副券：左侧场馆与彩蛋进度 + 右侧自适应静态首页二维码 ---
  const stubH = ty + th - notchY;
  const stubCenterY = notchY + stubH / 2;

  c.fillStyle = 'rgba(244, 232, 204, 0.72)';
  c.font = `500 ${Math.round(18 * Math.max(0.85, k))}px ${font}`;
  c.fillText(theme.ticketVenue, padL, stubCenterY - 18 * k);

  const eggCount = engine.progress.unlockedEggs.length;
  for (let i = 0; i < theme.easterEggs.length; i++) {
    const unlocked = engine.hasEgg(theme.easterEggs[i].id);
    drawFourPointStar(c, padL + 8 + i * 24, stubCenterY + 18 * k, 8, unlocked, unlocked ? pal.accentGold : 'rgba(242, 199, 110, 0.4)');
  }
  c.fillStyle = pal.accentGoldBright;
  c.font = `600 ${Math.round(18 * Math.max(0.85, k))}px ${font}`;
  c.fillText(`${eggCount}/5 彩蛋`, padL + 136, stubCenterY + 18 * k);

  // 动态适配副券高度，确保任何短屏下二维码都不溢出底边
  const qrSize = Math.min(72, Math.max(54, Math.floor(stubH - 46)));
  const qrPad = 5;
  const boxSize = qrSize + qrPad * 2;
  const qrBoxX = tx + tw - 30 - boxSize;
  const qrBoxY = notchY + Math.max(8, (stubH - boxSize - 24) / 2);

  drawRoundRectPath(c, qrBoxX, qrBoxY, boxSize, boxSize, 9);
  c.fillStyle = 'rgba(251, 246, 234, 0.96)';
  c.fill();
  c.strokeStyle = 'rgba(242, 199, 110, 0.65)';
  c.lineWidth = 1.2;
  c.stroke();

  if (qrImg.complete && qrImg.naturalWidth > 0) {
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(qrImg, qrBoxX + qrPad, qrBoxY + qrPad, qrSize, qrSize);
    c.restore();
  } else {
    c.fillStyle = '#0a1020';
    c.textAlign = 'center';
    c.font = `600 14px ${font}`;
    c.fillText('QR', qrBoxX + boxSize / 2, qrBoxY + boxSize / 2);
  }

  c.textAlign = 'right';
  c.fillStyle = 'rgba(244, 232, 204, 0.72)';
  c.font = `500 13.5px ${font}`;
  c.fillText(`扫码放你的 ${theme.yearLabel} 烟花`, tx + tw - 28, qrBoxY + boxSize + 13);
  c.restore();
}

function render() {
  const cw = canvas.width;
  const ch = canvas.height;
  const shake = engine.getShakeOffset();
  const hasShake = shake.x !== 0 || shake.y !== 0;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (hasShake) {
    ctx.fillStyle = theme.palette.skyStops[0];
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(bgCanvas, shake.x * view.dpr * 0.65, shake.y * view.dpr * 0.65);
  } else {
    ctx.drawImage(bgCanvas, 0, 0);
  }

  engine.renderEffects(ctx, appBridge);
  appBridge.applyDesignTransform(ctx);

  const m = getMetrics();
  const pal = theme.palette;
  const ls = engine.progress.lastSelection;
  const currentRec = theme.recipients[ls.recipientIdx] || theme.recipients[0];
  const hideChrome = mode === 'show' || (mode === 'card' && pureModeLeft > 0) || isRecording;

  if (!hideChrome) {
    const eggCount = engine.progress.unlockedEggs.length;
    drawRoundRectPath(ctx, m.eggInfo.x, m.eggInfo.y + 12, m.eggInfo.w, 50, 25);
    ctx.fillStyle = 'rgba(6, 10, 22, 0.62)';
    ctx.fill();
    ctx.strokeStyle = pal.accentGoldHairline;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = pal.mutedWarm;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 20px ${font}`;
    ctx.fillText('彩蛋', m.eggInfo.x + 18, m.eggInfo.y + 37);
    const starStartX = m.eggInfo.x + 76;
    for (let i = 0; i < theme.easterEggs.length; i++) {
      const unlocked = engine.hasEgg(theme.easterEggs[i].id);
      drawFourPointStar(ctx, starStartX + i * 24, m.eggInfo.y + 37, unlocked ? 9 : 8, unlocked, unlocked ? pal.accentGold : 'rgba(242, 199, 110, 0.45)');
    }
    ctx.fillStyle = pal.accentGoldBright;
    ctx.textAlign = 'right';
    ctx.font = `600 20px ${font}`;
    ctx.fillText(`${eggCount}/5`, m.eggInfo.x + m.eggInfo.w - 16, m.eggInfo.y + 37);

    // 圆形 ♪ BGM 选曲按钮
    drawRoundRectPath(ctx, m.bgmBtn.x, m.bgmBtn.y, m.bgmBtn.w, m.bgmBtn.h, m.bgmBtn.h / 2);
    ctx.fillStyle = bgmPopover.classList.contains('hidden') ? 'rgba(10, 16, 34, 0.72)' : 'rgba(242, 199, 110, 0.24)';
    ctx.fill();
    ctx.strokeStyle = audio.isBgmMuted() ? 'rgba(244, 232, 204, 0.28)' : 'rgba(242, 199, 110, 0.62)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawMusicIcon(ctx, m.bgmBtn.x + m.bgmBtn.w / 2, m.bgmBtn.y + m.bgmBtn.h / 2, audio.isBgmMuted(), pal.accentGoldBright);

    drawRoundRectPath(ctx, m.recBtn.x, m.recBtn.y + 10, m.recBtn.w, 54, 27);
    ctx.fillStyle = 'rgba(10, 16, 34, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 199, 110, 0.56)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = pal.paperText;
    if (mode === 'card') {
      drawFittedText(ctx, '纯净模式', m.recBtn.x + m.recBtn.w / 2, m.recBtn.y + 37, m.recBtn.w - 18, 38, {
        fontSize: 22, minFontSize: 16, fontWeight: '600', maxLines: 1,
      });
    } else {
      drawFittedText(ctx, currentRec.chip, m.recBtn.x + m.recBtn.w / 2 - 12, m.recBtn.y + 37, m.recBtn.w - 40, 38, {
        fontSize: 22, minFontSize: 16, fontWeight: '600', maxLines: 1,
      });
      drawSwapIcon(ctx, m.recBtn.x + m.recBtn.w - 24, m.recBtn.y + 37, 7.5, pal.accentGold);
    }
  }

  if (mode === 'free') {
    ctx.fillStyle = 'rgba(244, 232, 204, 0.62)';
    drawFittedText(ctx, theme.detailTitle, m.cx, m.skyTop + 26, m.bw - 20, 34, {
      fontSize: 22, minFontSize: 16, maxLines: 1,
    });

    ctx.strokeStyle = 'rgba(168, 212, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m.bx, m.farewellLabelY);
    ctx.lineTo(m.cx - 126, m.farewellLabelY);
    ctx.moveTo(m.cx + 126, m.farewellLabelY);
    ctx.lineTo(m.right, m.farewellLabelY);
    ctx.stroke();
    ctx.fillStyle = '#a8d4ff';
    drawFittedText(ctx, `${theme.prevYearLabel} · 最想告别`, m.cx, m.farewellLabelY, 240, 28, {
      fontSize: 22, minFontSize: 16, fontWeight: '600', maxLines: 1,
    });

    for (const b of m.farewellButtons) {
      const active = ls.farewellIdx === b.idx;
      drawRoundRectPath(ctx, b.x, b.y, b.w, b.h, 12);
      ctx.fillStyle = active ? 'rgba(92, 158, 245, 0.28)' : 'rgba(6, 10, 24, 0.72)';
      ctx.fill();
      ctx.strokeStyle = active ? '#a8d4ff' : 'rgba(168, 212, 255, 0.24)';
      ctx.lineWidth = active ? 2 : 1.1;
      ctx.stroke();
      ctx.fillStyle = active ? '#f0f8ff' : 'rgba(218, 232, 252, 0.84)';
      drawFittedText(ctx, b.word, b.x + b.w / 2, b.y + b.h / 2, b.w - 14, b.h - 10, {
        fontSize: 26, minFontSize: 18, fontWeight: active ? '700' : '500', maxLines: 1,
      });
    }

    ctx.strokeStyle = pal.accentGoldHairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m.bx, m.hopeLabelY);
    ctx.lineTo(m.cx - 126, m.hopeLabelY);
    ctx.moveTo(m.cx + 126, m.hopeLabelY);
    ctx.lineTo(m.right, m.hopeLabelY);
    ctx.stroke();
    ctx.fillStyle = pal.accentGoldBright;
    drawFittedText(ctx, `${theme.yearLabel} · 最想点亮`, m.cx, m.hopeLabelY, 240, 28, {
      fontSize: 22, minFontSize: 16, fontWeight: '600', maxLines: 1,
    });

    for (const b of m.hopeButtons) {
      const active = ls.hopeIdx === b.idx;
      drawRoundRectPath(ctx, b.x, b.y, b.w, b.h, 12);
      ctx.fillStyle = active ? 'rgba(242, 199, 110, 0.24)' : 'rgba(6, 10, 24, 0.72)';
      ctx.fill();
      ctx.strokeStyle = active ? pal.accentGold : pal.accentGoldHairline;
      ctx.lineWidth = active ? 2 : 1.1;
      ctx.stroke();
      ctx.fillStyle = active ? pal.accentGoldBright : pal.paperText;
      drawFittedText(ctx, b.word, b.x + b.w / 2, b.y + b.h / 2, b.w - 14, b.h - 10, {
        fontSize: 26, minFontSize: 18, fontWeight: active ? '700' : '500', maxLines: 1,
      });
    }

    drawRoundRectPath(ctx, m.showBtn.x, m.showBtn.y, m.showBtn.w, m.showBtn.h, m.showBtn.h / 2);
    ctx.fillStyle = pal.accentGold;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 248, 224, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = pal.accentTextDark;
    drawFittedText(ctx, theme.showButtonLabel, m.showBtn.x + m.showBtn.w / 2, m.showBtn.y + m.showBtn.h / 2, m.showBtn.w - 28, m.showBtn.h - 12, {
      fontSize: 30, minFontSize: 20, fontWeight: '700', maxLines: 1,
    });
  } else if (mode === 'show') {
    if (showTitleAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = showTitleAlpha;
      ctx.fillStyle = pal.paperText;
      drawFittedText(ctx, showTitleText, m.cx, m.skyCenterY - 30, m.bw - 30, 68, {
        fontSize: 50, minFontSize: 30, fontWeight: '700', maxLines: 1,
      });
      ctx.restore();
    }
    if (!isRecording) {
      const barW = Math.min(300, m.bw - 60);
      const barX = m.cx - barW / 2;
      const barY = m.bb - 24;
      ctx.fillStyle = 'rgba(255, 246, 228, 0.14)';
      drawRoundRectPath(ctx, barX, barY, barW, 3, 1.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(242, 199, 110, 0.72)';
      drawRoundRectPath(ctx, barX, barY, Math.max(4, barW * Math.min(1, showTime / SHOW_DURATION)), 3, 1.5);
      ctx.fill();
    }
  } else if (mode === 'card') {
    const { x: _tx, y: ty, w: tw, h: th } = m.ticketRect;

    let sealScale = 1;
    let sealAlpha = 0.92;
    if (cardElapsed < 0.20) {
      sealScale = 1.65;
      sealAlpha = 0;
    } else if (cardElapsed < 0.52) {
      const p = (cardElapsed - 0.20) / 0.32;
      sealScale = p < 0.68
        ? (1.65 - (1.65 - 0.94) * (1 - Math.pow(1 - p / 0.68, 2.2)))
        : (0.94 + 0.06 * ((p - 0.68) / 0.32));
      sealAlpha = Math.min(0.92, p * 3.0);
    }
    drawTicketStub(ctx, m.cx, ty, tw, th, showSnapshot, sealScale, sealAlpha);

    if (pureModeLeft <= 0 && !isRecording) {
      drawRoundRectPath(ctx, m.replayBtn.x, m.replayBtn.y, m.replayBtn.w, m.replayBtn.h, m.replayBtn.h / 2);
      ctx.fillStyle = pal.accentGold;
      ctx.fill();
      ctx.fillStyle = pal.accentTextDark;
      drawFittedText(ctx, '再放一场', m.replayBtn.x + m.replayBtn.w / 2, m.replayBtn.y + m.replayBtn.h / 2, m.replayBtn.w - 20, 44, {
        fontSize: 25, minFontSize: 18, fontWeight: '700', maxLines: 1,
      });

      drawRoundRectPath(ctx, m.editBtn.x, m.editBtn.y, m.editBtn.w, m.editBtn.h, m.editBtn.h / 2);
      ctx.fillStyle = 'rgba(6, 10, 22, 0.78)';
      ctx.fill();
      ctx.strokeStyle = pal.accentGoldHairline;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = pal.paperText;
      const rightLabel = openedAsGift ? '我也放一场回礼' : '换组词';
      drawFittedText(ctx, rightLabel, m.editBtn.x + m.editBtn.w / 2, m.editBtn.y + m.editBtn.h / 2, m.editBtn.w - 20, 44, {
        fontSize: openedAsGift ? 22 : 25, minFontSize: 16, fontWeight: '600', maxLines: 1,
      });
    }
  }
}

// 交互事件
canvas.addEventListener('pointerdown', (e) => {
  if (!giftOverlay.classList.contains('hidden') || !shareModal.classList.contains('hidden')) return;
  const p = clientToDesign(e);
  const m = getMetrics();

  if (mode !== 'show' && (mode !== 'card' || pureModeLeft <= 0) && inRect(p, m.bgmBtn)) {
    unlockWithNotice();
    syncBgmPopover();
    bgmPopover.classList.toggle('hidden');
    return;
  }

  if (!bgmPopover.classList.contains('hidden')) {
    closeBgmPopover();
  }

  unlockWithNotice();

  if (mode === 'card') {
    if (pureModeLeft > 0) {
      pureModeLeft = 0;
      syncActionBar();
      return;
    }
    if (inRect(p, m.recBtn)) {
      pureModeLeft = 5.0;
      closeBgmPopover();
      syncActionBar();
      showToast('已进入 5 秒纯净模式，轻点屏幕恢复');
      return;
    }
    if (inRect(p, m.replayBtn)) {
      startShow();
      return;
    }
    if (inRect(p, m.editBtn)) {
      openedAsGift = false;
      mode = 'free';
      pureModeLeft = 0;
      engine.setSkyDim(0);
      engine.clearDawnGlow();
      engine.setAmbient(true, m.cx, m.skyCenterY - 20, font);
      syncActionBar();
      return;
    }
    if (!inRect(p, lastTicketRect)) {
      pureModeLeft = 5.0;
      closeBgmPopover();
      syncActionBar();
    }
    return;
  }
  if (mode === 'show') return;

  if (inRect(p, m.recBtn)) {
    const ls = engine.progress.lastSelection;
    ls.recipientIdx = (ls.recipientIdx + 1) % theme.recipients.length;
    engine.progress.dirtyByUser = true;
    engine.recordLaunch('select_rec', m.cx);
    return;
  }
  for (const b of m.farewellButtons) {
    if (inRect(p, b)) {
      engine.progress.lastSelection.farewellIdx = b.idx;
      engine.progress.dirtyByUser = true;
      fireAt({ x: m.cx, y: m.skyCenterY - 20 }, 0.85, true);
      return;
    }
  }
  for (const b of m.hopeButtons) {
    if (inRect(p, b)) {
      engine.progress.lastSelection.hopeIdx = b.idx;
      engine.progress.dirtyByUser = true;
      const { farewell, hope } = currentWords();
      if ((farewell === '失业' || farewell === '内耗') && (hope === '重新开始' || hope === '迎财神')) {
        engine.triggerDawnGlow();
        engine.unlockEgg('egg_dawn', m.cx);
      }
      fireAt({ x: m.cx, y: m.skyCenterY - 20 }, 1.05, true);
      return;
    }
  }
  if (inRect(p, m.showBtn)) {
    startShow();
    return;
  }
  if (p.y >= m.skyTop - 10 && p.y <= m.skyBottom + 10) {
    pointer = { id: e.pointerId, lastX: p.x, lastY: p.y, dist: 0, emitDist: 0 };
    engine.addTouchSpark(p.x, p.y, 'gold');
    fireAt(p, 1.08, true);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointer || e.pointerId !== pointer.id || mode !== 'free') return;
  const p = clientToDesign(e);
  const m = getMetrics();
  const d = Math.hypot(p.x - pointer.lastX, p.y - pointer.lastY);
  if (d >= 6) {
    pointer.lastX = p.x;
    pointer.lastY = p.y;
    pointer.dist += d;
    pointer.emitDist += d;
    engine.addTouchSpark(p.x, p.y, 'gold');
    if (pointer.emitDist >= 88 && p.y <= m.skyBottom + 24) {
      pointer.emitDist = 0;
      fireAt(p, 0.88, false);
    }
    if (pointer.dist >= 220 && !engine.hasEgg('egg_meteor')) {
      engine.unlockEgg('egg_meteor', m.cx);
      engine.triggerMeteorShower(14);
      audio.play('crackle', 0.85);
    }
  }
});

['pointerup', 'pointercancel'].forEach((ev) => {
  canvas.addEventListener(ev, () => { pointer = null; });
});

// 好友拆礼物开场
if (openedAsGift) {
  const { farewell, hope } = currentWords();
  const senderLabel = giftSenderName || '好友';
  giftTitleEl.textContent = `${senderLabel} 送你一场 ${theme.yearLabel} 跨年烟花`;
  giftSubEl.textContent = `告别「${farewell}」 · 点亮「${hope}」`;
  giftOverlay.classList.remove('hidden');
}

btnOpenGift.addEventListener('click', () => {
  giftOverlay.classList.add('hidden');
  unlockWithNotice();
  startShow();
});

// 可选署名分享弹层
function updateSharePreview() {
  shareUrlPreview.textContent = buildShareUrl(shareSenderInput.value);
}

btnCopy.addEventListener('click', () => {
  closeBgmPopover();
  shareSenderInput.value = savedSender;
  updateSharePreview();
  shareModal.classList.remove('hidden');
  setTimeout(() => shareSenderInput.focus(), 60);
});

shareSenderInput.addEventListener('input', updateSharePreview);

btnShareCancel.addEventListener('click', () => {
  shareModal.classList.add('hidden');
});

shareModal.addEventListener('click', (e) => {
  if (e.target === shareModal) shareModal.classList.add('hidden');
});

btnShareConfirm.addEventListener('click', async () => {
  savedSender = shareSenderInput.value.trim().slice(0, 8);
  try {
    localStorage.setItem(SENDER_STORAGE_KEY, savedSender);
  } catch (_) {}
  const url = buildShareUrl(savedSender);
  shareModal.classList.add('hidden');
  try {
    await navigator.clipboard.writeText(url);
    showToast(savedSender ? `已复制带署名「${savedSender}」的专属链接` : '已复制专属烟花链接，发给好友即可拆礼观看');
  } catch (_) {
    window.prompt('复制下面链接发给好友：', url);
  }
});

// 一键发到 X
btnShareX.addEventListener('click', () => {
  closeBgmPopover();
  const shareUrl = buildShareUrl(savedSender);
  const text = `告别 ${theme.prevYearLabel} 的「${showSnapshot.farewell}」，点亮 ${theme.yearLabel} 的「${showSnapshot.hope}」🎆 在城市天台放了一场专属跨年烟花，你也来放一场：`;
  const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
  window.open(intent, '_blank', 'noopener,noreferrer');
});

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// 1080×1920 高清纪念票根 PNG 导出（带静态首页二维码）
btnPng.addEventListener('click', () => {
  closeBgmPopover();
  const ow = 1080;
  const oh = 1920;
  const oc = document.createElement('canvas');
  oc.width = ow;
  oc.height = oh;
  const octx = oc.getContext('2d');
  paintCityBackdrop(octx, ow, oh, theme, true);

  const scale = ow / W;
  octx.save();
  const snapEng = createFireworksEngine(theme);
  snapEng.ensureOpeningBurst(font, W / 2, 330);
  snapEng.update(0.05);
  snapEng.renderEffects(octx, {
    font,
    safe: { left: 26, top: 32, right: W - 26, bottom: H - 32 },
    drawFittedText,
    applyDesignTransform(c) { c.setTransform(scale, 0, 0, scale, 0, 0); },
  });
  octx.setTransform(scale, 0, 0, scale, 0, 0);
  drawTicketStub(octx, W / 2, 520, 560, 540, showSnapshot, 1, 0.94);

  octx.fillStyle = 'rgba(244, 232, 204, 0.76)';
  drawFittedText(octx, `告别 ${theme.prevYearLabel} · 点亮 ${theme.yearLabel}`, W / 2, 1138, 580, 44, {
    fontSize: 30, minFontSize: 22, fontWeight: '600', maxLines: 1,
  });
  octx.fillStyle = 'rgba(242, 199, 110, 0.62)';
  drawFittedText(octx, BASE_SHARE_URL.replace(/^https?:\/\//, ''), W / 2, 1190, 600, 32, {
    fontSize: 19, minFontSize: 14, maxLines: 1,
  });
  octx.restore();

  oc.toBlob((blob) => {
    if (blob) {
      downloadBlob(blob, `firework-${theme.yearLabel}-${showSnapshot.hope}.png`);
      showToast('已生成 1080×1920 带码纪念票根 PNG');
    }
  }, 'image/png');
});

// 纯 JS 快速导出 4 秒轻量 GIF（360×640 @ 10fps × 38 帧）
btnGif.addEventListener('click', async () => {
  if (isExportingGif) return;
  closeBgmPopover();
  isExportingGif = true;
  btnGif.disabled = true;
  if (gifBtnLabel) gifBtnLabel.textContent = '生成中…';
  showToast('正在编码 4 秒轻量 GIF，请稍候…', 6000);

  await new Promise((r) => setTimeout(r, 30));
  try {
    const gw = 360;
    const gh = 640;
    const off = document.createElement('canvas');
    off.width = gw;
    off.height = gh;
    const octx = off.getContext('2d', { willReadFrequently: true });

    const gBg = document.createElement('canvas');
    gBg.width = gw;
    gBg.height = gh;
    paintCityBackdrop(gBg.getContext('2d'), gw, gh, theme, true);

    const gScale = gw / W;
    const gOy = (gh - H * gScale) * 0.25;
    const gEng = createFireworksEngine(theme);
    gEng.setAmbient(false);
    const gBridge = {
      font,
      safe: { left: 24, top: 32, right: W - 24, bottom: H - 32 },
      drawFittedText,
      applyDesignTransform(c) { c.setTransform(gScale, 0, 0, gScale, 0, gOy); },
    };

    const encoder = new GifEncoder(gw, gh);
    const fps = 10;
    const dt = 1 / fps;
    const totalFrames = 38;
    const meta = theme.hopeMeta[showSnapshot.hope] || { style: 'willow', colorKey: 'gold' };

    for (let f = 0; f < totalFrames; f++) {
      if (f === 1) {
        gEng.setSkyDim(0.24);
        gEng.burstWord(360, 460, showSnapshot.farewell, font, 'ice', gEng.detailCap, {
          dissolve: true, width: showSnapshot.farewell.length >= 4 ? 380 : 280, holdDur: 0.75, totalLife: 1.15,
        });
      }
      if (f === 10) {
        gEng.setSkyDim(0);
        gEng.burstWord(360, 450, showSnapshot.hope, font, meta.colorKey, gEng.detailCap, {
          width: showSnapshot.hope.length >= 4 ? 480 : 340, holdDur: 1.35, totalLife: 1.85,
        });
        gEng.burstStandard(150, 320, meta.style, 'gold', gEng.detailCap, 1.05, gEng.detailSparkCap);
        gEng.burstStandard(570, 340, 'floral', meta.colorKey, gEng.detailCap, 1.0, gEng.detailSparkCap);
      }
      if (f === 22) {
        gEng.burstWord(360, 440, theme.yearLabel, font, 'gold', gEng.detailCap, {
          width: 440, holdDur: 1.6, totalLife: 2.2,
        });
        gEng.burstStandard(165, 310, 'willow', 'gold', gEng.detailCap, 1.15, gEng.detailSparkCap);
        gEng.burstStandard(555, 305, 'willow', 'amber', gEng.detailCap, 1.15, gEng.detailSparkCap);
        gEng.triggerMeteorShower(10);
      }
      gEng.update(dt);

      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.drawImage(gBg, 0, 0);
      gEng.renderEffects(octx, gBridge);
      octx.setTransform(gScale, 0, 0, gScale, 0, gOy);
      octx.fillStyle = 'rgba(6, 10, 22, 0.72)';
      drawRoundRectPath(octx, 84, 960, 552, 118, 22);
      octx.fill();
      octx.strokeStyle = 'rgba(242, 199, 110, 0.65)';
      octx.lineWidth = 2;
      octx.stroke();
      octx.fillStyle = '#ffe3a3';
      drawFittedText(octx, `${theme.farewellPrefix}「${showSnapshot.farewell}」 → ${theme.hopePrefix}「${showSnapshot.hope}」`, 360, 1002, 512, 42, {
        fontSize: 25, minFontSize: 16, fontWeight: '700', maxLines: 1,
      });
      octx.fillStyle = 'rgba(244, 232, 204, 0.72)';
      drawFittedText(octx, `${theme.dateStamp} · ${showSnapshot.yi}`, 360, 1048, 480, 32, {
        fontSize: 20, minFontSize: 14, maxLines: 1,
      });

      const img = octx.getImageData(0, 0, gw, gh);
      encoder.addFrame(img.data, Math.round(dt * 1000));
      if (f % 8 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    const blob = encoder.finish();
    downloadBlob(blob, `firework-${theme.yearLabel}-${showSnapshot.hope}.gif`);
    showToast(`GIF 导出完成（${(blob.size / 1024).toFixed(0)} KB）`);
  } catch (err) {
    console.error(err);
    showToast('GIF 导出失败，请重试或改存 PNG');
  } finally {
    isExportingGif = false;
    btnGif.disabled = false;
    if (gifBtnLabel) gifBtnLabel.textContent = '4s GIF';
  }
});

// 录制 10 秒含音效与 BGM 视频（WebM / MP4）
btnVideo.addEventListener('click', () => {
  if (isRecording) return;
  closeBgmPopover();
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
    showToast('当前浏览器不支持录制视频，请改用「导出 4 秒 GIF」');
    return;
  }
  unlockWithNotice();
  const canvasStream = canvas.captureStream(30);
  const audioTracks = audio.getAudioTracks();
  const combined = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);

  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  try {
    recorder = mimeType ? new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 2400000 }) : new MediaRecorder(combined);
  } catch (_) {
    showToast('录制初始化失败，请改用「导出 4 秒 GIF」');
    return;
  }
  recordingChunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) recordingChunks.push(ev.data);
  };
  recorder.onstop = () => {
    isRecording = false;
    syncActionBar();
    const ext = (recorder.mimeType || mimeType).includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(recordingChunks, { type: recorder.mimeType || mimeType || 'video/webm' });
    downloadBlob(blob, `firework-${theme.yearLabel}-${showSnapshot.hope}.${ext}`);
    showToast(`视频录制完成（${(blob.size / 1024 / 1024).toFixed(2)} MB）`);
  };
  isRecording = true;
  recorder.start();
  showToast('正在录制 10 秒专属烟花秀（含背景音乐）…', 3000);
  startShow();
});

// 启动循环 & 监听 Safari 动态工具栏变化
resize();
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', resize);
}
{
  const m = getMetrics();
  engine.setAmbient(true, m.cx, m.skyCenterY - 20, font);
  engine.ensureOpeningBurst(font, m.cx, m.skyCenterY - 20);
}

let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  if (mode === 'show') {
    tickShow(dt);
  } else if (mode === 'card') {
    cardElapsed += dt;
    if (!stampPlayed && cardElapsed >= 0.25) {
      stampPlayed = true;
      audio.play('stamp_chime', 0.92);
    }
    if (pureModeLeft > 0) {
      pureModeLeft = Math.max(0, pureModeLeft - dt);
      if (pureModeLeft === 0) syncActionBar();
    }
  }
  engine.update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
