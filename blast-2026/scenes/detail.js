// 详情页场景（scenes/detail.js）—— v0.0.2 传播裂变升级版
//   - 实时清零度进度条（25 个 = 100%，超 100% 红金超频脉冲，零 ctx.clip()）
//   - 隐藏 SSR「全年水逆」锦鲤彩蛋球（轰炸满 20 个保底或每 7 个 25% 概率出现）
//   - 评论区小图级战报卡：超大居中百分比 + 微倾复古双框印章 + 分段成分比例条 + TOP 3 彩点胶囊 + 毒舌诊断 + 动态挑衅引导

import { drawGlowFlash, drawRoundRectPath, drawWorryOrb, paintCityBackdrop } from '../core/fireworks.js?v=2';
import { pickRandomWorry, resolveBattleReport, SSR_ITEM, WORRY_ITEMS, WORRY_MAP } from '../core/worries.js';

const FREE_ORB_COUNT = 6;
const BLITZ_ORB_COUNT = 9;
const ORB_HIT_RADIUS = 80;
const ARC_FIRE_DIST = 78;

function inside(p, r) {
  return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function distPointToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

export function prepareScene() {
  return Promise.resolve();
}

export function createScene() {
  let app = null;
  let bgCache = null;
  let timeSec = 0;
  let seeded = false;

  let freeBtnRect = null;
  let blitzBtnRect = null;
  let pureBtnRect = null;
  let retryBtnRect = null;

  let dragId = null;
  let prevMoveX = 0;
  let prevMoveY = 0;
  let lastArcX = 0;
  let lastArcY = 0;

  const FREE_SCALES = [1.06, 0.94, 0.96, 1.08, 1.02, 0.95];
  const BLITZ_SCALES = [0.98, 1.04, 0.95, 1.02, 1.10, 0.96, 0.95, 1.04, 0.98];

  const orbs = [];
  for (let i = 0; i < BLITZ_ORB_COUNT; i++) {
    orbs.push({
      x: 360,
      y: 620,
      radius: 68,
      scaleFactor: 1,
      item: WORRY_ITEMS[i % WORRY_ITEMS.length],
      phase: i * 1.15,
      spawnAnim: 1,
      hitT: 0,
      respawnIn: 0,
      isSuper: false,
      isSsr: false,
    });
  }

  function ensureBgCache() {
    if (!app) return;
    if (!bgCache) bgCache = app.createLayerCache();
  }

  function renderBackground(ctx) {
    ensureBgCache();
    const scaleCap = Math.min(1, 2560 / Math.max(1, app.canvas.width, app.canvas.height));
    const lw = Math.max(1, Math.round(app.canvas.width * scaleCap));
    const lh = Math.max(1, Math.round(app.canvas.height * scaleCap));
    bgCache.resize(lw, lh, 1);
    if (bgCache.dirty) {
      bgCache.ctx.setTransform(1, 0, 0, 1, 0, 0);
      paintCityBackdrop(bgCache.ctx, bgCache.canvas.width, bgCache.canvas.height, true);
      bgCache.render(ctx, null, null, null);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache.canvas, 0, 0, bgCache.canvas.width, bgCache.canvas.height, 0, 0, app.canvas.width, app.canvas.height);
  }

  function activeOrbCount() {
    return app && app.state.detailMode === 'blitz' ? BLITZ_ORB_COUNT : FREE_ORB_COUNT;
  }

  function computeLayout() {
    if (!app || !app.box) return;
    const safe = app.safe;
    const b = app.box;

    const placedBar = app.placeCenteredHitbox({
      width: 492,
      height: 88,
      hardMinWidth: 320,
      minHeight: 88,
      preferredY: safe.top + 52,
      avoidGap: 12,
    });
    const bar = placedBar && placedBar.width > 0
      ? { x: placedBar.x, y: placedBar.y, w: placedBar.width, h: placedBar.height }
      : { x: (safe.left + safe.right) / 2 - 240, y: safe.top + 8, w: 480, h: 88 };
    const gap = 12;
    const halfW = (bar.w - gap) / 2;
    freeBtnRect = { x: bar.x, y: bar.y, w: halfW, h: bar.h };
    blitzBtnRect = { x: bar.x + halfW + gap, y: bar.y, w: halfW, h: bar.h };

    const placedAction = app.placeCenteredHitbox({
      width: 516,
      height: 92,
      hardMinWidth: 340,
      minHeight: 88,
      preferredY: Math.min(safe.bottom - 64, b.bottom - 60),
      bottomGap: 18,
      avoidGap: 12,
    });
    const act = placedAction && placedAction.width > 0
      ? { x: placedAction.x, y: placedAction.y, w: placedAction.width, h: placedAction.height }
      : { x: (safe.left + safe.right) / 2 - 250, y: safe.bottom - 114, w: 500, h: 92 };
    const aGap = 18;
    const aHalf = (act.w - aGap) / 2;
    pureBtnRect = { x: act.x, y: act.y, w: aHalf, h: act.h };
    retryBtnRect = { x: act.x + aHalf + aGap, y: act.y, w: aHalf, h: act.h };

    const topY = bar.y + bar.h + 108;
    const botY = Math.min(safe.bottom - 120, app.H * 0.77);
    const skyBand = app.centeredBand(topY, botY);
    const cx = skyBand.cx;
    const colGap = Math.min(186, Math.max(134, skyBand.width * 0.35));
    const rowGap = Math.min(222, Math.max(185, (botY - topY) * 0.34));
    const startY = topY + Math.max(82, (botY - topY - rowGap * 2) * 0.42);

    if (activeOrbCount() === FREE_ORB_COUNT) {
      const freeAnchors = [
        { x: cx - colGap * 0.76, y: startY },
        { x: cx + colGap * 0.76, y: startY + 22 },
        { x: cx - colGap * 0.80, y: startY + rowGap },
        { x: cx + colGap * 0.80, y: startY + rowGap - 14 },
        { x: cx - colGap * 0.78, y: startY + rowGap * 2 - 8 },
        { x: cx + colGap * 0.78, y: startY + rowGap * 2 + 10 },
      ];
      for (let i = 0; i < FREE_ORB_COUNT; i++) {
        orbs[i].x = freeAnchors[i].x;
        orbs[i].y = freeAnchors[i].y;
        orbs[i].radius = 66;
        orbs[i].scaleFactor = FREE_SCALES[i];
      }
    } else {
      const tightCol = Math.min(176, Math.max(132, skyBand.width * 0.33));
      const tightRow = Math.min(212, Math.max(176, (botY - topY) * 0.34));
      for (let i = 0; i < BLITZ_ORB_COUNT; i++) {
        const col = i % 3;
        const row = (i / 3) | 0;
        orbs[i].x = cx + (col - 1) * tightCol;
        orbs[i].y = startY + row * tightRow + (col === 1 ? 14 : 0);
        orbs[i].radius = 58;
        orbs[i].scaleFactor = BLITZ_SCALES[i];
      }
    }
  }

  function refillAllOrbs() {
    const count = activeOrbCount();
    for (let i = 0; i < count; i++) {
      orbs[i].item = WORRY_ITEMS[i % WORRY_ITEMS.length];
      orbs[i].respawnIn = 0;
      orbs[i].hitT = 0;
      orbs[i].isSuper = false;
      orbs[i].isSsr = false;
      orbs[i].spawnAnim = 0.2;
    }
  }

  function respawnOrb(idx) {
    const count = activeOrbCount();
    const isBlitz = app.state.detailMode === 'blitz' && app.state.blitz.phase === 'running';
    const used = new Set();
    let hasSpecial = false;
    for (let i = 0; i < count; i++) {
      if (i !== idx && orbs[i].respawnIn <= 0) {
        used.add(orbs[i].item.word);
        if (orbs[i].isSuper || orbs[i].isSsr) hasSpecial = true;
      }
    }
    const kind = !hasSpecial ? app.state.consumeSpecialOrbKind(isBlitz) : 'normal';
    if (kind === 'ssr') {
      orbs[idx].item = SSR_ITEM;
      orbs[idx].isSsr = true;
      orbs[idx].isSuper = true;
    } else if (kind === 'super') {
      orbs[idx].item = pickRandomWorry(used);
      orbs[idx].isSsr = false;
      orbs[idx].isSuper = true;
    } else {
      orbs[idx].item = pickRandomWorry(used);
      orbs[idx].isSsr = false;
      orbs[idx].isSuper = false;
    }
    orbs[idx].respawnIn = 0;
    orbs[idx].hitT = 0;
    orbs[idx].spawnAnim = 0;
  }

  function isSafeArcPoint(p) {
    if (!app) return false;
    const safe = app.safe;
    if (p.x < safe.left + 16 || p.x > safe.right - 16) return false;
    if (p.y < (freeBtnRect ? freeBtnRect.y + freeBtnRect.h + 8 : safe.top + 100) || p.y > safe.bottom - 16) return false;
    return app.isPointInteractive(p);
  }

  function triggerOrbHit(o) {
    const isBlitz = app.state.detailMode === 'blitz' && app.state.blitz.phase === 'running';
    const isSsr = !!o.isSsr;
    const isSuper = !!o.isSuper && !isSsr;
    const kind = isSsr ? 'ssr' : isSuper ? 'super' : 'normal';
    const statWord = o.item.countKey || o.item.word;
    app.state.recordBlast(statWord, isBlitz, kind);
    o.hitT = 0.065;
    app.fireworks.launchWorryBlast(o.x, o.y, o.item, app.audio, {
      isSsr,
      isSuper,
      combo: app.state.comboCount,
    });
  }

  function blastOrbsNear(p, hitRadius) {
    const count = activeOrbCount();
    let blasted = 0;
    for (let i = 0; i < count; i++) {
      const o = orbs[i];
      if (o.respawnIn > 0 || o.hitT > 0) continue;
      if (Math.hypot(p.x - o.x, p.y - o.y) <= hitRadius * (o.scaleFactor || 1)) {
        triggerOrbHit(o);
        blasted += 1;
      }
    }
    if (blasted > 0) app.vibrate();
    return blasted;
  }

  function blastOrbsAlongSegment(ax, ay, bx, by, hitRadius) {
    const count = activeOrbCount();
    let blasted = 0;
    for (let i = 0; i < count; i++) {
      const o = orbs[i];
      if (o.respawnIn > 0 || o.hitT > 0) continue;
      if (distPointToSegment(o.x, o.y, ax, ay, bx, by) <= hitRadius * (o.scaleFactor || 1)) {
        triggerOrbHit(o);
        blasted += 1;
      }
    }
    if (blasted > 0) app.vibrate();
    return blasted;
  }

  function drawModeBar(ctx) {
    if (!freeBtnRect || !blitzBtnRect) return;
    const mode = app.state.detailMode;

    const outerX = freeBtnRect.x - 6;
    const outerY = freeBtnRect.y - 6;
    const outerW = blitzBtnRect.x + blitzBtnRect.w - freeBtnRect.x + 12;
    const outerH = freeBtnRect.h + 12;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 38, 0.74)';
    drawRoundRectPath(ctx, outerX, outerY, outerW, outerH, outerH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 128, 0.36)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const drawTab = (r, label, active) => {
      if (active) {
        ctx.fillStyle = mode === 'blitz' ? '#f26a2e' : '#eab64a';
        drawRoundRectPath(ctx, r.x, r.y, r.w, r.h, r.h / 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 244, 200, 0.80)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = active ? (mode === 'blitz' ? '#fffdf5' : '#241404') : 'rgba(255, 244, 218, 0.80)';
      app.drawFittedText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, r.w - 22, r.h - 14, {
        fontSize: 30,
        minFontSize: 22,
        fontWeight: '700',
        fontFamily: app.font,
        maxLines: 1,
      });
    };

    drawTab(freeBtnRect, '畅快连炸', mode === 'free');
    drawTab(blitzBtnRect, '15秒大轰炸', mode === 'blitz');
    ctx.restore();
  }

  function drawTopStatus(ctx) {
    if (!freeBtnRect) return;
    const y = freeBtnRect.y + freeBtnRect.h + 46;
    const band = app.centeredBand(y - 34, y + 34);
    const isBlitz = app.state.detailMode === 'blitz';
    const tl = Math.max(0, Math.ceil(app.state.blitz.timeLeft));
    const pct = app.state.blitz.clearPct;
    const urgent = isBlitz && tl <= 3 && app.state.blitz.phase === 'running';
    const combo = app.state.comboCount;
    const comboSuffix = combo >= 2 ? ' · 连爆 ×' + combo : '';

    const label = isBlitz
      ? (app.state.blitz.phase === 'finale'
        ? '终章齐射中 · 清零 ' + pct + '%'
        : '倒计时 ' + tl + 's · 清零 ' + pct + '%' + comboSuffix)
      : '已炸掉 ' + app.state.sessionTotal + ' 个烦恼' + (combo >= 2 ? comboSuffix : ' · 划弧可连放');

    const pop = app.state.counterPopT;
    const popScale = urgent
      ? 1 + 0.05 * Math.sin(timeSec * 14) + 0.04 * pop
      : 1 + 0.06 * Math.sin(pop * Math.PI);

    ctx.save();
    ctx.translate(band.cx, y);
    ctx.scale(popScale, popScale);
    const w = Math.min(band.width, 508);
    const h = isBlitz ? 68 : 54;
    ctx.fillStyle = urgent ? 'rgba(186, 42, 38, 0.86)' : pop > 0.1 ? 'rgba(32, 26, 56, 0.80)' : 'rgba(8, 14, 38, 0.66)';
    drawRoundRectPath(ctx, -w / 2, -h / 2, w, h, isBlitz ? 24 : h / 2);
    ctx.fill();
    ctx.strokeStyle = urgent ? '#ffe280' : pct > 100 ? '#ff9955' : pct === 100 ? '#fff08a' : pop > 0.1 ? '#ffe078' : 'rgba(255, 214, 128, 0.36)';
    ctx.lineWidth = urgent || pop > 0.1 || pct >= 100 ? 2.6 : 2;
    ctx.stroke();

    ctx.fillStyle = urgent ? '#fff9cc' : '#fff5da';
    app.drawFittedText(ctx, label, 0, isBlitz ? -8 : 1, w - 34, isBlitz ? 34 : h - 10, {
      fontSize: 26,
      minFontSize: 18,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });

    // 15 秒实时横向清零进度条（零 ctx.clip()）
    if (isBlitz) {
      const barW = w - 48;
      const barH = 10;
      const barX = -barW / 2;
      const barY = h / 2 - 18;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      drawRoundRectPath(ctx, barX, barY, barW, barH, barH / 2);
      ctx.fill();

      const fillRatio = Math.min(1, pct / 100);
      if (fillRatio > 0) {
        const fw = Math.max(barH, barW * fillRatio);
        const over = pct > 100;
        const exact = pct === 100;
        ctx.fillStyle = over
          ? (Math.sin(timeSec * 16) > 0 ? '#ff5f40' : '#ffcf48')
          : exact ? '#fff27a' : '#ffca44';
        drawRoundRectPath(ctx, barX, barY, fw, barH, barH / 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawCornerAccent(ctx, x, y, dx, dy) {
    const len = 26;
    ctx.beginPath();
    ctx.moveTo(x + dx * len, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * len);
    ctx.stroke();
  }

  function drawStamp(ctx, label, tone, cx, cy) {
    if (!label) return;
    let strokeCol = '#e6493d';
    let bgCol = 'rgba(56, 12, 12, 0.86)';
    let textCol = '#ff8a7a';
    if (tone === 'ssr') {
      strokeCol = '#ffe97a';
      bgCol = 'rgba(72, 24, 8, 0.90)';
      textCol = '#fff3ad';
    } else if (tone === 'perfect') {
      strokeCol = '#ffd84d';
      bgCol = 'rgba(66, 38, 6, 0.88)';
      textCol = '#fff5b8';
    } else if (tone === 'overclock') {
      strokeCol = '#ff7b3d';
      bgCol = 'rgba(64, 18, 10, 0.88)';
      textCol = '#ffd080';
    } else if (tone === 'calm') {
      strokeCol = '#66e3ff';
      bgCol = 'rgba(10, 38, 56, 0.86)';
      textCol = '#b8f2ff';
    }

    const w = label.length >= 6 ? 174 : label.length >= 4 ? 142 : 112;
    const h = 50;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.21); // -12° 复古盖章感
    ctx.fillStyle = bgCol;
    drawRoundRectPath(ctx, -w / 2, -h / 2, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.lineWidth = 1.4;
    drawRoundRectPath(ctx, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 5);
    ctx.stroke();
    ctx.fillStyle = textCol;
    app.drawFittedText(ctx, label, 0, 1, w - 18, h - 12, {
      fontSize: 22,
      minFontSize: 15,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });
    ctx.restore();
  }

  function drawBattleCard(ctx) {
    const blitz = app.state.blitz;
    const topList = app.state.getTopWorries(blitz.roundCounts, 3);
    const report = resolveBattleReport(blitz, topList);

    const safe = app.safe;
    const cardTop = blitz.pureCapture ? Math.max(safe.top + 60, 220) : (freeBtnRect ? freeBtnRect.y + freeBtnRect.h + 26 : safe.top + 118);
    const cardBot = blitz.pureCapture ? Math.min(safe.bottom - 90, 1220) : (pureBtnRect ? pureBtnRect.y - 26 : safe.bottom - 140);
    const cardH = Math.min(776, Math.max(610, cardBot - cardTop));
    const cardY = cardTop + Math.max(0, (cardBot - cardTop - cardH) * 0.44);
    const band = app.centeredBand(cardY, cardY + cardH);
    const cardW = Math.min(568, Math.max(376, band.width - 8));
    const cardX = band.cx - cardW / 2;

    const anim = blitz.resultAnim;
    const ease = 1 - Math.pow(1 - anim, 3);
    const scale = 0.88 + 0.12 * ease;

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, ease);
    ctx.translate(band.cx, cardY + cardH * 0.5);
    ctx.scale(scale, scale);
    ctx.translate(-band.cx, -(cardY + cardH * 0.5));

    // 卡片顶部暖金微光晕（预烘焙贴图）
    drawGlowFlash(ctx, 'gold', band.cx - 270, cardY - 110, 540, 260, 0.45);

    // 卡片底框与四角金线
    ctx.fillStyle = 'rgba(10, 16, 42, 0.93)';
    drawRoundRectPath(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fill();
    ctx.strokeStyle = blitz.ssrUnlocked ? '#ffe97a' : 'rgba(255, 210, 108, 0.92)';
    ctx.lineWidth = blitz.ssrUnlocked ? 4.0 : 3.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 232, 178, 0.24)';
    ctx.lineWidth = 1.6;
    drawRoundRectPath(ctx, cardX + 14, cardY + 14, cardW - 28, cardH - 28, 22);
    ctx.stroke();

    ctx.strokeStyle = '#ffe082';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    drawCornerAccent(ctx, cardX + 26, cardY + 26, 1, 1);
    drawCornerAccent(ctx, cardX + cardW - 26, cardY + 26, -1, 1);
    drawCornerAccent(ctx, cardX + 26, cardY + cardH - 26, 1, -1);
    drawCornerAccent(ctx, cardX + cardW - 26, cardY + cardH - 26, -1, -1);

    // 1. 顶部小标
    ctx.fillStyle = '#ffd97a';
    app.drawFittedText(ctx, '2026 烦恼清零度', band.cx, cardY + 56, cardW - 96, 38, {
      fontSize: 27,
      minFontSize: 20,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });

    // 2. 第一层级：评论区小图一眼看清的超大百分比
    const pctY = cardY + 146;
    const pctText = blitz.clearPct + '%';
    const pctColor = blitz.clearPct > 100 ? '#ffda66' : blitz.clearPct === 100 ? '#fff59c' : '#fff7da';
    ctx.save();
    ctx.font = '700 104px ' + app.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#381904';
    ctx.strokeText(pctText, band.cx, pctY, cardW - 180);
    ctx.fillStyle = pctColor;
    ctx.fillText(pctText, band.cx, pctY, cardW - 180);
    ctx.restore();

    // 右上角微倾复古印章
    if (report.stamp) {
      drawStamp(ctx, report.stamp, report.stampTone, cardX + cardW - 114, cardY + 114);
    }

    // 3. 第二层级：分段彩色成分比例条 + TOP 3 彩点标签
    const segBarW = cardW - 92;
    const segBarH = 18;
    const segBarX = band.cx - segBarW / 2;
    const segBarY = cardY + 228;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    drawRoundRectPath(ctx, segBarX, segBarY, segBarW, segBarH, segBarH / 2);
    ctx.fill();

    if (topList.length > 0 && blitz.roundTotal > 0) {
      let curX = segBarX;
      let sumShown = 0;
      for (let i = 0; i < topList.length; i++) sumShown += topList[i].count;
      const denom = Math.max(1, sumShown);
      for (let i = 0; i < topList.length; i++) {
        const entry = topList[i];
        const meta = WORRY_MAP[entry.word];
        const col = meta ? meta.rim : '#ffd96a';
        const sw = i === topList.length - 1 ? Math.max(0, segBarX + segBarW - curX) : Math.max(14, (segBarW * entry.count) / denom);
        if (sw > 2) {
          ctx.fillStyle = col;
          drawRoundRectPath(ctx, curX, segBarY, sw - (i < topList.length - 1 ? 3 : 0), segBarH, 8);
          ctx.fill();
        }
        curX += sw;
      }
    }
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.38)';
    ctx.lineWidth = 1.6;
    drawRoundRectPath(ctx, segBarX, segBarY, segBarW, segBarH, segBarH / 2);
    ctx.stroke();

    // TOP 3 彩点小胶囊
    const detailY = cardY + 292;
    if (topList.length === 0) {
      ctx.fillStyle = '#fff3b8';
      app.drawFittedText(ctx, '一个烦恼都没炸 · 佛系拉满', band.cx, detailY + 1, cardW - 100, 46, {
        fontSize: 26,
        minFontSize: 19,
        fontWeight: '700',
        fontFamily: app.font,
        maxLines: 1,
      });
    } else {
      const innerW = cardW - 92;
      const chipGap = 12;
      const chipW = (innerW - chipGap * (topList.length - 1)) / topList.length;
      const chipH = 54;
      const startX = band.cx - innerW / 2;
      for (let i = 0; i < topList.length; i++) {
        const entry = topList[i];
        const meta = WORRY_MAP[entry.word];
        const dotColor = meta ? meta.rim : '#ffd96a';
        const cx = startX + i * (chipW + chipGap);
        ctx.fillStyle = 'rgba(18, 24, 54, 0.88)';
        drawRoundRectPath(ctx, cx, detailY - chipH / 2, chipW, chipH, chipH / 2);
        ctx.fill();
        ctx.strokeStyle = dotColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(cx + 18, detailY, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff6c8';
        app.drawFittedText(ctx, entry.word + ' ×' + entry.count, cx + chipW / 2 + 8, detailY + 1, chipW - 36, chipH - 12, {
          fontSize: 24,
          minFontSize: 16,
          fontWeight: '700',
          fontFamily: app.font,
          maxLines: 1,
        });
      }
    }

    // 4. 第三层级：金色称号徽章
    const badgeY = cardY + 378;
    const badgeW = Math.min(cardW - 88, 444);
    const badgeH = 74;
    ctx.fillStyle = '#f2b844';
    drawRoundRectPath(ctx, band.cx - badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH, badgeH / 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#241304';
    app.drawFittedText(ctx, report.title, band.cx, badgeY + 1, badgeW - 34, badgeH - 14, {
      fontSize: 31,
      minFontSize: 20,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });

    // 5. 毒舌神评诊断（充足左右边距）
    ctx.fillStyle = '#fff3d1';
    app.drawFittedText(ctx, report.diagnosis, band.cx, cardY + 458, cardW - 84, 56, {
      fontSize: 24,
      minFontSize: 17,
      fontWeight: '600',
      fontFamily: app.font,
      maxLines: 2,
    });

    // 6. 紧凑战绩统计行
    const statsText = '本轮 ' + blitz.roundTotal + ' 个 · 累计 ' + app.state.sessionTotal + ' 个 · 最高 ' + app.state.bestClearPct + '%';
    ctx.fillStyle = 'rgba(244, 232, 204, 0.78)';
    app.drawFittedText(ctx, statsText, band.cx, cardY + 516, cardW - 96, 36, {
      fontSize: 21,
      minFontSize: 16,
      fontWeight: '600',
      fontFamily: app.font,
      maxLines: 1,
    });

    // 细分隔线
    ctx.strokeStyle = 'rgba(255, 214, 128, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cardX + 76, cardY + cardH - 122);
    ctx.lineTo(cardX + cardW - 76, cardY + cardH - 122);
    ctx.stroke();

    // 7. 动态挑衅晒图引导 CTA
    ctx.fillStyle = '#ffd97a';
    app.drawFittedText(ctx, report.cta, band.cx, cardY + cardH - 80, cardW - 76, 44, {
      fontSize: 25,
      minFontSize: 18,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });

    // 极简跨年印记
    ctx.fillStyle = 'rgba(255, 218, 138, 0.54)';
    app.drawFittedText(ctx, '2026 → 2027', band.cx, cardY + cardH - 38, cardW - 120, 28, {
      fontSize: 20,
      minFontSize: 15,
      fontWeight: '600',
      fontFamily: app.font,
      maxLines: 1,
    });

    ctx.restore();

    if (!blitz.pureCapture && pureBtnRect && retryBtnRect) {
      const drawActionBtn = (r, label, primary) => {
        ctx.save();
        ctx.fillStyle = primary ? '#f26a2e' : 'rgba(18, 28, 66, 0.88)';
        drawRoundRectPath(ctx, r.x, r.y, r.w, r.h, r.h / 2);
        ctx.fill();
        ctx.strokeStyle = primary ? 'rgba(255, 236, 178, 0.86)' : 'rgba(255, 214, 128, 0.62)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.fillStyle = primary ? '#fffdf5' : '#ffebb0';
        app.drawFittedText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, r.w - 28, r.h - 18, {
          fontSize: 34,
          minFontSize: 24,
          fontWeight: '700',
          fontFamily: app.font,
          maxLines: 1,
        });
        ctx.restore();
      };
      drawActionBtn(pureBtnRect, '纯净截屏', false);
      drawActionBtn(retryBtnRect, '再炸一轮', true);
    }
  }

  return {
    mount(hostApp) {
      app = hostApp;
      dragId = null;
      ensureBgCache();
      computeLayout();
      refillAllOrbs();
      if (!seeded) {
        seeded = true;
        app.fireworks.seedOpeningBurst(360, 480);
      }
      app.audio.tryStartBgm();
    },
    unmount() {
      dragId = null;
      app = null;
    },
    cancelPress() {
      dragId = null;
    },
    onLayout() {
      dragId = null;
      computeLayout();
    },
    update(dt) {
      if (!app) return false;
      timeSec += dt;
      app.state.tickEffects(dt);

      const isBlitz = app.state.detailMode === 'blitz';
      const phase = isBlitz ? app.state.blitz.phase : 'running';

      if (isBlitz && phase !== 'result') {
        const event = app.state.tickBlitz(dt);
        if (event === 'finale') {
          dragId = null;
          app.fireworks.launchCelebrationSalvo(360, 540, app.audio);
          app.vibrate();
        } else if (event === 'result') {
          app.audio.playChime(0.95, 3);
        }
      }

      if (phase === 'running') {
        const count = activeOrbCount();
        for (let i = 0; i < count; i++) {
          const o = orbs[i];
          if (o.hitT > 0) {
            o.hitT -= dt;
            if (o.hitT <= 0) {
              o.hitT = 0;
              o.isSuper = false;
              o.isSsr = false;
              o.respawnIn = isBlitz ? 0.50 : 0.72;
            }
          } else if (o.respawnIn > 0) {
            o.respawnIn -= dt;
            if (o.respawnIn <= 0) respawnOrb(i);
          } else if (o.spawnAnim < 1) {
            o.spawnAnim = Math.min(1, o.spawnAnim + dt);
          }
        }
      }

      const ambientOn = !isBlitz || phase === 'result' || phase === 'finale';
      app.fireworks.update(dt, { ambient: ambientOn, ambientCx: 360, ambientCy: 360 });
      return true;
    },
    onPointer(type, p, e) {
      if (!app || !app.box) return null;
      const isBlitz = app.state.detailMode === 'blitz';
      const phase = isBlitz ? app.state.blitz.phase : 'running';
      const isResult = isBlitz && phase === 'result';
      const isFinale = isBlitz && phase === 'finale';

      if (type === 'pointerdown') {
        app.audio.unlock();

        if (isResult && app.state.blitz.pureCapture) {
          app.state.setPureCapture(false);
          app.vibrate();
          app.invalidate();
          return null;
        }

        if (inside(p, freeBtnRect)) {
          if (app.state.detailMode !== 'free') {
            app.state.setDetailMode('free');
            computeLayout();
            refillAllOrbs();
            app.audio.playChime(0.75, 1);
            app.vibrate();
            app.invalidate();
          }
          return null;
        }
        if (inside(p, blitzBtnRect)) {
          app.state.setDetailMode('blitz');
          computeLayout();
          refillAllOrbs();
          app.audio.playChime(0.85, 1);
          app.vibrate();
          app.invalidate();
          return null;
        }

        if (isResult) {
          if (inside(p, pureBtnRect)) {
            app.state.setPureCapture(true);
            app.vibrate();
            app.invalidate();
            return null;
          }
          if (inside(p, retryBtnRect)) {
            app.state.startBlitz();
            computeLayout();
            refillAllOrbs();
            app.audio.playChime(0.85, 1);
            app.vibrate();
            app.invalidate();
            return null;
          }
          if (app.isPointInteractive(p)) {
            app.fireworks.launchSkyFirework(p.x, p.y, app.audio, true);
            app.invalidate();
          }
          return null;
        }

        if (isFinale) {
          if (app.isPointInteractive(p)) {
            app.fireworks.launchSkyFirework(p.x, p.y, app.audio, true);
          }
          app.invalidate();
          return null;
        }

        const hit = blastOrbsNear(p, ORB_HIT_RADIUS);
        if (hit === 0 && app.isPointInteractive(p)) {
          app.fireworks.launchSkyFirework(p.x, p.y, app.audio, false);
          app.vibrate();
        }
        if (isSafeArcPoint(p)) {
          dragId = e.pointerId;
          prevMoveX = p.x;
          prevMoveY = p.y;
          lastArcX = p.x;
          lastArcY = p.y;
          app.fireworks.addTouchTrailPoint(p.x, p.y);
        }
        app.invalidate();
        return null;
      }

      if (e.pointerId !== dragId) return null;

      if (type === 'pointermove' && phase === 'running') {
        if (!isSafeArcPoint(p)) return null;
        app.fireworks.addTouchTrailPoint(p.x, p.y);
        blastOrbsAlongSegment(prevMoveX, prevMoveY, p.x, p.y, ORB_HIT_RADIUS * 0.92);
        prevMoveX = p.x;
        prevMoveY = p.y;
        if (Math.hypot(p.x - lastArcX, p.y - lastArcY) >= ARC_FIRE_DIST) {
          lastArcX = p.x;
          lastArcY = p.y;
          app.fireworks.launchSkyFirework(p.x, p.y, app.audio, true);
        }
        return null;
      }

      if (type === 'pointerup' || type === 'pointercancel') {
        dragId = null;
      }
      return null;
    },
    render(ctx) {
      if (!app) return;
      renderBackground(ctx);

      app.fireworks.renderSkyEffects(ctx, app);
      if (!app.box) return;

      const isBlitz = app.state.detailMode === 'blitz';
      const phase = isBlitz ? app.state.blitz.phase : 'running';
      const isResult = isBlitz && phase === 'result';
      const feverMode = isBlitz && phase === 'running' && app.state.blitz.timeLeft <= 3;

      app.applyDesignTransform(ctx);
      if (phase === 'running') {
        const count = activeOrbCount();
        for (let i = 0; i < count; i++) {
          drawWorryOrb(ctx, app.font, orbs[i], timeSec, { feverMode });
        }
      }

      app.fireworks.renderBlessings(ctx, app);

      app.applyDesignTransform(ctx);
      if (isResult) {
        if (!app.state.blitz.pureCapture) drawModeBar(ctx);
        drawBattleCard(ctx);
      } else {
        drawModeBar(ctx);
        drawTopStatus(ctx);
      }
    },
  };
}
