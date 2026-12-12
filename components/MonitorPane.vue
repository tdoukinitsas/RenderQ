<template>
  <section ref="paneRef" class="pane monitor-pane" aria-labelledby="monitor-heading">
    <header ref="headerRef" class="pane-header">
      <h2 id="monitor-heading" class="pane-header__title">Monitor</h2>
      <div class="segmented" role="group" aria-label="Monitor view">
        <button v-for="tab in MONITOR_TABS" :key="tab" class="segmented__item" :aria-pressed="monitorTab === tab" @click="monitorTab = tab">{{ tab }}</button>
      </div>
      <span class="pane-header__spacer" />
      <select v-if="monitorTab === 'Graph'" v-model="graphDuration" class="select select--sm monitor-pane__select" aria-label="Time span" title="Time span of the graph">
        <option v-for="s in GRAPH_DURATIONS" :key="s" :value="s">{{ durationLabel(s) }}</option>
      </select>
      <select
        v-if="monitorTab === 'Bars'"
        class="select select--sm monitor-pane__select"
        aria-label="Update interval"
        title="How often the values are updated"
        :value="monitor.updateInterval"
        @change="monitor.setUpdateInterval(Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="ms in [250, 500, 1000, 2000]" :key="ms" :value="ms">{{ ms < 1000 ? `${ms} ms` : `${ms / 1000} s` }}</option>
      </select>
      <div class="pane-controls">
        <button class="btn btn--ghost btn--icon btn--sm" :disabled="isLastPane('monitor')" title="Hide the monitor" aria-label="Hide the monitor" @click="setPane('monitor', false)">
          <AppIcon name="minimize" :size="16" />
        </button>
      </div>
    </header>

    <!-- Bars, with their recent history when there is room -->
    <div v-if="monitorTab === 'Bars'" ref="barsRef" class="monitor-bars">
      <div v-for="s in series" :key="s.id" class="monitor-bars__item">
        <SystemMonitorGauge :label="s.label" :value="s.value" :detail="s.detail" :color="`var(--chart-${s.id})`" />
        <svg v-if="showSparklines" class="monitor-bars__history" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline :points="sparkline(s.history)" fill="none" :stroke="`var(--chart-${s.id})`" stroke-width="1.5" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
    </div>

    <!-- Graph: the legend reads the values now, or at the pointer -->
    <div v-else-if="monitorTab === 'Graph'" class="monitor-graph">
      <div class="monitor-graph__legend">
        <span v-for="(s, i) in series" :key="s.id" class="monitor-graph__key">
          <i :style="{ backgroundColor: `var(--chart-${s.id})` }" />{{ s.label }} <strong>{{ Math.round(reading.values[i] ?? 0) }}%</strong>
        </span>
        <span class="monitor-graph__time">{{ reading.label }}</span>
      </div>
      <div class="monitor-graph__plot">
        <div class="monitor-graph__y" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
        <canvas
          ref="canvasRef"
          role="img"
          :aria-label="`Usage over the last ${durationLabel(graphDuration)}: ${series.map(s => `${s.label} ${Math.round(s.value)}%`).join(', ')} now`"
          @pointermove="(e) => { pointer = e.offsetX; drawGraph(); }"
          @pointerleave="() => { pointer = null; drawGraph(); }"
        />
      </div>
      <div class="monitor-graph__x" aria-hidden="true"><span>{{ agoLabel(graphDuration) }}</span><span>{{ agoLabel(graphDuration / 2) }}</span><span>now</span></div>
    </div>

    <!-- Processes RenderQ has started -->
    <div v-else-if="monitorTab === 'Processes'" class="monitor-processes">
      <p v-if="!processes.length" class="empty-state">No render processes started yet</p>
      <template v-else>
        <div class="monitor-processes__list">
          <div
            v-for="p in processes"
            :key="p.id"
            class="process"
            :class="{ 'process--selected': selectedId === p.id }"
            :style="{ '--process-color': processColor(p.name) }"
            role="button"
            tabindex="0"
            :aria-pressed="selectedId === p.id"
            :aria-label="`${p.name}, ${p.status}: show its output`"
            @click="selectProcess(p.id)"
            @keydown.enter.self.prevent="selectProcess(p.id)"
            @keydown.space.self.prevent="selectProcess(p.id)"
          >
            <div class="process__main">
              <div class="process__name">{{ p.name }} <span>{{ p.status }}</span></div>
              <div class="process__command" :title="p.commandLine">{{ p.commandLine }}</div>
            </div>
            <button v-if="p.status === 'exited'" class="btn btn--ghost btn--icon btn--sm" title="Remove from this list" :aria-label="`Remove ${p.name} from this list`" @click.stop="discardProcess(p.id)">
              <AppIcon name="close" :size="14" />
            </button>
          </div>
        </div>
        <pre class="log" tabindex="0" aria-label="Output">{{ selectedId ? selectedLog : 'Select a process to see its output' }}</pre>
      </template>
    </div>

    <!-- RenderQ's own log, kept at its newest line unless scrolled up -->
    <pre v-else ref="logRef" class="log" tabindex="0" aria-label="RenderQ log" @scroll="logAtEnd = isAtEnd()">{{ logLines.join('\n') }}</pre>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useSystemMonitorStore } from '~/stores/systemMonitor';
import { GRAPH_DURATIONS, MONITOR_TABS, usePaneLayout } from '~/composables/usePaneLayout';
import { APPLICATION_INFO } from '~/types/applications';

const monitor = useSystemMonitorStore();
const { monitorTab, graphDuration, setPane, isLastPane, setMonitorMeasure } = usePaneLayout();
const api = () => (window as any).electronAPI;

const series = computed(() => [
  {
    id: 'cpu', label: 'CPU', value: monitor.cpuUsage, history: monitor.history.cpu,
    detail: `${monitor.cpuModel} @ ${monitor.cpuSpeed} GHz · ${monitor.cpuCores}C/${monitor.cpuThreads}T`,
  },
  {
    id: 'ram', label: 'RAM', value: monitor.memoryUsage, history: monitor.history.memory,
    detail: `${monitor.memoryUsedGB.toFixed(1)} / ${monitor.memoryTotalGB.toFixed(1)} GB · ${monitor.memoryType} @ ${monitor.memorySpeed} MHz · ${monitor.memorySlots}/${monitor.memoryTotalSlots} slots`,
  },
  { id: 'gpu', label: 'GPU', value: monitor.gpuUsage, history: monitor.history.gpu, detail: monitor.gpuName },
  {
    id: 'vram', label: 'VRAM', value: monitor.gpuVramUsage, history: monitor.history.gpuVram,
    detail: `${(monitor.gpuVramUsedMB / 1024).toFixed(1)} / ${(monitor.gpuVramTotalMB / 1024).toFixed(1)} GB`,
  },
]);

// ============================================================ bars

const paneRef = ref<HTMLElement | null>(null);
const headerRef = ref<HTMLElement | null>(null);
const barsRef = ref<HTMLElement | null>(null);
const barsHeight = ref(0);     // what the four bars need
const paneHeight = ref(0);
const SPARKLINE = 28 + 4;      // a sparkline and the gap above it

function measureBars(): number {
  const bars = barsRef.value;
  const gauges = Array.from(bars?.querySelectorAll<HTMLElement>('.gauge') ?? []);
  if (!bars || !headerRef.value || !gauges.length) return barsHeight.value;
  const style = getComputedStyle(bars);
  const content = gauges.reduce((sum, g) => sum + g.offsetHeight, 0) + parseFloat(style.rowGap) * (gauges.length - 1);
  barsHeight.value = Math.ceil(headerRef.value.offsetHeight + content + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)) + 1;
  return barsHeight.value;
}
setMonitorMeasure(measureBars);

const showSparklines = computed(() => barsHeight.value > 0 && paneHeight.value >= barsHeight.value + series.value.length * SPARKLINE);

const clampPercent = (v: number) => Math.max(0, Math.min(100, v || 0));

/** The last 60 values, in a 100 x 100 box */
function sparkline(history: number[]) {
  const values = history.slice(-60);
  if (values.length === 1) values.push(values[0]);
  return values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(100 - clampPercent(v)).toFixed(2)}`).join(' ');
}

// ============================================================ graph

const canvasRef = ref<HTMLCanvasElement | null>(null);
const pointer = ref<number | null>(null);

const durationLabel = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : `${s / 3600} h`);
const agoLabel = (s: number) => (s < 1 ? 'now' : s < 90 ? `-${Math.round(s)} s` : s < 5400 ? `-${Math.round(s / 60)} min` : `-${(s / 3600).toFixed(1)} h`);

/** The sample under the pointer, or the newest one */
const reading = computed(() => {
  const times = monitor.history.timestamps;
  const last = times.length - 1;
  let index = last;
  const width = canvasRef.value?.clientWidth ?? 0;
  if (pointer.value !== null && width && last >= 0) {
    const at = times[last] - (1 - pointer.value / width) * graphDuration.value * 1000;
    index = times.findIndex(t => t >= at);
    if (index > 0 && at - times[index - 1] < times[index] - at) index--;
  }
  return {
    index,
    values: series.value.map(s => s.history[index] ?? 0),
    label: index < 0 ? '' : agoLabel((times[last] - times[index]) / 1000),
  };
});

function drawGraph() {
  const canvas = canvasRef.value;
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);
  const style = getComputedStyle(canvas);

  context.strokeStyle = style.getPropertyValue('--chart-grid');
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 0; i <= 4; i++) {
    const y = Math.min(height - 0.5, Math.round((height / 4) * i) + 0.5);
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  const times = monitor.history.timestamps;
  const now = times[times.length - 1];
  if (!now) return;
  const span = graphDuration.value * 1000;
  const x = (t: number) => width * (1 - (now - t) / span);
  let first = times.findIndex(t => t >= now - span);
  if (first > 0) first--;   // the line comes in from the left edge
  const stride = Math.max(1, Math.floor((times.length - first) / Math.max(1, width)));

  if (pointer.value !== null && reading.value.index >= 0) {
    const at = Math.round(x(times[reading.value.index])) + 0.5;
    context.strokeStyle = style.getPropertyValue('--color-text-secondary');
    context.beginPath();
    context.moveTo(at, 0);
    context.lineTo(at, height);
    context.stroke();
  }

  context.lineWidth = 2;
  context.lineJoin = 'round';
  for (const s of series.value) {
    context.strokeStyle = style.getPropertyValue(`--chart-${s.id}`);
    context.beginPath();
    for (let i = first; i < times.length; i += stride) {
      context.lineTo(x(times[i]), 1 + (height - 2) * (1 - clampPercent(s.history[i]) / 100));
    }
    context.stroke();
  }
}

watch([() => monitor.history.timestamps[monitor.history.timestamps.length - 1], graphDuration], () => drawGraph(), { flush: 'post' });

// ============================================================ processes

interface ProcessEntry {
  id: string;
  name?: string;
  commandLine?: string;
  status?: string;
  startedAt?: number;
  lastUpdate?: number;
  logTail?: string;
}

const processes = ref<ProcessEntry[]>([]);
const selectedId = ref<string | null>(null);
const selectedLog = ref('');

function updateProcess(update: ProcessEntry) {
  if (!update?.id) return;
  const known = processes.value.find(p => p.id === update.id);
  if (known) Object.assign(known, update);
  else processes.value.unshift(update);
  // Running ones first, then the latest
  processes.value.sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running')
    || (b.lastUpdate || b.startedAt || 0) - (a.lastUpdate || a.startedAt || 0));
}

async function selectProcess(id: string) {
  selectedId.value = id;
  const result = await api()?.getSpawnedProcessLog?.(id);
  if (selectedId.value === id) selectedLog.value = result?.success ? result.log || 'No output yet' : result?.error || 'The output could not be read';
}

async function discardProcess(id: string) {
  await api()?.discardSpawnedProcess?.(id);
  processes.value = processes.value.filter(p => p.id !== id);
  if (selectedId.value === id) selectedId.value = null;
}

const PROCESS_APPS: [RegExp, string][] = [
  [/blender/i, 'blender'], [/cinema ?4d|c4d|commandline/i, 'cinema4d'], [/houdini|hbatch|hython|husk/i, 'houdini'],
  [/after ?effects|aerender/i, 'aftereffects'], [/nuke/i, 'nuke'], [/maya/i, 'maya'],
];
function processColor(name = '') {
  const app = PROCESS_APPS.find(([pattern]) => pattern.test(name))?.[1];
  return app && app in APPLICATION_INFO ? `var(--app-${app})` : 'var(--color-text-disabled)';
}

// ============================================================ log

const LOG_LINES = 2000;
const logLines = ref<string[]>([]);
const logRef = ref<HTMLElement | null>(null);
const logAtEnd = ref(true);
const isAtEnd = () => !logRef.value || logRef.value.scrollHeight - logRef.value.scrollTop - logRef.value.clientHeight < 24;

watch([() => logLines.value.length, () => logLines.value[logLines.value.length - 1], logRef], () => {
  if (logAtEnd.value && logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight;
}, { flush: 'post' });

// ============================================================ life cycle

const observer = new ResizeObserver(() => {
  paneHeight.value = paneRef.value?.clientHeight ?? 0;
  if (monitorTab.value === 'Graph') drawGraph();
});
const themeObserver = new MutationObserver(drawGraph);

watch(monitorTab, async () => {
  logAtEnd.value = true;
  pointer.value = null;
  await nextTick();
  measureBars();
  drawGraph();
});

onMounted(async () => {
  observer.observe(paneRef.value!);
  themeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  measureBars();
  drawGraph();
  (document.fonts?.ready ?? Promise.resolve()).then(measureBars);

  const [started, log] = await Promise.all([api()?.getSpawnedProcesses?.(), api()?.getAppLog?.()]);
  if (Array.isArray(started?.processes)) processes.value = started.processes;
  if (Array.isArray(log?.lines)) logLines.value = log.lines;
  api()?.onProcessUpdate?.(updateProcess);
  api()?.onAppLog?.((data: { line?: string }) => {
    if (!data?.line) return;
    logLines.value.push(String(data.line));
    if (logLines.value.length > LOG_LINES) logLines.value.splice(0, logLines.value.length - LOG_LINES);
  });
});

onUnmounted(() => {
  observer.disconnect();
  themeObserver.disconnect();
  api()?.removeAllListeners?.('process-update');
  api()?.removeAllListeners?.('app-log');
});
</script>

<style lang="scss">
.monitor-pane {
  background-color: var(--color-surface);

  &__select { width: auto; }
}

.monitor-bars {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-height: 0;
  padding: 12px var(--spacing-md);
  overflow-y: auto;

  &__item {
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;

    &:has(.monitor-bars__history) { flex: 1 0 auto; }
  }

  &__history {
    flex: 1;
    width: 100%;
    height: 28px;
    min-height: 28px;
    max-height: 72px;
    margin-top: 4px;
  }
}

.monitor-graph {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px var(--spacing-md);

  &__legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--spacing-md);
    font-size: 12px;
    color: var(--color-text-secondary);
  }

  &__key {
    display: flex;
    align-items: center;
    gap: 6px;

    i { width: 14px; height: 3px; border-radius: 1px; }

    strong {
      @include mono;
      min-width: 34px;
      color: var(--color-text-primary);
    }
  }

  &__time {
    @include mono(11px);
    margin-left: auto;
  }

  &__plot {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: var(--spacing-sm);

    canvas {
      flex: 1;
      min-width: 0;
      width: 0;
      height: 100%;
      cursor: crosshair;
    }
  }

  &__y,
  &__x {
    display: flex;
    justify-content: space-between;
    @include mono(10px);
    line-height: 1;
    color: var(--color-text-secondary);
  }

  &__y {
    flex-direction: column;
    flex: 0 0 28px;
    text-align: right;
  }

  &__x { padding-left: 36px; }
}

.monitor-processes {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(200px, 2fr) 3fr;

  > .empty-state { grid-column: 1 / -1; }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    overflow-y: auto;
    border-right: 1px solid var(--color-border);
  }
}

.process {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 6px 6px 10px;
  border-left: 4px solid var(--process-color);
  border-radius: var(--border-radius-sm);
  background-color: color-mix(in srgb, var(--process-color) 14%, var(--color-background));
  cursor: pointer;
  @include focus-inset;

  &:hover { background-color: color-mix(in srgb, var(--process-color) 22%, var(--color-background)); }
  &--selected { box-shadow: inset 0 0 0 1px var(--color-accent-text); }

  &__main { flex: 1; min-width: 0; }

  &__name {
    font-size: 13px;
    font-weight: 600;

    span {
      font-size: 12px;
      font-weight: 400;
      color: var(--color-text-secondary);
    }
  }

  &__command {
    @include mono(11px);
    @include truncate;
    color: var(--color-text-secondary);
  }
}

.log {
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 8px 12px;
  @include mono(11px);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  overflow: auto;
  background-color: var(--color-background);
  @include focus-inset;
}
</style>
