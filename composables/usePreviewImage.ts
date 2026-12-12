import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useSettingsStore } from '~/stores/settings';
import type { ExrLayer } from '~/types/electron';
import { isExr, isViewable } from '~/utils/renderOutputs';

/**
 * The picture in the preview: single frames, and playing a sequence. Pictures are decoded before they are shown, so
 * the one on screen stays until the next is ready.
 *
 * While the window is minimised or covered nothing is read: nobody sees it, the computer may be rendering, and
 * Chromium doesn't decode pictures of a hidden page, so every new frame would wait in memory.
 */

export interface PreviewSource {
  /** What the pictures belong to (job + output): a late picture of another source is dropped */
  id: string;
  frames: number[];
  file: (frame: number) => string;
  /** Colour space the application wrote the files in */
  hint?: string;
  fps: number;
}

export interface Picture {
  src: string;
  path: string;
  /** Size of the frame itself; pictures for playback are smaller */
  width: number;
  height: number;
  layer?: string;
  layers?: ExrLayer[];
  kind?: ExrLayer['kind'];
  space?: { label: string; how: string } | null;
  empty?: boolean;
}

const PLAYBACK_SIZE = 1280;
const PLAYBACK_AHEAD = 6;                     // frames read in advance
const PLAYBACK_CACHE_CHARS = 200 * 1024 * 1024;

export function usePreviewImage(source: () => PreviewSource | null, frame: () => number | null) {
  const settings = useSettingsStore();
  const api = () => (window as any).electronAPI;

  const picture = shallowRef<Picture | null>(null);
  const error = ref<{ path: string; message: string } | null>(null);
  const loading = ref(false);
  /** Layer picked in the menu; null: the main picture */
  const layer = ref<string | null>(null);

  // Everything besides the file that changes the picture
  const look = computed(() => JSON.stringify([layer.value ?? '', settings.previewAces, settings.previewUntagged]));

  async function read(path: string, hint: string | undefined, { maxSize = 0, group = '' } = {}): Promise<Picture | null> {
    if (!isViewable(path)) throw new Error('This file format can\'t be shown here.');
    const result = isExr(path)
      ? await api().readExrLayer({
        exrPath: path, layer: layer.value ?? '', aces: settings.previewAces, untagged: settings.previewUntagged, hint, maxSize, group,
      })
      : await api().readImage(path, { maxSize });
    if (result?.superseded) return null;
    if (!result?.success) throw new Error(result?.error || 'The file could not be read.');
    const image = new Image();
    image.src = result.data;
    await image.decode();
    return {
      src: result.data, path,
      width: result.width || image.naturalWidth, height: result.height || image.naturalHeight,
      layer: result.layer, layers: result.layers, kind: result.kind, space: result.space, empty: result.empty,
    };
  }

  // ============================================================ single frames

  let lastRequest = 0;
  let shownRequest = 0;   // pictures may arrive out of order: an older one never replaces a newer one
  let shownKey: string | null = null;   // what the picture (or the error) on screen was read for
  let loadingTimer: ReturnType<typeof setTimeout> | undefined;

  const hidden = ref(document.hidden);
  const onVisibility = () => { hidden.value = document.hidden; };
  document.addEventListener('visibilitychange', onVisibility);

  const stillKey = computed(() => {
    const from = source();
    const at = frame();
    if (playing.value || !settings.showPreview || !from || at === null) return null;
    return JSON.stringify([from.id, from.file(at), look.value]);
  });

  async function showStill() {
    const request = ++lastRequest;
    const from = source();
    const at = frame();
    clearTimeout(loadingTimer);
    if (stillKey.value === null || !from || at === null) {
      loading.value = false;
      if (!playing.value) {
        shownRequest = request;
        shownKey = null;
        picture.value = null;
        error.value = null;
      }
      return;
    }
    const key = stillKey.value;
    if (hidden.value || key === shownKey) {
      loading.value = false;
      if (key === shownKey) shownRequest = request;   // (else: read when the window is seen again)
      return;
    }
    const path = from.file(at);
    const wanted = look.value;
    // A render may write frames faster than they can be read: each one that arrives is shown, also when the
    // next one is already on its way
    const isCurrent = () => request > shownRequest && !playing.value && settings.showPreview && source()?.id === from.id && look.value === wanted;
    loadingTimer = setTimeout(() => { loading.value = true; }, 200);
    try {
      const next = await read(path, from.hint, { group: 'still' });
      if (next && isCurrent()) {
        shownRequest = request;
        shownKey = key;
        picture.value = next;
        error.value = null;
      }
    } catch (e: any) {
      if (request === lastRequest && isCurrent()) {
        shownRequest = request;
        shownKey = key;
        picture.value = null;
        error.value = { path, message: e?.message || String(e) };
      }
    }
    if (request === lastRequest) {
      clearTimeout(loadingTimer);
      loading.value = false;
    }
  }

  // ============================================================ playing the sequence

  const playing = ref(false);
  const playFrame = ref<number | null>(null);
  /** Frames per second reached, when files can't be read fast enough (the first time round) */
  const playRate = ref<number | null>(null);
  let playRun = 0;

  const cache = new Map<string, { picture: Promise<Picture | null>; chars: number }>();
  let cacheChars = 0;

  function cached(from: PreviewSource, at: number): Promise<Picture | null> {
    const path = from.file(at);
    const key = `${look.value}|${path}`;
    let entry = cache.get(key);
    if (!entry) {
      const added = { picture: read(path, from.hint, { maxSize: PLAYBACK_SIZE }).catch(() => null), chars: 0 };
      added.picture.then((p) => {
        if (cache.get(key) !== added) return;
        if (!p) { cache.delete(key); return; }   // (tried again the next time round)
        added.chars = p.src.length;
        cacheChars += added.chars;
      });
      entry = added;
    }
    cache.delete(key);
    cache.set(key, entry);
    for (const [old, { chars }] of cache) {
      if (cacheChars <= PLAYBACK_CACHE_CHARS || old === key) break;
      cache.delete(old);
      cacheChars -= chars;
    }
    return entry.picture;
  }

  function clearCache() {
    cache.clear();
    cacheChars = 0;
  }

  async function play() {
    const start = source();
    if (!start || start.frames.length < 2) return;
    const run = ++playRun;
    playing.value = true;
    playRate.value = null;
    let index = Math.max(0, start.frames.indexOf(frame() ?? start.frames[0]));
    if (index === start.frames.length - 1) index = 0;
    let due = performance.now();
    let shownAt: number[] = [];

    while (run === playRun) {
      const from = source();   // frames may be added while it plays
      if (!from || from.id !== start.id || !settings.showPreview || from.frames.length < 2) break;
      if (index >= from.frames.length) { index = 0; shownAt = []; }
      const at = from.frames[index];
      for (let i = 1; i <= PLAYBACK_AHEAD; i++) cached(from, from.frames[(index + i) % from.frames.length]);
      const next = await cached(from, at);
      const wait = due - performance.now();
      // (also after a frame that can't be read, so a folder that is gone doesn't turn this into a busy loop)
      await new Promise((resolve) => { setTimeout(resolve, Math.max(next ? 0 : 20, wait)); });
      if (run !== playRun) return;

      playFrame.value = at;
      if (next) {
        shownKey = null;
        picture.value = next;
        error.value = null;
      }
      // Every frame is shown: when reading can't keep up the sequence plays slower instead of skipping
      const now = performance.now();
      const interval = 1000 / (from.fps || 24);
      due = Math.max(due + interval, now);
      shownAt = [...shownAt.slice(-12), now];
      const rate = shownAt.length > 6 ? ((shownAt.length - 1) * 1000) / (now - shownAt[0]) : null;
      playRate.value = rate !== null && rate < from.fps * 0.9 ? Math.max(1, Math.round(rate)) : null;
      index++;
    }
    if (run === playRun) stop();
  }

  function stop() {
    playRun++;
    playing.value = false;
    playRate.value = null;
  }

  watch([stillKey, hidden], showStill, { immediate: true });
  watch(() => source()?.id, () => {
    stop();
    clearCache();
  });

  onUnmounted(() => {
    stop();
    clearTimeout(loadingTimer);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  return { picture, error, loading, layer, playing, playFrame, playRate, play, stop };
}
