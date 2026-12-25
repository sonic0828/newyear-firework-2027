// 独立网页版音频播放器：支持 Web Audio Buffer 混音输出 MediaStreamDestination，便于录制带声音的 10 秒视频。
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
};

export function createWebAudio() {
  let ctx = null;
  let dest = null;
  let loaded = false;
  let loading = false;
  const buffers = Object.create(null);
  let boomToggle = 0;
  let launchToggle = 0;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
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
  }

  function unlock() {
    const ac = ensureContext();
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    void preload();
  }

  function play(key, volScale = 1) {
    const ac = ensureContext();
    if (!ac || !buffers[key]) return;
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
    boomToggle = (boomToggle + 1) % 2;
    play(boomToggle === 0 ? 'boom_1' : 'boom_2', volScale);
  }

  function playLaunch(volScale = 1) {
    launchToggle = (launchToggle + 1) % 2;
    play(launchToggle === 0 ? 'launch' : 'launch_whistle', volScale);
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
    getAudioTracks,
  };
}
