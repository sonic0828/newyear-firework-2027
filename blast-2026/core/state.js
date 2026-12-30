// Feed 与详情页共享状态（ES 模块只执行一次，切页无缝继承；独立详情冷启动从 0 开玩）
// v0.0.2 新增：清零度 clearPct（25 个 = 100%）、bestClearPct 云存档、SSR 锦鲤球状态与触发器

import { WORRY_MAP } from './worries.js';

export const BLITZ_DURATION = 15;
export const FINALE_DURATION = 0.75;
const COMBO_WINDOW = 1.8;
const SUPER_EVERY = 7;

export function createGameState() {
  let onChange = null;

  const state = {
    sessionTotal: 0,
    sessionCounts: Object.create(null),
    careerTotal: 0,
    bestBlitzScore: 0,
    bestClearPct: 0,
    comboCount: 0,
    comboTimer: 0,
    counterPopT: 0,
    blastsSinceSuper: 0,
    detailMode: 'free', // 'free' | 'blitz'
    blitz: {
      phase: 'running', // 'running' | 'finale' | 'result'
      timeLeft: BLITZ_DURATION,
      finaleLeft: 0,
      resultAnim: 0,
      roundTotal: 0,
      roundCounts: Object.create(null),
      clearPct: 0,
      ssrUnlocked: false,
      ssrSpawned: false,
      pureCapture: false,
      isNewBest: false,
    },
  };

  function notify() {
    if (onChange) onChange();
  }

  // kind: 'normal' | 'super' | 'ssr'（兼容旧布尔值 true -> 'super'）
  function recordBlast(word, isBlitzActive, kind = 'normal') {
    if (!word) return;
    const normalized = kind === true ? 'super' : (kind || 'normal');
    state.sessionTotal += 1;
    state.sessionCounts[word] = (state.sessionCounts[word] || 0) + 1;
    state.careerTotal += 1;

    if (state.comboTimer > 0) {
      state.comboCount += 1;
    } else {
      state.comboCount = 1;
    }
    state.comboTimer = COMBO_WINDOW;
    state.counterPopT = 1;

    if (normalized === 'normal') {
      state.blastsSinceSuper += 1;
    }

    if (isBlitzActive && state.detailMode === 'blitz' && state.blitz.phase === 'running') {
      state.blitz.roundTotal += 1;
      state.blitz.roundCounts[word] = (state.blitz.roundCounts[word] || 0) + 1;
      // 基准：25 个普通球 = 100%；超级金冠球 +8%；隐藏 SSR 锦鲤球 +12%
      if (normalized === 'ssr') {
        state.blitz.clearPct += 12;
        state.blitz.ssrUnlocked = true;
      } else if (normalized === 'super') {
        state.blitz.clearPct += 8;
      } else {
        state.blitz.clearPct += 4;
      }
    }
    notify();
  }

  function consumeSpecialOrbKind(inBlitz) {
    if (inBlitz && !state.blitz.ssrSpawned && state.blitz.roundTotal >= 20) {
      state.blitz.ssrSpawned = true;
      return 'ssr';
    }
    if (state.blastsSinceSuper >= SUPER_EVERY) {
      state.blastsSinceSuper = 0;
      if (inBlitz && !state.blitz.ssrSpawned && Math.random() < 0.25) {
        state.blitz.ssrSpawned = true;
        return 'ssr';
      }
      return 'super';
    }
    return 'normal';
  }

  function tickEffects(dt) {
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - dt);
      if (state.comboTimer === 0) state.comboCount = 0;
    }
    if (state.counterPopT > 0) {
      state.counterPopT = Math.max(0, state.counterPopT - dt * 3.8);
    }
    if (state.detailMode === 'blitz' && state.blitz.phase === 'result' && state.blitz.resultAnim < 1) {
      state.blitz.resultAnim = Math.min(1, state.blitz.resultAnim + dt * 4.5);
    }
  }

  function startBlitz() {
    state.detailMode = 'blitz';
    state.blitz.phase = 'running';
    state.blitz.timeLeft = BLITZ_DURATION;
    state.blitz.finaleLeft = 0;
    state.blitz.resultAnim = 0;
    state.blitz.roundTotal = 0;
    state.blitz.roundCounts = Object.create(null);
    state.blitz.clearPct = 0;
    state.blitz.ssrUnlocked = false;
    state.blitz.ssrSpawned = false;
    state.blitz.pureCapture = false;
    state.blitz.isNewBest = false;
    state.comboCount = 0;
    state.comboTimer = 0;
    state.blastsSinceSuper = 0;
  }

  // 返回 'finale' | 'result' | null
  function tickBlitz(dt) {
    if (state.detailMode !== 'blitz') return null;
    if (state.blitz.phase === 'running') {
      state.blitz.timeLeft -= dt;
      if (state.blitz.timeLeft <= 0) {
        state.blitz.timeLeft = 0;
        state.blitz.phase = 'finale';
        state.blitz.finaleLeft = FINALE_DURATION;
        state.blitz.pureCapture = false;
        let improved = false;
        if (state.blitz.roundTotal > state.bestBlitzScore) {
          state.bestBlitzScore = state.blitz.roundTotal;
          state.blitz.isNewBest = true;
          improved = true;
        } else {
          state.blitz.isNewBest = false;
        }
        if (state.blitz.clearPct > state.bestClearPct) {
          state.bestClearPct = state.blitz.clearPct;
          improved = true;
        }
        if (improved) notify();
        return 'finale';
      }
      return null;
    }
    if (state.blitz.phase === 'finale') {
      state.blitz.finaleLeft -= dt;
      if (state.blitz.finaleLeft <= 0) {
        state.blitz.finaleLeft = 0;
        state.blitz.phase = 'result';
        state.blitz.resultAnim = 0;
        return 'result';
      }
    }
    return null;
  }

  function setDetailMode(mode) {
    const next = mode === 'blitz' ? 'blitz' : 'free';
    state.detailMode = next;
    state.blitz.pureCapture = false;
    state.comboCount = 0;
    state.comboTimer = 0;
    if (next === 'blitz') {
      startBlitz();
    }
  }

  function setPureCapture(flag) {
    state.blitz.pureCapture = !!flag;
  }

  function getTopWorries(counts, limit = 3) {
    const entries = [];
    if (counts) {
      const keys = Object.keys(counts);
      for (let i = 0; i < keys.length; i++) {
        const word = keys[i];
        const count = counts[word] | 0;
        if (count > 0 && WORRY_MAP[word]) {
          entries.push({ word, count });
        }
      }
    }
    entries.sort((a, b) => b.count - a.count);
    return entries.slice(0, limit);
  }

  function setOnChange(fn) {
    onChange = typeof fn === 'function' ? fn : null;
  }

  function exportSnapshot() {
    return {
      v: 2,
      careerTotal: state.careerTotal,
      bestBlitzScore: state.bestBlitzScore,
      bestClearPct: state.bestClearPct,
    };
  }

  function restoreSnapshot(data) {
    if (!data || typeof data !== 'object') throw new Error('无效的云档结构');
    if (Number.isSafeInteger(data.careerTotal) && data.careerTotal > state.careerTotal) {
      state.careerTotal = data.careerTotal;
    }
    if (Number.isSafeInteger(data.bestBlitzScore) && data.bestBlitzScore > state.bestBlitzScore) {
      state.bestBlitzScore = data.bestBlitzScore;
    }
    if (Number.isSafeInteger(data.bestClearPct) && data.bestClearPct > state.bestClearPct) {
      state.bestClearPct = data.bestClearPct;
    }
  }

  return {
    get sessionTotal() { return state.sessionTotal; },
    get sessionCounts() { return state.sessionCounts; },
    get careerTotal() { return state.careerTotal; },
    get bestBlitzScore() { return state.bestBlitzScore; },
    get bestClearPct() { return state.bestClearPct; },
    get comboCount() { return state.comboCount; },
    get comboTimer() { return state.comboTimer; },
    get counterPopT() { return state.counterPopT; },
    get detailMode() { return state.detailMode; },
    get blitz() { return state.blitz; },
    recordBlast,
    consumeSpecialOrbKind,
    tickEffects,
    startBlitz,
    tickBlitz,
    setDetailMode,
    setPureCapture,
    getTopWorries,
    setOnChange,
    exportSnapshot,
    restoreSnapshot,
  };
}
