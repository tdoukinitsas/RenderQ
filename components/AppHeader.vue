<template>
  <header class="app-header">
    <div class="app-header__brand">
      <img src="/icon.svg" alt="" width="28" height="28" />
      <h1>RenderQ</h1>
      <span class="app-header__version">v{{ version }}</span>
    </div>

    <!-- Progress of the run, or what is in the queue -->
    <div class="app-header__status">
      <div v-if="queue.isRendering" class="run-progress">
        <div class="run-progress__text">
          <span class="run-progress__job">{{ jobText }}</span>
          <span class="run-progress__value">{{ percent }}%</span>
        </div>
        <div class="progress" role="progressbar" aria-label="Queue progress" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
          <div class="progress__fill" :style="{ width: `${queue.totalProgress}%` }" />
        </div>
      </div>
      <div v-else-if="summary.length" class="queue-summary" aria-label="Queue summary">
        <span v-for="item in summary" :key="item.key" class="badge" :class="item.badge">{{ item.text }}</span>
      </div>
    </div>

    <!-- When the queue will be done: readable from across the room -->
    <div v-if="queue.isRendering" class="clock-pair">
      <div class="clock" :class="{ 'clock--waiting': !remaining }" :title="remaining ? 'Time left for every pending job' : 'Known once a frame has finished'">
        <span class="clock__label">Remaining</span>
        <span class="clock__value">{{ remaining || '--:--' }}</span>
      </div>
      <div class="clock clock--active" :class="{ 'clock--waiting': !finish }" :title="finish ? `The queue finishes ${finish.title}` : 'Known once a frame has finished'">
        <span class="clock__label">{{ finish?.day || 'Finishes' }}</span>
        <span class="clock__value">{{ finish?.time || '--:--' }}</span>
      </div>
    </div>

    <div class="tiles" role="group" aria-label="Panes">
      <button
        v-for="pane in PANES"
        :key="pane.id"
        type="button"
        class="tile"
        :aria-pressed="shown[pane.id] && !settingsOpen"
        :title="tileTitle(pane.id, pane.label)"
        @click="toggle(pane.id)"
      >
        <AppIcon :name="pane.icon" :size="20" />
        <span class="tile__label">{{ pane.label }}</span>
      </button>
    </div>

    <div class="app-header__actions">
      <button v-if="hasUpdate" class="btn btn--primary btn--icon" :title="updateText" :aria-label="updateText" @click="updateOpen = true">
        <AppIcon name="download" :size="20" />
      </button>
      <button class="btn btn--icon" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" @click="$emit('shortcuts')">
        <AppIcon name="keyboard" :size="20" />
      </button>
      <button class="btn btn--icon" :class="{ 'btn--on': settingsOpen }" title="Settings" aria-label="Settings" :aria-pressed="settingsOpen" @click="$emit('settings')">
        <AppIcon name="settings" :size="20" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useRenderQueueStore, type RenderJob } from '~/stores/renderQueue';
import { PANES, usePaneLayout, type PaneId } from '~/composables/usePaneLayout';
import { useUpdater } from '~/composables/useUpdater';
import { jobFrames } from '~/utils/helpers';

const props = defineProps<{ version: string; settingsOpen: boolean }>();
const emit = defineEmits<{
  (e: 'settings'): void;
  (e: 'shortcuts'): void;
  (e: 'close-settings'): void;
}>();

const queue = useRenderQueueStore();
const { shown, setPane, isLastPane } = usePaneLayout();
const { state: update, hasUpdate, dialogOpen: updateOpen } = useUpdater();

const updateText = computed(() => {
  if (update.phase === 'downloading') return `Downloading RenderQ ${update.version}: ${Math.round(update.percent)}%`;
  return `RenderQ ${update.version} is ${update.phase === 'ready' ? 'ready to install' : 'available'}`;
});

// With the settings open the tiles go back to the panes
function toggle(id: PaneId) {
  if (props.settingsOpen) {
    emit('close-settings');
    setPane(id, true);
  } else {
    setPane(id, !shown[id]);
  }
}

function tileTitle(id: PaneId, label: string) {
  const name = label.toLowerCase();
  if (props.settingsOpen) return `Back to the ${name}`;
  if (isLastPane(id)) return `${label} (the last open pane stays open)`;
  return `${shown[id] ? 'Hide' : 'Show'} the ${name}`;
}

const percent = computed(() => Math.round(queue.totalProgress));

const jobText = computed(() => {
  const job = queue.currentJob;
  if (!job) return 'Rendering';
  const total = queue.runJobs.length;
  const position = Math.min(queue.runDoneIds.length + 1, total);
  return `${queue.isPaused ? 'Paused:' : 'Rendering'} job ${position} of ${total} · ${job.fileName}`;
});

// The clocks count down between frames as well
const now = ref(Date.now());
const timer = setInterval(() => { now.value = Date.now(); }, 1000);
onUnmounted(() => clearInterval(timer));

const finishAt = computed(() => {
  if (queue.isPaused || queue.totalEstimatedTime <= 0) return null;
  return Math.max(now.value, queue.estimatedAt + queue.totalEstimatedTime);
});

const remaining = computed(() => {
  const ms = queue.isPaused ? queue.totalEstimatedTime : finishAt.value === null ? 0 : finishAt.value - now.value;
  if (ms <= 0) return '';
  const minutes = Math.ceil(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`;
  return minutes > 1 ? `${minutes}m` : '<1m';
});

const finish = computed(() => {
  if (finishAt.value === null) return null;
  const at = new Date(finishAt.value);
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now.value).setHours(0, 0, 0, 0)) / 86400000);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = days === 0 ? '' : days === 1 ? 'Tomorrow' : at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return { time, day, title: `${days === 0 ? 'today' : day.replace('Tomorrow', 'tomorrow')} at ${time}` };
});

const summary = computed(() => {
  const jobs = queue.jobs;
  if (!jobs.length) return [];
  const count = (...statuses: RenderJob['status'][]) => jobs.filter(j => statuses.includes(j.status)).length;
  const items: { key: string; text: string; badge?: string }[] = [{ key: 'total', text: `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}` }];
  const pending = count('idle');
  const complete = count('complete');
  const problems = count('error', 'missing-app');
  if (pending) {
    const frames = jobs.filter(j => j.status === 'idle').reduce((n, j) => n + jobFrames(j).length, 0);
    items.push({ key: 'pending', text: `${pending} pending · ${frames.toLocaleString()} ${frames === 1 ? 'frame' : 'frames'}` });
  }
  if (complete) items.push({ key: 'complete', text: `${complete} complete`, badge: 'badge--success' });
  if (problems) items.push({ key: 'error', text: `${problems} ${problems === 1 ? 'needs' : 'need'} attention`, badge: 'badge--danger' });
  return items;
});
</script>

<style lang="scss">
.app-header {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  min-height: 60px;
  padding: var(--spacing-xs) var(--spacing-md);
  background-color: var(--color-surface);
  border-bottom: 1px solid var(--color-border);

  &__brand {
    display: flex;
    align-items: center;
    gap: 10px;

    h1 { font-size: 18px; }
  }

  &__version {
    @include mono(11px);
    color: var(--color-text-secondary);
    align-self: flex-end;
    margin: 0 0 5px -4px;
  }

  &__status {
    flex: 1;
    min-width: 0;
    display: flex;
    justify-content: center;
  }

  &__actions {
    display: flex;
    gap: var(--spacing-xs);

    .btn { width: 36px; height: 36px; }
    .btn--on { color: var(--color-accent-text); border-color: var(--color-accent); background-color: var(--color-accent-subtle); }
  }
}

.queue-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--spacing-xs);

  .badge { height: 22px; }
}

.run-progress {
  width: 100%;
  max-width: 560px;

  &__text {
    display: flex;
    justify-content: space-between;
    gap: var(--spacing-md);
    margin-bottom: 5px;
    font-size: 12px;
    color: var(--color-text-secondary);
  }

  &__job { @include truncate; }

  &__value {
    @include mono;
    font-weight: 600;
    color: var(--color-text-primary);
  }
}

// Clocks, as in LivePlay's header
.clock-pair {
  display: flex;
  gap: var(--spacing-sm);
}

.clock {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 104px;
  height: 46px;
  padding: 0 12px;
  color: var(--color-text-secondary);
  border: 2px solid currentColor;
  border-radius: var(--border-radius-md);
  white-space: nowrap;

  &--active { color: var(--color-accent-text); }
  &--waiting { opacity: 0.5; }

  &__label {
    font-family: var(--font-mono);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.12em;
    line-height: 1;
    text-transform: uppercase;
  }

  &__value {
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: 0.02em;
    line-height: 1;
  }
}

// One tile per pane, lit while the pane is shown
.tiles {
  display: flex;
  gap: 2px;
  padding: 2px;
  background-color: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-md);
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 64px;
  padding: 4px 10px 6px;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  border-radius: var(--border-radius-sm);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
  @include focus-inset;

  &::after {
    content: '';
    position: absolute;
    inset: auto 10px 2px;
    height: 2px;
    border-radius: 1px;
    background-color: var(--color-accent);
    opacity: 0;
  }

  &:hover {
    color: var(--color-text-primary);
    background-color: var(--color-surface-hover);
  }

  &[aria-pressed='true'] {
    color: var(--color-accent-text);
    background-color: var(--color-accent-subtle);

    &::after { opacity: 1; }
  }

  &__label {
    font-size: 11px;
    font-weight: 600;
    line-height: 1.1;
  }
}

@media (max-width: 1240px) {
  .tile {
    min-width: 40px;
    padding: 7px 9px 9px;

    &__label { display: none; }
  }

  .clock {
    min-width: 92px;
    padding: 0 8px;

    &__value { font-size: 17px; }
  }
}
</style>
