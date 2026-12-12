<template>
  <!-- A job, drawn like a LivePlay cue: tinted in its application's colour, and filling up while it renders -->
  <div
    class="job"
    :class="[`job--${job.status}`, { 'job--selected': isSelected, 'job--dragging': isDragging, 'job--expanded': expanded }]"
    :style="{ '--job-color': `var(--app-${appType})` }"
    :draggable="draggable && !dragBlocked"
    :data-job-id="job.id"
    role="listitem"
    tabindex="0"
    :aria-label="ariaLabel"
    @pointerdown="dragBlocked = !!(($event.target as HTMLElement).closest('.job__details, button'))"
    @click="handleClick"
    @dblclick="handleDoubleClick"
    @contextmenu.prevent="openMenu"
    @dragstart="handleDragStart"
    @dragend="isDragging = false; $emit('dragend')"
  >
    <div class="job__row">
      <div
        v-if="isActive"
        class="job__fill"
        role="progressbar"
        :aria-label="`${job.fileName} progress`"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(job.progress)"
        :style="{ width: `${job.progress}%` }"
      />

      <span class="job__index" :title="draggable ? 'Drag to reorder (or Alt+↑/↓)' : undefined">{{ index + 1 }}</span>

      <div class="job__main">
        <div class="job__name" :title="job.fileName">{{ job.fileName }}</div>
        <div class="job__path" :title="job.filePath">{{ job.filePath }}</div>
        <div v-if="detail" class="job__detail" :class="`job__detail--${detail.kind}`" :title="detail.text">
          <AppIcon v-if="detail.kind !== 'progress'" name="warning" :size="13" />{{ detail.text }}
        </div>
      </div>

      <div class="job__meta">
        <span class="job__frames" :title="framesTitle">{{ framesText }}</span>
        <span class="job__time">{{ timeText }}</span>
      </div>

      <span class="badge job__status" :class="statusBadge">
        <AppIcon v-if="job.status === 'loading'" name="progress_activity" :size="12" class="icon--spin" />{{ statusLabel }}
      </span>

      <button
        class="btn btn--ghost btn--icon btn--sm job__button"
        :title="expanded ? 'Hide settings (Enter)' : 'Show settings (Enter)'"
        :aria-label="`${expanded ? 'Hide' : 'Show'} settings for ${job.fileName}`"
        :aria-expanded="expanded"
        @click="$emit('toggle-expand')"
      >
        <AppIcon :name="expanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'" :size="20" />
      </button>
    </div>

    <JobSettings v-if="expanded" class="job__details" :job="job" @update="$emit('update', $event)" />

    <JobMenu
      v-if="menuAt"
      :job="job"
      :x="menuAt.x"
      :y="menuAt.y"
      :count="isSelected ? selectionCount : 1"
      :is-first="index === 0"
      :is-last="index === total - 1"
      @action="$emit('action', $event)"
      @close="closeMenu"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { RenderJob, JobMenuAction } from '~/stores/renderQueue';
import type { SelectModifiers } from '~/composables/useQueueSelection';
import { ApplicationType, APPLICATION_INFO } from '~/types/applications';
import { formatTime, framesToRangeString } from '~/utils/helpers';

const props = defineProps<{
  job: RenderJob;
  index: number;
  total: number;
  draggable: boolean;
  isSelected: boolean;
  expanded: boolean;
  /** Selected jobs: the menu acts on all of them when this one is selected */
  selectionCount: number;
}>();

const emit = defineEmits<{
  (e: 'update', updates: Partial<RenderJob>): void;
  (e: 'dragstart', event: DragEvent): void;
  (e: 'dragend'): void;
  (e: 'select', modifiers: SelectModifiers): void;
  (e: 'toggle-expand'): void;
  (e: 'action', action: JobMenuAction): void;
}>();

const appType = computed(() => props.job.applicationType || ApplicationType.BLENDER);
const appInfo = computed(() => APPLICATION_INFO[appType.value] ?? APPLICATION_INFO[ApplicationType.BLENDER]);
const isActive = computed(() => props.job.status === 'rendering' || props.job.status === 'paused');

// ============================================================ what the row says

const STATUS: Record<RenderJob['status'], { label: string; badge: string }> = {
  idle: { label: 'Pending', badge: '' },
  rendering: { label: 'Rendering', badge: 'badge--warning' },
  paused: { label: 'Paused', badge: 'badge--paused' },
  complete: { label: 'Complete', badge: 'badge--success' },
  error: { label: 'Error', badge: 'badge--danger' },
  'missing-app': { label: 'Missing app', badge: 'badge--danger' },
  loading: { label: 'Reading', badge: '' },
};
const failedCount = computed(() => props.job.failedFrames?.length ?? 0);
const statusLabel = computed(() => STATUS[props.job.status]?.label ?? props.job.status);
const statusBadge = computed(() => (props.job.status === 'complete' && failedCount.value ? 'badge--warning' : STATUS[props.job.status]?.badge));

const framesText = computed(() => {
  const { job } = props;
  if (job.status === 'loading') return '';
  if (isActive.value) return `${job.currentFrame} / ${job.totalFrames}`;
  return `${job.totalFrames.toLocaleString()} ${job.totalFrames === 1 ? 'frame' : 'frames'}`;
});
const framesTitle = computed(() => {
  const { job } = props;
  return `Frames ${job.useCustomFrameRange ? job.frameRanges : `${job.originalFrameStart}-${job.originalFrameEnd}`} · ${appInfo.value.label}`;
});
const timeText = computed(() => {
  const { job } = props;
  if (isActive.value) return job.estimatedTimeRemaining > 0 ? `${shortTime(job.estimatedTimeRemaining)} left` : `${Math.round(job.progress)}%`;
  const app = appInfo.value.shortName;
  return job.status === 'complete' && job.elapsedTime > 0 ? `${app} · ${shortTime(job.elapsedTime)}` : app;
});

// The two largest units are enough in a row
const shortTime = (ms: number) => formatTime(ms).split(' ').slice(0, 2).join(' ');

/** Third line: what is rendering right now, or what went wrong */
const detail = computed<{ kind: 'progress' | 'error' | 'warning'; text: string } | null>(() => {
  const { job } = props;
  if (job.error && (job.status === 'error' || job.status === 'missing-app')) return { kind: 'error', text: job.error };
  if (job.status === 'rendering') {
    if (job.renderPhase === 'probe') return { kind: 'progress', text: 'Checking for frames that are already rendered…' };
    const parts = [
      job.currentFrameNumber !== undefined ? `Frame ${job.currentFrameNumber}` : '',
      job.currentLayer || '',
      job.totalSamples > 0 ? `Sample ${job.currentSample} / ${job.totalSamples}` : '',
    ].filter(Boolean);
    if (parts.length) return { kind: 'progress', text: parts.join(' · ') };
  }
  if (failedCount.value) {
    return { kind: 'warning', text: `${failedCount.value} ${failedCount.value === 1 ? 'frame' : 'frames'} skipped: ${framesToRangeString(props.job.failedFrames!)}` };
  }
  return null;
});

const ariaLabel = computed(() => [
  props.job.fileName, appInfo.value.label, statusLabel.value,
  isActive.value ? `${Math.round(props.job.progress)}%` : '', props.isSelected ? 'selected' : '',
].filter(Boolean).join(', '));

// ============================================================ pointer

// Text in the settings can be selected with the mouse: only the row itself starts a drag
const dragBlocked = ref(false);
const isDragging = ref(false);

function handleDragStart(e: DragEvent) {
  emit('dragstart', e);
  if (e.defaultPrevented) return;
  // after the browser has taken its picture of the row
  requestAnimationFrame(() => { isDragging.value = true; });
}

// Clicks on the controls and settings inside the job don't change the selection
const isInteractive = (target: EventTarget | null) => !!(target as HTMLElement | null)?.closest('button, .job__details, .menu');

function handleClick(e: MouseEvent) {
  // the second click of a double-click (which shows the settings) must not deselect the job
  if (e.detail > 1 || isInteractive(e.target)) return;
  emit('select', { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
}

function handleDoubleClick(e: MouseEvent) {
  if (!isInteractive(e.target)) emit('toggle-expand');
}

// ============================================================ menu

const menuAt = ref<{ x: number; y: number } | null>(null);
let menuOwner: HTMLElement | null = null;

function openMenu(e: MouseEvent) {
  menuOwner = e.currentTarget as HTMLElement;
  // Right-clicking a job outside the selection selects it first
  emit('select', { ctrl: false, shift: false, context: true });
  // opened from the keyboard (Shift+F10) there is no pointer position
  const rect = menuOwner.getBoundingClientRect();
  menuAt.value = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: rect.left + 40, y: rect.top + 24 };
}

function closeMenu(refocus = false) {
  menuAt.value = null;
  if (refocus) menuOwner?.focus();
}
</script>

<style lang="scss">
.job {
  position: relative;
  border-radius: var(--border-radius-sm);
  background-color: color-mix(in srgb, var(--job-color) 22%, var(--color-background));
  transition: box-shadow var(--transition-fast), opacity var(--transition-fast), background-color var(--transition-fast);

  &:hover { background-color: color-mix(in srgb, var(--job-color) 28%, var(--color-background)); }

  &--rendering,
  &--paused,
  &--rendering:hover,
  &--paused:hover { background-color: color-mix(in srgb, var(--job-color) 26%, var(--color-background)); }

  &--complete { background-color: color-mix(in srgb, var(--job-color) 12%, var(--color-background)); }

  &--selected { box-shadow: 0 0 0 2px var(--color-accent); }
  &--dragging { opacity: 0.4; }
  &--loading { opacity: 0.7; }

  &__row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 5px 6px 5px 0;
    overflow: hidden;
    border-left: 4px solid var(--job-color);
    border-radius: var(--border-radius-sm);

    > *:not(.job__fill) { position: relative; }
  }

  &__fill {
    position: absolute;
    inset: 0 auto 0 0;
    background-color: color-mix(in srgb, var(--job-color) 50%, var(--color-background));
    transition: width 200ms linear;
    pointer-events: none;
  }

  &--paused &__fill { background-color: color-mix(in srgb, var(--job-color) 40%, var(--color-background)); }

  &__index {
    @include mono(15px);
    flex: 0 0 30px;
    margin-left: 4px;
    text-align: right;
    color: var(--color-text-secondary);
  }

  &[draggable='true'] &__row { cursor: grab; }
  &[draggable='true'] &__row:active { cursor: grabbing; }

  &__main {
    flex: 1;
    min-width: 0;
  }

  &__name {
    @include truncate;
    font-size: 14px;
    font-weight: 600;
    line-height: 19px;
  }

  &__path {
    @include mono(11px);
    line-height: 15px;
    color: var(--color-text-secondary);
    @include truncate;
  }

  &__detail {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 1px;
    font-size: 12px;
    line-height: 16px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    &--error .icon { color: var(--color-danger); }
    &--warning .icon { color: var(--color-warning-text); }
  }

  &__meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 16px;
    white-space: nowrap;
    @include mono;
  }

  &__frames { font-weight: 600; }

  &__time {
    font-size: 11px;
    color: var(--color-text-secondary);
  }

  // Text over the fill of a rendering job needs more than the secondary grey
  &--rendering &__path,
  &--rendering &__time,
  &--rendering &__index,
  &--paused &__path,
  &--paused &__time,
  &--paused &__index { color: var(--color-text-primary); }

  &__status {
    min-width: 76px;
    justify-content: center;

    &.badge:not([class*='badge--']) {
      color: var(--color-text-primary);
      border-color: color-mix(in srgb, var(--color-text-primary) 35%, transparent);
    }
  }

  &__button { color: var(--color-text-primary); }
}

// A narrow queue drops the least useful parts first
@container queue (max-width: 420px) {
  .job__meta { display: none; }
}

@container queue (max-width: 330px) {
  .job__status { min-width: 0; }
}
</style>
