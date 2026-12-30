/// <reference path="./.dy/dy.d.ts" />
// 《把2026的烦恼炸掉》双场景入口：
//   - Feed（scenes/feed.js）与详情页（scenes/detail.js）拆分为独立文件，共用同一实例、烟花引擎与云存档
//   - 统一通过 dy.watchSafeArea() 布局、dy.onLifecycleChange() 管切页/前后台、dy.deferFeedReady() 显式首屏就绪
//   - 自绘详情入口模式（openplay.json: customDetailEntryButton: true）与 dy.enterDetail()

import { createCloudProgress } from './cloud-progress.js?v=2';
import { createAudioManager } from './core/audio.js?v=2';
import { createFireworksSystem } from './core/fireworks.js?v=2';
import { createGameState } from './core/state.js';
import { createLayerCache } from './layer-cache.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';
import { centeredBand, drawFittedText, isPointInteractive, placeCenteredHitbox, resolveSafeRegions, safeBox } from './safe-layout.js?v=2';
import { createScene as createFeedScene } from './scenes/feed.js?v=2';

const isWebStandalone = typeof tt === 'undefined';
const urlScene = (() => {
  try {
    const s = new URLSearchParams(window.location.search).get('scene');
    return s === 'feed' || s === 'detail' ? s : null;
  } catch (_) {
    return null;
  }
})();
const defaultScene = urlScene || (isWebStandalone ? 'detail' : 'feed');

const ready = dy.deferFeedReady();
const requestDetail = () => {
  if (isWebStandalone) {
    switchScene('detail');
    return Promise.resolve();
  }
  return dy.enterDetail().catch(() => {
    switchScene('detail');
  });
};

const TITLE = '把2026的烦恼炸掉';
const W = 720;
const H = 1560;
const MIN_HIT = 88;
const DESIGN_BOUNDS = { left: 0, top: 0, right: W, bottom: H };

// ---------------- 画布与 DPR（封顶 2） ----------------
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const view = { dpr: 0, scale: 1, ox: 0, oy: 0 };

function applyCanvasSize() {
  const area = window.innerWidth * window.innerHeight;
  const maxDpr = area > 900000 ? 1.5 : 2;
  const nextDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const nextW = Math.max(1, Math.round(window.innerWidth * nextDpr));
  const nextH = Math.max(1, Math.round(window.innerHeight * nextDpr));
  if (view.dpr === nextDpr && canvas.width === nextW && canvas.height === nextH) return false;
  view.dpr = nextDpr;
  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
  return true;
}

applyCanvasSize();
const ctx = canvas.getContext('2d', { alpha: false });
let snapshot = null;
let lastSnapshot = undefined;
let wanted = 'feed';
let regions = null;
let box = null;
let font = 'sans-serif';

function toDesign(x, y) {
  return { x: (x * view.dpr - view.ox) / view.scale, y: (y * view.dpr - view.oy) / view.scale };
}

function pointerToDesign(e) {
  const point = pointerToCanvasUV(e, canvas);
  if (!point) return null;
  return { x: (point.x * canvas.width - view.ox) / view.scale, y: (point.y * canvas.height - view.oy) / view.scale };
}

function designRect(rect) {
  const a = toDesign(rect.left, rect.top);
  const b = toDesign(rect.right, rect.bottom);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

function viewportDesignRect() {
  return {
    left: -view.ox / view.scale,
    top: -view.oy / view.scale,
    right: (canvas.width - view.ox) / view.scale,
    bottom: (canvas.height - view.oy) / view.scale,
  };
}

function safeLayoutOptions() {
  return { transformRect: designRect, fallbackBounds: DESIGN_BOUNDS };
}

function computeRegions(scene = wanted) {
  return resolveSafeRegions(viewportDesignRect(), snapshot, scene, safeLayoutOptions());
}

function layoutBox(resolved = regions, scene = wanted) {
  return safeBox(resolved || computeRegions(scene), snapshot, scene, {
    ...safeLayoutOptions(),
    minWidth: MIN_HIT * 2,
    minHeight: MIN_HIT * 3,
  });
}

// ---------------- 共享音频、烟花系统、状态与云存档 ----------------
const audio = createAudioManager();
const fireworks = createFireworksSystem();
const state = createGameState();
const cloud = createCloudProgress(
  () => state.exportSnapshot(),
  (data) => {
    state.restoreSnapshot(data);
    invalidate();
  }
);
state.setOnChange(() => cloud.changed());

let lastVibrateAt = 0;

const app = {
  title: TITLE,
  W,
  H,
  canvas,
  state,
  audio,
  fireworks,
  selfDrawnDetail: requestDetail !== null,
  createLayerCache,
  get dpr() {
    return view.dpr || 1;
  },
  get font() {
    return font;
  },
  get box() {
    return box;
  },
  get safe() {
    return (regions || computeRegions(wanted)).safe;
  },
  centeredBand(yTop, yBottom) {
    return centeredBand(yTop, yBottom, regions || computeRegions(wanted));
  },
  placeCenteredHitbox(spec) {
    return placeCenteredHitbox(
      { minHeight: MIN_HIT, ...spec, hardMinWidth: spec.hardMinWidth ?? spec.minWidth ?? MIN_HIT },
      regions || computeRegions(wanted)
    );
  },
  drawFittedText,
  isPointInteractive(point, options) {
    return isPointInteractive(point, regions || computeRegions(wanted), snapshot, wanted, options);
  },
  invalidate,
  applyDesignTransform(target) {
    target.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  },
  vibrate() {
    if (typeof dy === 'undefined' || typeof dy.vibrateShort !== 'function') return;
    const now = performance.now();
    if (now - lastVibrateAt < 70) return;
    lastVibrateAt = now;
    try {
      dy.vibrateShort({});
    } catch (_) {}
  },
};

// ---------------- 场景按需加载与切换 ----------------
function loadDetailModule() {
  return import('./scenes/detail.js?v=2');
}

const loaded = { feed: createFeedScene };
let active = null;
let activeName = '';
let switching = null;
let loadFailed = false;
let readyCalled = false;
let detailPreloaded = false;
let paused = true;
let last = 0;
let frameId = null;

function prefetchDetailIfFeed() {
  if (detailPreloaded || paused || activeName !== 'feed' || wanted !== 'feed') return;
  detailPreloaded = true;
  loadDetailModule().catch(function (err) {
    detailPreloaded = false;
    console.warn('[scene] 详情分包预加载失败', err);
  });
}

function render() {
  if (paused) return;
  if (active) {
    active.render(ctx);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070d24';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (wanted !== 'detail' || activeName === wanted || !box) return;
  app.applyDesignTransform(ctx);
  ctx.fillStyle = 'rgba(7, 13, 36, 0.88)';
  ctx.fillRect(box.left, box.bottom - MIN_HIT, box.right - box.left, MIN_HIT);
  ctx.fillStyle = '#ffffff';
  drawFittedText(
    ctx,
    loadFailed ? '详情加载失败，点此重试' : '正在加载夜空…',
    (box.left + box.right) / 2,
    box.bottom - MIN_HIT / 2,
    box.right - box.left - 24,
    MIN_HIT - 16,
    { fontSize: 28, minFontSize: 20, fontFamily: font, maxLines: 1 }
  );
}

function markReady() {
  if (readyCalled || paused || !active || activeName !== wanted || !box) return;
  readyCalled = true;
  ready();
  setTimeout(function () {
    void cloud.start();
    prefetchDetailIfFeed();
    void loadFont().catch(function (err) {
      console.warn('[font] 中文字体加载失败', err);
    });
  }, 0);
}

function switchScene(name) {
  const sceneChanged = name !== wanted;
  if (sceneChanged) {
    active?.cancelPress?.();
    loadFailed = false;
    invalidate();
  }
  wanted = name;
  if (sceneChanged || !regions) {
    regions = computeRegions(wanted);
    box = layoutBox(regions, wanted);
  }
  if (switching || name === activeName || loadFailed) return;
  if (loaded[name]) {
    if (active) active.unmount();
    active = loaded[name]();
    activeName = name;
    active.mount(app);
    render();
    markReady();
    invalidate();
    return;
  }
  if (active && activeName !== name) {
    active.unmount();
    active = null;
    activeName = '';
    render();
  }
  switching = loadDetailModule()
    .then(async function (mod) {
      if (mod.prepareScene) await mod.prepareScene(app);
      return mod.createScene;
    })
    .then(function (createScene) {
      loaded[name] = createScene;
    })
    .catch(function (err) {
      console.warn('[scene] 加载失败', name, err);
      if (wanted === name) {
        loadFailed = true;
        invalidate();
      }
    })
    .then(function () {
      switching = null;
      switchScene(wanted);
    });
}

function relayout(sizeChanged) {
  const snapshotChanged = snapshot !== lastSnapshot;
  const nextRegions = computeRegions(wanted);
  const nextBox = layoutBox(nextRegions, wanted);
  const sameBox = nextBox === box || (nextBox && box &&
    nextBox.left === box.left && nextBox.top === box.top &&
    nextBox.right === box.right && nextBox.bottom === box.bottom);
  regions = nextRegions;
  lastSnapshot = snapshot;
  if (!sizeChanged && !snapshotChanged && sameBox) return;
  box = nextBox;
  if (active && typeof active.onLayout === 'function') active.onLayout(sizeChanged);
  if (active) {
    render();
    markReady();
  }
}

function resize() {
  const sizeChanged = applyCanvasSize();
  if (!safeAreaSub?.supportsChanges) snapshot = dy.refreshSafeArea();
  relayout(sizeChanged);
}

// ---------------- 单一 PointerEvent 输入分发（禁 click 防 C2D-14） ----------------
let enteringDetail = false;
['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (type) {
  canvas.addEventListener(type, function (e) {
    const point = pointerToDesign(e);
    if (paused || !point) return;
    if (loadFailed && wanted === 'detail' && box && type === 'pointerup' &&
        point.x >= box.left && point.x <= box.right && point.y >= box.bottom - MIN_HIT && point.y <= box.bottom) {
      loadFailed = false;
      switchScene(wanted);
      invalidate();
    } else if (active && activeName === wanted) {
      const action = active.onPointer(type, point, e);
      if (activeName === 'feed' && action === 'enter-detail' && requestDetail && !enteringDetail) {
        enteringDetail = true;
        requestDetail().catch(function (err) {
          console.warn('[scene] 进入详情失败', err);
        }).finally(function () {
          enteringDetail = false;
        });
      }
      if (type !== 'pointermove') invalidate();
    }
  });
});

window.addEventListener('resize', resize);
let safeAreaSub = null;

function invalidate() {
  if (paused || frameId !== null) return;
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}

function frame(now) {
  frameId = null;
  if (paused) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const animating = active?.update && active.update(dt) !== false;
  render();
  markReady();
  if (animating && frameId === null) frameId = requestAnimationFrame(frame);
}

async function loadFont() {
  const path = 'fonts/NotoSansSC-Subset.ttf';
  let family = typeof dy.loadFont === 'function' ? dy.loadFont(path) : null;
  if (!family && typeof FontFace === 'function' && document.fonts) {
    const face = await new FontFace('GameFont', 'url(' + path + ')').load();
    document.fonts.add(face);
    family = face.family;
  }
  if (family) {
    // 单一字族只引用一次再拼回退族，防 C2D-11
    font = JSON.stringify(family) + ', sans-serif';
    invalidate();
  }
}

// ---------------- 启动 ----------------
loadFont().catch(function (err) {
  console.warn('[font] 中文字体预加载失败', err);
});
const unlockOnce = function () {
  audio.unlock();
};
window.addEventListener('touchstart', unlockOnce, { once: true, passive: true, capture: true });
window.addEventListener('mousedown', unlockOnce, { once: true, passive: true, capture: true });
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);
safeAreaSub = dy.watchSafeArea(function (next) {
  snapshot = next;
  relayout(applyCanvasSize());
});
window.addEventListener('pagehide', function (event) {
  if (event && event.persisted) return;
  safeAreaSub?.unsubscribe();
});
dy.onLifecycleChange(function (stateEvent) {
  paused = !stateEvent.visible;
  if (paused) {
    audio.pauseAll();
    active?.cancelPress?.();
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    return;
  }
  audio.resumeAll();
  if (stateEvent.type === 'show') void cloud.start();
  switchScene(stateEvent.scene ?? defaultScene);
  if (readyCalled && stateEvent.type === 'show') setTimeout(prefetchDetailIfFeed, 0);
  // 防 C2D-10：恢复时无排队帧必主动重调度
  invalidate();
});
if (typeof dy.onAudioInterruptionBegin === 'function') {
  dy.onAudioInterruptionBegin(function () {
    audio.pauseAll();
  });
}
if (typeof dy.onAudioInterruptionEnd === 'function') {
  dy.onAudioInterruptionEnd(function () {
    if (!paused) audio.resumeAll();
  });
}
