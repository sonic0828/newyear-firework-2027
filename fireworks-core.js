// 《2027 跨年许愿烟花》共享烟花物理与渲染引擎
// 烟花物理与多形态礼花算法参考并衍生自开源项目 NianBroken/Firework_Simulator (Apache-2.0 License)
//   https://github.com/NianBroken/Firework_Simulator
//   Copyright © 2022 NianBroken (modified for Douyin Interact Bridge single-canvas container)
//
// 核心升级：
//   1. 离屏 trailsCanvas（destination-out 衰减）实现锋利绚烂的 Star/Spark 长火线拖尾
//   2. 移植 3D 球壳分布 createBurst + 9 种宏大礼花（菊花+花蕊/金柳/十字裂变/二次花簇/爆裂/频闪/3D环/双心/棕榈）
//   3. 动态天空染色（Sky Lighting）照亮夜空与江面倒影
//   4. 清晰火芯烟花字（放大字幅 + 细锐点阵 + 柔和火芯光字层 + 停留延长至 ~3.8s）
//   5. 全程零 ctx.shadowBlur、零每帧 createRadialGradient/createLinearGradient

import { getTheme } from './themes.js';

export const COLOR_PALETTES = {
  gold: { hex: '#ffca52', rgb: [255, 202, 82], core: '#fff5d1', spark: '#ffd97a' },
  amber: { hex: '#ff8a3d', rgb: [255, 138, 61], core: '#ffe2ba', spark: '#ffc478' },
  pink: { hex: '#ff5d9e', rgb: [255, 93, 158], core: '#ffe0ed', spark: '#ffa8cc' },
  cyan: { hex: '#4ee2ff', rgb: [78, 226, 255], core: '#dcfaff', spark: '#9cf0ff' },
  mint: { hex: '#4af2a1', rgb: [74, 242, 161], core: '#dcffef', spark: '#99f7c9' },
  violet: { hex: '#c084ff', rgb: [192, 132, 255], core: '#f3e5ff', spark: '#dbb8ff' },
  ice: { hex: '#8bc8ff', rgb: [139, 200, 255], core: '#e6f3ff', spark: '#bddfff' },
  red: { hex: '#ff3b5c', rgb: [255, 59, 92], core: '#ffd9df', spark: '#ffbf5c' },
  white: { hex: '#ffffff', rgb: [255, 255, 255], core: '#ffffff', spark: '#ffe9b8' },
};

const COLOR_KEYS = Object.keys(COLOR_PALETTES);
const INVISIBLE = '_INVIS_';
const PI_2 = Math.PI * 2;
const PI_HALF = Math.PI * 0.5;
const GRAVITY = 215; // 设计坐标像素/s²（营造舒缓宏大的真实高空坠落感）

const FEED_MAX_STARS = 420;
const FEED_MAX_SPARKS = 460;
const DETAIL_MAX_STARS = 720;
const DETAIL_MAX_SPARKS = 720;
const MAX_SHELLS = 20;
const MAX_METEORS = 28;
const MAX_TOUCH_TRAIL = 34;

const DESIGN_W = 720;
const DESIGN_H = 1560;
const TRAIL_SCALE = 1; // 720×1560 离屏火线画布（单边 ≤ 1560，远低于 2048 上限）

const DOT_MATRIX_CACHE = new Map();
const SPRITE_CACHE = {
  atlas: null,
  glow: Object.create(null),
  flash: Object.create(null),
  ready: false,
};

const ATLAS_CELL = 64;

function makeOffscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function bakeGlowCell(g, cx, cy, half, rgb) {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.92)`);
  grad.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.3)`);
  grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = grad;
  g.fillRect(cx - half, cy - half, half * 2, half * 2);
}

function bakeFlashCell(g, cx, cy, half, rgb) {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.98)');
  grad.addColorStop(0.14, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.52)`);
  grad.addColorStop(0.45, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.16)`);
  grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = grad;
  g.fillRect(cx - half, cy - half, half * 2, half * 2);
}

// 1 张 576×128 离屏图集承载全部发光球与强爆闪贴图
export function ensureSprites() {
  if (SPRITE_CACHE.ready) return;
  SPRITE_CACHE.ready = true;
  const atlas = makeOffscreen(COLOR_KEYS.length * ATLAS_CELL, ATLAS_CELL * 2);
  const g = atlas.getContext('2d');
  const half = ATLAS_CELL / 2;
  for (let i = 0; i < COLOR_KEYS.length; i++) {
    const k = COLOR_KEYS[i];
    const rgb = COLOR_PALETTES[k].rgb;
    const sx = i * ATLAS_CELL;
    bakeGlowCell(g, sx + half, half, half, rgb);
    SPRITE_CACHE.glow[k] = { sx, sy: 0, sw: ATLAS_CELL, sh: ATLAS_CELL };
    bakeFlashCell(g, sx + half, ATLAS_CELL + half, half, rgb);
    SPRITE_CACHE.flash[k] = { sx, sy: ATLAS_CELL, sw: ATLAS_CELL, sh: ATLAS_CELL };
  }
  SPRITE_CACHE.atlas = atlas;
}

function blitSprite(ctx, rect, dx, dy, dw, dh) {
  if (!SPRITE_CACHE.atlas || !rect) return;
  ctx.drawImage(SPRITE_CACHE.atlas, rect.sx, rect.sy, rect.sw, rect.sh, dx, dy, dw, dh);
}

// 一次性离线高分辨率采样烟花字点阵坐标（清晰细锐不糊团）
export function sampleWordPoints(text, fontFamily, maxPoints = 280) {
  const str = String(text || '');
  const key = `${str}|${maxPoints}|${fontFamily}`;
  if (DOT_MATRIX_CACHE.has(key)) return DOT_MATRIX_CACHE.get(key);
  const len = Math.max(1, str.length);
  const cw = len >= 4 ? 520 : len >= 3 ? 420 : 340;
  const ch = 160;
  const c = makeOffscreen(cw, ch);
  const g = c.getContext('2d');
  const fs = len >= 4 ? 108 : len === 3 ? 116 : len === 2 ? 132 : 138;
  g.clearRect(0, 0, cw, ch);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${fs}px ${fontFamily || 'sans-serif'}`;
  g.fillText(str, cw / 2, ch / 2);

  const raw = [];
  let minX = cw;
  let maxX = 0;
  let minY = ch;
  let maxY = 0;
  try {
    const data = g.getImageData(0, 0, cw, ch).data;
    const step = len >= 4 ? 4 : 5;
    for (let y = 0; y < ch; y += step) {
      for (let x = 0; x < cw; x += step) {
        if (data[(y * cw + x) * 4 + 3] > 140) {
          raw.push([x, y]);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  } catch (_) {}

  const pts = [];
  if (raw.length > 0) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const halfW = Math.max(1, (maxX - minX) * 0.5);
    const halfH = Math.max(1, (maxY - minY) * 0.5);
    const stride = raw.length > maxPoints ? raw.length / maxPoints : 1;
    const jRng = mulberry32(str.length * 997 + (str.charCodeAt(0) || 1));
    for (let i = 0; i < raw.length && pts.length < maxPoints; i += stride) {
      const p = raw[Math.floor(i)];
      pts.push({
        nx: (p[0] - cx) / halfW + (jRng() - 0.5) * 0.028, // -1..1 按真实宽高比保留字形并微扰消除齐整网格感
        ny: (p[1] - cy) / halfH + (jRng() - 0.5) * 0.036,
      });
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * PI_2;
      pts.push({ nx: Math.cos(a), ny: Math.sin(a) });
    }
  }
  const result = {
    pts,
    aspect: Math.max(1, maxX - minX) / Math.max(1, maxY - minY),
    fs,
  };
  if (DOT_MATRIX_CACHE.size > 40) DOT_MATRIX_CACHE.clear();
  DOT_MATRIX_CACHE.set(key, result);
  return result;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawRoundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// 电影级三层深夜城市天台夜景（静态离屏缓存，渐变全部置于半透明纯色填充前）
export function paintCityBackdrop(ctx, cw, ch, theme, isDetail = false) {
  const pal = theme.palette;
  const rng = mulberry32(theme.id === 'spring2027' ? 992027 : 2027009);
  ctx.globalAlpha = 1;

  // 1. 深邃夜空主渐变
  const skyGrad = ctx.createLinearGradient(0, 0, 0, ch);
  skyGrad.addColorStop(0, pal.skyStops[0]);
  skyGrad.addColorStop(0.28, pal.skyStops[1]);
  skyGrad.addColorStop(0.56, pal.skyStops[2]);
  skyGrad.addColorStop(0.72, pal.skyStops[3]);
  skyGrad.addColorStop(1, pal.skyStops[4]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, cw, ch);

  const horizonY = ch * (isDetail ? 0.62 : 0.56);
  const riverBottomY = ch * (isDetail ? 0.72 : 0.655);

  // 2. 江面渐变（提前）
  const riverGrad = ctx.createLinearGradient(0, horizonY, 0, riverBottomY);
  riverGrad.addColorStop(0, pal.riverTop);
  riverGrad.addColorStop(1, pal.riverBottom);
  ctx.fillStyle = riverGrad;
  ctx.fillRect(0, horizonY, cw, riverBottomY - horizonY);

  // 3. 地平线暖金薄雾
  const hGlow = ctx.createRadialGradient(cw * 0.5, horizonY, cw * 0.04, cw * 0.5, horizonY, cw * 0.92);
  hGlow.addColorStop(0, pal.horizonGlow);
  hGlow.addColorStop(0.5, 'rgba(92, 108, 178, 0.08)');
  hGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, horizonY - cw * 0.92, cw, cw * 0.92);

  // 4. 左上弯月柔光（远避开右上胶囊与顶部标题）
  const moonX = cw * 0.14;
  const moonY = ch * (isDetail ? 0.25 : 0.24);
  const moonR = Math.max(10, Math.min(cw, ch) * 0.022);
  const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.35, moonX, moonY, moonR * 4.5);
  moonHalo.addColorStop(0, 'rgba(255, 240, 200, 0.26)');
  moonHalo.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 4.5, 0, PI_2);
  ctx.fill();

  // 5. 春节红灯笼光晕（提前）
  const lanternXs = theme.lanterns ? [cw * 0.08, cw * 0.92] : [];
  const lanternY = ch * 0.12;
  const lanternR = Math.max(11, cw * 0.028);
  lanternXs.forEach((lx) => {
    const lg = ctx.createRadialGradient(lx, lanternY, 2, lx, lanternY, lanternR * 3.2);
    lg.addColorStop(0, 'rgba(255, 92, 66, 0.36)');
    lg.addColorStop(1, 'rgba(255, 92, 66, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, lanternY, lanternR * 3.2, 0, PI_2);
    ctx.fill();
  });

  // 5b. 地标摩天楼年份巨屏柔光（渐变置于半透明纯色填充前）
  const towerW = cw * 0.115;
  const towerH = ch * (isDetail ? 0.17 : 0.165);
  const towerX = cw * 0.72;
  const towerTop = horizonY - towerH;
  const towerScreenH = towerH * 0.25;
  const towerScreenY = towerTop + towerH * 0.14;
  const towerGlow = ctx.createRadialGradient(
    towerX + towerW * 0.5,
    towerScreenY + towerScreenH * 0.5,
    towerW * 0.1,
    towerX + towerW * 0.5,
    towerScreenY + towerScreenH * 0.5,
    towerW * 1.15
  );
  towerGlow.addColorStop(0, 'rgba(255, 206, 118, 0.22)');
  towerGlow.addColorStop(1, 'rgba(255, 206, 118, 0)');
  ctx.fillStyle = towerGlow;
  ctx.beginPath();
  ctx.arc(towerX + towerW * 0.5, towerScreenY + towerScreenH * 0.5, towerW * 1.15, 0, PI_2);
  ctx.fill();

  // 6. 精细星点（大小分层次）
  for (let i = 0; i < 88; i++) {
    const sx = rng() * cw;
    const sy = rng() * horizonY * 0.9;
    const sr = 0.55 + rng() * 1.45;
    ctx.fillStyle = `rgba(255, 246, 224, ${(0.22 + rng() * 0.6).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, PI_2);
    ctx.fill();
  }

  // 弯月实体
  ctx.fillStyle = '#fff1cf';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, PI_2);
  ctx.fill();
  ctx.fillStyle = pal.skyStops[1];
  ctx.beginPath();
  ctx.arc(moonX + moonR * 0.34, moonY - moonR * 0.15, moonR * 0.88, 0, PI_2);
  ctx.fill();

  // 7. 远景城市剪影 + 电视塔地标 + 红色航空微灯
  ctx.fillStyle = pal.cityFar;
  let bx = -cw * 0.02;
  while (bx < cw * 1.04) {
    const bw = cw * (0.04 + rng() * 0.075);
    const bh = ch * (0.05 + rng() * 0.13);
    ctx.fillRect(bx, horizonY - bh, bw + 1, bh + 4);
    if (rng() > 0.72) {
      const spireX = bx + bw * 0.5;
      const spireH = ch * (0.035 + rng() * 0.055);
      ctx.fillRect(spireX - 1.5, horizonY - bh - spireH, 3, spireH);
      ctx.fillStyle = 'rgba(255, 92, 82, 0.78)';
      ctx.beginPath();
      ctx.arc(spireX, horizonY - bh - spireH, 2.2, 0, PI_2);
      ctx.fill();
      ctx.fillStyle = pal.cityFar;
    }
    bx += bw * (0.85 + rng() * 0.2);
  }

  // 7b. 地标摩天楼实体与发光年份屏（随系统年份自动变化）
  ctx.fillStyle = pal.cityMid;
  ctx.fillRect(towerX, towerTop, towerW, towerH + 4);
  ctx.fillStyle = pal.cityFar;
  ctx.fillRect(towerX + towerW * 0.48, towerTop - ch * 0.045, Math.max(2, cw * 0.005), ch * 0.045);
  ctx.fillStyle = 'rgba(255, 96, 86, 0.85)';
  ctx.beginPath();
  ctx.arc(towerX + towerW * 0.48 + Math.max(1, cw * 0.0025), towerTop - ch * 0.045, 2.2, 0, PI_2);
  ctx.fill();
  ctx.fillStyle = 'rgba(24, 34, 62, 0.88)';
  ctx.fillRect(towerX + towerW * 0.1, towerScreenY, towerW * 0.8, towerScreenH);
  ctx.strokeStyle = 'rgba(255, 214, 134, 0.38)';
  ctx.lineWidth = Math.max(1, cw * 0.002);
  ctx.strokeRect(towerX + towerW * 0.1, towerScreenY, towerW * 0.8, towerScreenH);
  ctx.fillStyle = 'rgba(255, 224, 148, 0.78)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(10, Math.round(towerW * 0.25))}px sans-serif`;
  ctx.fillText(theme.yearLabel || '2027', towerX + towerW * 0.5, towerScreenY + towerScreenH * 0.52);

  // 8. 中景与近景大厦 + 暖色万家灯火 + 水面竖向倒影
  const winCols = [pal.winWarm, pal.winAmber, pal.winCool, pal.winRose];
  bx = -cw * 0.01;
  while (bx < cw * 1.02) {
    const bw = cw * (0.052 + rng() * 0.088);
    const bh = ch * (0.038 + rng() * 0.095);
    const topY = horizonY - bh;
    ctx.fillStyle = rng() > 0.45 ? pal.cityNear : pal.cityMid;
    ctx.fillRect(bx, topY, bw + 1, bh + 3);
    ctx.fillStyle = 'rgba(255, 224, 160, 0.10)';
    ctx.fillRect(bx, topY, bw, Math.max(1, ch * 0.0018));
    const cols = Math.max(2, Math.floor(bw / Math.max(6, cw * 0.015)));
    const rows = Math.max(2, Math.floor(bh / Math.max(7, ch * 0.013)));
    const padX = bw / (cols + 1);
    const padY = bh / (rows + 1);
    const winW = Math.max(2, padX * 0.42);
    const winH = Math.max(2, padY * 0.36);
    for (let r = 1; r <= rows; r++) {
      for (let c = 1; c <= cols; c++) {
        if (rng() > 0.38) continue;
        const wx = bx + c * padX - winW / 2;
        const wy = topY + r * padY - winH / 2;
        const col = winCols[Math.floor(rng() * winCols.length)];
        ctx.globalAlpha = 0.28 + rng() * 0.54;
        ctx.fillStyle = col;
        ctx.fillRect(wx, wy, winW, winH);
        const ry = horizonY + (horizonY - wy) * 0.38;
        if (ry < riverBottomY - 2) {
          ctx.globalAlpha = 0.10;
          ctx.fillRect(wx - 0.5, ry, winW + 1, Math.max(1.2, winH * 1.1));
        }
      }
    }
    ctx.globalAlpha = 1;
    bx += bw * (0.88 + rng() * 0.15);
  }

  // 江面横向微光波纹
  for (let i = 0; i < 34; i++) {
    const wy = horizonY + rng() * (riverBottomY - horizonY);
    const ww = cw * (0.04 + rng() * 0.18);
    const wx = rng() * (cw - ww);
    ctx.fillStyle = `rgba(255, 224, 156, ${(0.04 + rng() * 0.08).toFixed(2)})`;
    ctx.fillRect(wx, wy, ww, Math.max(1, ch * 0.0014));
  }

  // 9. 前景深夜天台（精致栏杆 + 极简侧背影风衣剪影，克制电影构图）
  const railY = ch * (isDetail ? 0.675 : 0.60);
  const deckY = ch * (isDetail ? 0.742 : 0.665);
  ctx.fillStyle = pal.rooftop;
  ctx.fillRect(0, deckY, cw, ch - deckY);

  // 细长栏杆
  const barH = Math.max(2.5, ch * 0.0036);
  ctx.fillRect(0, railY, cw, barH);
  ctx.fillRect(0, railY + (deckY - railY) * 0.5, cw, Math.max(1.6, barH * 0.55));
  const postStep = Math.max(36, cw * 0.11);
  for (let px = postStep * 0.45; px < cw; px += postStep) {
    ctx.fillRect(px, railY, Math.max(2, cw * 0.004), deckY - railY + 2);
  }
  ctx.fillStyle = pal.rooftopRim;
  ctx.fillRect(0, railY, cw, Math.max(1.2, ch * 0.0015));

  // 侧背影人影（柔和肩线与围巾轮廓 + 微弱金色轮廓光）
  const px = cw * (isDetail ? 0.15 : 0.125);
  const hY = railY - ch * 0.032;
  const hR = Math.max(7, Math.min(cw, ch) * 0.0155);
  ctx.fillStyle = pal.rooftop;
  ctx.beginPath();
  ctx.arc(px, hY, hR, 0, PI_2);
  ctx.fill();
  // 大衣与微扬围巾轮廓
  ctx.beginPath();
  ctx.moveTo(px - hR * 0.42, hY + hR * 0.78);
  ctx.quadraticCurveTo(px - hR * 1.48, hY + hR * 1.15, px - hR * 1.55, deckY + 2);
  ctx.lineTo(px + hR * 1.65, deckY + 2);
  ctx.quadraticCurveTo(px + hR * 1.5, hY + hR * 1.25, px + hR * 0.48, hY + hR * 0.78);
  ctx.closePath();
  ctx.fill();
  // 微扬的围巾剪影增加故事感
  ctx.beginPath();
  ctx.moveTo(px + hR * 0.4, hY + hR * 0.85);
  ctx.quadraticCurveTo(px + hR * 1.9, hY + hR * 0.95, px + hR * 2.35, hY + hR * 1.55);
  ctx.quadraticCurveTo(px + hR * 1.55, hY + hR * 1.42, px + hR * 0.35, hY + hR * 1.15);
  ctx.closePath();
  ctx.fill();
  // 头部与肩缘暖金背光
  ctx.strokeStyle = 'rgba(255, 214, 134, 0.45)';
  ctx.lineWidth = Math.max(1.2, cw * 0.0024);
  ctx.beginPath();
  ctx.arc(px, hY, hR, -Math.PI * 0.85, -Math.PI * 0.02);
  ctx.stroke();

  // 春节灯笼实体
  lanternXs.forEach((lx) => {
    ctx.fillStyle = '#d9382e';
    ctx.beginPath();
    ctx.ellipse(lx, lanternY, lanternR * 0.85, lanternR, 0, 0, PI_2);
    ctx.fill();
    ctx.fillStyle = '#ffd56a';
    ctx.fillRect(lx - lanternR * 0.35, lanternY - lanternR - 3, lanternR * 0.7, 3.5);
    ctx.fillRect(lx - lanternR * 0.35, lanternY + lanternR - 1, lanternR * 0.7, 3.5);
  });
}

export function createFireworksEngine(theme = getTheme()) {
  ensureSprites();

  // 离屏长拖尾火线画布（Firework_Simulator 核心质感来源：透明底 destination-out 淡出）
  const trailsCanvas = makeOffscreen(Math.round(DESIGN_W * TRAIL_SCALE), Math.round(DESIGN_H * TRAIL_SCALE));
  const trailsCtx = trailsCanvas.getContext('2d');

  // 共享进度（接入云存档）
  const progress = {
    totalLaunched: 0,
    wishCounts: Object.create(null),
    unlockedEggs: [],
    lastSelection: {
      farewellIdx: 0,
      hopeIdx: 0,
      recipientIdx: 0,
    },
    dirtyByUser: false,
  };

  // Firework_Simulator 风格实体集合
  const shells = [];
  const stars = [];     // 主星（长火线 + 可带花蕊/二次裂变/频闪/尾迹）
  const sparks = [];    // 细碎火星（金粉瀑布/爆裂碎珠）
  const flashes = [];   // 爆心瞬时强闪光
  const wordOverlays = []; // 清晰火芯烟花字（叠加在点阵正下方，大幅提升清晰度与停留感）
  const meteors = [];
  const texts = [];
  const touchTrail = [];
  const pendingTimers = [];
  const twinkleStars = [];

  for (let i = 0; i < 20; i++) {
    twinkleStars.push({
      x: 36 + Math.random() * 648,
      y: 80 + Math.random() * 760,
      r: 1.8 + Math.random() * 3.0,
      phase: Math.random() * PI_2,
      speed: 1.3 + Math.random() * 2.1,
    });
  }

  // 动态天空染色（模拟 Firework_Simulator colorSky）
  const skyColor = { r: 0, g: 0, b: 0 };
  let skyDim = 0;
  let skyDimTarget = 0;
  let shakeAmp = 0;
  let shakeT = 0;
  let shakeX = 0;
  let shakeY = 0;
  let hasLeftBurst = false;
  let hasRightBurst = false;
  let openingReady = false;
  let dawnGlow = 0;
  let ambientCooldown = 0.8;
  let ambientOn = true;
  let ambientCenterX = 360;
  let ambientCenterY = 460;
  let ambientFont = 'sans-serif';
  let onProgressChange = null;
  let onEggUnlock = null;

  function setHooks(hooks = {}) {
    onProgressChange = hooks.onProgressChange || null;
    onEggUnlock = hooks.onEggUnlock || null;
  }

  function hasEgg(id) {
    return progress.unlockedEggs.includes(id);
  }

  function unlockEgg(id, cx = 360) {
    if (hasEgg(id)) return false;
    progress.unlockedEggs.push(id);
    const meta = theme.easterEggs.find((e) => e.id === id);
    const label = meta ? meta.name : id;
    addFloatingText(`解锁彩蛋 · ${label}`, cx, 304, 26, '#ffe3a3', 2.4, 'egg');
    onProgressChange?.();
    onEggUnlock?.(id, meta);
    return true;
  }

  function recordLaunch(wishId, burstX = 360) {
    progress.totalLaunched += 1;
    if (wishId) progress.wishCounts[wishId] = (progress.wishCounts[wishId] || 0) + 1;
    if (burstX < 320) hasLeftBurst = true;
    if (burstX > 400) hasRightBurst = true;
    if (hasLeftBurst && hasRightBurst) unlockEgg('egg_hearts', 360);
    if (progress.totalLaunched >= 12) unlockEgg('egg_golden_rain', 360);
    onProgressChange?.();
  }

  function addFloatingText(str, x, y, size, color, life = 2.8, kind = 'blessing') {
    for (let i = texts.length - 1; i >= 0; i--) {
      if (texts[i].kind === kind) texts.splice(i, 1);
    }
    if (texts.length > 4) texts.shift();
    texts.push({ str, x, y, size, color, t: 0, life, kind });
  }

  function clearFloatingTexts() {
    texts.length = 0;
  }

  let soundGeneration = 0;
  function clearPendingBursts() {
    soundGeneration++;
    pendingTimers.length = 0;
    for (const shell of shells) {
      shell.onBurst = null;
      shell.audio = null;
    }
  }

  function schedule(delay, fn) {
    pendingTimers.push({ left: Math.max(0, delay), fn });
  }

  function clearTrails() {
    trailsCtx.setTransform(1, 0, 0, 1, 0, 0);
    trailsCtx.clearRect(0, 0, trailsCanvas.width, trailsCanvas.height);
  }

  function pushFlash(x, y, colorKey, radius = 210) {
    if (flashes.length > 8) flashes.shift();
    flashes.push({
      x,
      y,
      colorKey: SPRITE_CACHE.flash[colorKey] ? colorKey : 'gold',
      radius,
      t: 0,
      life: 0.24,
    });
  }

  function pickColor(exclude) {
    const list = ['gold', 'amber', 'pink', 'cyan', 'mint', 'violet', 'red'];
    const filtered = exclude ? list.filter((c) => c !== exclude) : list;
    return filtered[Math.floor(Math.random() * filtered.length)];
  }

  function pushStar(s, maxCap) {
    if (stars.length >= maxCap) {
      // 优先淘汰非文字普通星
      let idx = 0;
      for (let i = 0; i < Math.min(28, stars.length); i++) {
        if (!stars[i].isWord) {
          idx = i;
          break;
        }
      }
      stars.splice(idx, 1);
    }
    stars.push(s);
  }

  function pushSpark(sp, maxCap) {
    if (sparks.length >= maxCap) sparks.shift();
    sparks.push(sp);
  }

  // 移植自 NianBroken/Firework_Simulator 的 3D 球壳均匀分布函数
  function createSphereBurst(count, factory) {
    const radius = 0.5 * Math.sqrt(count / Math.PI);
    const circ = 2 * radius * Math.PI;
    const halfCirc = circ / 2;
    for (let ringIndex = 0; ringIndex <= halfCirc; ringIndex += 1) {
      const ringAngle = (ringIndex / halfCirc) * PI_HALF;
      const ringSize = Math.cos(ringAngle);
      const partsPerRing = Math.max(1, Math.round(circ * ringSize));
      const inc = PI_2 / partsPerRing;
      const offset = Math.random() * inc;
      for (let p = 0; p < partsPerRing; p += 1) {
        const angle = p * inc + offset + Math.random() * inc * 0.3;
        factory(angle, ringSize);
      }
    }
  }

  function spawnSparkBurst(x, y, colorKey, count, speedMax, maxSparks) {
    const pal = COLOR_PALETTES[colorKey] ? colorKey : 'gold';
    for (let i = 0; i < count; i++) {
      const a = Math.random() * PI_2;
      const spd = Math.pow(Math.random(), 0.45) * speedMax;
      pushSpark({
        x, y, prevX: x, prevY: y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        colorKey: pal,
        t: 0,
        life: 0.34 + Math.random() * 0.28,
      }, maxSparks);
    }
  }

  // 宏大震撼的 9 种礼花爆裂（融合 Firework_Simulator 物理特性）
  function burstStandard(x, y, style, colorKey, maxStars, power = 1, maxSparks = DETAIL_MAX_SPARKS, audio = null) {
    // 同组粒子共享一次触发。切换场景、取消祈愿后保留视觉，丢弃旧声音。
    const generation = soundGeneration;
    function playTailOnce() {
      if (audio && generation === soundGeneration) audio.playTail(style, power);
      audio = null;
    }
    const pal = COLOR_PALETTES[colorKey] ? colorKey : pickColor();
    const second = pal === 'gold' ? 'amber' : pal === 'red' ? 'gold' : 'white';
    const spread = (310 + 130 * power); // 大幅度提升展开半径，震撼饱满！
    pushFlash(x, y, pal, spread * 0.56);

    const addOneStar = (a, spd, life, opts = {}) => {
      pushStar({
        x, y, prevX: x, prevY: y,
        vx: Math.cos(a) * spd + (opts.vx0 || 0),
        vy: Math.sin(a) * spd + (opts.vy0 || 0),
        colorKey: opts.colorKey || pal,
        secondColor: opts.secondColor || null,
        colorChanged: false,
        transitionAt: opts.transitionAt || life * 0.42,
        heavy: !!opts.heavy,
        drag: opts.drag ?? 0.962,
        gravityScale: opts.gravityScale ?? 1,
        t: 0,
        life,
        visible: true,
        strobe: !!opts.strobe,
        strobeFreq: 0.045 + Math.random() * 0.025,
        sparkFreq: opts.sparkFreq || 0,
        onFirstSpark: opts.onFirstSpark || null,
        sparkTimer: Math.random() * (opts.sparkFreq || 0.08),
        sparkColor: opts.sparkColor || pal,
        sparkSpeed: opts.sparkSpeed || 32,
        sparkLife: opts.sparkLife || 0.48,
        onDeath: opts.onDeath || null,
        lineWidth: opts.lineWidth || 3.4,
      }, maxStars);
    };

    if (style === 'heart') {
      const cnt = Math.floor(84 * Math.min(1.2, power));
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * PI_2;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        const spd = (12.8 + Math.random() * 1.4) * power;
        addOneStar(0, 0, 1.85 + Math.random() * 0.35, {
          vx0: hx * spd,
          vy0: hy * spd,
          colorKey: i % 4 === 0 ? 'gold' : pal,
          sparkFreq: 0.095,
          sparkColor: 'gold',
          sparkSpeed: 28,
          sparkLife: 0.45,
          gravityScale: 0.32,
          lineWidth: 3.8,
        });
      }
      // 内层亮粉金心
      for (let i = 0; i < 42; i++) {
        const a = (i / 42) * PI_2;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        const spd = 7.4 * power;
        addOneStar(0, 0, 1.65 + Math.random() * 0.3, {
          vx0: hx * spd,
          vy0: hy * spd,
          colorKey: 'white',
          secondColor: 'pink',
          transitionAt: 0.55,
          gravityScale: 0.25,
          lineWidth: 3.0,
        });
      }
      return;
    }

    if (style === 'willow') {
      const cnt = Math.floor(62 * Math.min(1.25, power));
      createSphereBurst(cnt, (a, ring) => {
        const spd = ring * spread * (0.78 + Math.random() * 0.32);
        addOneStar(a, spd, 2.75 + Math.random() * 0.7, {
          colorKey: INVISIBLE,
          sparkFreq: 0.036,
          onFirstSpark: audio ? playTailOnce : null,
          sparkColor: pal === 'mint' ? 'mint' : 'gold',
          sparkSpeed: 30,
          sparkLife: 0.78,
          drag: 0.968,
          gravityScale: 0.72,
          heavy: true,
        });
        // 同时给少量亮金主星
        if (Math.random() < 0.45) {
          addOneStar(a, spd * 0.94, 2.3 + Math.random() * 0.5, {
            colorKey: pal,
            drag: 0.968,
            gravityScale: 0.72,
            lineWidth: 2.8,
          });
        }
      });
      return;
    }

    if (style === 'crossette') {
      const cnt = Math.floor(42 * Math.min(1.2, power));
      createSphereBurst(cnt, (a, ring) => {
        addOneStar(a, ring * spread * 0.88, 0.95 + Math.random() * 0.28, {
          colorKey: pal,
          lineWidth: 3.8,
          onDeath(dead) {
            playTailOnce();
            const start = Math.random() * PI_HALF;
            for (let k = 0; k < 4; k++) {
              const ca = start + k * PI_HALF;
              const cs = 110 + Math.random() * 65;
              pushStar({
                x: dead.x, y: dead.y, prevX: dead.x, prevY: dead.y,
                vx: Math.cos(ca) * cs,
                vy: Math.sin(ca) * cs,
                colorKey: dead.colorKey === 'gold' ? 'white' : 'gold',
                drag: 0.955,
                gravityScale: 0.8,
                t: 0,
                life: 0.72 + Math.random() * 0.25,
                visible: true,
                lineWidth: 2.8,
              }, maxStars);
            }
          },
        });
      });
      return;
    }

    if (style === 'crackle') {
      const cnt = Math.floor(58 * Math.min(1.2, power));
      createSphereBurst(cnt, (a, ring) => {
        addOneStar(a, ring * spread * 0.95, 0.82 + Math.random() * 0.3, {
          colorKey: pal,
          sparkFreq: 0.085,
          sparkColor: 'gold',
          sparkSpeed: 26,
          sparkLife: 0.36,
          lineWidth: 3.2,
          onDeath(dead) {
            playTailOnce();
            spawnSparkBurst(dead.x, dead.y, 'gold', 8, 130, maxSparks);
          },
        });
      });
      // 内芯花蕊
      createSphereBurst(22, (a, ring) => {
        addOneStar(a, ring * spread * 0.42, 1.0 + Math.random() * 0.2, { colorKey: 'white', lineWidth: 2.8 });
      });
      return;
    }

    if (style === 'floral') {
      const cnt = Math.floor(16 * Math.min(1.25, power));
      createSphereBurst(cnt, (a, ring) => {
        addOneStar(a, ring * spread * 0.86, 0.58 + Math.random() * 0.18, {
          colorKey: pal,
          lineWidth: 4.0,
          onDeath(dead) {
            playTailOnce();
            const subColor = pickColor(dead.colorKey);
            pushFlash(dead.x, dead.y, subColor, 68);
            createSphereBurst(16, (sa, sr) => {
              const ss = sr * 145;
              pushStar({
                x: dead.x, y: dead.y, prevX: dead.x, prevY: dead.y,
                vx: Math.cos(sa) * ss + dead.vx * 0.2,
                vy: Math.sin(sa) * ss + dead.vy * 0.2,
                colorKey: subColor,
                drag: 0.955,
                gravityScale: 0.82,
                t: 0,
                life: 0.92 + Math.random() * 0.28,
                visible: true,
                lineWidth: 2.6,
              }, maxStars);
            });
          },
        });
      });
      return;
    }

    if (style === 'strobe') {
      const cnt = Math.floor(68 * Math.min(1.2, power));
      createSphereBurst(cnt, (a, ring) => {
        addOneStar(a, ring * spread * 0.9, 1.45 + Math.random() * 0.4, {
          colorKey: pal,
          secondColor: 'white',
          strobe: true,
          transitionAt: 0.52,
          sparkFreq: 0.095,
          sparkColor: 'white',
          sparkSpeed: 22,
          sparkLife: 0.34,
          lineWidth: 3.4,
        });
      });
      return;
    }

    if (style === 'ring' || style === 'double_ring') {
      const rot = Math.random() * Math.PI;
      const squash = 0.32 + Math.random() * 0.5;
      const outerCount = Math.floor(54 * power);
      for (let i = 0; i < outerCount; i++) {
        const a = (i / outerCount) * PI_2;
        const rx = Math.sin(a) * spread * 0.88 * squash;
        const ry = Math.cos(a) * spread * 0.88;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        addOneStar(0, 0, 1.45 + Math.random() * 0.32, {
          vx0: rx * cosR - ry * sinR,
          vy0: rx * sinR + ry * cosR,
          colorKey: pal,
          sparkFreq: 0.08,
          sparkColor: second,
          sparkSpeed: 24,
          sparkLife: 0.4,
          lineWidth: 3.6,
        });
      }
      // 撞色花蕊
      createSphereBurst(26, (a, ring) => {
        addOneStar(a, ring * spread * 0.44, 1.15 + Math.random() * 0.25, {
          colorKey: second,
          lineWidth: 2.8,
        });
      });
      return;
    }

    if (style === 'palm') {
      const cnt = 26;
      createSphereBurst(cnt, (a, ring) => {
        addOneStar(a, ring * spread * 0.92, 1.9 + Math.random() * 0.35, {
          colorKey: pal,
          sparkFreq: 0.028,
          sparkColor: 'gold',
          sparkSpeed: 42,
          sparkLife: 0.65,
          drag: 0.96,
          lineWidth: 4.4,
        });
      });
      return;
    }

    // chrysanthemum（3D 球壳饱满菊花 + 撞色花蕊 + 尾迹金粉）
    const cnt = Math.floor(82 * Math.min(1.25, power));
    createSphereBurst(cnt, (a, ring) => {
      addOneStar(a, ring * spread * (0.86 + Math.random() * 0.14), 1.35 + Math.random() * 0.38, {
        colorKey: pal,
        secondColor: Math.random() < 0.25 ? second : null,
        transitionAt: 0.55,
        sparkFreq: Math.random() < 0.45 ? 0.095 : 0,
        sparkColor: 'gold',
        sparkSpeed: 24,
        sparkLife: 0.38,
        lineWidth: 3.3,
      });
    });
    // 花蕊
    createSphereBurst(28, (a, ring) => {
      addOneStar(a, ring * spread * 0.42, 1.05 + Math.random() * 0.24, {
        colorKey: second,
        lineWidth: 2.8,
      });
    });
  }

  // 彻底升级的「清晰火芯烟花字」：大字幅 + 细锐点阵 + 柔和火芯光字层 + 超长停留 ~3.9s
  function burstWord(x, y, word, fontFamily, colorKey, maxStars, opts = {}) {
    const dissolve = opts.dissolve === true;
    const str = String(word || '');
    const len = Math.max(1, str.length);
    const maxPts = opts.maxPoints || (len >= 4 ? 320 : 250);
    const map = sampleWordPoints(str, fontFamily, maxPts);
    const pal = COLOR_PALETTES[colorKey] ? colorKey : dissolve ? 'ice' : 'gold';

    // 清晰舒展字幅（4 字宽度最大 500px，2 字 330px，4 位年份宽 430px）
    const isYearNum = /^\d{4}$/.test(str);
    const targetW = opts.width || (dissolve
      ? (len >= 4 ? 380 : 260)
      : (len >= 4 ? (isYearNum ? 430 : 500) : 330));
    const halfW = targetW * 0.5;
    const halfH = Math.min(92, halfW / Math.max(1.2, map.aspect));
    const displayFs = Math.round(halfH * 2.08);
    const holdDur = opts.holdDur ?? (dissolve ? 1.75 : 2.75);
    const totalLife = opts.totalLife ?? (dissolve ? 2.7 : 4.05);

    pushFlash(x, y, pal, dissolve ? 150 : 250);

    // 柔和火芯燃烧字形层（保证 100% 瞬间清晰辨认每一个笔画）
    for (let i = wordOverlays.length - 1; i >= 0; i--) {
      if (wordOverlays[i].dissolve === dissolve) wordOverlays.splice(i, 1);
    }
    wordOverlays.push({
      str,
      x,
      y,
      fs: displayFs,
      maxW: targetW + 30,
      colorKey: pal,
      dissolve,
      t: 0,
      holdDur,
      life: totalLife,
      driftX: 0,
      driftY: 0,
    });

    // 细锐点阵星火（小而亮，勾勒真实烟花质感绝不糊字）
    for (let i = 0; i < map.pts.length; i++) {
      const pt = map.pts[i];
      const tx = x + pt.nx * halfW;
      const ty = y + pt.ny * halfH;
      pushStar({
        x, y, prevX: x, prevY: y,
        vx: (tx - x) * 3.8,
        vy: (ty - y) * 3.8,
        tx, ty,
        isWord: true,
        dissolve,
        holdTime: holdDur + Math.random() * 0.25,
        driftX: dissolve ? (52 + Math.random() * 68) : (Math.random() - 0.5) * 18,
        driftY: dissolve ? (-38 + Math.random() * 48) : (32 + Math.random() * 34),
        colorKey: i % 4 === 0 ? 'white' : pal,
        t: 0,
        life: totalLife + Math.random() * 0.35,
        visible: true,
        sparkFreq: (!dissolve && i % 10 === 0) ? 0.38 + Math.random() * 0.25 : 0,
        sparkTimer: 0.3 + Math.random() * 0.4,
        sparkColor: dissolve ? 'ice' : 'gold',
        sparkSpeed: 16,
        sparkLife: 0.52,
        lineWidth: dissolve ? 2.4 : 2.8,
        wordDotSize: dissolve ? 4.2 : 5.2,
      }, maxStars);
    }
  }

  function launchShell(opts) {
    if (shells.length >= MAX_SHELLS) shells.shift();
    const duration = opts.duration ?? 0.56;
    opts.audio?.playLaunch(duration, opts.launchVolume);
    shells.push({
      audio: opts.audio,
      burstVolume: opts.burstVolume,
      sx: opts.startX ?? opts.tx,
      sy: opts.startY ?? 1260,
      x: opts.startX ?? opts.tx,
      y: opts.startY ?? 1260,
      px: opts.startX ?? opts.tx,
      py: opts.startY ?? 1260,
      tx: opts.tx,
      ty: opts.ty,
      t: 0,
      duration,
      colorKey: opts.colorKey || 'gold',
      style: opts.style || 'chrysanthemum',
      word: opts.word || null,
      dissolve: opts.dissolve === true,
      wordWidth: opts.wordWidth || 0,
      power: opts.power || 1.05,
      onBurst: opts.onBurst || null,
      maxStars: opts.maxStars || DETAIL_MAX_STARS,
      maxSparks: opts.maxSparks || DETAIL_MAX_SPARKS,
      fontFamily: opts.fontFamily || 'sans-serif',
      trailTimer: 0,
    });
  }

  function triggerMeteorShower(count = 14) {
    for (let i = 0; i < count; i++) {
      if (meteors.length >= MAX_METEORS) meteors.shift();
      meteors.push({
        x: 60 + Math.random() * 760,
        y: 70 + Math.random() * 440,
        vx: -280 - Math.random() * 140,
        vy: 155 + Math.random() * 90,
        len: 90 + Math.random() * 75,
        t: -i * 0.12,
        life: 0.88 + Math.random() * 0.35,
        colorKey: i % 3 === 0 ? 'gold' : 'white',
      });
    }
  }

  function addTouchSpark(x, y, colorKey = 'gold') {
    if (touchTrail.length >= MAX_TOUCH_TRAIL) touchTrail.shift();
    touchTrail.push({ x, y, t: 0, life: 0.32, colorKey });
  }

  // Feed「一键双响」：空间错位齐射宏大礼花 + 高清长停留烟花字
  function triggerFeedWish(wish, app) {
    clearPendingBursts();
    clearFloatingTexts();
    const cx = app.safe ? (app.safe.left + app.safe.right) / 2 : 360;
    const skyBase = app.safe ? app.safe.top + 255 : 465;
    const launchFromY = app.safe ? Math.min(1300, app.safe.bottom + 80) : 1220;

    app.audio?.unlock();
    recordLaunch(wish.id, cx);

    // 第 1 幕：冷银蓝告别弹升空炸出「2026」并缓缓吹散
    addFloatingText(wish.farewell, cx, skyBase - 115, 28, '#a8d4ff', 1.75, 'farewell');
    launchShell({
      startX: cx - 35,
      startY: launchFromY,
      tx: cx,
      ty: skyBase - 10,
      duration: 0.42,
      colorKey: 'ice',
      word: theme.prevYearLabel,
      dissolve: true,
      wordWidth: 260,
      maxStars: FEED_MAX_STARS,
      maxSparks: FEED_MAX_SPARKS,
      fontFamily: app.font,
      audio: app.audio,
      launchVolume: 0.85,
      burstVolume: 0.9,
    });

    // 第 2 幕：0.78s 后金色主礼花高清绽放「重新开始 / 暴富 / 脱单 / 上岸 / 安康 / 发光」
    // 两侧巨型礼花刻意错位至高空左右角，震撼满屏且绝不挡住中央文字！
    schedule(0.76, () => {
      launchShell({
        audio: app.audio,
        startX: cx + 24,
        startY: launchFromY,
        tx: cx,
        ty: skyBase,
        duration: 0.50,
        colorKey: wish.colorKey,
        word: wish.hopeWord,
        wordWidth: wish.hopeWord.length >= 4 ? 490 : 340,
        maxStars: FEED_MAX_STARS,
        maxSparks: FEED_MAX_SPARKS,
        fontFamily: app.font,
        onBurst() {
          app.vibrate?.();
          addFloatingText(wish.blessing, cx, skyBase + 132, 30, '#fff2c8', 3.6, 'blessing');
          // 空间错位伴生大烟花：绝不压在文字中间！
          burstStandard(cx - 210, skyBase - 135, wish.style, wish.colorKey, FEED_MAX_STARS, 0.96, FEED_MAX_SPARKS, app.audio);
          burstStandard(cx + 210, skyBase - 118, 'crossette', 'gold', FEED_MAX_STARS, 0.92, FEED_MAX_SPARKS, app.audio);
          schedule(0.32, () => {
            app.audio?.playSmall(0.7);
            burstStandard(cx + (Math.random() > 0.5 ? -160 : 160), skyBase + 68, 'willow', 'gold', FEED_MAX_STARS, 0.85, FEED_MAX_SPARKS, app.audio);
          });
          if (wish.style === 'heart') {
            unlockEgg('egg_hearts', cx);
          }
        },
      });
    });
  }

  function ensureOpeningBurst(fontFamily, cx = 360, cy = 465) {
    ambientCenterX = cx;
    ambientCenterY = cy;
    ambientFont = fontFamily || ambientFont;
    if (openingReady) return;
    openingReady = true;
    burstWord(cx, cy, theme.yearLabel, fontFamily, 'gold', FEED_MAX_STARS, {
      width: 420,
      holdDur: 2.6,
      totalLife: 3.9,
    });
    // 让首帧粒子直接处于已经高清绽放的状态
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      if (s.isWord) {
        s.x = s.tx;
        s.y = s.ty;
        s.prevX = s.tx;
        s.prevY = s.ty;
        s.t = 0.3;
      }
    }
    if (wordOverlays[0]) wordOverlays[0].t = 0.3;
    // 两侧巨型饱满伴生大烟花
    burstStandard(cx - 215, cy - 115, 'willow', 'amber', FEED_MAX_STARS, 0.95, FEED_MAX_SPARKS);
    burstStandard(cx + 215, cy - 95, 'chrysanthemum', 'pink', FEED_MAX_STARS, 0.92, FEED_MAX_SPARKS);
    triggerMeteorShower(5);
    ambientCooldown = 1.65;
  }

  function setAmbient(enabled, cx, cy, fontFamily) {
    ambientOn = enabled;
    if (Number.isFinite(cx)) ambientCenterX = cx;
    if (Number.isFinite(cy)) ambientCenterY = cy;
    if (fontFamily) ambientFont = fontFamily;
  }

  function triggerDawnGlow() {
    dawnGlow = 1;
  }

  function clearDawnGlow() {
    dawnGlow = 0;
  }

  function setSkyDim(target) {
    skyDimTarget = Math.max(0, Math.min(0.55, target || 0));
  }

  function triggerShake(amp = 4.5) {
    shakeAmp = Math.max(shakeAmp, amp);
    shakeT = 0.16;
  }

  function getShakeOffset() {
    return { x: shakeX, y: shakeY };
  }

  function update(dt) {
    // 告别压暗与微震物理衰减
    skyDim += (skyDimTarget - skyDim) * Math.min(1, dt * 4.5);
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      const decay = shakeT / 0.16;
      const cur = shakeAmp * decay * decay;
      shakeX = (Math.random() * 2 - 1) * cur;
      shakeY = (Math.random() * 2 - 1) * cur;
      if (shakeT === 0) {
        shakeAmp = 0;
        shakeX = 0;
        shakeY = 0;
      }
    }

    // 定时器
    for (let i = pendingTimers.length - 1; i >= 0; i--) {
      pendingTimers[i].left -= dt;
      if (pendingTimers[i].left <= 0) {
        const fn = pendingTimers[i].fn;
        pendingTimers.splice(i, 1);
        try {
          fn();
        } catch (_) {}
      }
    }

    if (dawnGlow > 0) dawnGlow = Math.max(0, dawnGlow - dt * 0.25);

    // 升空弹
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      s.px = s.x;
      s.py = s.y;
      s.t += dt;
      const p = Math.min(1, s.t / s.duration);
      const ease = 1 - Math.pow(1 - p, 2.35);
      s.x = s.sx + (s.tx - s.sx) * p;
      s.y = s.sy + (s.ty - s.sy) * ease;
      s.trailTimer += dt;
      if (s.trailTimer >= 0.022) {
        s.trailTimer = 0;
        pushSpark({
          x: s.x + (Math.random() - 0.5) * 4,
          y: s.y + 4,
          prevX: s.x,
          prevY: s.y + 10,
          vx: (Math.random() - 0.5) * 28,
          vy: 42 + Math.random() * 26,
          colorKey: s.dissolve ? 'ice' : 'gold',
          t: 0,
          life: 0.34,
        }, s.maxSparks);
      }
      if (p >= 1) {
        shells.splice(i, 1);
        if (s.word) {
          burstWord(s.tx, s.ty, s.word, s.fontFamily, s.colorKey, s.maxStars, {
            dissolve: s.dissolve,
            width: s.wordWidth || undefined,
          });
        } else {
          burstStandard(s.tx, s.ty, s.style, s.colorKey, s.maxStars, s.power, s.maxSparks, s.audio);
        }
        if (s.dissolve) s.audio?.playSmall(s.burstVolume);
        else s.audio?.playBoom(s.burstVolume, s.style);
        if (s.onBurst) s.onBurst();
      }
    }

    // 主星物理
    const gStep = GRAVITY * dt;
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      s.t += dt;
      if (s.t >= s.life) {
        const deathCb = s.onDeath;
        stars.splice(i, 1);
        if (deathCb) deathCb(s);
        continue;
      }
      s.prevX = s.x;
      s.prevY = s.y;

      if (s.isWord) {
        if (s.t < 0.28) {
          const lerp = Math.min(1, dt * 13.5);
          s.x += (s.tx - s.x) * lerp;
          s.y += (s.ty - s.y) * lerp;
        } else if (s.t < s.holdTime) {
          s.x = s.tx + Math.sin(s.t * 14 + i) * 1.1;
          s.y = s.ty + Math.cos(s.t * 11 + i) * 1.1;
        } else {
          s.x += s.driftX * dt;
          s.y += s.driftY * dt;
          if (s.dissolve) s.driftX += dt * 32;
          else s.driftY += dt * 44;
        }
      } else {
        const drag = Math.pow(s.drag, dt * 60);
        s.vx *= drag;
        s.vy *= drag;
        s.vy += gStep * s.gravityScale;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }

      if (s.secondColor && !s.colorChanged && s.t >= s.transitionAt) {
        s.colorChanged = true;
        s.colorKey = s.secondColor;
      }
      if (s.strobe && s.t >= s.transitionAt) {
        s.visible = Math.floor(s.t / s.strobeFreq) % 3 === 0;
      }
      if (s.sparkFreq > 0) {
        s.sparkTimer -= dt;
        if (s.sparkTimer <= 0) {
          if (s.onFirstSpark) {
            s.onFirstSpark();
            s.onFirstSpark = null;
          }
          s.sparkTimer = s.sparkFreq * (0.75 + Math.random() * 0.5);
          const sa = Math.random() * PI_2;
          const ss = Math.random() * s.sparkSpeed;
          pushSpark({
            x: s.x, y: s.y, prevX: s.x, prevY: s.y,
            vx: Math.cos(sa) * ss,
            vy: Math.sin(sa) * ss + 18,
            colorKey: s.sparkColor,
            t: 0,
            life: s.sparkLife * (0.7 + Math.random() * 0.6),
          }, DETAIL_MAX_SPARKS);
        }
      }
    }

    // 细碎火星物理
    const sparkDrag = Math.pow(0.92, dt * 60);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.t += dt;
      if (sp.t >= sp.life) {
        sparks.splice(i, 1);
        continue;
      }
      sp.prevX = sp.x;
      sp.prevY = sp.y;
      sp.vx *= sparkDrag;
      sp.vy *= sparkDrag;
      sp.vy += gStep * 0.62;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }

    // 清晰火芯文字层
    for (let i = wordOverlays.length - 1; i >= 0; i--) {
      const wo = wordOverlays[i];
      wo.t += dt;
      if (wo.t > wo.holdDur) {
        if (wo.dissolve) {
          wo.driftX += dt * 42;
          wo.driftY -= dt * 16;
        } else {
          wo.driftY += dt * 26;
        }
      }
      if (wo.t >= wo.life) wordOverlays.splice(i, 1);
    }

    // 爆闪
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].t += dt;
      if (flashes[i].t >= flashes[i].life) flashes.splice(i, 1);
    }

    // 流星
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.t += dt;
      if (m.t < 0) continue;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.t >= m.life) meteors.splice(i, 1);
    }

    // 拖尾火花
    for (let i = touchTrail.length - 1; i >= 0; i--) {
      touchTrail[i].t += dt;
      touchTrail[i].y += dt * 18;
      if (touchTrail[i].t >= touchTrail[i].life) touchTrail.splice(i, 1);
    }

    // 浮动祝福语
    for (let i = texts.length - 1; i >= 0; i--) {
      texts[i].t += dt;
      if (texts[i].t >= texts[i].life) texts.splice(i, 1);
    }

    // 动态天空染色（模拟 Firework_Simulator colorSky）
    let tr = 0;
    let tg = 0;
    let tb = 0;
    let activeCount = 0;
    for (let i = 0; i < stars.length; i++) {
      const ck = stars[i].colorKey;
      if (ck === INVISIBLE || !COLOR_PALETTES[ck]) continue;
      const rgb = COLOR_PALETTES[ck].rgb;
      tr += rgb[0];
      tg += rgb[1];
      tb += rgb[2];
      activeCount++;
    }
    const maxCh = Math.max(1, tr, tg, tb);
    const intensity = Math.pow(Math.min(1, activeCount / 280), 0.42);
    const goalR = (tr / maxCh) * 44 * intensity;
    const goalG = (tg / maxCh) * 44 * intensity;
    const goalB = (tb / maxCh) * 44 * intensity;
    const mix = Math.min(1, dt * 6);
    skyColor.r += (goalR - skyColor.r) * mix;
    skyColor.g += (goalG - skyColor.g) * mix;
    skyColor.b += (goalB - skyColor.b) * mix;

    // 丰满背景点缀节奏：无文字遮挡时错峰燃放宏大礼花
    if (ambientOn) {
      ambientCooldown -= dt;
      if (ambientCooldown <= 0 && stars.length < 240) {
        ambientCooldown = 1.45 + Math.random() * 0.95;
        const styles = ['chrysanthemum', 'willow', 'crossette', 'floral', 'crackle', 'strobe', 'palm', 'ring'];
        const st1 = styles[Math.floor(Math.random() * styles.length)];
        const col1 = pickColor();
        const side = Math.random() > 0.5 ? 1 : -1;
        const hasWord = wordOverlays.length > 0;
        const rx = hasWord
          ? ambientCenterX + side * (185 + Math.random() * 65)
          : ambientCenterX + (Math.random() - 0.5) * 320;
        const ry = hasWord
          ? ambientCenterY - 95 - Math.random() * 65
          : ambientCenterY - 60 + (Math.random() - 0.5) * 140;
        burstStandard(rx, ry, st1, col1, FEED_MAX_STARS, 0.92 + Math.random() * 0.22, FEED_MAX_SPARKS);
        if (!hasWord && Math.random() > 0.35) {
          burstStandard(
            ambientCenterX - side * (145 + Math.random() * 55),
            ambientCenterY - 30 + (Math.random() - 0.5) * 120,
            styles[Math.floor(Math.random() * styles.length)],
            pickColor(col1),
            FEED_MAX_STARS,
            0.78,
            FEED_MAX_SPARKS
          );
        }
      }
    }

    for (let i = 0; i < twinkleStars.length; i++) {
      twinkleStars[i].phase += dt * twinkleStars[i].speed;
    }

    return true;
  }

  function renderEffects(ctx, app) {
    // 1. 更新离屏长拖尾火线画布（destination-out 淡出保留透明底）
    trailsCtx.setTransform(TRAIL_SCALE, 0, 0, TRAIL_SCALE, 0, 0);
    trailsCtx.globalCompositeOperation = 'destination-out';
    trailsCtx.fillStyle = 'rgba(0, 0, 0, 0.17)';
    trailsCtx.fillRect(0, 0, DESIGN_W, DESIGN_H);

    trailsCtx.globalCompositeOperation = 'source-over';
    trailsCtx.lineCap = 'round';

    // 按颜色分组批量画 Star 长火线（零频繁状态切换，极致清晰锋利！）
    for (let k = 0; k < COLOR_KEYS.length; k++) {
      const ck = COLOR_KEYS[k];
      let hasAny = false;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!s.isWord && s.visible && s.colorKey === ck) {
          if (!hasAny) {
            hasAny = true;
            trailsCtx.strokeStyle = COLOR_PALETTES[ck].hex;
            trailsCtx.lineWidth = 3.5;
            trailsCtx.beginPath();
          }
          trailsCtx.moveTo(s.x, s.y);
          trailsCtx.lineTo(s.prevX, s.prevY);
        }
      }
      if (hasAny) trailsCtx.stroke();

      // Spark 细碎火星雨
      let hasSpark = false;
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i];
        if (sp.colorKey === ck) {
          if (!hasSpark) {
            hasSpark = true;
            trailsCtx.strokeStyle = COLOR_PALETTES[ck].spark;
            trailsCtx.lineWidth = 1.5;
            trailsCtx.beginPath();
          }
          trailsCtx.moveTo(sp.x, sp.y);
          trailsCtx.lineTo(sp.prevX, sp.prevY);
        }
      }
      if (hasSpark) trailsCtx.stroke();
    }

    // 升空彗星火线
    if (shells.length > 0) {
      trailsCtx.strokeStyle = '#ffe5a3';
      trailsCtx.lineWidth = 3.2;
      trailsCtx.beginPath();
      for (let i = 0; i < shells.length; i++) {
        const sh = shells[i];
        trailsCtx.moveTo(sh.x, sh.y);
        trailsCtx.lineTo(sh.px, sh.py);
      }
      trailsCtx.stroke();
    }

    // 2. 合成到主画布（设计坐标系，叠加微震动偏移但绝不影响 UI）
    app.applyDesignTransform(ctx);
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // 告别段落克制压暗幕布（衬托希望爆发的反差）
    if (skyDim > 0.005) {
      ctx.save();
      ctx.globalAlpha = skyDim;
      ctx.fillStyle = '#02040a';
      ctx.fillRect(-160, -160, DESIGN_W + 320, DESIGN_H + 320);
      ctx.restore();
    }

    // 动态天空染色（全屏柔光照亮夜空与江面）
    if (skyColor.r + skyColor.g + skyColor.b > 3) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = `rgb(${skyColor.r | 0},${skyColor.g | 0},${skyColor.b | 0})`;
      ctx.fillRect(-120, -120, DESIGN_W + 240, DESIGN_H + 240);
      ctx.restore();
    }

    // 破晓金柳彩蛋暖光层
    if (dawnGlow > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = dawnGlow * 0.45;
      blitSprite(ctx, SPRITE_CACHE.flash.gold, -180, 380, 1080, 880);
      ctx.restore();
    }

    // 3. 一次性把离屏长拖尾火线叠加到屏幕（lighter 模式出霓虹炽亮感）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(trailsCanvas, 0, 0, trailsCanvas.width, trailsCanvas.height, 0, 0, DESIGN_W, DESIGN_H);

    // 爆心瞬时白金强爆闪 + 江面暖光倒影
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      const a = Math.max(0, 1 - fl.t / fl.life);
      ctx.globalAlpha = a * 0.92;
      const d = fl.radius * 2;
      blitSprite(ctx, SPRITE_CACHE.flash[fl.colorKey], fl.x - fl.radius, fl.y - fl.radius, d, d);
      ctx.globalAlpha = a * 0.28;
      blitSprite(ctx, SPRITE_CACHE.flash[fl.colorKey], fl.x - 190, 880, 380, 220);
    }

    // 高亮闪烁星点
    const whiteGlow = SPRITE_CACHE.glow.white;
    for (let i = 0; i < twinkleStars.length; i++) {
      const st = twinkleStars[i];
      ctx.globalAlpha = 0.2 + 0.42 * (0.5 + 0.5 * Math.sin(st.phase));
      const d = st.r * 4.2;
      blitSprite(ctx, whiteGlow, st.x - d / 2, st.y - d / 2, d, d);
    }

    // 流星雨
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (m.t < 0) continue;
      const p = m.t / m.life;
      const a = Math.sin(Math.min(1, p / 0.14) * PI_HALF) * (1 - p);
      ctx.globalAlpha = a * 0.92;
      ctx.strokeStyle = m.colorKey === 'gold' ? '#ffe08a' : '#eef6ff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - (m.vx / 280) * m.len, m.y - (m.vy / 280) * m.len);
      ctx.stroke();
      blitSprite(ctx, whiteGlow, m.x - 10, m.y - 10, 20, 20);
    }

    // 主星锋利白芯短高光头
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      if (!s.isWord && s.visible && s.colorKey !== INVISIBLE) {
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.024, s.y - s.vy * 0.024);
      }
    }
    ctx.stroke();

    // 升空弹头亮核
    for (let i = 0; i < shells.length; i++) {
      const sh = shells[i];
      ctx.globalAlpha = 1;
      blitSprite(ctx, SPRITE_CACHE.glow[sh.dissolve ? 'ice' : 'gold'], sh.x - 14, sh.y - 14, 28, 28);
    }
    ctx.restore();

    // 4. 清晰火芯烟花字（先画柔和外彩晕，再画高清晰度细锐暖白字芯，彻底解决糊字！）
    for (let i = 0; i < wordOverlays.length; i++) {
      const wo = wordOverlays[i];
      const prog = wo.t / wo.life;
      const fadeIn = Math.min(1, Math.max(0, (wo.t - 0.14) / 0.22));
      const fadeOut = wo.t > wo.holdDur
        ? Math.max(0, 1 - (wo.t - wo.holdDur) / Math.max(0.2, wo.life - wo.holdDur))
        : 1;
      const a = fadeIn * fadeOut;
      if (a <= 0.02) continue;
      const pal = COLOR_PALETTES[wo.colorKey] || COLOR_PALETTES.gold;
      const wx = wo.x + wo.driftX;
      const wy = wo.y + wo.driftY;
      ctx.save();
      ctx.globalAlpha = a * 0.56;
      ctx.strokeStyle = pal.hex;
      ctx.lineWidth = wo.dissolve ? 10 : 12;
      ctx.lineJoin = 'round';
      ctx.font = `700 ${wo.fs}px ${app.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText(wo.str, wx, wy, wo.maxW);

      ctx.globalAlpha = a * (0.86 + 0.14 * Math.sin(wo.t * 16));
      ctx.fillStyle = pal.core;
      ctx.fillText(wo.str, wx, wy, wo.maxW);
      ctx.restore();
    }

    // 5. 细锐点阵烟花星火（小尺寸高亮锐点，叠在火芯字上宛如真实燃烧字幕烟花）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      if (!s.isWord) continue;
      const prog = s.t / s.life;
      const a = prog < 0.7 ? (0.72 + 0.28 * Math.sin(s.t * 20 + i)) : Math.max(0, 1 - (prog - 0.7) / 0.3);
      if (a <= 0.03) continue;
      const spr = SPRITE_CACHE.glow[s.colorKey] || whiteGlow;
      const sz = s.wordDotSize * 2.2;
      ctx.globalAlpha = a;
      blitSprite(ctx, spr, s.x - sz / 2, s.y - sz / 2, sz, sz);
    }

    // 详情页滑动火星拖尾
    for (let i = 0; i < touchTrail.length; i++) {
      const tr = touchTrail[i];
      const a = 1 - tr.t / tr.life;
      ctx.globalAlpha = a * 0.92;
      const sz = 24 * a + 8;
      blitSprite(ctx, SPRITE_CACHE.glow.gold, tr.x - sz / 2, tr.y - sz / 2, sz, sz);
    }
    ctx.restore();

    // 6. 画布内极克制浮字（无弹窗 / Toast）
    for (let i = 0; i < texts.length; i++) {
      const tx = texts[i];
      const prog = tx.t / tx.life;
      const fadeIn = Math.min(1, tx.t / 0.26);
      const fadeOut = prog > 0.76 ? Math.max(0, 1 - (prog - 0.76) / 0.24) : 1;
      const alpha = fadeIn * fadeOut;
      if (alpha <= 0.02) continue;
      const y = tx.y - (tx.kind === 'farewell' ? tx.t * 14 : Math.min(12, tx.t * 8));
      ctx.save();
      ctx.globalAlpha = alpha;
      const bandW = Math.min(540, app.safe ? app.safe.right - app.safe.left : 520);
      const fs = tx.size || 28;
      ctx.font = `600 ${fs}px ${app.font}`;
      const tw = typeof ctx.measureText === 'function' ? ctx.measureText(tx.str).width : tx.str.length * fs;
      const pillW = Math.min(bandW, tw + 40);
      const pillH = fs + 20;
      ctx.fillStyle = tx.kind === 'egg' ? 'rgba(42, 26, 8, 0.78)' : 'rgba(6, 10, 22, 0.62)';
      drawRoundRectPath(ctx, tx.x - pillW / 2, y - pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = tx.kind === 'egg' ? 'rgba(242, 199, 110, 0.72)' : 'rgba(242, 199, 110, 0.22)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = tx.color || '#fbf6ea';
      app.drawFittedText(ctx, tx.str, tx.x, y, pillW - 22, pillH - 6, {
        fontSize: fs,
        minFontSize: 20,
        fontWeight: '600',
        fontFamily: app.font,
        maxLines: 1,
      });
      ctx.restore();
    }
  }

  function exportSnapshot() {
    return {
      v: 1,
      totalLaunched: progress.totalLaunched,
      wishCounts: { ...progress.wishCounts },
      unlockedEggs: [...progress.unlockedEggs],
      lastSelection: { ...progress.lastSelection },
    };
  }

  function restoreSnapshot(data) {
    if (!data || typeof data !== 'object') throw new Error('无效的云档结构');
    if (Number.isSafeInteger(data.totalLaunched) && data.totalLaunched > progress.totalLaunched) {
      progress.totalLaunched = data.totalLaunched;
    }
    if (data.wishCounts && typeof data.wishCounts === 'object') {
      Object.keys(data.wishCounts).forEach((k) => {
        const val = data.wishCounts[k];
        if (Number.isSafeInteger(val) && val > (progress.wishCounts[k] || 0)) {
          progress.wishCounts[k] = val;
        }
      });
    }
    if (Array.isArray(data.unlockedEggs)) {
      const validIds = new Set(theme.easterEggs.map((e) => e.id));
      data.unlockedEggs.forEach((id) => {
        if (typeof id === 'string' && validIds.has(id) && !progress.unlockedEggs.includes(id)) {
          progress.unlockedEggs.push(id);
        }
      });
    }
    if (!progress.dirtyByUser && data.lastSelection && typeof data.lastSelection === 'object') {
      const ls = data.lastSelection;
      if (Number.isSafeInteger(ls.farewellIdx) && ls.farewellIdx >= 0 && ls.farewellIdx < theme.farewellWords.length) {
        progress.lastSelection.farewellIdx = ls.farewellIdx;
      }
      if (Number.isSafeInteger(ls.hopeIdx) && ls.hopeIdx >= 0 && ls.hopeIdx < theme.hopeWords.length) {
        progress.lastSelection.hopeIdx = ls.hopeIdx;
      }
      if (Number.isSafeInteger(ls.recipientIdx) && ls.recipientIdx >= 0 && ls.recipientIdx < theme.recipients.length) {
        progress.lastSelection.recipientIdx = ls.recipientIdx;
      }
    }
  }

  return {
    theme,
    progress,
    setHooks,
    hasEgg,
    unlockEgg,
    recordLaunch,
    addFloatingText,
    clearFloatingTexts,
    clearPendingBursts,
    clearTrails,
    schedule,
    launchShell,
    burstStandard,
    burstWord,
    triggerMeteorShower,
    addTouchSpark,
    triggerFeedWish,
    ensureOpeningBurst,
    setAmbient,
    triggerDawnGlow,
    clearDawnGlow,
    setSkyDim,
    triggerShake,
    getShakeOffset,
    update,
    renderEffects,
    exportSnapshot,
    restoreSnapshot,
    get feedCap() { return FEED_MAX_STARS; },
    get detailCap() { return DETAIL_MAX_STARS; },
    get detailSparkCap() { return DETAIL_MAX_SPARKS; },
    get feedSparkCap() { return FEED_MAX_SPARKS; },
  };
}
