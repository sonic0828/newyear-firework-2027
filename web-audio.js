// 独立网页版音频播放器：支持 3 首原创无缝循环新年 BGM（每次随机播 1 首 + 自由切换/静音），
// 使用 Firework_Simulator 真实烟花音效与动态平滑混音，
// 并经 Web Audio Buffer 混音输出 MediaStreamDestination 供「录 10 秒视频」录制完整带配乐成片。
// 仅存在于 web-site/，绝不进入抖音小站工程 fireworks/。

export const BGM_TRACKS = [
  { key: 'bgm_festive', name: '灯火迎春', desc: '新国风 · 民乐合奏', src: 'assets/audio/bgm_festive.mp3', vol: 0.34 },
  { key: 'bgm_starlight', name: '天台星夜', desc: 'City Pop · 吉他律动', src: 'assets/audio/bgm_starlight.mp3', vol: 0.34 },
  { key: 'bgm_gala', name: '烟花盛典', desc: '跨年庆典 · 铜管齐奏', src: 'assets/audio/bgm_gala.mp3', vol: 0.34 },
];

const SFX_TRACKS = {
  lift1_short: { src: 'assets/audio/lift1-short.mp3', vol: 0.81 },
  lift2_short: { src: 'assets/audio/lift2-short.mp3', vol: 0.80 },
  lift3_short: { src: 'assets/audio/lift3-short.mp3', vol: 0.81 },
  lift1_long: { src: 'assets/audio/lift1-long.mp3', vol: 0.81 },
  lift2_long: { src: 'assets/audio/lift2-long.mp3', vol: 0.80 },
  lift3_long: { src: 'assets/audio/lift3-long.mp3', vol: 0.81 },
  burst1: { src: 'assets/audio/burst1.mp3', vol: 0.76 },
  burst2: { src: 'assets/audio/burst2.mp3', vol: 0.76 },
  small1: { src: 'assets/audio/burst-sm-1.mp3', vol: 0.40 },
  small2: { src: 'assets/audio/burst-sm-2.mp3', vol: 0.47 },
  crackle: { src: 'assets/audio/crackle1.mp3', vol: 0.16 },
  crackleSmall: { src: 'assets/audio/crackle-sm-1.mp3', vol: 0.20 },
  finale: { src: 'detail/assets/audio/finale.mp3', vol: 0.80 },
  stamp_chime: { src: 'detail/assets/audio/stamp_chime.mp3', vol: 0.35 },
};

// [配乐保留比例，保持毫秒数]。不同事件各自计时，弱事件不会覆盖终章。
const DUCK = {
  lift: [0.93, 180],
  small: [0.90, 195],
  burst: [0.79, 355],
  finale: [0.60, 950],
};

export function createWebAudio() {
  let ctx = null;
  let dest = null;
  let sfxLoaded = false;
  let sfxLoading = false;
  let unlocked = false;
  let suspended = false;
  let bgmMuted = false;
  let currentBgmIdx = Math.floor(Math.random() * BGM_TRACKS.length);
  let activeBgmKey = '';
  let bgmSource = null;
  let bgmGain = null;
  let duckTimer = null;
  const heldUntil = Object.create(null);
  let mix = 1;
  let lastMixAt = 0;
  const buffers = Object.create(null);
  const bgmLoading = Object.create(null);
  const lastVariant = Object.create(null);
  const lastPlayed = Object.create(null);

  function variation(group, count) {
    const last = lastVariant[group];
    let n = 1 + Math.floor(Math.random() * (last ? count - 1 : count));
    if (last && n >= last) n++;
    lastVariant[group] = n;
    return group + n;
  }

  function admit(group, interval) {
    if (!unlocked || suspended) return false;
    const now = Date.now();
    const elapsed = now - lastPlayed[group];
    if (elapsed >= 0 && elapsed < interval) return false;
    lastPlayed[group] = now;
    return true;
  }

  function currentBgmSpec() {
    return BGM_TRACKS[currentBgmIdx] || BGM_TRACKS[0];
  }

  function ensureContext() {
    if (ctx) {
      if (!suspended && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      dest = ctx.createMediaStreamDestination();
    } catch (_) {
      ctx = null;
    }
    return ctx;
  }

  async function ensureBufferLoaded(key, src) {
    if (buffers[key]) return buffers[key];
    if (bgmLoading[key]) return bgmLoading[key];
    const ac = ensureContext();
    if (!ac) return null;
    bgmLoading[key] = (async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await ac.decodeAudioData(arr);
        buffers[key] = buf;
        return buf;
      } catch (_) {
        return null;
      } finally {
        delete bgmLoading[key];
      }
    })();
    return bgmLoading[key];
  }

  function resetDuck() {
    if (duckTimer !== null) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
    for (const name of Object.keys(heldUntil)) delete heldUntil[name];
    mix = 1;
  }

  function stopBgm() {
    resetDuck();
    if (bgmSource) {
      try {
        bgmSource.stop();
        bgmSource.disconnect();
      } catch (_) {}
      bgmSource = null;
    }
    if (bgmGain) {
      try {
        bgmGain.disconnect();
      } catch (_) {}
      bgmGain = null;
    }
    activeBgmKey = '';
  }

  function stepMix() {
    const now = Date.now();
    const dt = Math.max(1, now - lastMixAt);
    lastMixAt = now;
    let target = 1;
    for (const name of Object.keys(heldUntil)) {
      if (now >= heldUntil[name]) delete heldUntil[name];
      else target = Math.min(target, DUCK[name][0]);
    }
    const tau = target < mix ? 30 : 180;
    mix += (target - mix) * (1 - Math.exp(-dt / tau));
    if (Math.abs(mix - target) < 0.001) mix = target;
    if (bgmGain) {
      try {
        bgmGain.gain.value = currentBgmSpec().vol * mix;
      } catch (_) {}
    }
    duckTimer = mix < 1 ? setTimeout(stepMix, 20) : null;
  }

  function duckBgm(event) {
    if (!DUCK[event] || !bgmGain || !ctx || bgmMuted || suspended) return;
    const now = Date.now();
    heldUntil[event] = now + DUCK[event][1];
    if (duckTimer === null) {
      lastMixAt = now - 10;
      stepMix();
    }
  }

  async function startBgmIfReady() {
    if (!unlocked || suspended || bgmMuted) return;
    const spec = currentBgmSpec();
    const ac = ensureContext();
    if (!ac) return;
    if (!buffers[spec.key]) {
      await ensureBufferLoaded(spec.key, spec.src);
    }
    // 异步解码期间若已切换/静音/切后台，放弃播放旧曲
    const latestSpec = currentBgmSpec();
    if (!unlocked || suspended || bgmMuted || latestSpec.key !== spec.key || !buffers[spec.key]) return;
    if (bgmSource && activeBgmKey === spec.key) {
      if (bgmGain) {
        try {
          bgmGain.gain.value = spec.vol * mix;
        } catch (_) {}
      }
      return;
    }
    stopBgm();
    try {
      const src = ac.createBufferSource();
      src.buffer = buffers[spec.key];
      src.loop = true;
      const gain = ac.createGain();
      gain.gain.value = spec.vol * mix;
      src.connect(gain);
      gain.connect(ac.destination);
      if (dest) gain.connect(dest);
      src.start(0);
      bgmSource = src;
      bgmGain = gain;
      activeBgmKey = spec.key;
    } catch (_) {}
  }

  async function preload() {
    if (sfxLoaded || sfxLoading) return;
    const ac = ensureContext();
    if (!ac) return;
    sfxLoading = true;
    const activeSpec = currentBgmSpec();
    await Promise.all([
      ensureBufferLoaded(activeSpec.key, activeSpec.src),
      ...Object.keys(SFX_TRACKS).map((k) => ensureBufferLoaded(k, SFX_TRACKS[k].src)),
    ]);
    sfxLoaded = true;
    sfxLoading = false;
    void startBgmIfReady();
    // 空闲时顺手预热其余 2 首 BGM，切歌瞬开无延迟
    BGM_TRACKS.forEach((t) => {
      if (!buffers[t.key]) void ensureBufferLoaded(t.key, t.src);
    });
  }

  function unlock() {
    unlocked = true;
    const ac = ensureContext();
    if (ac && !suspended && ac.state === 'suspended') ac.resume().catch(() => {});
    if (sfxLoaded) void startBgmIfReady();
    else void preload();
  }

  function play(key, volScale = 1) {
    const ac = ensureContext();
    if (!ac || suspended || !buffers[key]) return;
    if (key === 'finale') duckBgm('finale');
    try {
      const src = ac.createBufferSource();
      src.buffer = buffers[key];
      const gain = ac.createGain();
      gain.gain.value = Math.max(0, Math.min(1, (SFX_TRACKS[key]?.vol || 0.6) * volScale));
      src.connect(gain);
      gain.connect(ac.destination);
      if (dest) gain.connect(dest);
      src.start(0);
    } catch (_) {}
  }

  function playLaunch(duration, volScale = 1) {
    const rapid = Date.now() - lastPlayed.lift < 250;
    if (!admit('lift', 65)) return;
    duckBgm('lift');
    play(variation('lift', 3) + (duration < 0.49 ? '_short' : '_long'), volScale * (rapid ? 0.68 : 1));
  }

  function playBoom(volScale = 1, style = '') {
    const rapid = Date.now() - lastPlayed.burst < 300;
    if (!admit('burst', 70)) return;
    duckBgm('burst');
    const weight = style === 'heart' ? 0.75 : style === 'ring' ? 0.9 : 1;
    play(variation('burst', 2), weight * volScale * (rapid ? 0.72 : 1));
  }

  function playSmall(volScale = 1) {
    if (!admit('small', 155)) return;
    duckBgm('small');
    play(variation('small', 2), volScale);
  }

  function playTail(style, power = 1) {
    if (style === 'floral') return playSmall(0.8 * power);
    if (style === 'crackle') {
      if (admit('crackle', 440)) play('crackle', power);
    } else if (admit('fine', 490)) {
      play('crackleSmall', (style === 'willow' ? 0.6 : 0.94) * power);
    }
  }

  function selectBgm(idx) {
    const safeIdx = ((idx % BGM_TRACKS.length) + BGM_TRACKS.length) % BGM_TRACKS.length;
    currentBgmIdx = safeIdx;
    bgmMuted = false;
    unlocked = true;
    ensureContext();
    void startBgmIfReady();
    return currentBgmSpec();
  }

  function setBgmMuted(flag) {
    bgmMuted = !!flag;
    if (bgmMuted) {
      stopBgm();
    } else {
      unlocked = true;
      void startBgmIfReady();
    }
    return bgmMuted;
  }

  function toggleBgm() {
    return setBgmMuted(!bgmMuted);
  }

  function isBgmMuted() {
    return bgmMuted;
  }

  function getBgmList() {
    return BGM_TRACKS;
  }

  function getCurrentBgmIndex() {
    return currentBgmIdx;
  }

  function getCurrentBgm() {
    return currentBgmSpec();
  }

  function setSuspended(flag) {
    suspended = !!flag;
    if (suspended) {
      Object.keys(lastPlayed).forEach((group) => delete lastPlayed[group]);
      resetDuck();
      if (ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      }
    } else if (unlocked) {
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      void startBgmIfReady();
    }
  }

  function getAudioTracks() {
    ensureContext();
    return dest && dest.stream ? dest.stream.getAudioTracks() : [];
  }

  return {
    unlock,
    preload,
    play,
    playBoom,
    playLaunch,
    playSmall,
    playTail,
    selectBgm,
    setBgmMuted,
    toggleBgm,
    isBgmMuted,
    getBgmList,
    getCurrentBgmIndex,
    getCurrentBgm,
    setSuspended,
    getAudioTracks,
  };
}
