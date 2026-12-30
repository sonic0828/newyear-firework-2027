// 《把2026的烦恼炸掉》烟花物理、风格 ① 暗沉压力泡与夜景渲染引擎（精修版）
//   - 弯月采用离屏 destination-out 真透明镂空（彻底消除深色圆补丁色差）
//   - 2027 摩天楼移至居中空档（cw * 0.44），在 Feed 与详情页均完整露出不遮挡
//   - 预烘焙 256×128 压力泡雾面立体贴图 + 576×128 柔光/爆闪贴图（零每帧渐变/阴影）
//   - 4 种词义绑定烟花（双层爱心/垂柳金丝雨/3D星环/双色菊花爆）+ 微弧弹道 + 发射口闪光 + 冲击波金环
//   - 两段式受击碎裂态（0ms 急膨发白裂纹 → 65ms 撞击起爆）+ 超级金冠烦恼球
//   - 连续渐变粗细发光仙女棒划弧轨迹（严格 ≤ 24 点按时序相连）
//   - 硬上限：粒子池 ≤ 160 原地循环覆写；零 ctx.clip()；零 15 种禁用高级混合模式
// 烟花爆裂视觉算法参考衍生自 NianBroken/Firework_Simulator (Apache-2.0)

export const COLOR_PALETTES = {
  gold: { hex: '#ffcf54', rgb: [255, 207, 84], core: '#fff8db', spark: '#ffe082' },
  amber: { hex: '#ff8e3c', rgb: [255, 142, 60], core: '#ffe6c7', spark: '#ffc478' },
  pink: { hex: '#ff5d9e', rgb: [255, 93, 158], core: '#ffe0ed', spark: '#ffa8cc' },
  cyan: { hex: '#4fe4ff', rgb: [79, 228, 255], core: '#e0fbff', spark: '#a0f0ff' },
  mint: { hex: '#4df2a6', rgb: [77, 242, 166], core: '#dcffef', spark: '#9cf7cc' },
  violet: { hex: '#c587ff', rgb: [197, 135, 255], core: '#f3e6ff', spark: '#debaff' },
  red: { hex: '#ff4261', rgb: [255, 66, 97], core: '#ffdfe5', spark: '#ffbb6b' },
  ice: { hex: '#94ccff', rgb: [148, 204, 255], core: '#edf6ff', spark: '#c4e2ff' },
  white: { hex: '#ffffff', rgb: [255, 255, 255], core: '#ffffff', spark: '#ffedc2' },
};

const COLOR_KEYS = Object.keys(COLOR_PALETTES);
const BURST_COLORS = ['gold', 'amber', 'pink', 'cyan', 'mint', 'violet', 'red'];
const PI_2 = Math.PI * 2;
const GRAVITY = 240;

const DESIGN_W = 720;
const DESIGN_H = 1560;

// 硬上限：原地回收池（零高频 GC）
export const MAX_PARTICLES = 160;
export const MAX_TRAIL = 24;
const MAX_SHELLS = 12;
const MAX_FLASHES = 8;
const MAX_SHOCKWAVES = 10;
const MAX_MUZZLES = 6;
const MAX_BLESSINGS = 8;
const MAX_SHARDS = 36;

const ATLAS_CELL = 64;
const ORB_CELL = 128;
const TRAIL_SCALE = 0.5;
const TEXT_SPRITE_DPR = 2;

const SPRITE_CACHE = {
  atlas: null,
  orbAtlas: null,
  glow: Object.create(null),
  flash: Object.create(null),
  ready: false,
};

// 离屏预烘焙中文描边贴图（彻底消除 Safari 每帧 CoreText strokeText / 字形缓存抖动）
const TEXT_CACHE = {
  font: '',
  orb: Object.create(null),
  bless: Object.create(null),
};

function syncTextCacheFont(font) {
  if (TEXT_CACHE.font !== font) {
    TEXT_CACHE.font = font;
    TEXT_CACHE.orb = Object.create(null);
    TEXT_CACHE.bless = Object.create(null);
  }
}

function getOrbWordSprite(item, font, isHit, isSuper, isSsr) {
  syncTextCacheFont(font);
  const twoLine = !!(isSsr && item.shortLines && item.shortLines.length === 2);
  const mode = isHit ? 'h' : isSsr ? 'r' : isSuper ? 's' : 'n';
  const key = (twoLine ? item.shortLines[0] + '|' + item.shortLines[1] : item.word) + ':' + mode;
  const cached = TEXT_CACHE.orb[key];
  if (cached) return cached;

  const logicalW = 148;
  const logicalH = 104;
  const c = makeOffscreen(logicalW * TEXT_SPRITE_DPR, logicalH * TEXT_SPRITE_DPR);
  const g = c.getContext('2d');
  g.scale(TEXT_SPRITE_DPR, TEXT_SPRITE_DPR);
  g.translate(logicalW * 0.5, logicalH * 0.5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';

  if (twoLine) {
    const sfs = 32;
    g.font = '700 ' + sfs + 'px ' + font;
    g.lineWidth = 5;
    g.strokeStyle = isHit ? 'rgba(92, 36, 4, 0.85)' : 'rgba(54, 18, 4, 0.90)';
    g.strokeText(item.shortLines[0], 0, -sfs * 0.56);
    g.strokeText(item.shortLines[1], 0, sfs * 0.56);
    g.fillStyle = isHit ? '#4c1e04' : '#fff5ad';
    g.fillText(item.shortLines[0], 0, -sfs * 0.56);
    g.fillText(item.shortLines[1], 0, sfs * 0.56);
  } else {
    const fs = item.word.length === 1 ? 56 : 45;
    g.font = '700 ' + fs + 'px ' + font;
    g.lineWidth = 5;
    g.strokeStyle = isHit ? 'rgba(92, 36, 4, 0.78)' : 'rgba(6, 8, 22, 0.86)';
    g.strokeText(item.word, 0, 2);
    g.fillStyle = isHit ? '#4c1e04' : isSuper ? '#fff6bf' : '#f7f8ff';
    g.fillText(item.word, 0, 2);
  }

  const entry = { canvas: c, lw: logicalW, lh: logicalH };
  TEXT_CACHE.orb[key] = entry;
  return entry;
}

function getBlessingSprite(word, font, isSuper) {
  syncTextCacheFont(font);
  const key = word + ':' + (isSuper ? 's' : 'n');
  const cached = TEXT_CACHE.bless[key];
  if (cached) return cached;

  const baseFs = isSuper ? 84 : 72;
  const measureC = makeOffscreen(4, 4);
  const mg = measureC.getContext('2d');
  mg.font = '700 ' + baseFs + 'px ' + font;
  const textW = mg.measureText(word).width;
  const logicalW = Math.max(180, Math.ceil(textW + 52));
  const logicalH = Math.ceil(baseFs * 1.75);

  const c = makeOffscreen(logicalW * TEXT_SPRITE_DPR, logicalH * TEXT_SPRITE_DPR);
  const g = c.getContext('2d');
  g.scale(TEXT_SPRITE_DPR, TEXT_SPRITE_DPR);
  g.translate(logicalW * 0.5, logicalH * 0.5);
  g.font = '700 ' + baseFs + 'px ' + font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = 11;
  g.strokeStyle = '#3b1a04';
  g.strokeText(word, 0, 0);
  g.lineWidth = 4.2;
  g.strokeStyle = isSuper ? '#ffe35c' : '#ff9d2e';
  g.strokeText(word, 0, 0);
  g.fillStyle = isSuper ? '#ffffff' : '#fff3ad';
  g.fillText(word, 0, 0);

  const entry = { canvas: c, lw: logicalW, lh: logicalH };
  TEXT_CACHE.bless[key] = entry;
  return entry;
}

function makeOffscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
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

function bakeGlowCell(g, cx, cy, half, rgb) {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.92)');
  grad.addColorStop(0.52, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.32)');
  grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
  g.fillStyle = grad;
  g.fillRect(cx - half, cy - half, half * 2, half * 2);
}

function bakeFlashCell(g, cx, cy, half, rgb) {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.98)');
  grad.addColorStop(0.16, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.55)');
  grad.addColorStop(0.46, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.18)');
  grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
  g.fillStyle = grad;
  g.fillRect(cx - half, cy - half, half * 2, half * 2);
}

// 预烘焙风格 ① 暗沉压抑压力泡立体雾面贴图（256×128：左=暗沉压力泡遮罩，右=超级金环光晕）
function bakeOrbAtlas() {
  const c = makeOffscreen(ORB_CELL * 2, ORB_CELL);
  const g = c.getContext('2d');
  const r = ORB_CELL * 0.48;
  const cx = ORB_CELL * 0.5;
  const cy = ORB_CELL * 0.5;

  // 左半：暗沉内凹 + 左上柔雾高光（所有渐变一次性烘焙，零每帧消耗）
  const bodyGrad = g.createRadialGradient(cx - r * 0.28, cy - r * 0.30, r * 0.08, cx, cy, r);
  bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  bodyGrad.addColorStop(0.38, 'rgba(130, 140, 188, 0.08)');
  bodyGrad.addColorStop(0.75, 'rgba(10, 12, 26, 0.34)');
  bodyGrad.addColorStop(1, 'rgba(4, 6, 16, 0.62)');
  g.fillStyle = bodyGrad;
  g.beginPath();
  g.arc(cx, cy, r, 0, PI_2);
  g.fill();

  // 右半：超级金冠球放射暖金光底
  const sx = ORB_CELL + cx;
  const superGrad = g.createRadialGradient(sx, cy, r * 0.15, sx, cy, r);
  superGrad.addColorStop(0, 'rgba(255, 244, 186, 0.72)');
  superGrad.addColorStop(0.45, 'rgba(255, 198, 66, 0.38)');
  superGrad.addColorStop(0.85, 'rgba(255, 146, 36, 0.14)');
  superGrad.addColorStop(1, 'rgba(255, 146, 36, 0)');
  g.fillStyle = superGrad;
  g.fillRect(ORB_CELL, 0, ORB_CELL, ORB_CELL);

  return c;
}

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
  SPRITE_CACHE.orbAtlas = bakeOrbAtlas();
}

function blitSprite(ctx, rect, dx, dy, dw, dh) {
  if (!SPRITE_CACHE.atlas || !rect) return;
  ctx.drawImage(SPRITE_CACHE.atlas, rect.sx, rect.sy, rect.sw, rect.sh, dx, dy, dw, dh);
}

// 供战报卡等静态层复用预烘焙柔光贴图（零每帧渐变）
export function drawGlowFlash(ctx, colorKey, x, y, w, h, alpha = 0.5) {
  ensureSprites();
  const rect = SPRITE_CACHE.flash[colorKey] || SPRITE_CACHE.flash.gold;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  blitSprite(ctx, rect, x, y, w, h);
  ctx.restore();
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

// 离线画布 destination-out 真透明弯月（彻底消除硬盖圆补丁色差）
let MOON_CACHE = { canvas: null, r: 0 };
function getMoonSprite(moonR) {
  const r = Math.max(10, Math.round(moonR));
  if (MOON_CACHE.canvas && Math.abs(MOON_CACHE.r - r) <= 1) return MOON_CACHE.canvas;
  const size = r * 3;
  const mc = makeOffscreen(size, size);
  const mg = mc.getContext('2d');
  const c = size * 0.5;
  mg.clearRect(0, 0, size, size);
  mg.fillStyle = '#fff3d4';
  mg.beginPath();
  mg.arc(c, c, r, 0, PI_2);
  mg.fill();
  mg.globalCompositeOperation = 'destination-out';
  mg.beginPath();
  mg.arc(c + r * 0.36, c - r * 0.16, r * 0.88, 0, PI_2);
  mg.fill();
  mg.globalCompositeOperation = 'source-over';
  MOON_CACHE = { canvas: mc, r };
  return mc;
}

// 复用并提亮的城市天台夜景（所有渐变严格置于半透明纯色填充前，防 C2D-06）
export function paintCityBackdrop(ctx, cw, ch, isDetail = false) {
  const skyStops = ['#070c22', '#0f1b42', '#1b2556', '#2a2656', '#10142a'];
  const rng = mulberry32(isDetail ? 20262027 : 20260101);
  ctx.globalAlpha = 1;

  // 1. 高对比深蓝紫夜空主渐变
  const skyGrad = ctx.createLinearGradient(0, 0, 0, ch);
  skyGrad.addColorStop(0, skyStops[0]);
  skyGrad.addColorStop(0.28, skyStops[1]);
  skyGrad.addColorStop(0.56, skyStops[2]);
  skyGrad.addColorStop(0.76, skyStops[3]);
  skyGrad.addColorStop(1, skyStops[4]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, cw, ch);

  const horizonY = ch * (isDetail ? 0.72 : 0.70);
  const riverBottomY = ch * (isDetail ? 0.79 : 0.77);

  // 2. 江面渐变
  const riverGrad = ctx.createLinearGradient(0, horizonY, 0, riverBottomY);
  riverGrad.addColorStop(0, '#132044');
  riverGrad.addColorStop(1, '#080c1c');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(0, horizonY, cw, riverBottomY - horizonY);

  // 3. 地平线暖金紫薄雾
  const hGlow = ctx.createRadialGradient(cw * 0.5, horizonY, cw * 0.04, cw * 0.5, horizonY, cw * 0.96);
  hGlow.addColorStop(0, 'rgba(255, 168, 92, 0.30)');
  hGlow.addColorStop(0.45, 'rgba(132, 92, 214, 0.16)');
  hGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, horizonY - cw * 0.96, cw, cw * 0.96);

  // 4. 左上弯月柔光（避开顶部标题计数）
  const moonX = cw * 0.14;
  const moonY = ch * (isDetail ? 0.23 : 0.21);
  const moonR = Math.max(11, Math.min(cw, ch) * 0.023);
  const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.35, moonX, moonY, moonR * 4.5);
  moonHalo.addColorStop(0, 'rgba(255, 240, 200, 0.32)');
  moonHalo.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 4.5, 0, PI_2);
  ctx.fill();

  // 5. 地标摩天楼 2027 巨屏移至居中空档（cw * 0.44），避开右下烦恼球（宽屏按高度限幅）
  const towerW = Math.min(cw * 0.125, ch * 0.088);
  const towerH = ch * 0.148;
  const towerX = cw * 0.5 - towerW * 0.5;
  const towerTop = horizonY - towerH;
  const towerScreenH = towerH * 0.28;
  const towerScreenY = towerTop + towerH * 0.13;
  const towerGlow = ctx.createRadialGradient(
    towerX + towerW * 0.5,
    towerScreenY + towerScreenH * 0.5,
    towerW * 0.1,
    towerX + towerW * 0.5,
    towerScreenY + towerScreenH * 0.5,
    towerW * 1.3
  );
  towerGlow.addColorStop(0, 'rgba(255, 210, 122, 0.32)');
  towerGlow.addColorStop(1, 'rgba(255, 210, 122, 0)');
  ctx.fillStyle = towerGlow;
  ctx.beginPath();
  ctx.arc(towerX + towerW * 0.5, towerScreenY + towerScreenH * 0.5, towerW * 1.3, 0, PI_2);
  ctx.fill();

  // 6. 精细星点（渐变全部已画完，开始纯色/半透明与贴图）
  for (let i = 0; i < 96; i++) {
    const sx = rng() * cw;
    const sy = rng() * horizonY * 0.9;
    const sr = 0.6 + rng() * 1.5;
    ctx.fillStyle = 'rgba(255, 246, 224, ' + (0.24 + rng() * 0.64).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, PI_2);
    ctx.fill();
  }

  // 真透明弯月贴图（绝无深色圆补丁！）
  const moonSprite = getMoonSprite(moonR);
  ctx.drawImage(moonSprite, moonX - moonSprite.width * 0.5, moonY - moonSprite.height * 0.5);

  // 7. 远景城市剪影 + 电视塔航空微灯
  ctx.fillStyle = '#0e1836';
  let bx = -cw * 0.02;
  while (bx < cw * 1.04) {
    const bw = cw * (0.04 + rng() * 0.075);
    const bh = ch * (0.045 + rng() * 0.11);
    ctx.fillRect(bx, horizonY - bh, bw + 1, bh + 4);
    if (rng() > 0.72) {
      const spireX = bx + bw * 0.5;
      const spireH = ch * (0.03 + rng() * 0.045);
      ctx.fillRect(spireX - 1.5, horizonY - bh - spireH, 3, spireH);
      ctx.fillStyle = 'rgba(255, 92, 82, 0.82)';
      ctx.beginPath();
      ctx.arc(spireX, horizonY - bh - spireH, 2.2, 0, PI_2);
      ctx.fill();
      ctx.fillStyle = '#0e1836';
    }
    bx += bw * (0.85 + rng() * 0.2);
  }

  // 7b. 地标摩天楼实体与居中 2027 巨屏
  ctx.fillStyle = '#0a122b';
  ctx.fillRect(towerX, towerTop, towerW, towerH + 4);
  ctx.fillStyle = '#0e1836';
  ctx.fillRect(towerX + towerW * 0.48, towerTop - ch * 0.036, Math.max(2, cw * 0.005), ch * 0.036);
  ctx.fillStyle = 'rgba(255, 96, 86, 0.88)';
  ctx.beginPath();
  ctx.arc(towerX + towerW * 0.48 + Math.max(1, cw * 0.0025), towerTop - ch * 0.036, 2.2, 0, PI_2);
  ctx.fill();
  ctx.fillStyle = 'rgba(22, 32, 66, 0.94)';
  ctx.fillRect(towerX + towerW * 0.08, towerScreenY, towerW * 0.84, towerScreenH);
  ctx.strokeStyle = 'rgba(255, 214, 134, 0.62)';
  ctx.lineWidth = Math.max(1.2, cw * 0.0022);
  ctx.strokeRect(towerX + towerW * 0.08, towerScreenY, towerW * 0.84, towerScreenH);
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 ' + Math.max(11, Math.round(towerW * 0.26)) + 'px sans-serif';
  ctx.fillText('2027', towerX + towerW * 0.5, towerScreenY + towerScreenH * 0.52);

  // 8. 中景与近景大厦 + 暖色万家灯火 + 水面倒影
  const winCols = ['#ffcf75', '#ffae5c', '#a4d6ff', '#f7b2c4'];
  bx = -cw * 0.01;
  while (bx < cw * 1.02) {
    const bw = cw * (0.052 + rng() * 0.088);
    const bh = ch * (0.030 + rng() * 0.072);
    const topY = horizonY - bh;
    ctx.fillStyle = rng() > 0.45 ? '#070b1a' : '#0b1126';
    ctx.fillRect(bx, topY, bw + 1, bh + 3);
    ctx.fillStyle = 'rgba(255, 224, 160, 0.12)';
    ctx.fillRect(bx, topY, bw, Math.max(1, ch * 0.0018));
    const cols = Math.max(2, Math.floor(bw / Math.max(6, cw * 0.015)));
    const rows = Math.max(2, Math.floor(bh / Math.max(7, ch * 0.013)));
    const padX = bw / (cols + 1);
    const padY = bh / (rows + 1);
    const winW = Math.max(2, padX * 0.42);
    const winH = Math.max(2, padY * 0.36);
    for (let r = 1; r <= rows; r++) {
      for (let c = 1; c <= cols; c++) {
        if (rng() > 0.40) continue;
        const wx = bx + c * padX - winW / 2;
        const wy = topY + r * padY - winH / 2;
        const col = winCols[Math.floor(rng() * winCols.length)];
        ctx.globalAlpha = 0.32 + rng() * 0.56;
        ctx.fillStyle = col;
        ctx.fillRect(wx, wy, winW, winH);
        const ry = horizonY + (horizonY - wy) * 0.36;
        if (ry < riverBottomY - 2) {
          ctx.globalAlpha = 0.12;
          ctx.fillRect(wx - 0.5, ry, winW + 1, Math.max(1.2, winH * 1.1));
        }
      }
    }
    ctx.globalAlpha = 1;
    bx += bw * (0.88 + rng() * 0.15);
  }

  // 江面横向微光波纹
  for (let i = 0; i < 32; i++) {
    const wy = horizonY + rng() * (riverBottomY - horizonY);
    const ww = cw * (0.04 + rng() * 0.18);
    const wx = rng() * (cw - ww);
    ctx.fillStyle = 'rgba(255, 224, 156, ' + (0.06 + rng() * 0.09).toFixed(2) + ')';
    ctx.fillRect(wx, wy, ww, Math.max(1, ch * 0.0014));
  }

  // 9. 前景天台栏杆与侧背影人影
  const railY = ch * (isDetail ? 0.77 : 0.75);
  const deckY = ch * (isDetail ? 0.83 : 0.81);
  ctx.fillStyle = '#050712';
  ctx.fillRect(0, deckY, cw, ch - deckY);

  const barH = Math.max(2.5, ch * 0.0034);
  ctx.fillRect(0, railY, cw, barH);
  ctx.fillRect(0, railY + (deckY - railY) * 0.5, cw, Math.max(1.6, barH * 0.55));
  const postStep = Math.max(36, cw * 0.11);
  for (let px = postStep * 0.45; px < cw; px += postStep) {
    ctx.fillRect(px, railY, Math.max(2, cw * 0.004), deckY - railY + 2);
  }
  ctx.fillStyle = 'rgba(244, 208, 134, 0.36)';
  ctx.fillRect(0, railY, cw, Math.max(1.2, ch * 0.0015));

  const px = cw * (isDetail ? 0.15 : 0.13);
  const hY = railY - ch * 0.028;
  const hR = Math.max(7, Math.min(cw, ch) * 0.0145);
  ctx.fillStyle = '#050712';
  ctx.beginPath();
  ctx.arc(px, hY, hR, 0, PI_2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px - hR * 0.42, hY + hR * 0.78);
  ctx.quadraticCurveTo(px - hR * 1.48, hY + hR * 1.15, px - hR * 1.55, deckY + 2);
  ctx.lineTo(px + hR * 1.65, deckY + 2);
  ctx.quadraticCurveTo(px + hR * 1.5, hY + hR * 1.25, px + hR * 0.48, hY + hR * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px + hR * 0.4, hY + hR * 0.85);
  ctx.quadraticCurveTo(px + hR * 1.85, hY + hR * 0.95, px + hR * 2.25, hY + hR * 1.52);
  ctx.quadraticCurveTo(px + hR * 1.5, hY + hR * 1.4, px + hR * 0.35, hY + hR * 1.15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 134, 0.48)';
  ctx.lineWidth = Math.max(1.2, cw * 0.0024);
  ctx.beginPath();
  ctx.arc(px, hY, hR, -Math.PI * 0.85, -Math.PI * 0.02);
  ctx.stroke();
}

// 绘制风格 ① 暗沉压抑压力泡（含受击碎裂态、超级金冠球、近大远小与冲刺抖动）
export function drawWorryOrb(ctx, font, orb, timeSec, opts) {
  if (!orb || orb.respawnIn > 0) return;
  ensureSprites();
  const isHit = orb.hitT > 0;
  const hitP = isHit ? 1 - Math.max(0, orb.hitT / 0.065) : 0;
  const fever = !!(opts && opts.feverMode);
  const age = orb.spawnAnim;
  const popScale = age < 0.28 ? 0.35 + 0.65 * (1 - Math.pow(1 - age / 0.28, 3)) : 1;
  const sizeScale = orb.scaleFactor || 1;
  const breath = 1 + 0.032 * Math.sin(timeSec * 2.6 + orb.phase);
  const hitScale = isHit ? 1.0 + 0.24 * hitP : 1;

  const jitterX = fever ? Math.sin(timeSec * 42 + orb.phase) * 2.8 : 0;
  const jitterY = fever ? Math.cos(timeSec * 38 + orb.phase) * 2.4 : 0;
  const floatY = Math.sin(timeSec * 1.8 + orb.phase) * 8;
  const floatX = Math.cos(timeSec * 1.05 + orb.phase * 1.3) * 4;
  const cx = orb.x + floatX + jitterX;
  const cy = orb.y + floatY + jitterY;
  const r = orb.radius * sizeScale * popScale * breath * hitScale;
  const item = orb.item;
  const isSsr = !!orb.isSsr;
  const isSuper = !!orb.isSuper || isSsr;
  const ssrRingCols = ['#ffe97a', '#ff74b0', '#58e4ff'];
  const ssrCol = ssrRingCols[(Math.floor(timeSec * 6) % ssrRingCols.length)];
  const rimCol = isSsr ? ssrCol : isSuper ? '#ffe06b' : fever ? '#ffd26b' : item.rim;
  const rot = Math.sin(timeSec * 1.2 + orb.phase) * 0.055;

  ctx.save();
  ctx.translate(cx, cy);
  if (!isHit) ctx.rotate(rot);

  // 1. 外圈柔光（普通压力泡克制暗冷/焦躁霓虹，超级金冠球炽亮双金环）
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (isSuper && SPRITE_CACHE.orbAtlas) {
    ctx.globalAlpha = 0.72 + 0.22 * (0.5 + 0.5 * Math.sin(timeSec * 5.0));
    const sd = r * 3.1;
    ctx.drawImage(SPRITE_CACHE.orbAtlas, ORB_CELL, 0, ORB_CELL, ORB_CELL, -sd / 2, -sd / 2, sd, sd);
  } else {
    const glowSpr = SPRITE_CACHE.glow[item.colorKey] || SPRITE_CACHE.glow.gold;
    ctx.globalAlpha = isHit ? 0.85 : fever ? 0.52 : 0.26 + 0.12 * (0.5 + 0.5 * Math.sin(timeSec * 3.1 + orb.phase));
    const gd = r * (isHit ? 3.2 : 2.75);
    blitSprite(ctx, glowSpr, -gd / 2, -gd / 2, gd, gd);
  }
  ctx.restore();

  // 2. 顶部极简细挂环 & 底部轻盈细垂尾（告别厚重黄方块帽）
  if (!isHit) {
    const topY = -r * 0.99;
    ctx.strokeStyle = rimCol;
    ctx.globalAlpha = isSuper ? 0.9 : 0.48;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, topY - 4, 5.5, 0, PI_2);
    ctx.stroke();

    const botY = r * 0.99;
    const sway = Math.sin(timeSec * 2.2 + orb.phase) * 5;
    ctx.globalAlpha = isSuper ? 0.85 : 0.42;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, botY + 1);
    ctx.quadraticCurveTo(sway * 0.6, botY + 14, sway, botY + 25);
    ctx.stroke();
    ctx.fillStyle = rimCol;
    ctx.beginPath();
    ctx.arc(sway, botY + 26, 2.8, 0, PI_2);
    ctx.fill();
  }

  // 3. 风格 ① 暗沉压抑雾面压力泡主体（受击瞬间发白炽亮）
  ctx.globalAlpha = isHit ? 0.98 : 0.92;
  ctx.fillStyle = isHit ? '#fff2cc' : isSuper ? '#3c2a0d' : item.orbTint;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, PI_2);
  ctx.fill();

  // 叠加预烘焙暗沉雾面立体阴影高光贴图
  if (!isHit && SPRITE_CACHE.orbAtlas) {
    ctx.globalAlpha = isSuper ? 0.85 : 0.96;
    ctx.drawImage(SPRITE_CACHE.orbAtlas, 0, 0, ORB_CELL, ORB_CELL, -r, -r, r * 2, r * 2);
  }

  // 内部微弱“受压闷丝”圆弧纹理（增加坏情绪憋胀质感）
  if (!isHit) {
    ctx.globalAlpha = isSuper ? 0.45 : 0.16;
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0.25, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, Math.PI * 1.15, Math.PI * 1.75);
    ctx.stroke();
  }

  // 外圈焦躁霓虹细边（超级金冠球加双金环）
  ctx.globalAlpha = isHit ? 1 : isSuper ? 0.98 : fever ? 0.95 : 0.82;
  ctx.strokeStyle = isHit ? '#ffffff' : rimCol;
  ctx.lineWidth = isSuper ? 4.4 : isHit ? 5.2 : 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.5, 0, PI_2);
  ctx.stroke();

  if (isSuper && !isHit) {
    ctx.globalAlpha = isSsr ? 0.92 : 0.72 + 0.25 * Math.sin(timeSec * 6.0);
    ctx.strokeStyle = isSsr ? '#ff99cc' : '#fff3b8';
    ctx.lineWidth = isSsr ? 3.0 : 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, r + (isSsr ? 10 : 9) + Math.sin(timeSec * 4.8) * 2.6, 0, PI_2);
    ctx.stroke();
    if (isSsr) {
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#6ef2ff';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18 + Math.cos(timeSec * 5.2) * 2.6, 0, PI_2);
      ctx.stroke();
    }
  }

  // 左上方柔和玻璃反光弧
  if (!isHit) {
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, -Math.PI * 0.82, -Math.PI * 0.56);
    ctx.stroke();
  }

  // 4. 受击第 0ms 锐利金色碎裂纹！
  if (isHit) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ff9d2e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.15, -r * 0.9);
    ctx.lineTo(r * 0.08, -r * 0.2);
    ctx.lineTo(-r * 0.12, r * 0.28);
    ctx.lineTo(r * 0.22, r * 0.88);
    ctx.moveTo(r * 0.08, -r * 0.2);
    ctx.lineTo(r * 0.76, -r * 0.34);
    ctx.moveTo(-r * 0.12, r * 0.28);
    ctx.lineTo(-r * 0.78, r * 0.18);
    ctx.stroke();
  }

  // 5. 超级金冠球 / SSR 锦鲤球顶部小皇冠与徽标
  if (isSuper && !isHit) {
    const cyTop = -r - 2;
    ctx.globalAlpha = 1;
    ctx.fillStyle = isSsr ? '#ffe46e' : '#ffd54a';
    ctx.strokeStyle = '#5c3104';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-20, cyTop);
    ctx.lineTo(-24, cyTop - 18);
    ctx.lineTo(-9, cyTop - 8);
    ctx.lineTo(0, cyTop - 24);
    ctx.lineTo(9, cyTop - 8);
    ctx.lineTo(24, cyTop - 18);
    ctx.lineTo(20, cyTop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (isSsr) {
      ctx.fillStyle = '#d93644';
      drawRoundRectPath(ctx, -28, cyTop - 44, 56, 22, 11);
      ctx.fill();
      ctx.strokeStyle = '#ffe97a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#fff7cc';
      ctx.font = '700 15px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SSR', 0, cyTop - 32);
    }
  }

  // 6. 居中高对比粗体烦恼字（预烘焙 2× 贴图，零每帧 strokeText；SSR 支持双行「全年 / 水逆」）
  ctx.globalAlpha = 1;
  const wordSpr = getOrbWordSprite(item, font, isHit, isSuper, isSsr);
  const textScale = sizeScale * popScale;
  const dw = wordSpr.lw * textScale;
  const dh = wordSpr.lh * textScale;
  ctx.drawImage(wordSpr.canvas, -dw * 0.5, -dh * 0.5, dw, dh);

  ctx.restore();
}

export function createFireworksSystem() {
  ensureSprites();

  // 单张半分辨率离屏火线画布（360×780，降 75% 填充/上传像素量，无粒子时自动跳过淡出与叠绘）
  const trailsCanvas = makeOffscreen(Math.round(DESIGN_W * TRAIL_SCALE), Math.round(DESIGN_H * TRAIL_SCALE));
  const trailsCtx = trailsCanvas.getContext('2d');
  let trailsFadeFrames = 0;

  // 预分配固定长度对象池（原地覆写，硬上限 ≤ 160）
  const particles = new Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles[i] = {
      active: false,
      x: 0, y: 0, prevX: 0, prevY: 0,
      vx: 0, vy: 0,
      colorKey: 'gold',
      drag: 0.955,
      gravityScale: 0.9,
      width: 3.6,
      t: 0, life: 1,
    };
  }
  let pCursor = 0;

  const shells = new Array(MAX_SHELLS);
  for (let i = 0; i < MAX_SHELLS; i++) {
    shells[i] = {
      active: false,
      x: 0, y: 0, px: 0, py: 0,
      startX: 0, startY: 0, ctrlX: 0, ctrlY: 0, targetX: 0, targetY: 0,
      t: 0, dur: 0.065,
      colorKey: 'gold',
      style: 'chrysanthemum',
      blessWord: '',
      power: 1,
      small: false,
      isSuper: false,
      combo: 1,
      withChime: false,
      audio: null,
    };
  }
  let sCursor = 0;

  const flashes = new Array(MAX_FLASHES);
  for (let i = 0; i < MAX_FLASHES; i++) {
    flashes[i] = { active: false, x: 0, y: 0, colorKey: 'gold', radius: 180, t: 0, life: 0.24 };
  }
  let fCursor = 0;

  // 冲击波扩散金环
  const shockwaves = new Array(MAX_SHOCKWAVES);
  for (let i = 0; i < MAX_SHOCKWAVES; i++) {
    shockwaves[i] = { active: false, x: 0, y: 0, maxR: 150, color: '#ffe07d', t: 0, life: 0.24 };
  }
  let swCursor = 0;

  // 底部发射口暖金闪光
  const muzzles = new Array(MAX_MUZZLES);
  for (let i = 0; i < MAX_MUZZLES; i++) {
    muzzles[i] = { active: false, x: 0, y: 0, t: 0, life: 0.14 };
  }
  let mzCursor = 0;

  const blessings = new Array(MAX_BLESSINGS);
  for (let i = 0; i < MAX_BLESSINGS; i++) {
    blessings[i] = { active: false, word: '', x: 0, y: 0, isSuper: false, t: 0, life: 0.9 };
  }
  let bCursor = 0;

  const shards = new Array(MAX_SHARDS);
  for (let i = 0; i < MAX_SHARDS; i++) {
    shards[i] = { active: false, x: 0, y: 0, vx: 0, vy: 0, size: 10, rot: 0, vrot: 0, color: '#ffcf66', t: 0, life: 0.45 };
  }
  let shCursor = 0;

  // 划弧仙女棒轨迹（硬上限 ≤ 24 段，按 seq 递增时序连成连续发光带）
  const touchTrail = new Array(MAX_TRAIL);
  for (let i = 0; i < MAX_TRAIL; i++) {
    touchTrail[i] = { active: false, x: 0, y: 0, seq: 0, t: 0, life: 0.26 };
  }
  let trCursor = 0;
  let trSeq = 0;

  const orderedTrail = new Array(MAX_TRAIL);

  // 固定夜空闪烁星点
  const twinkleStars = [];
  for (let i = 0; i < 18; i++) {
    twinkleStars.push({
      x: 42 + Math.random() * 636,
      y: 90 + Math.random() * 880,
      r: 2 + Math.random() * 2.6,
      phase: Math.random() * PI_2,
      speed: 1.4 + Math.random() * 2.0,
    });
  }

  let shakeAmp = 0;
  let shakeT = 0;
  let shakeX = 0;
  let shakeY = 0;
  let skyTintR = 0;
  let skyTintG = 0;
  let skyTintB = 0;
  let ambientCooldown = 0.7;

  function pickBurstColor(exclude) {
    let c = BURST_COLORS[(Math.random() * BURST_COLORS.length) | 0];
    if (exclude && c === exclude) c = BURST_COLORS[(BURST_COLORS.indexOf(c) + 1) % BURST_COLORS.length];
    return c;
  }

  function spawnParticle(x, y, vx, vy, colorKey, life, width, drag, gravityScale) {
    const p = particles[pCursor];
    pCursor = (pCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.prevX = x;
    p.prevY = y;
    p.vx = vx;
    p.vy = vy;
    p.colorKey = COLOR_PALETTES[colorKey] ? colorKey : 'gold';
    p.life = life;
    p.t = 0;
    p.width = width;
    p.drag = drag;
    p.gravityScale = gravityScale;
  }

  function spawnFlash(x, y, colorKey, radius) {
    const fl = flashes[fCursor];
    fCursor = (fCursor + 1) % MAX_FLASHES;
    fl.active = true;
    fl.x = x;
    fl.y = y;
    fl.colorKey = SPRITE_CACHE.flash[colorKey] ? colorKey : 'gold';
    fl.radius = radius;
    fl.t = 0;
    fl.life = 0.24;
  }

  function spawnShockwave(x, y, maxR, color) {
    const sw = shockwaves[swCursor];
    swCursor = (swCursor + 1) % MAX_SHOCKWAVES;
    sw.active = true;
    sw.x = x;
    sw.y = y;
    sw.maxR = maxR;
    sw.color = color || '#ffe07d';
    sw.t = 0;
    sw.life = 0.24;
  }

  function spawnMuzzle(x, y) {
    const m = muzzles[mzCursor];
    mzCursor = (mzCursor + 1) % MAX_MUZZLES;
    m.active = true;
    m.x = x;
    m.y = y;
    m.t = 0;
    m.life = 0.14;
  }

  function spawnBlessing(word, x, y, isSuper = false) {
    if (!word) return;
    const b = blessings[bCursor];
    bCursor = (bCursor + 1) % MAX_BLESSINGS;
    b.active = true;
    b.word = word;
    b.x = x;
    b.y = y;
    b.isSuper = !!isSuper;
    b.t = 0;
    b.life = isSuper ? 1.05 : 0.9;
  }

  function spawnShards(x, y, colorHex, count = 9) {
    for (let i = 0; i < count; i++) {
      const sh = shards[shCursor];
      shCursor = (shCursor + 1) % MAX_SHARDS;
      const a = (i / count) * PI_2 + (Math.random() - 0.5) * 0.45;
      const spd = 210 + Math.random() * 250;
      sh.active = true;
      sh.x = x;
      sh.y = y;
      sh.vx = Math.cos(a) * spd;
      sh.vy = Math.sin(a) * spd - 55;
      sh.size = 9 + Math.random() * 8;
      sh.rot = Math.random() * PI_2;
      sh.vrot = (Math.random() - 0.5) * 16;
      sh.color = i % 2 === 0 ? '#ffd96e' : colorHex;
      sh.t = 0;
      sh.life = 0.36 + Math.random() * 0.22;
    }
  }

  function triggerShake(amp = 8) {
    shakeAmp = Math.max(shakeAmp, amp);
    shakeT = 0.20;
  }

  // 4 种词义绑定烟花形态（严格控制在 160 粒子池内）
  function burstStyled(x, y, style, colorKey, power = 1, small = false, isSuper = false) {
    const primary = COLOR_PALETTES[colorKey] ? colorKey : pickBurstColor();
    const secondary = primary === 'gold' ? 'amber' : 'gold';
    const scale = Math.min(1.45, power);

    spawnFlash(x, y, isSuper ? 'gold' : primary, (small ? 130 : 215) * scale);
    if (!small) {
      spawnShockwave(x, y, (isSuper ? 225 : 158) * scale, isSuper ? '#fff09c' : COLOR_PALETTES[primary].core);
    }

    if (isSuper) {
      // 双层璀璨金色超级烟花（42 粒子）
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * PI_2 + (Math.random() - 0.5) * 0.1;
        const spd = (330 + Math.random() * 145) * scale;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, i % 3 === 0 ? 'amber' : 'gold', 1.15 + Math.random() * 0.45, 4.4, 0.955, 0.72);
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * PI_2 + Math.random() * 0.15;
        const spd = (175 + Math.random() * 80) * scale;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 'white', 0.85 + Math.random() * 0.3, 3.6, 0.945, 0.45);
      }
      return;
    }

    if (style === 'heart' && !small) {
      // 粉色双层爱心烟花（30 粒子）
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * PI_2;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        const spd = (13.8 + Math.random() * 1.4) * scale;
        spawnParticle(x, y, hx * spd, hy * spd, i % 4 === 0 ? 'gold' : 'pink', 1.15 + Math.random() * 0.25, 4.2, 0.956, 0.32);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI_2;
        const spd = (120 + Math.random() * 35) * scale;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 'white', 0.65, 3.0, 0.94, 0.25);
      }
      return;
    }

    if (style === 'willow' && !small) {
      // 漫天垂柳金丝雨（慢坠长金尾，28 粒子）
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * PI_2 + (Math.random() - 0.5) * 0.18;
        const spd = (240 + Math.random() * 165) * scale;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd - 35, i % 4 === 0 ? 'white' : 'gold', 1.25 + Math.random() * 0.45, 3.6, 0.962, 0.98);
      }
      return;
    }

    if (style === 'ring' && !small) {
      // 3D 倾斜闪耀星环 + 亮芯（28 粒子）
      const tilt = 0.46;
      const rot = (Math.random() - 0.5) * 0.55;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * PI_2;
        const rx = Math.cos(a) * 320 * scale;
        const ry = Math.sin(a) * 320 * scale * tilt;
        const vx = rx * cosR - ry * sinR;
        const vy = rx * sinR + ry * cosR;
        spawnParticle(x, y, vx, vy, i % 3 === 0 ? 'white' : primary, 0.95 + Math.random() * 0.22, 4.0, 0.952, 0.55);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI_2;
        const spd = (145 + Math.random() * 40) * scale;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 'gold', 0.72, 3.2, 0.945, 0.42);
      }
      return;
    }

    // 双色菊花爆 / 小型礼花
    const count = small ? 16 : 26;
    const maxSpeed = small ? 245 : (355 + 55 * scale);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * PI_2 + (Math.random() - 0.5) * 0.16;
      const spd = maxSpeed * (0.58 + Math.random() * 0.50);
      const ck = i % 3 === 0 ? secondary : primary;
      spawnParticle(
        x, y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        ck,
        (small ? 0.65 : 0.95) + Math.random() * 0.36,
        small ? 2.8 : 3.9,
        0.952,
        small ? 0.70 : 0.84
      );
    }
    if (!small) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI_2 + Math.random() * 0.2;
        const spd = 140 + Math.random() * 65;
        spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 'white', 0.58 + Math.random() * 0.20, 3.0, 0.94, 0.48);
      }
    }
  }

  // 点击烦恼球：0ms 受击碎片已弹出 + 65ms 微弧亮尾彗星直击起爆
  function launchWorryBlast(targetX, targetY, worryItem, audio, opts) {
    const startX = Math.max(110, Math.min(610, targetX + (Math.random() - 0.5) * 140));
    const startY = 1230;
    const ctrlX = (startX + targetX) * 0.5 + (startX < targetX ? -85 : 85);
    const ctrlY = (startY + targetY) * 0.5 - 60;
    const isSsr = !!(opts && opts.isSsr);
    const isSuper = isSsr || !!(opts && opts.isSuper);
    const combo = (opts && opts.combo) || 1;
    const ck = isSuper ? 'gold' : (worryItem ? worryItem.colorKey : 'gold');
    const style = isSuper ? 'willow' : (worryItem ? worryItem.fireworkStyle : 'chrysanthemum');

    spawnMuzzle(startX, startY);
    spawnShards(targetX, targetY, isSsr ? '#ff88c8' : isSuper ? '#ffe06b' : (worryItem ? worryItem.rim : '#ffcf66'), isSsr ? 18 : isSuper ? 14 : 9);
    if (isSsr) spawnShockwave(targetX, targetY, 270, '#ff88c8');
    if (audio) audio.playLaunch(isSuper ? 1.0 : 0.82);

    const sh = shells[sCursor];
    sCursor = (sCursor + 1) % MAX_SHELLS;
    sh.active = true;
    sh.startX = startX;
    sh.startY = startY;
    sh.ctrlX = ctrlX;
    sh.ctrlY = ctrlY;
    sh.targetX = targetX;
    sh.targetY = targetY;
    sh.x = startX;
    sh.y = startY;
    sh.px = startX;
    sh.py = startY;
    sh.t = 0;
    sh.dur = 0.065;
    sh.colorKey = ck;
    sh.style = style;
    sh.blessWord = worryItem ? worryItem.bless : '好运';
    sh.power = (isSsr ? 1.42 : isSuper ? 1.32 : 1.05) + Math.min(0.26, Math.max(0, combo - 1) * 0.045);
    sh.small = false;
    sh.isSuper = isSuper;
    sh.combo = combo;
    sh.withChime = true;
    sh.audio = audio || null;
  }

  function launchSkyFirework(targetX, targetY, audio, small = true) {
    const ck = pickBurstColor();
    if (small) {
      burstStyled(targetX, targetY, 'chrysanthemum', ck, 0.85, true, false);
      if (audio) audio.playSmall(0.85);
      return;
    }
    const startX = Math.max(110, Math.min(610, targetX + (Math.random() - 0.5) * 90));
    const startY = 1235;
    spawnMuzzle(startX, startY);
    const sh = shells[sCursor];
    sCursor = (sCursor + 1) % MAX_SHELLS;
    sh.active = true;
    sh.startX = startX;
    sh.startY = startY;
    sh.ctrlX = (startX + targetX) * 0.5 + (Math.random() - 0.5) * 110;
    sh.ctrlY = (startY + targetY) * 0.5;
    sh.targetX = targetX;
    sh.targetY = targetY;
    sh.x = startX;
    sh.y = startY;
    sh.px = startX;
    sh.py = startY;
    sh.t = 0;
    sh.dur = 0.085;
    sh.colorKey = ck;
    sh.style = Math.random() > 0.5 ? 'ring' : 'chrysanthemum';
    sh.blessWord = '';
    sh.power = 0.96;
    sh.small = false;
    sh.isSuper = false;
    sh.combo = 1;
    sh.withChime = false;
    sh.audio = audio || null;
    if (audio) audio.playLaunch(0.65);
  }

  function launchCelebrationSalvo(cx, cy, audio) {
    burstStyled(cx - 170, cy - 170, 'willow', 'gold', 1.15, false, true);
    burstStyled(cx + 165, cy - 140, 'heart', 'pink', 1.05, false, false);
    burstStyled(cx, cy - 260, 'ring', 'cyan', 1.1, false, false);
    triggerShake(10);
    if (audio) audio.playFinale();
  }

  function addTouchTrailPoint(x, y) {
    const tr = touchTrail[trCursor];
    trCursor = (trCursor + 1) % MAX_TRAIL;
    tr.active = true;
    tr.x = x;
    tr.y = y;
    tr.seq = ++trSeq;
    tr.t = 0;
    tr.life = 0.26;
  }

  function clearTrails() {
    trailsCtx.setTransform(1, 0, 0, 1, 0, 0);
    trailsCtx.clearRect(0, 0, trailsCanvas.width, trailsCanvas.height);
    trailsFadeFrames = 0;
    for (let i = 0; i < MAX_TRAIL; i++) touchTrail[i].active = false;
  }

  function seedOpeningBurst(cx, cy) {
    burstStyled(cx - 155, cy - 130, 'willow', 'gold', 0.92, true, false);
    burstStyled(cx + 160, cy - 95, 'ring', 'cyan', 0.88, true, false);
  }

  function update(dt, opts) {
    const gStep = GRAVITY * dt;
    const ambient = !opts || opts.ambient !== false;
    const ambientCx = (opts && opts.ambientCx) || 360;
    const ambientCy = (opts && opts.ambientCy) || 460;

    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      const decay = shakeT / 0.20;
      shakeX = (Math.random() - 0.5) * 2 * shakeAmp * decay;
      shakeY = (Math.random() - 0.5) * 2 * shakeAmp * decay;
      if (shakeT === 0) {
        shakeAmp = 0;
        shakeX = 0;
        shakeY = 0;
      }
    }

    // 二次贝塞尔微弧升空弹
    for (let i = 0; i < MAX_SHELLS; i++) {
      const sh = shells[i];
      if (!sh.active) continue;
      sh.px = sh.x;
      sh.py = sh.y;
      sh.t += dt;
      const u = Math.min(1, sh.t / sh.dur);
      const inv = 1 - u;
      sh.x = inv * inv * sh.startX + 2 * inv * u * sh.ctrlX + u * u * sh.targetX;
      sh.y = inv * inv * sh.startY + 2 * inv * u * sh.ctrlY + u * u * sh.targetY;
      if (u >= 1) {
        sh.active = false;
        burstStyled(sh.targetX, sh.targetY, sh.style, sh.colorKey, sh.power, sh.small, sh.isSuper);
        if (sh.blessWord) {
          spawnBlessing(sh.blessWord, sh.targetX, sh.targetY, sh.isSuper);
          triggerShake(sh.isSuper ? 12 : Math.min(10, 7 + sh.combo * 0.4));
        }
        if (sh.audio) {
          if (sh.isSuper) {
            sh.audio.playSuperBoom();
          } else {
            sh.audio.playBoom(sh.small ? 0.6 : 1, sh.combo);
            if (sh.withChime) sh.audio.playChime(0.82, sh.combo);
          }
        }
      }
    }

    // 粒子池更新 & 动态天空染色
    let tr = 0;
    let tg = 0;
    let tb = 0;
    let activeCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.t += dt;
      if (p.t >= p.life) {
        p.active = false;
        continue;
      }
      p.prevX = p.x;
      p.prevY = p.y;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.vy += gStep * p.gravityScale;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const rgb = COLOR_PALETTES[p.colorKey].rgb;
      tr += rgb[0];
      tg += rgb[1];
      tb += rgb[2];
      activeCount += 1;
    }

    const maxCh = Math.max(1, tr, tg, tb);
    const intensity = Math.pow(Math.min(1, activeCount / 84), 0.45);
    const mix = Math.min(1, dt * 6);
    skyTintR += ((tr / maxCh) * 44 * intensity - skyTintR) * mix;
    skyTintG += ((tg / maxCh) * 44 * intensity - skyTintG) * mix;
    skyTintB += ((tb / maxCh) * 44 * intensity - skyTintB) * mix;

    for (let i = 0; i < MAX_FLASHES; i++) {
      const fl = flashes[i];
      if (!fl.active) continue;
      fl.t += dt;
      if (fl.t >= fl.life) fl.active = false;
    }

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.t += dt;
      if (sw.t >= sw.life) sw.active = false;
    }

    for (let i = 0; i < MAX_MUZZLES; i++) {
      const m = muzzles[i];
      if (!m.active) continue;
      m.t += dt;
      if (m.t >= m.life) m.active = false;
    }

    for (let i = 0; i < MAX_BLESSINGS; i++) {
      const b = blessings[i];
      if (!b.active) continue;
      b.t += dt;
      if (b.t >= b.life) b.active = false;
    }

    for (let i = 0; i < MAX_SHARDS; i++) {
      const sh = shards[i];
      if (!sh.active) continue;
      sh.t += dt;
      if (sh.t >= sh.life) {
        sh.active = false;
        continue;
      }
      sh.vy += gStep * 1.45;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vrot * dt;
    }

    for (let i = 0; i < MAX_TRAIL; i++) {
      const t = touchTrail[i];
      if (!t.active) continue;
      t.t += dt;
      t.y += dt * 14;
      if (t.t >= t.life) t.active = false;
    }

    for (let i = 0; i < twinkleStars.length; i++) {
      twinkleStars[i].phase += dt * twinkleStars[i].speed;
    }

    if (ambient) {
      ambientCooldown -= dt;
      if (ambientCooldown <= 0 && activeCount < 58) {
        ambientCooldown = 1.9 + Math.random() * 1.2;
        const ax = ambientCx + (Math.random() - 0.5) * 340;
        const ay = ambientCy + (Math.random() - 0.5) * 200;
        burstStyled(ax, ay, 'chrysanthemum', pickBurstColor(), 0.72, true, false);
      }
    }
  }

  function renderSkyEffects(ctx, app) {
    // 1. 仅在有活跃粒子/弹头或余辉未散尽时更新半分辨率离屏火线画布
    let hasTrailDraw = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (particles[i].active) { hasTrailDraw = true; break; }
    }
    if (!hasTrailDraw) {
      for (let i = 0; i < MAX_SHELLS; i++) {
        if (shells[i].active) { hasTrailDraw = true; break; }
      }
    }
    if (hasTrailDraw) trailsFadeFrames = 26;

    const drawTrails = trailsFadeFrames > 0;
    if (drawTrails) {
      trailsCtx.setTransform(1, 0, 0, 1, 0, 0);
      trailsCtx.globalCompositeOperation = 'destination-out';
      trailsCtx.fillStyle = 'rgba(0, 0, 0, 0.19)';
      trailsCtx.fillRect(0, 0, trailsCanvas.width, trailsCanvas.height);

      trailsCtx.setTransform(TRAIL_SCALE, 0, 0, TRAIL_SCALE, 0, 0);
      trailsCtx.globalCompositeOperation = 'source-over';
      trailsCtx.lineCap = 'round';

      if (hasTrailDraw) {
        for (let k = 0; k < COLOR_KEYS.length; k++) {
          const ck = COLOR_KEYS[k];
          let started = false;
          for (let i = 0; i < MAX_PARTICLES; i++) {
            const p = particles[i];
            if (!p.active || p.colorKey !== ck) continue;
            if (!started) {
              started = true;
              trailsCtx.strokeStyle = COLOR_PALETTES[ck].hex;
              trailsCtx.lineWidth = 4.0;
              trailsCtx.beginPath();
            }
            trailsCtx.moveTo(p.x, p.y);
            trailsCtx.lineTo(p.prevX, p.prevY);
          }
          if (started) trailsCtx.stroke();
        }

        // 升空金色亮尾彗星线
        let hasShell = false;
        for (let i = 0; i < MAX_SHELLS; i++) {
          const sh = shells[i];
          if (!sh.active) continue;
          if (!hasShell) {
            hasShell = true;
            trailsCtx.strokeStyle = '#ffdf88';
            trailsCtx.lineWidth = 5.4;
            trailsCtx.beginPath();
          }
          trailsCtx.moveTo(sh.x, sh.y);
          trailsCtx.lineTo(sh.px, sh.py);
        }
        if (hasShell) trailsCtx.stroke();
      } else {
        trailsFadeFrames -= 1;
        if (trailsFadeFrames === 0) {
          trailsCtx.setTransform(1, 0, 0, 1, 0, 0);
          trailsCtx.clearRect(0, 0, trailsCanvas.width, trailsCanvas.height);
        }
      }
    }

    // 2. 叠到主画布（带微震屏，绝不影响上方 UI）
    if (skyTintR + skyTintG + skyTintB > 8) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = 'rgb(' + (skyTintR | 0) + ',' + (skyTintG | 0) + ',' + (skyTintB | 0) + ')';
      ctx.fillRect(0, 0, app.canvas.width, app.canvas.height);
      ctx.restore();
    }

    app.applyDesignTransform(ctx);
    if (shakeX !== 0 || shakeY !== 0) ctx.translate(shakeX, shakeY);

    // 3. lighter 叠加离屏火线 + 爆闪 + 冲击波 + 发射闪光 + 闪烁星点 + 仙女棒连续金带
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    if (drawTrails) {
      ctx.drawImage(trailsCanvas, 0, 0, trailsCanvas.width, trailsCanvas.height, 0, 0, DESIGN_W, DESIGN_H);
    }

    // 底部发射口暖金闪光
    for (let i = 0; i < MAX_MUZZLES; i++) {
      const m = muzzles[i];
      if (!m.active) continue;
      const a = Math.max(0, 1 - m.t / m.life);
      ctx.globalAlpha = a * 0.85;
      blitSprite(ctx, SPRITE_CACHE.flash.gold, m.x - 52, m.y - 36, 104, 72);
    }

    // 爆心强闪 + 江面暖光倒影
    for (let i = 0; i < MAX_FLASHES; i++) {
      const fl = flashes[i];
      if (!fl.active) continue;
      const a = Math.max(0, 1 - fl.t / fl.life);
      ctx.globalAlpha = a * 0.94;
      const d = fl.radius * 2;
      blitSprite(ctx, SPRITE_CACHE.flash[fl.colorKey], fl.x - fl.radius, fl.y - fl.radius, d, d);
      ctx.globalAlpha = a * 0.26;
      blitSprite(ctx, SPRITE_CACHE.flash[fl.colorKey], fl.x - 165, 1080, 330, 180);
    }

    // 冲击波扩散金环
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      const p = sw.t / sw.life;
      const ease = 1 - Math.pow(1 - p, 3);
      const rad = 24 + sw.maxR * ease;
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.88);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(1.5, 9 * (1 - p));
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, rad, 0, PI_2);
      ctx.stroke();
    }

    // 闪烁星点
    const whiteGlow = SPRITE_CACHE.glow.white;
    for (let i = 0; i < twinkleStars.length; i++) {
      const st = twinkleStars[i];
      ctx.globalAlpha = 0.22 + 0.44 * (0.5 + 0.5 * Math.sin(st.phase));
      const d = st.r * 4.2;
      blitSprite(ctx, whiteGlow, st.x - d / 2, st.y - d / 2, d, d);
    }

    // 粒子白芯短高光头
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.94;
    ctx.beginPath();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
    }
    ctx.stroke();

    // 升空弹头亮核
    for (let i = 0; i < MAX_SHELLS; i++) {
      const sh = shells[i];
      if (!sh.active) continue;
      ctx.globalAlpha = 1;
      blitSprite(ctx, SPRITE_CACHE.glow.gold, sh.x - 20, sh.y - 20, 40, 40);
    }

    // 详情页划弧：渐变粗细的连续发光仙女棒金带（按 seq 排序，严格 ≤ 24 点）
    let nTrail = 0;
    for (let i = 0; i < MAX_TRAIL; i++) {
      if (touchTrail[i].active) orderedTrail[nTrail++] = touchTrail[i];
    }
    if (nTrail > 1) {
      // 插入排序最多 24 项，零临时数组分配
      for (let i = 1; i < nTrail; i++) {
        const key = orderedTrail[i];
        let j = i - 1;
        while (j >= 0 && orderedTrail[j].seq > key.seq) {
          orderedTrail[j + 1] = orderedTrail[j];
          j -= 1;
        }
        orderedTrail[j + 1] = key;
      }
      ctx.lineCap = 'round';
      for (let i = 1; i < nTrail; i++) {
        const aPt = orderedTrail[i - 1];
        const bPt = orderedTrail[i];
        const dist = Math.hypot(bPt.x - aPt.x, bPt.y - aPt.y);
        if (dist > 220) continue; // 新一笔不连线
        const ageA = 1 - bPt.t / bPt.life;
        const t = i / (nTrail - 1);
        const wOuter = 2 + 12 * t * ageA;
        ctx.globalAlpha = ageA * 0.72;
        ctx.strokeStyle = '#ffbe4d';
        ctx.lineWidth = wOuter;
        ctx.beginPath();
        ctx.moveTo(aPt.x, aPt.y);
        ctx.lineTo(bPt.x, bPt.y);
        ctx.stroke();

        ctx.globalAlpha = ageA * 0.94;
        ctx.strokeStyle = '#fff9d6';
        ctx.lineWidth = Math.max(1.2, wOuter * 0.36);
        ctx.beginPath();
        ctx.moveTo(aPt.x, aPt.y);
        ctx.lineTo(bPt.x, bPt.y);
        ctx.stroke();
      }
      // 指尖亮点星芒
      const head = orderedTrail[nTrail - 1];
      const ha = 1 - head.t / head.life;
      ctx.globalAlpha = ha;
      blitSprite(ctx, SPRITE_CACHE.glow.gold, head.x - 22, head.y - 22, 44, 44);
    }
    ctx.restore();

    // 4. 炸碎的碎片
    for (let i = 0; i < MAX_SHARDS; i++) {
      const sh = shards[i];
      if (!sh.active) continue;
      const a = Math.max(0, 1 - sh.t / sh.life);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.color;
      ctx.fillRect(-sh.size / 2, -sh.size * 0.35, sh.size, sh.size * 0.7);
      ctx.restore();
    }
  }

  // 反差金色祝福大字（画在球体上方，超级球加大并加亮金晕）
  function renderBlessings(ctx, app) {
    app.applyDesignTransform(ctx);
    for (let i = 0; i < MAX_BLESSINGS; i++) {
      const b = blessings[i];
      if (!b.active) continue;
      const p = b.t / b.life;
      const pop = p < 0.16 ? 0.55 + 0.66 * (p / 0.16) : p < 0.30 ? 1.21 - 0.21 * ((p - 0.16) / 0.14) : 1.0;
      const alpha = p < 0.66 ? 1 : Math.max(0, 1 - (p - 0.66) / 0.34);
      const y = b.y - p * (b.isSuper ? 68 : 56);

      ctx.save();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * (b.isSuper ? 0.85 : 0.68);
      const gw = b.isSuper ? 290 : 230;
      const gh = b.isSuper ? 200 : 165;
      blitSprite(ctx, SPRITE_CACHE.flash.gold, b.x - gw / 2, y - gh / 2, gw, gh);
      ctx.restore();

      ctx.globalAlpha = alpha;
      const bSpr = getBlessingSprite(b.word, app.font, b.isSuper);
      const dw = bSpr.lw * pop;
      const dh = bSpr.lh * pop;
      ctx.drawImage(bSpr.canvas, b.x - dw * 0.5, y - dh * 0.5, dw, dh);
      ctx.restore();
    }
  }

  return {
    update,
    renderSkyEffects,
    renderBlessings,
    launchWorryBlast,
    launchSkyFirework,
    launchCelebrationSalvo,
    addTouchTrailPoint,
    clearTrails,
    seedOpeningBurst,
    triggerShake,
  };
}
