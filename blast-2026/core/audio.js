// Web Audio API 低延迟音频管理（专为独立网页端 Safari/iOS/桌面浏览器优化）
// - 预抓取 MP3 ArrayBuffer，首次用户手势时初始化 AudioContext 并后台解码为 AudioBuffer
// - 零 HTML5 <audio> seek 阻塞、零 24ms setTimeout 音量轮询
// - 原生 GainNode setTargetAtTime 自动闪避压限 + 并发声部上限（MAX_ACTIVE_VOICES = 14）

const BGM_SRC = 'assets/audio/bgm_gala.mp3';
const BGM_BASE_VOL = 0.30;
const MAX_ACTIVE_VOICES = 14;

const TRACKS = {
  lift1: { src: 'assets/audio/lift1-short.mp3', vol: 0.72 },
  lift2: { src: 'assets/audio/lift2-short.mp3', vol: 0.72 },
  lift3: { src: 'assets/audio/lift3-short.mp3', vol: 0.72 },
  burst1: { src: 'assets/audio/burst1.mp3', vol: 0.76 },
  burst2: { src: 'assets/audio/burst2.mp3', vol: 0.76 },
  small1: { src: 'assets/audio/burst-sm-1.mp3', vol: 0.42 },
  small2: { src: 'assets/audio/burst-sm-2.mp3', vol: 0.46 },
  crackle: { src: 'assets/audio/crackle1.mp3', vol: 0.28 },
  crackleSmall: { src: 'assets/audio/crackle-sm-1.mp3', vol: 0.22 },
  chime: { src: 'assets/audio/stamp_chime.mp3', vol: 0.38 },
  finale: { src: 'assets/audio/finale.mp3', vol: 0.84 },
};

// [配乐保留比例, 持续秒数]
const DUCK = {
  lift: [0.92, 0.16],
  small: [0.88, 0.18],
  burst: [0.76, 0.34],
  finale: [0.56, 0.98],
};

function createAudioCtx() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  try {
    return new Ctor();
  } catch (_) {
    return null;
  }
}

export function createAudioManager() {
  const rawBuffers = Object.create(null);
  const decodedBuffers = Object.create(null);
  const decodingKeys = new Set();
  const lastVariant = Object.create(null);
  const lastPlayed = Object.create(null);

  let audioCtx = null;
  let bgmGain = null;
  let bgmSource = null;
  let bgmWantPlay = false;
  let unlocked = false;
  let paused = false;
  let activeVoices = 0;
  let prefetchStarted = false;
  let duckRestoreTimer = null;

  function fetchRaw(key, src) {
    if (rawBuffers[key] || typeof fetch !== 'function') return;
    fetch(src)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        rawBuffers[key] = buf;
        if (audioCtx) decodeKey(key);
      })
      .catch(() => {});
  }

  function startPrefetch() {
    if (prefetchStarted) return;
    prefetchStarted = true;
    fetchRaw('bgm', BGM_SRC);
    const keys = Object.keys(TRACKS);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      fetchRaw(k, TRACKS[k].src);
    }
  }

  function decodeKey(key) {
    if (!audioCtx || decodedBuffers[key] || decodingKeys.has(key)) return;
    const raw = rawBuffers[key];
    if (!raw) return;
    decodingKeys.add(key);
    let copy;
    try {
      copy = raw.slice(0);
    } catch (_) {
      decodingKeys.delete(key);
      return;
    }
    const onOk = (audioBuf) => {
      decodingKeys.delete(key);
      decodedBuffers[key] = audioBuf;
      if (key === 'bgm' && bgmWantPlay && !paused) startBgmSource();
    };
    const onErr = () => {
      decodingKeys.delete(key);
    };
    try {
      const p = audioCtx.decodeAudioData(copy, onOk, onErr);
      if (p && typeof p.then === 'function') p.then(onOk, onErr);
    } catch (_) {
      decodingKeys.delete(key);
    }
  }

  function decodeAllReady() {
    const keys = Object.keys(rawBuffers);
    for (let i = 0; i < keys.length; i++) decodeKey(keys[i]);
  }

  function ensureContext() {
    if (audioCtx) return audioCtx;
    audioCtx = createAudioCtx();
    if (!audioCtx) return null;
    try {
      bgmGain = audioCtx.createGain();
      bgmGain.gain.value = BGM_BASE_VOL;
      bgmGain.connect(audioCtx.destination);
    } catch (_) {
      bgmGain = null;
    }
    decodeAllReady();
    return audioCtx;
  }

  function resumeContext() {
    if (!audioCtx) return;
    const st = audioCtx.state;
    if (st === 'suspended' || st === 'interrupted') {
      try {
        const p = audioCtx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  function startBgmSource() {
    if (!audioCtx || !bgmGain || paused || bgmSource) return;
    const buf = decodedBuffers.bgm;
    if (!buf) {
      decodeKey('bgm');
      return;
    }
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(bgmGain);
      src.onended = () => {
        if (bgmSource === src) bgmSource = null;
        try {
          src.disconnect();
        } catch (_) {}
      };
      src.start(0);
      bgmSource = src;
    } catch (_) {
      bgmSource = null;
    }
  }

  function tryStartBgm() {
    startPrefetch();
    bgmWantPlay = true;
    if (paused || !unlocked) return;
    const ctx = ensureContext();
    if (!ctx) return;
    resumeContext();
    startBgmSource();
  }

  function duckBgm(event) {
    if (paused || !audioCtx || !bgmGain || !bgmSource) return;
    const spec = DUCK[event];
    if (!spec) return;
    const [ratio, holdSec] = spec;
    const now = audioCtx.currentTime;
    const g = bgmGain.gain;
    try {
      g.cancelScheduledValues(now);
      g.setTargetAtTime(BGM_BASE_VOL * ratio, now, 0.03);
      g.setTargetAtTime(BGM_BASE_VOL, now + holdSec, 0.18);
    } catch (_) {}
    if (duckRestoreTimer !== null) {
      clearTimeout(duckRestoreTimer);
      duckRestoreTimer = null;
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

  function playRaw(key, volScale = 1, delaySec = 0) {
    if (!unlocked || paused || activeVoices >= MAX_ACTIVE_VOICES) return;
    const spec = TRACKS[key];
    if (!spec || !audioCtx) return;
    const buf = decodedBuffers[key];
    if (!buf) {
      decodeKey(key);
      return;
    }
    try {
      const src = audioCtx.createBufferSource();
      const gain = audioCtx.createGain();
      src.buffer = buf;
      gain.gain.value = Math.max(0, Math.min(1, spec.vol * volScale));
      src.connect(gain);
      gain.connect(audioCtx.destination);
      activeVoices += 1;
      src.onended = () => {
        activeVoices = Math.max(0, activeVoices - 1);
        try {
          src.disconnect();
          gain.disconnect();
        } catch (_) {}
      };
      const startAt = delaySec > 0 ? audioCtx.currentTime + delaySec : 0;
      src.start(startAt);
    } catch (_) {}
  }

  function unlock() {
    startPrefetch();
    unlocked = true;
    const ctx = ensureContext();
    if (!ctx) return;
    resumeContext();
    if (bgmWantPlay && !paused) startBgmSource();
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
    if (combo >= 3) {
      if (admit('crackleHeavy', 360)) {
        playRaw('crackle', Math.min(1.0, 0.85 * volScale), 0.12);
      }
    } else if (admit('crackle', 420)) {
      playRaw('crackleSmall', 0.85 * volScale, 0.145);
    }
  }

  function playSuperBoom() {
    if (!unlocked || paused) return;
    duckBgm('finale');
    playRaw(variation('burst', 2), 1.0);
    playRaw('crackle', 1.0, 0.115);
    playRaw('chime', 1.0, 0.115);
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
    playRaw('crackle', 0.95, 0.22);
  }

  function pauseAll() {
    paused = true;
    const lpKeys = Object.keys(lastPlayed);
    for (let i = 0; i < lpKeys.length; i++) delete lastPlayed[lpKeys[i]];
    if (duckRestoreTimer !== null) {
      clearTimeout(duckRestoreTimer);
      duckRestoreTimer = null;
    }
    if (audioCtx && audioCtx.state === 'running') {
      try {
        const p = audioCtx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }

  function resumeAll() {
    paused = false;
    if (!unlocked || !audioCtx) return;
    resumeContext();
    if (bgmWantPlay) startBgmSource();
  }

  // 页面加载即后台预抓取 MP3 二进制，降低首次点击到出声的延迟
  startPrefetch();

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
