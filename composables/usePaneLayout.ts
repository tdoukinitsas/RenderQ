import { computed, reactive, ref, watch, type CSSProperties } from 'vue';
import type { IconName } from '~/utils/icons';

/**
 * The three panes (queue on the left; preview above the system monitor on the right): which ones are shown, how the
 * space is shared, the splitters between them, and remembering it all. A hidden pane becomes a labelled bar; at
 * least one pane is always shown. Sizes are fractions, so the proportions survive a window resize.
 */

export type PaneId = 'queue' | 'preview' | 'monitor';

export const PANES: { id: PaneId; label: string; icon: IconName }[] = [
  { id: 'queue', label: 'Queue', icon: 'format_list_bulleted' },
  { id: 'preview', label: 'Preview', icon: 'image' },
  { id: 'monitor', label: 'Monitor', icon: 'monitoring' },
];

export const MONITOR_TABS = ['Bars', 'Graph', 'Processes', 'Log'] as const;
export type MonitorTab = typeof MONITOR_TABS[number];
export const GRAPH_DURATIONS = [30, 60, 300, 600, 1800, 3600];

const HANDLE = 10;              // splitter width (.splitter)
const MIN_PANE_WIDTH = 300;
const MIN_PREVIEW_HEIGHT = 140;
const MIN_MONITOR_HEIGHT = 100;
const SNAP = 80;                // dragging a pane smaller than this hides it
const DEFAULT_QUEUE_RATIO = 1 / 3;
const FALLBACK_MONITOR_HEIGHT = 340;
const STORAGE_KEY = 'renderq.layout.v2';
const OLD_STORAGE_KEY = 'renderq.layout.v1';

const shown = reactive<Record<PaneId, boolean>>({ queue: true, preview: true, monitor: true });
const queueRatio = ref(DEFAULT_QUEUE_RATIO);   // queue width / width of both sides
const previewRatio = ref(0.6);                 // preview height / height of both panes
const monitorTab = ref<MonitorTab>('Bars');
const graphDuration = ref(60);
const dragging = ref<'x' | 'y' | null>(null);

const panesRef = ref<HTMLElement | null>(null);
const columnRef = ref<HTMLElement | null>(null);

// What the right side showed before it was dragged away
let lastRight = { preview: true, monitor: true };
// Height the monitor needs for its four bars; registered by the monitor pane
let measureMonitor: () => number = () => 0;

const rightShown = computed(() => shown.preview || shown.monitor);
const isLastPane = (id: PaneId) => shown[id] && PANES.filter(p => shown[p.id]).length === 1;

function setPane(id: PaneId, visible: boolean) {
  if (!visible && isLastPane(id)) return;
  shown[id] = visible;
}

function setRight(visible: boolean) {
  if (visible === rightShown.value) return;
  if (visible) {
    Object.assign(shown, lastRight);
  } else {
    lastRight = { preview: shown.preview, monitor: shown.monitor };
    shown.queue = true;
    shown.preview = shown.monitor = false;
  }
}

// ============================================================ sizes

// flex-grow factors below 1 in total would leave space unused, so a pane that is alone takes all of it
const flex = (ratio: number, alone: boolean): CSSProperties => ({ flex: alone ? '1 1 0px' : `${ratio} 1 0px` });

const queueStyle = computed(() => flex(queueRatio.value, !rightShown.value));
const rightStyle = computed(() => flex(1 - queueRatio.value, !shown.queue));
const previewStyle = computed(() => flex(previewRatio.value, !shown.monitor));
const monitorStyle = computed(() => flex(1 - previewRatio.value, !shown.preview));

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Default split of the right side: the monitor gets just the height its four bars need */
function fitMonitor() {
  const available = (columnRef.value?.clientHeight ?? 0) - HANDLE;
  if (available <= 0) return;
  const monitor = Math.max(MIN_MONITOR_HEIGHT, measureMonitor() || FALLBACK_MONITOR_HEIGHT);
  previewRatio.value = clamp((available - monitor) / available, MIN_PREVIEW_HEIGHT / available, 1);
}

function resetX() {
  shown.queue = true;
  setRight(true);
  queueRatio.value = DEFAULT_QUEUE_RATIO;
}

function resetY() {
  shown.preview = shown.monitor = true;
  requestAnimationFrame(fitMonitor);
}

// ============================================================ dragging

function dragX(clientX: number) {
  const rect = panesRef.value?.getBoundingClientRect();
  const available = (rect?.width ?? 0) - HANDLE;
  if (!rect || available <= 0) return;
  const left = clientX - rect.left - HANDLE / 2;
  if (available - left < SNAP) { setRight(false); return; }
  setRight(true);
  shown.queue = left >= SNAP;
  if (shown.queue) queueRatio.value = clamp(left, MIN_PANE_WIDTH, available - MIN_PANE_WIDTH) / available;
}

function dragY(clientY: number) {
  const rect = columnRef.value?.getBoundingClientRect();
  const available = (rect?.height ?? 0) - HANDLE;
  if (!rect || available <= 0) return;
  const top = clientY - rect.top - HANDLE / 2;
  shown.preview = top >= SNAP;
  shown.monitor = available - top >= SNAP || !shown.preview;
  if (shown.preview && shown.monitor) {
    previewRatio.value = clamp(top, MIN_PREVIEW_HEIGHT, available - MIN_MONITOR_HEIGHT) / available;
  }
}

/** Follow the pointer until it is released. `threshold`: a press on a hidden pane's bar only drags once it moves. */
function startDrag(axis: 'x' | 'y', e: PointerEvent, threshold = 0): Promise<boolean> {
  if (e.button !== 0) return Promise.resolve(false);
  const start = { x: e.clientX, y: e.clientY };
  let moved = false;
  if (!threshold) e.preventDefault();

  return new Promise((resolve) => {
    const onMove = (ev: PointerEvent) => {
      if (!moved) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) <= threshold) return;
        moved = true;
        dragging.value = axis;
        document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';
        document.body.style.userSelect = 'none';
      }
      if (axis === 'x') dragX(ev.clientX);
      else dragY(ev.clientY);
    };
    const onUp = () => {
      dragging.value = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      resolve(moved);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

// Keyboard (window-splitter pattern): arrows move, Shift for bigger steps, Home/End go to the ends, Enter hides the
// first pane
function splitterKey(axis: 'x' | 'y', e: KeyboardEvent) {
  const el = axis === 'x' ? panesRef.value : columnRef.value;
  const available = ((axis === 'x' ? el?.clientWidth : el?.clientHeight) ?? 0) - HANDLE;
  if (available <= 0) return;
  const ratio = axis === 'x' ? queueRatio : previewRatio;
  const min = Math.min(0.5, (axis === 'x' ? MIN_PANE_WIDTH : MIN_PREVIEW_HEIGHT) / available);
  const max = 1 - Math.min(0.5, (axis === 'x' ? MIN_PANE_WIDTH : MIN_MONITOR_HEIGHT) / available);
  const step = e.shiftKey ? 0.1 : 0.02;
  const [back, forward] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  if (e.key === back) ratio.value = clamp(ratio.value - step, min, max);
  else if (e.key === forward) ratio.value = clamp(ratio.value + step, min, max);
  else if (e.key === 'Home') ratio.value = min;
  else if (e.key === 'End') ratio.value = max;
  else if (e.key === 'Enter') setPane(axis === 'x' ? 'queue' : 'preview', false);
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// ============================================================ remembering

function restore(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(OLD_STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    // version 1 had a collapsed flag for the whole right side, and one per pane in it
    const panes = saved.shown ?? {
      queue: saved.queueCollapsed !== true,
      preview: saved.previewCollapsed !== true && saved.previewMinimized !== true,
      monitor: saved.previewCollapsed !== true && saved.monitorMinimized !== true,
    };
    const isRatio = (v: unknown): v is number => typeof v === 'number' && v > 0 && v < 1;
    if (!isRatio(saved.queueRatio) || !isRatio(saved.previewRatio)) return false;
    queueRatio.value = saved.queueRatio;
    previewRatio.value = saved.previewRatio;
    if (PANES.some(p => panes[p.id] === true)) PANES.forEach((p) => { shown[p.id] = panes[p.id] === true; });
    if (MONITOR_TABS.includes(saved.monitorTab)) monitorTab.value = saved.monitorTab;
    if (GRAPH_DURATIONS.includes(saved.graphDuration)) graphDuration.value = saved.graphDuration;
    return true;
  } catch {
    return false;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function saveNow() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      shown: { ...shown },
      queueRatio: queueRatio.value,
      previewRatio: previewRatio.value,
      monitorTab: monitorTab.value,
      graphDuration: graphDuration.value,
    }));
  } catch {
    // storage unavailable: the layout just isn't remembered
  }
}

let restored: boolean | null = null;

export function usePaneLayout() {
  if (restored === null) {
    restored = restore();
    watch([() => ({ ...shown }), queueRatio, previewRatio, monitorTab, graphDuration], () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 400);
    });
  }
  return {
    shown, rightShown, monitorTab, graphDuration, dragging,
    panesRef, columnRef,
    queueStyle, rightStyle, previewStyle, monitorStyle,
    queueRatio, previewRatio,
    restored: restored as boolean,
    isLastPane, setPane,
    startDrag, splitterKey, resetX, resetY, fitMonitor,
    setMonitorMeasure: (measure: () => number) => { measureMonitor = measure; },
    saveLayout: saveNow,
  };
}
