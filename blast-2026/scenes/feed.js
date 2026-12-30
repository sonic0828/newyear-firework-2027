// Feed 场景（scenes/feed.js）—— 1 秒看懂，零多余按钮（精修版）
//   - 仅允许独立单击（过滤滑动/长按，绝不阻断宿主推荐流上下切页）
//   - 5 枚差异化大小的暗沉压力泡，点击 0ms 膨胀发白裂纹 → 65ms 弧线彗星直击炸成璀璨祝福
//   - 复活延至 0.78s，确保 0.9s 金色祝福大字与新球不重叠打架
//   - 顶部计数胶囊随引爆轻微弹性跳动与金边闪光

import { drawRoundRectPath, drawWorryOrb, paintCityBackdrop } from '../core/fireworks.js?v=2';
import { pickRandomWorry, WORRY_ITEMS } from '../core/worries.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;
const ORB_RADIUS = 74;
const ORB_HIT_RADIUS = 84;
const ORB_COUNT = 5;
const ORB_SCALES = [1.08, 0.94, 1.12, 0.92, 1.02];

function inside(p, r) {
  return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function createScene() {
  let app = null;
  let bgCache = null;
  let ctaRect = null;
  let press = null;
  let pressCta = false;
  let timeSec = 0;
  let seeded = false;

  const orbs = [];
  for (let i = 0; i < ORB_COUNT; i++) {
    orbs.push({
      x: 360,
      y: 560,
      radius: ORB_RADIUS,
      scaleFactor: ORB_SCALES[i],
      item: WORRY_ITEMS[i],
      phase: i * 1.35,
      spawnAnim: 1,
      hitT: 0,
      respawnIn: 0,
      isSuper: false,
    });
  }

  function ensureBgCache() {
    if (!app) return;
    if (!bgCache) bgCache = app.createLayerCache();
  }

  function renderBackground(ctx) {
    ensureBgCache();
    const scaleCap = Math.min(1, 2048 / Math.max(1, app.canvas.width, app.canvas.height));
    const lw = Math.max(1, Math.round(app.canvas.width * scaleCap));
    const lh = Math.max(1, Math.round(app.canvas.height * scaleCap));
    bgCache.resize(lw, lh, 1);
    if (bgCache.dirty) {
      bgCache.ctx.setTransform(1, 0, 0, 1, 0, 0);
      paintCityBackdrop(bgCache.ctx, bgCache.canvas.width, bgCache.canvas.height, false);
      bgCache.render(ctx, null, null, null);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache.canvas, 0, 0, bgCache.canvas.width, bgCache.canvas.height, 0, 0, app.canvas.width, app.canvas.height);
  }

  function computeLayout() {
    if (!app || !app.box) return;
    const safe = app.safe;
    const b = app.box;
    const center = (safe.left + safe.right) / 2;

    const placed = app.placeCenteredHitbox({
      width: 396,
      height: 98,
      hardMinWidth: 264,
      minHeight: 88,
      preferredY: Math.min(safe.bottom - 58, b.bottom - 56),
      bottomGap: 18,
      avoidGap: 14,
    });
    ctaRect = placed && placed.width > 0
      ? { x: placed.x, y: placed.y, w: placed.width, h: placed.height }
      : { x: center - 190, y: safe.bottom - 118, w: 380, h: 98 };

    const topBand = safe.top + 115;
    const botBand = ctaRect.y - 44;
    const availH = Math.max(420, botBand - topBand);
    const midY = topBand + availH * 0.48;
    const spreadY = Math.min(202, availH * 0.30);

    const skyBand = app.centeredBand(topBand, botBand);
    const cx = skyBand.cx;
    const halfSpan = Math.min(184, Math.max(132, skyBand.width * 0.36));

    // 上 2 / 中 1 / 下 2 错落菱形构图（中央底部空档留给完整 2027 地标楼）
    const anchors = [
      { x: cx - halfSpan * 0.72, y: midY - spreadY * 0.90 },
      { x: cx + halfSpan * 0.72, y: midY - spreadY * 0.78 },
      { x: cx, y: midY + spreadY * 0.02 },
      { x: cx - halfSpan * 0.80, y: midY + spreadY * 0.90 },
      { x: cx + halfSpan * 0.80, y: midY + spreadY * 0.82 },
    ];

    for (let i = 0; i < orbs.length; i++) {
      orbs[i].x = anchors[i].x;
      orbs[i].y = anchors[i].y;
    }
  }

  function findHitOrb(p) {
    let best = -1;
    let bestDist = ORB_HIT_RADIUS;
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      if (o.respawnIn > 0 || o.hitT > 0) continue;
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d <= bestDist * (o.scaleFactor || 1)) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function respawnOrb(idx) {
    const used = new Set();
    for (let i = 0; i < orbs.length; i++) {
      if (i !== idx && orbs[i].respawnIn <= 0) used.add(orbs[i].item.word);
    }
    orbs[idx].item = pickRandomWorry(used);
    orbs[idx].respawnIn = 0;
    orbs[idx].hitT = 0;
    orbs[idx].spawnAnim = 0;
  }

  function drawCtaButton(ctx) {
    if (!ctaRect) return;
    const pad = pressCta ? 3 : 0;
    const rx = ctaRect.x + pad;
    const ry = ctaRect.y + pad;
    const rw = ctaRect.w - pad * 2;
    const rh = ctaRect.h - pad * 2;
    const rad = rh / 2;

    const glow = 0.28 + 0.14 * (0.5 + 0.5 * Math.sin(timeSec * 3.4));
    ctx.save();
    ctx.fillStyle = 'rgba(255, 198, 86, ' + glow.toFixed(2) + ')';
    drawRoundRectPath(ctx, rx - 5, ry - 5, rw + 10, rh + 10, rad + 5);
    ctx.fill();

    ctx.fillStyle = pressCta ? '#d9532f' : '#f26a2e';
    drawRoundRectPath(ctx, rx, ry, rw, rh, rad);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 236, 178, 0.85)';
    ctx.lineWidth = 2.6;
    drawRoundRectPath(ctx, rx + 2, ry + 2, rw - 4, rh - 4, rad - 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 245, 210, 0.20)';
    drawRoundRectPath(ctx, rx + 18, ry + 7, rw - 36, rh * 0.34, rh * 0.17);
    ctx.fill();

    ctx.fillStyle = '#fffdf5';
    app.drawFittedText(ctx, '进夜空连环炸 ›', rx + rw / 2, ry + rh / 2 + 1, rw - 36, rh - 18, {
      fontSize: 38,
      minFontSize: 26,
      fontWeight: '700',
      fontFamily: app.font,
      maxLines: 1,
    });
    ctx.restore();
  }

  function handleTap(p) {
    if (!app) return null;
    app.audio.unlock();

    if (inside(p, ctaRect)) {
      app.vibrate();
      return 'enter-detail';
    }

    const idx = findHitOrb(p);
    if (idx >= 0) {
      const o = orbs[idx];
      app.state.recordBlast(o.item.word, false, false);
      // 两段式受击：0ms 急膨发白裂纹，65ms 撞击起爆
      o.hitT = 0.065;
      app.fireworks.launchWorryBlast(o.x, o.y, o.item, app.audio, {
        isSuper: false,
        combo: app.state.comboCount,
      });
      app.vibrate();
      return null;
    }

    if (app.isPointInteractive(p)) {
      app.fireworks.launchSkyFirework(p.x, p.y, app.audio, true);
      app.vibrate();
    }
    return null;
  }

  return {
    mount(hostApp) {
      app = hostApp;
      press = null;
      pressCta = false;
      ensureBgCache();
      computeLayout();
      if (!seeded) {
        seeded = true;
        app.fireworks.seedOpeningBurst(360, 520);
      }
      app.audio.tryStartBgm();
    },
    unmount() {
      press = null;
      pressCta = false;
      app = null;
    },
    cancelPress() {
      press = null;
      pressCta = false;
    },
    onLayout() {
      press = null;
      pressCta = false;
      computeLayout();
    },
    update(dt) {
      if (!app) return false;
      timeSec += dt;
      app.state.tickEffects(dt);
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        if (o.hitT > 0) {
          o.hitT -= dt;
          if (o.hitT <= 0) {
            o.hitT = 0;
            // 延后到 0.78s 再复活新球，避免与 0.9s 金色祝福大字重叠打架
            o.respawnIn = 0.78;
          }
        } else if (o.respawnIn > 0) {
          o.respawnIn -= dt;
          if (o.respawnIn <= 0) respawnOrb(i);
        } else if (o.spawnAnim < 1) {
          o.spawnAnim = Math.min(1, o.spawnAnim + dt);
        }
      }
      app.fireworks.update(dt, { ambient: true, ambientCx: 360, ambientCy: 500 });
      return true;
    },
    onPointer(type, p, e) {
      if (!app || !app.box) return null;
      if (type === 'pointerdown') {
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
          pressCta = inside(p, ctaRect);
          if (pressCta) app.invalidate();
        }
        return null;
      }
      if (!press || e.pointerId !== press.id) return null;
      const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP;
      let action = null;
      if (type === 'pointerup' && !moved && e.timeStamp - press.time <= TAP_TIME) {
        action = handleTap(p);
        app.invalidate();
      }
      if (type === 'pointerup' || type === 'pointercancel' || moved) {
        press = null;
        pressCta = false;
        app.invalidate();
      }
      return action;
    },
    render(ctx) {
      if (!app) return;
      renderBackground(ctx);

      app.fireworks.renderSkyEffects(ctx, app);

      if (!app.box) return;
      app.applyDesignTransform(ctx);

      for (let i = 0; i < orbs.length; i++) {
        drawWorryOrb(ctx, app.font, orbs[i], timeSec);
      }

      app.fireworks.renderBlessings(ctx, app);

      // 顶部安全区极简计数（引爆时轻微弹性放大 + 金边闪光）
      app.applyDesignTransform(ctx);
      const topY = app.safe.top + 38;
      const topBand = app.centeredBand(topY - 32, topY + 32);
      const pop = app.state.counterPopT;
      const popScale = 1 + 0.08 * Math.sin(pop * Math.PI);
      const countText = '2026 烦恼已炸 ' + app.state.sessionTotal + ' 个';
      const pillW = Math.min(topBand.width, 420);
      const pillH = 62;
      ctx.save();
      ctx.translate(topBand.cx, topY);
      ctx.scale(popScale, popScale);
      ctx.fillStyle = pop > 0.1 ? 'rgba(32, 26, 56, 0.78)' : 'rgba(8, 14, 38, 0.64)';
      drawRoundRectPath(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = pop > 0.1 ? '#ffe078' : 'rgba(255, 214, 128, 0.44)';
      ctx.lineWidth = pop > 0.1 ? 2.8 : 2;
      ctx.stroke();
      ctx.fillStyle = pop > 0.1 ? '#fff9d6' : '#fff5da';
      app.drawFittedText(ctx, countText, 0, 1, pillW - 36, pillH - 12, {
        fontSize: 32,
        minFontSize: 22,
        fontWeight: '700',
        fontFamily: app.font,
        maxLines: 1,
      });
      ctx.restore();

      drawCtaButton(ctx);
    },
  };
}
