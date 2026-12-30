// 包内 44.1 kHz 单声道 MP3 音频管理（严禁运行时 Web Audio 合成）
// 仅保留 1 首 BGM：bgm_gala.mp3（烟花盛典铜管），复用 crackle1.mp3 强化连爆与超级球脆响层次

const BGM_SRC = 'assets/audio/bgm_gala.mp3';
const BGM_BASE_VOL = 0.30;

const TRACKS = {
  lift1: { src: 'assets/audio/lift1-short.mp3', slots: 1, vol: 0.72 },
  lift2: { src: 'assets/audio/lift2-short.mp3', slots: 1, vol: 0.72 },
  lift3: { src: 'assets/audio/lift3-short.mp3', slots: 1, vol: 0.72 },
  burst1: { src: 'assets/audio/burst1.mp3', slots: 3, vol: 0.76 },
  burst2: { src: 'assets/audio/burst2.mp3', slots: 3, vol: 0.76 },
  small1: { src: 'assets/audio/burst-sm-1.mp3', slots: 2, vol: 0.42 },
  small2: { src: 'assets/audio/burst-sm-2.mp3', slots: 2, vol: 0.46 },
  crackle: { src: 'assets/audio/crackle1.mp3', slots: 2, vol: 0.28 },
  crackleSmall: { src: 'assets/audio/crackle-sm-1.mp3', slots: 1, vol: 0.22 },
  chime: { src: 'assets/audio/stamp_chime.mp3', slots: 2, vol: 0.38 },
  finale: { src: 'assets/audio/finale.mp3', slots: 2, vol: 0.84 },
};

// [配乐保留比例, 持续毫秒数]
const DUCK = {
  lift: [0.92, 160],
  small: [0.88, 180],
  burst: [0.76, 340],
  finale: [0.56, 980],
};

export function createAudioManager() {
  const pools = Object.create(null);
  const cursors = Object.create(null);
  const lastVariant = Object.create(null);
  const lastPlayed = Object.create(null);
  const heldUntil = Object.create(null);

  let bgmEl = null;
  let bgmPlaying = false;
  let bgmRev = 0;
  let mix = 1;
  let lastMixAt = 0;
  let duckTimer = null;
  let unlocked = false;
  let paused = false;

  function ensureBgm() {
    if (bgmEl) return bgmEl;
    try {
      const a = new Audio();
      a.src = BGM_SRC;
      a.loop = true;
      a.volume = BGM_BASE_VOL;
      bgmEl = a;
    } catch (_) {
      bgmEl = null;
    }
    return bgmEl;
  }

  function initTrack(key, spec) {
    if (pools[key]) return;
    const list = [];
    try {
      for (let i = 0; i < spec.slots; i++) {
        const a = new Audio();
        a.src = spec.src;
        a.volume = spec.vol;
        list.push(a);
      }
      pools[key] = { list, baseVol: spec.vol };
      cursors[key] = 0;
    } catch (_) {
      pools[key] = null;
    }
  }

  function ensureSfx() {
    const keys = Object.keys(TRACKS);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      initTrack(k, TRACKS[k]);
    }
  }

  function tryStartBgm() {
    if (paused) return;
    const el = ensureBgm();
    if (!el) return;
    if (bgmPlaying && !el.paused) return;
    const token = ++bgmRev;
    bgmPlaying = true;
    try {
      el.volume = Math.max(0, Math.min(1, BGM_BASE_VOL * mix));
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (token === bgmRev) bgmPlaying = false;
        });
      }
    } catch (_) {
      if (token === bgmRev) bgmPlaying = false;
    }
  }

  function stopBgm() {
    bgmRev += 1;
    bgmPlaying = false;
    if (duckTimer !== null) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
    const heldKeys = Object.keys(heldUntil);
    for (let i = 0; i < heldKeys.length; i++) delete heldUntil[heldKeys[i]];
    mix = 1;
    if (bgmEl) {
      try {
        bgmEl.pause();
      } catch (_) {}
    }
  }

  function stepMix() {
    const now = Date.now();
    const dt = Math.max(1, now - lastMixAt);
    lastMixAt = now;
    let target = 1;
    const heldKeys = Object.keys(heldUntil);
    for (let i = 0; i < heldKeys.length; i++) {
      const name = heldKeys[i];
      if (now >= heldUntil[name]) delete heldUntil[name];
      else target = Math.min(target, DUCK[name][0]);
    }
    const tau = target < mix ? 30 : 180;
    mix += (target - mix) * (1 - Math.exp(-dt / tau));
    if (Math.abs(mix - target) < 0.002) mix = target;
    if (bgmEl) {
      try {
        bgmEl.volume = Math.max(0, Math.min(1, BGM_BASE_VOL * mix));
      } catch (_) {}
    }
    duckTimer = mix < 1 ? setTimeout(stepMix, 24) : null;
  }

  function duckBgm(event) {
    if (paused || !bgmPlaying) return;
    const spec = DUCK[event];
    if (!spec) return;
    const now = Date.now();
    heldUntil[event] = now + spec[1];
    if (duckTimer === null) {
      lastMixAt = now - 10;
      stepMix();
    }
  }

  function variation(group, count) {
    const last = lastVariant[group];
    let n = 1 + Math.floor(Math.random() * (last ? count - 1 : count));
    if (last && n >= last) n += 1;
    lastVariant[group] = n;
    return group + n;
  }

  function admit(group, interval) {
    if (!unlocked || paused) return false;
    const now = Date.now();
    const prev = lastPlayed[group];
    if (prev !== undefined && now - prev >= 0 && now - prev < interval) return false;
    lastPlayed[group] = now;
    return true;
  }

  function playRaw(key, volScale = 1) {
    if (!unlocked || paused) return;
    const spec = TRACKS[key];
    if (!spec) return;
    if (!pools[key]) initTrack(key, spec);
    const pool = pools[key];
    if (!pool || !pool.list.length) return;
    const idx = cursors[key] % pool.list.length;
    cursors[key] = idx + 1;
    const el = pool.list[idx];
    try {
      el.volume = Math.max(0, Math.min(1, pool.baseVol * volScale));
      try {
        el.currentTime = 0;
      } catch (_) {}
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function unlock() {
    if (!unlocked) {
      unlocked = true;
      ensureSfx();
    }
    tryStartBgm();
  }

  function playLaunch(volScale = 0.85) {
    if (!admit('lift', 68)) return;
    duckBgm('lift');
    playRaw(variation('lift', 3), volScale);
  }

  function playBoom(volScale = 1, combo = 1) {
    const rapid = lastPlayed.burst !== undefined && Date.now() - lastPlayed.burst < 240;
    if (!admit('burst', 65)) return;
    duckBgm('burst');
    const boost = Math.min(1.15, 1 + Math.max(0, combo - 1) * 0.03);
    playRaw(variation('burst', 2), Math.min(1.0, volScale * boost * (rapid ? 0.76 : 1)));
    // 连爆 3 次以上复用包内 crackle1.mp3 叠加更脆的尾响
    if (combo >= 3) {
      if (admit('crackleHeavy', 360)) {
        setTimeout(() => {
          if (!paused && unlocked) playRaw('crackle', Math.min(1.0, 0.85 * volScale));
        }, 120);
      }
    } else if (admit('crackle', 420)) {
      setTimeout(() => {
        if (!paused && unlocked) playRaw('crackleSmall', 0.85 * volScale);
      }, 145);
    }
  }

  function playSuperBoom() {
    if (!unlocked || paused) return;
    duckBgm('finale');
    playRaw(variation('burst', 2), 1.0);
    setTimeout(() => {
      if (!paused && unlocked) {
        playRaw('crackle', 1.0);
        playRaw('chime', 1.0);
      }
    }, 115);
  }

  function playSmall(volScale = 0.9) {
    if (!admit('small', 135)) return;
    duckBgm('small');
    playRaw(variation('small', 2), volScale);
  }

  function playChime(volScale = 0.85, combo = 1) {
    if (!admit('chime', 165)) return;
    const boost = Math.min(1.0, volScale + Math.max(0, combo - 1) * 0.035);
    playRaw('chime', boost);
  }

  function playFinale() {
    if (!unlocked || paused) return;
    duckBgm('finale');
    playRaw('finale', 1);
    setTimeout(() => {
      if (!paused && unlocked) playRaw('crackle', 0.95);
    }, 220);
  }

  function pauseAll() {
    paused = true;
    const lpKeys = Object.keys(lastPlayed);
    for (let i = 0; i < lpKeys.length; i++) delete lastPlayed[lpKeys[i]];
    stopBgm();
    const pKeys = Object.keys(pools);
    for (let i = 0; i < pKeys.length; i++) {
      const pool = pools[pKeys[i]];
      if (!pool) continue;
      for (let j = 0; j < pool.list.length; j++) {
        try {
          pool.list[j].pause();
        } catch (_) {}
      }
    }
  }

  function resumeAll() {
    paused = false;
    tryStartBgm();
  }

  return {
    unlock,
    tryStartBgm,
    playLaunch,
    playBoom,
    playSuperBoom,
    playSmall,
    playChime,
    playFinale,
    pauseAll,
    resumeAll,
  };
}
