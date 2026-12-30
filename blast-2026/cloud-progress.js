const LOCAL_STORAGE_KEY = 'blast-2026-worries-v2';
const WEB_DEBOUNCE_MS = 2000;

function isWebStandalone() {
  return typeof tt === 'undefined';
}

// 同一玩家、同一作品的互动内容实例共用一份云档；独立网页端降级至 localStorage 持久化（2s 尾防抖 + 退后台/关闭时落盘）。
export function createCloudProgress(snapshot, restore) {
  const interval = 3000;
  let loaded = false;
  let loading = false;
  let saving = false;
  let dirty = false;
  let nextRead = 0;
  let nextWrite = 0;
  let timer = null;
  let retryDelay = interval;
  let savedText = null;
  let flushBound = false;

  function flushWebSync() {
    if (!isWebStandalone() || !loaded || !dirty) return;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      const text = JSON.stringify(snapshot());
      if (text !== savedText) {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, text);
        savedText = text;
      }
      dirty = false;
    } catch (_) {}
  }

  function bindWebFlushOnce() {
    if (flushBound || !isWebStandalone() || typeof window === 'undefined') return;
    flushBound = true;
    window.addEventListener('pagehide', flushWebSync);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) flushWebSync();
      });
    }
  }

  function schedule() {
    if (!loaded || !dirty || saving || timer !== null) return;
    if (isWebStandalone()) {
      timer = setTimeout(save, WEB_DEBOUNCE_MS);
    } else {
      timer = setTimeout(save, Math.max(0, nextWrite - performance.now()));
    }
  }

  async function save() {
    timer = null;
    saving = true;
    try {
      const text = JSON.stringify(snapshot());
      if (text !== savedText) {
        if (isWebStandalone()) {
          try {
            window.localStorage.setItem(LOCAL_STORAGE_KEY, text);
          } catch (_) {}
          savedText = text;
        } else {
          const result = await dy.saveArchive(text);
          if (!result.ok) throw new Error(result.message);
          savedText = text;
          nextWrite = performance.now() + interval;
        }
      }
      // 请求在途时玩家仍可继续操作。只确认已提交的那份快照。
      dirty = JSON.stringify(snapshot()) !== savedText;
      retryDelay = interval;
    } catch (error) {
      console.warn('[云存档] 保存失败，将重试', error);
      nextWrite = performance.now() + retryDelay;
      retryDelay = Math.min(60000, retryDelay * 2);
    } finally {
      saving = false;
      schedule();
    }
  }

  async function start() {
    bindWebFlushOnce();
    if (loaded || loading || performance.now() < nextRead) return;
    loading = true;
    try {
      if (isWebStandalone()) {
        try {
          const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
          if (raw) {
            restore(JSON.parse(raw));
            savedText = raw;
          }
        } catch (_) {}
        loaded = true;
        schedule();
      } else {
        const result = await dy.loadArchive();
        if (!result.ok) throw new Error(result.message);
        if (result.exist) {
          restore(JSON.parse(result.archive));
          savedText = result.archive;
        }
        loaded = true;
        schedule();
      }
    } catch (error) {
      console.warn('[云存档] 暂时无法恢复进度', error);
    } finally {
      nextRead = performance.now() + interval;
      loading = false;
    }
  }

  function changed() {
    dirty = true;
    if (loaded) {
      if (isWebStandalone()) {
        // 连续轰炸时持续重置 2s 尾防抖定时器，避免同步 StorageManager IPC 卡帧
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(save, WEB_DEBOUNCE_MS);
      } else {
        schedule();
      }
    } else {
      void start();
    }
  }

  return { start, changed };
}

// 最高分可直接按较大值合并，包括云档返回前刚刚完成的一局。
export function createBestScore(onRestore) {
  let best = 0;
  const cloud = createCloudProgress(() => ({ best }), record => {
    if (!Number.isSafeInteger(record?.best) || record.best < 0) throw new Error('无效的最高分');
    if (record.best > best) {
      best = record.best;
      onRestore?.();
    }
  });
  return {
    get best() { return best; },
    start: cloud.start,
    record(score) {
      if (!Number.isSafeInteger(score) || score <= best) return;
      best = score;
      cloud.changed();
    },
  };
}
