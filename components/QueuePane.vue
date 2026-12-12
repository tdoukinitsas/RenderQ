<template>
  <section
    class="pane queue-pane"
    aria-labelledby="queue-heading"
    @dragenter="handleFileDrag"
    @dragover="handleFileDrag"
    @dragleave="handleFileLeave"
    @drop="handleFileDrop"
  >
    <header class="pane-header">
      <h2 id="queue-heading" class="pane-header__title">Queue</h2>
      <span class="pane-header__spacer" />
      <button class="btn btn--sm" :class="{ 'btn--primary': !queue.hasJobs }" title="Add scene files (Ctrl+I)" @click="$emit('add-files')">
        <AppIcon name="add" :size="16" />Add Files
      </button>
      <button class="btn btn--icon btn--sm" title="Load queue (Ctrl+O)" aria-label="Load queue" @click="$emit('load')">
        <AppIcon name="folder_open" :size="16" />
      </button>
      <button class="btn btn--icon btn--sm" :disabled="!queue.hasJobs" title="Save queue (Ctrl+S)" aria-label="Save queue" @click="$emit('save')">
        <AppIcon name="save" :size="16" />
      </button>
      <button class="btn btn--icon btn--sm" :disabled="!queue.completedJobs.length" title="Clear completed jobs" aria-label="Clear completed jobs" @click="queue.clearCompleted()">
        <AppIcon name="done_all" :size="16" />
      </button>
      <div class="pane-controls">
        <button class="btn btn--ghost btn--icon btn--sm" :disabled="isLastPane('queue')" title="Hide the queue" aria-label="Hide the queue" @click="setPane('queue', false)">
          <AppIcon name="minimize" :size="16" />
        </button>
      </div>
    </header>

    <!-- Actions on several selected jobs -->
    <div v-if="selectedIds.length > 1" class="selection-bar" role="toolbar" aria-label="Selected jobs">
      <span class="selection-bar__count">{{ selectedIds.length }} selected</span>
      <button class="btn btn--icon btn--sm" title="Move up (Alt+↑)" aria-label="Move selected jobs up" @click="queue.moveJobsBy(selectedIds, -1)">
        <AppIcon name="keyboard_arrow_up" :size="18" />
      </button>
      <button class="btn btn--icon btn--sm" title="Move down (Alt+↓)" aria-label="Move selected jobs down" @click="queue.moveJobsBy(selectedIds, 1)">
        <AppIcon name="keyboard_arrow_down" :size="18" />
      </button>
      <button class="btn btn--sm" @click="queue.resetJobs(selectedIds)">Reset</button>
      <button class="btn btn--danger btn--sm" title="Remove (Delete)" @click="remove([...selectedIds])">Remove</button>
      <button class="btn btn--ghost btn--icon btn--sm" title="Clear selection (Esc)" aria-label="Clear selection" @click="selectOnly(null)">
        <AppIcon name="close" :size="16" />
      </button>
    </div>

    <!-- Clicking anywhere beside the jobs clears the selection -->
    <div class="queue-pane__content" @pointerdown="handlePress" @click="handleClick">
      <div v-if="!queue.hasJobs" class="empty-state">
        <AppIcon name="note_add" :size="48" />
        <p class="empty-state__title">No jobs in the queue</p>
        <p>Add scene files, or drop them here</p>
        <p class="empty-state__hint">.blend .c4d .hip .aep .nk .ma .mb</p>
      </div>

      <div
        v-else
        ref="listRef"
        class="job-list"
        role="list"
        aria-labelledby="queue-heading"
        @dragover="handleJobDragOver"
        @dragleave="handleJobDragLeave"
        @drop="handleJobDrop"
      >
        <RenderJobItem
          v-for="(job, index) in queue.jobs"
          :key="job.id"
          :job="job"
          :index="index"
          :total="queue.jobs.length"
          :draggable="job.status !== 'rendering'"
          :is-selected="selectedIds.includes(job.id)"
          :expanded="expandedJobIds.has(job.id)"
          :selection-count="selectedIds.length"
          @update="(updates) => queue.updateJob(job.id, updates)"
          @select="(modifiers) => select(job.id, modifiers)"
          @toggle-expand="toggleExpanded(job.id)"
          @action="(action) => runAction(job.id, action)"
          @dragstart="handleJobDragStart($event, job.id)"
          @dragend="endJobDrag"
        />
        <!-- Where the dragged jobs will go: one line over the list, so nothing moves under the pointer -->
        <div v-show="dropLineTop !== null" class="job-list__drop-line" :style="{ transform: `translateY(${dropLineTop ?? 0}px)` }" aria-hidden="true" />
      </div>
    </div>

    <footer class="queue-pane__footer">
      <button
        v-if="!queue.isRendering"
        class="btn btn--lg"
        :class="{ 'btn--primary': queue.hasJobs }"
        :disabled="!queue.pendingJobs.length"
        title="Start rendering (Space)"
        @click="$emit('start')"
      >
        <AppIcon name="play_arrow" :size="20" />Start Rendering
      </button>
      <template v-else>
        <button v-if="!queue.isPaused" class="btn btn--lg" title="Pause (Space)" @click="$emit('pause')">
          <AppIcon name="pause" :size="20" />Pause
        </button>
        <button v-else class="btn btn--primary btn--lg" title="Resume (Space)" @click="$emit('resume')">
          <AppIcon name="play_arrow" :size="20" />Resume
        </button>
        <button class="btn btn--danger btn--lg" title="Stop rendering" @click="$emit('stop')">
          <AppIcon name="stop" :size="20" />Stop
        </button>
      </template>
    </footer>

    <div v-if="filesOver" class="queue-pane__file-drop" aria-hidden="true">
      <AppIcon name="note_add" :size="40" />
      <span>Drop to add to the queue</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRenderQueueStore } from '~/stores/renderQueue';
import { usePaneLayout } from '~/composables/usePaneLayout';
import { useQueueSelection } from '~/composables/useQueueSelection';
import { APPLICATION_FILE_EXTENSIONS } from '~/types/applications';

const emit = defineEmits<{
  (e: 'add-files'): void;
  (e: 'drop-files', paths: string[]): void;
  (e: 'load'): void;
  (e: 'save'): void;
  (e: 'start'): void;
  (e: 'pause'): void;
  (e: 'resume'): void;
  (e: 'stop'): void;
}>();

const queue = useRenderQueueStore();
const { setPane, isLastPane } = usePaneLayout();
const { expandedJobIds, toggleExpanded, selectOnly, select, targets, remove, runAction } = useQueueSelection();

const selectedIds = computed(() => queue.selectedJobIds);

const isBlank = (e: Event) => !(e.target as HTMLElement).closest('.job');
let pressedBlank = false;   // selecting text in a job's settings may end outside of it: that isn't a click beside it

function handlePress(e: PointerEvent) {
  pressedBlank = isBlank(e);
}

function handleClick(e: MouseEvent) {
  if (pressedBlank && isBlank(e)) selectOnly(null);
}

// ============================================================ reordering by drag and drop

const listRef = ref<HTMLElement | null>(null);
const dropLineTop = ref<number | null>(null);
let draggedIds: string[] | null = null;
let dropIndex = -1;

function handleJobDragStart(e: DragEvent, jobId: string) {
  draggedIds = targets(jobId);
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', jobId);
  }
}

/** The gap between jobs nearest to the pointer. Job rows don't move while dragging, so this can't jump back and forth. */
function handleJobDragOver(e: DragEvent) {
  const list = listRef.value;
  if (!draggedIds || !list) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-job-id]'));
  const rects = rows.map(row => row.getBoundingClientRect());
  let index = rects.findIndex(rect => e.clientY < rect.top + rect.height / 2);
  if (index === -1) index = rows.length;
  dropIndex = index;

  // Dropping a block next to itself changes nothing: no line
  const moving = new Set(draggedIds);
  const ids = rows.map(row => row.dataset.jobId!);
  const positions = ids.flatMap((id, i) => (moving.has(id) ? [i] : []));
  const inOneBlock = positions.length > 0 && positions[positions.length - 1] - positions[0] === positions.length - 1;
  if (inOneBlock && index >= positions[0] && index <= positions[positions.length - 1] + 1) {
    dropLineTop.value = null;
    return;
  }
  const top = list.getBoundingClientRect().top;
  const above = rects[index - 1]?.bottom;
  const below = rects[index]?.top;
  dropLineTop.value = Math.round((above === undefined ? below - 4 : below === undefined ? above + 2 : (above + below) / 2) - top - 1);
}

function handleJobDragLeave(e: DragEvent) {
  if (!listRef.value?.contains(e.relatedTarget as Node | null)) dropLineTop.value = null;
}

function handleJobDrop(e: DragEvent) {
  if (!draggedIds) return;
  e.preventDefault();
  e.stopPropagation();
  if (dropIndex >= 0) queue.moveJobsTo(draggedIds, dropIndex);
  endJobDrag();
}

function endJobDrag() {
  draggedIds = null;
  dropIndex = -1;
  dropLineTop.value = null;
}

// ============================================================ dropping scene files

const filesOver = ref(false);
const carriesFiles = (e: DragEvent) => !draggedIds && !!e.dataTransfer?.types.includes('Files');

function handleFileDrag(e: DragEvent) {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'copy';
  filesOver.value = true;
}

function handleFileLeave(e: DragEvent) {
  // (leaving one child for the next one is not leaving the pane)
  if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) filesOver.value = false;
}

function handleFileDrop(e: DragEvent) {
  filesOver.value = false;
  if (!carriesFiles(e)) return;
  e.preventDefault();
  const extensions = Object.keys(APPLICATION_FILE_EXTENSIONS);
  const paths = Array.from(e.dataTransfer!.files)
    .map(file => (file as File & { path: string }).path)
    .filter(path => extensions.some(extension => path?.toLowerCase().endsWith(extension)));
  if (paths.length) emit('drop-files', paths);
}
</script>

<style lang="scss">
.queue-pane {
  position: relative;

  // Rows drop their least useful parts when the pane is narrow (see RenderJobItem)
  &__content {
    container: queue / inline-size;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  &__footer {
    display: flex;
    gap: var(--spacing-sm);
    padding: 10px var(--spacing-md);
    background-color: var(--color-surface);
    border-top: 1px solid var(--color-border);

    .btn { flex: 1; min-width: 0; }
  }

  // Over the pane, not part of its layout; the pointer goes through it, so it can't end the drag it belongs to
  &__file-drop {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--spacing-sm);
    font-weight: 600;
    color: var(--color-accent-text);
    background-color: color-mix(in srgb, var(--color-accent-subtle) 88%, transparent);
    border: 2px dashed var(--color-accent);
    pointer-events: none;
  }
}

.selection-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px var(--spacing-sm) 6px var(--spacing-md);
  background-color: var(--color-accent-subtle);
  border-bottom: 1px solid var(--color-border);

  &__count {
    flex: 1;
    font-size: 13px;
    font-weight: 600;
    @include truncate;
  }
}

.job-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;

  &__drop-line {
    position: absolute;
    top: 0;
    left: 4px;
    right: 4px;
    height: 3px;
    background-color: var(--color-accent-text);
    border-radius: 2px;
    pointer-events: none;

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: -3px;
      width: 9px;
      height: 9px;
      background-color: inherit;
      border-radius: 50%;
    }
  }
}
</style>
