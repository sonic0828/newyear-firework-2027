// 独立网页版音频播放器：支持 Web Audio Buffer 混音输出 MediaStreamDestination，便于录制带声音+BGM的 10 秒视频。
// 仅存在于 web-site/，绝不进入抖音小站工程 fireworks/。

const TRACKS = {
  launch: { src: 'assets/audio/launch.mp3', vol: 0.48 },
  launch_whistle: { src: 'assets/audio/launch_whistle.mp3', vol: 0.42 },
  fade_pop: { src: 'assets/audio/fade_pop.mp3', vol: 0.56 },
  boom_1: { src: 'assets/audio/boom_1.mp3', vol: 0.80 },
  boom_2: { src: 'assets/audio/boom_2.mp3', vol: 0.76 },
  crackle: { src: 'assets/audio/crackle.mp3', vol: 0.48 },
  finale: { src: 'detail/assets/audio/finale.mp3', vol: 0.82 },
  stamp_chime: { src: 'detail/assets/audio/stamp_chime.mp3', vol: 0.74 },
  bgm_festive: { src: 'assets/audio/bgm_festive.mp3', vol: 0.24 },
};

const BGM_BASE_VOL = 0.24;
const BGM_DUCK_VOL = 0.14;

export function createWebAudio() {
  let ctx = null;
  let dest = null;
  let loaded = false;
  let loading = false;
  let unlocked = false;
  let suspended = false;
  let bgmMuted = false;
  let bgmSource = null;
  let bgmGain = null;
  let duckTimer = null;
  const buffers = Object.create(null);
  let boomToggle = 0;
  let launchToggle = 0;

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

  function startBgmIfReady() {
    if (!unlocked || suspended || bgmMuted || !ctx || !buffers.bgm_festive) return;
    if (bgmSource) {
      if (bgmGain) {
        try {
          bgmGain.gain.setTargetAtTime(BGM_BASE_VOL, ctx.currentTime, 0.08);
        } catch (_) {}
      }
      return;
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffers.bgm_festive;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = BGM_BASE_VOL;
      src.connect(gain);
      gain.connect(ctx.destination);
      if (dest) gain.connect(dest);
      src.start(0);
      bgmSource = src;
      bgmGain = gain;
    } catch (_) {}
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
  }

  function duckBgm(ms = 750) {
    if (!bgmGain || !ctx || bgmMuted || suspended) return;
    try {
      bgmGain.gain.setTargetAtTime(BGM_DUCK_VOL, ctx.currentTime, 0.04);
    } catch (_) {}
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(() => {
      duckTimer = null;
      if (bgmGain && ctx && !bgmMuted && !suspended) {
        try {
          bgmGain.gain.setTargetAtTime(BGM_BASE_VOL, ctx.currentTime, 0.14);
        } catch (_) {}
      }
    }, ms);
  }

  async function preload() {
    if (loaded || loading) return;
    const ac = ensureContext();
    if (!ac) return;
    loading = true;
    await Promise.all(
      Object.keys(TRACKS).map(async (k) => {
        try {
          const res = await fetch(TRACKS[k].src);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          buffers[k] = await ac.decodeAudioData(arr);
        } catch (_) {}
      })
    );
    loaded = true;
    loading = false;
    startBgmIfReady();
  }

  function unlock() {
    unlocked = true;
    const ac = ensureContext();
    if (ac && !suspended && ac.state === 'suspended') ac.resume().catch(() => {});
    if (loaded) startBgmIfReady();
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
      gain.gain.value = Math.max(0, Math.min(1, (TRACKS[key]?.vol || 0.6) * volScale));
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

  function toggleBgm() {
    bgmMuted = !bgmMuted;
    if (bgmMuted) {
      stopBgm();
    } else {
      unlock();
      startBgmIfReady();
    }
    return bgmMuted;
  }

  function isBgmMuted() {
    return bgmMuted;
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
      startBgmIfReady();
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
    toggleBgm,
    isBgmMuted,
    setSuspended,
    getAudioTracks,
  };
}
