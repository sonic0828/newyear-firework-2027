// 独立网页版音频播放器：支持 3 首原创无缝循环新年 BGM（每次随机播 1 首 + 自由切换/静音），
// 并经 Web Audio Buffer 混音输出 MediaStreamDestination 供「录 10 秒视频」录制完整带配乐成片。
// 仅存在于 web-site/，绝不进入抖音小站工程 fireworks/。

export const BGM_TRACKS = [
  { key: 'bgm_festive', name: '灯火迎春', desc: '欢快五声 · 古筝钟琴', src: 'assets/audio/bgm_festive.mp3', vol: 0.24 },
  { key: 'bgm_starlight', name: '天台星夜', desc: '温柔治愈 · 八音盒暖琴', src: 'assets/audio/bgm_starlight.mp3', vol: 0.26 },
  { key: 'bgm_gala', name: '烟花盛典', desc: '热烈庆典 · 编钟欢鼓', src: 'assets/audio/bgm_gala.mp3', vol: 0.23 },
];

const SFX_TRACKS = {
  launch: { src: 'assets/audio/launch.mp3', vol: 0.48 },
  launch_whistle: { src: 'assets/audio/launch_whistle.mp3', vol: 0.42 },
  fade_pop: { src: 'assets/audio/fade_pop.mp3', vol: 0.56 },
  boom_1: { src: 'assets/audio/boom_1.mp3', vol: 0.80 },
  boom_2: { src: 'assets/audio/boom_2.mp3', vol: 0.76 },
  crackle: { src: 'assets/audio/crackle.mp3', vol: 0.48 },
  finale: { src: 'detail/assets/audio/finale.mp3', vol: 0.82 },
  stamp_chime: { src: 'detail/assets/audio/stamp_chime.mp3', vol: 0.74 },
};

const BGM_DUCK_RATIO = 0.58;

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
  const buffers = Object.create(null);
  const bgmLoading = Object.create(null);
  let boomToggle = 0;
  let launchToggle = 0;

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

  function stopBgm() {
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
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
          bgmGain.gain.setTargetAtTime(spec.vol, ac.currentTime, 0.08);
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
      gain.gain.value = spec.vol;
      src.connect(gain);
      gain.connect(ac.destination);
      if (dest) gain.connect(dest);
      src.start(0);
      bgmSource = src;
      bgmGain = gain;
      activeBgmKey = spec.key;
    } catch (_) {}
  }

  function duckBgm(ms = 750) {
    if (!bgmGain || !ctx || bgmMuted || suspended) return;
    const baseVol = currentBgmSpec().vol;
    try {
      bgmGain.gain.setTargetAtTime(baseVol * BGM_DUCK_RATIO, ctx.currentTime, 0.04);
    } catch (_) {}
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(() => {
      duckTimer = null;
      if (bgmGain && ctx && !bgmMuted && !suspended) {
        try {
          bgmGain.gain.setTargetAtTime(currentBgmSpec().vol, ctx.currentTime, 0.14);
        } catch (_) {}
      }
    }, ms);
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
    if (key === 'finale') duckBgm(1600);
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

  function playBoom(volScale = 1) {
    duckBgm(750);
    boomToggle = (boomToggle + 1) % 2;
    play(boomToggle === 0 ? 'boom_1' : 'boom_2', volScale);
  }

  function playLaunch(volScale = 1) {
    launchToggle = (launchToggle + 1) % 2;
    play(launchToggle === 0 ? 'launch' : 'launch_whistle', volScale);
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
