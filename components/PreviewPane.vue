<template>
  <section
    class="pane preview-pane"
    :class="{ 'preview-pane--full': full }"
    :role="full ? 'dialog' : undefined"
    :aria-modal="full || undefined"
    aria-labelledby="preview-heading"
  >
    <header class="pane-header preview-pane__header">
      <h2 id="preview-heading" class="pane-header__title">Preview</h2>

      <!-- What to look at: only when there is something to choose -->
      <select
        v-if="entries.length > 1"
        class="select select--sm preview-pane__output"
        aria-label="Output"
        title="Output: the scene's own, or another one its nodes write"
        :value="entry?.id"
        @change="pickOutput(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="o in entries" :key="o.id" :value="o.id">{{ o.label }}{{ o.format ? ` (${o.format})` : '' }}</option>
      </select>
      <select
        v-if="layers.length > 1"
        class="select select--sm preview-pane__layer"
        aria-label="Layer"
        title="Layer of the EXR file"
        :value="picture?.layer"
        @change="layer = ($event.target as HTMLSelectElement).value"
      >
        <option v-for="l in layers" :key="l.id" :value="l.id">{{ l.label }}</option>
      </select>

      <span class="pane-header__spacer" />

      <button class="chip" :aria-pressed="settings.previewAces" :disabled="!!acesUnavailable" :title="acesTitle" @click="settings.togglePreviewAces()">ACES</button>
      <div v-if="picture" class="segmented preview-pane__zoom" role="group" aria-label="Zoom">
        <button class="segmented__item" :aria-pressed="zoom === null" title="Fit to the pane (0)" @click="fit">Fit</button>
        <button class="segmented__item" :aria-pressed="zoom === 1" title="Actual size (1)" @click="zoomTo(1)">1:1</button>
      </div>
      <button
        class="btn btn--icon btn--sm"
        :aria-label="settings.showPreview ? 'Turn the preview off' : 'Turn the preview on'"
        :aria-pressed="settings.showPreview"
        :title="settings.showPreview ? 'Turn the preview off: no frames are read while rendering' : 'Turn the preview on'"
        @click="settings.togglePreview()"
      >
        <AppIcon :name="settings.showPreview ? 'visibility' : 'visibility_off'" :size="16" />
      </button>
      <button class="btn btn--icon btn--sm" :disabled="!currentFile" title="Show the file in its folder" aria-label="Show the file in its folder" @click="showInFolder">
        <AppIcon name="folder_open" :size="16" />
      </button>
      <button
        ref="fullButton"
        class="btn btn--icon btn--sm"
        :title="full ? 'Exit full view (Esc)' : 'Full view (F)'"
        :aria-label="full ? 'Exit full view' : 'Full view'"
        :aria-pressed="full"
        @click="toggleFull"
      >
        <AppIcon :name="full ? 'close_fullscreen' : 'open_in_full'" :size="16" />
      </button>
      <div v-if="!full" class="pane-controls">
        <button class="btn btn--ghost btn--icon btn--sm" :disabled="isLastPane('preview')" title="Hide the preview" aria-label="Hide the preview" @click="setPane('preview', false)">
          <AppIcon name="minimize" :size="16" />
        </button>
      </div>
    </header>

    <div
      ref="viewRef"
      class="preview-view"
      :class="{ 'preview-view--zoomed': zoom !== null && picture, 'preview-view--panning': panning }"
      @wheel="handleWheel"
      @pointerdown="startPan"
      @dblclick="(e) => !(e.target as HTMLElement).closest('video, button') && toggleFull()"
      @click="!picture && !videoSrc && !error && selectOnly(null)"
    >
      <video v-if="isMovie && videoSrc" :key="videoSrc" class="preview-view__video" :src="videoSrc" controls @click.stop @error="videoFailed = true" />
      <img
        v-else-if="picture && !isMovie"
        class="preview-view__image"
        :src="picture.src"
        :alt="`Frame ${frame} of ${job?.fileName}`"
        :style="pictureStyle"
        decoding="sync"
        draggable="false"
      />
      <div v-else class="empty-state">
        <AppIcon :name="message.icon" :size="40" />
        <p class="empty-state__title">{{ message.title }}</p>
        <p v-if="message.text">{{ message.text }}</p>
        <button v-if="problemFile" class="btn btn--sm" @click.stop="openExternally">
          <AppIcon name="open_in_new" :size="16" />Open in its default app
        </button>
      </div>
      <p v-if="picture?.empty && !isMovie && !playing" class="preview-view__note">{{ emptyText }}</p>
      <AppIcon v-if="loading" class="preview-view__loading icon--spin" name="progress_activity" :size="20" aria-label="Reading the file" />
    </div>

    <!-- Transport -->
    <div v-if="frames.length > 1 && !isMovie" class="preview-transport">
      <button class="btn btn--icon btn--sm" :disabled="frameIndex <= 0" title="Previous frame (←)" aria-label="Previous frame" @click="step(-1)">
        <AppIcon name="skip_previous" :size="18" />
      </button>
      <button class="btn btn--icon btn--sm" :title="playing ? 'Stop (P)' : 'Play the sequence (P)'" :aria-label="playing ? 'Stop' : 'Play the sequence'" @click="togglePlay">
        <AppIcon :name="playing ? 'stop' : 'play_arrow'" :size="18" />
      </button>
      <button class="btn btn--icon btn--sm" :disabled="frameIndex >= frames.length - 1" title="Next frame (→)" aria-label="Next frame" @click="step(1)">
        <AppIcon name="skip_next" :size="18" />
      </button>
      <input
        type="range"
        class="slider"
        min="0"
        :max="frames.length - 1"
        :value="frameIndex"
        :style="{ '--position': `${(frameIndex / (frames.length - 1)) * 100}%` }"
        aria-label="Rendered frames"
        :aria-valuetext="`Frame ${frame}`"
        @input="showIndex(Number(($event.target as HTMLInputElement).value))"
      />
      <button v-if="job?.status === 'rendering' && pinned !== null" class="chip" title="Follow the newest frame" @click="pinned = null">Latest</button>
      <span class="preview-transport__frame"><strong>{{ frame }}</strong> {{ frameIndex + 1 }}/{{ frames.length }}</span>
      <span class="preview-transport__fps" :title="playRate ? `The files can't be read faster yet: playing again is smoother` : undefined">
        {{ playRate ? `${playRate}/` : '' }}{{ job?.fps }} fps
      </span>
    </div>

    <!-- What is on screen -->
    <div v-if="currentFile" class="preview-info">
      <span class="preview-info__file" :title="currentFile">{{ getFileName(currentFile) }}</span>
      <span v-if="picture && !isMovie">{{ picture.width }} × {{ picture.height }}</span>
      <span v-if="picture && !isMovie && colourText" class="preview-info__colour" :title="acesTitle">{{ colourText }}</span>
      <span v-if="picture && !isMovie" class="preview-info__zoom">{{ percent }}%</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRenderQueueStore } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { usePaneLayout } from '~/composables/usePaneLayout';
import { useQueueSelection } from '~/composables/useQueueSelection';
import { usePreviewImage } from '~/composables/usePreviewImage';
import { useZoomPan } from '~/composables/useZoomPan';
import { APPLICATION_INFO } from '~/types/applications';
import type { IconName } from '~/utils/icons';
import { getFileName } from '~/utils/helpers';
import { defaultOutput, isExr, labelOutputs, outputFile, viewFile, type LabelledOutput } from '~/utils/renderOutputs';

/** The preview fills the window */
const full = defineModel<boolean>('full', { required: true });

const queue = useRenderQueueStore();
const settings = useSettingsStore();
const { setPane, isLastPane } = usePaneLayout();
const { selectOnly } = useQueueSelection();
const api = () => (window as any).electronAPI;

const job = computed(() => queue.previewJob);

// ============================================================ outputs

const MOVIE = 'movie';
interface Entry { id: string; label: string; format: string; output: LabelledOutput | null }

const entries = computed<Entry[]>(() => {
  if (!job.value) return [];
  const sequences = labelOutputs(job.value.outputs ?? []).map(output => ({ id: output.id, label: output.label, format: output.format, output }));
  return job.value.isVideoOutput ? [{ id: MOVIE, label: 'Movie', format: '', output: null }, ...sequences] : sequences;
});

// The choice is kept per job
const picked = ref(new Map<string, string>());

const entry = computed<Entry | null>(() => {
  const list = entries.value;
  const choice = job.value && list.find(e => e.id === picked.value.get(job.value!.id));
  if (choice) return choice;
  const sequences = list.flatMap(e => (e.output ? [e.output] : []));
  const first = defaultOutput(sequences);
  // A movie can't be watched before it is finished; the images rendered next to it can
  if (job.value?.isVideoOutput && (job.value.status === 'complete' || !first)) return list[0];
  return list.find(e => e.output === first) ?? null;
});

function pickOutput(id: string) {
  if (job.value) picked.value.set(job.value.id, id);
}

const isMovie = computed(() => entry.value?.id === MOVIE);
const output = computed(() => entry.value?.output ?? null);

// ============================================================ frames

const frames = computed(() => output.value?.frames ?? []);
/** Frame picked with the slider or the arrow keys; null follows the newest one */
const pinned = ref<number | null>(null);
const newest = computed(() => {
  const { last } = output.value ?? {};
  return last !== null && last !== undefined && frames.value.includes(last) ? last : frames.value[frames.value.length - 1] ?? null;
});
const stillFrame = computed(() => (pinned.value !== null && frames.value.includes(pinned.value) ? pinned.value : newest.value));

const { picture, error, loading, layer, playing, playFrame, playRate, play, stop } = usePreviewImage(
  () => {
    const shown = output.value;
    if (!job.value || !shown || !shown.frames.length) return null;
    return {
      id: `${job.value.id}|${shown.id}`,
      frames: shown.frames,
      file: at => viewFile(shown, at),
      hint: shown.space,
      fps: job.value.fps || 24,
    };
  },
  () => stillFrame.value,
);

const frame = computed(() => (playing.value ? playFrame.value ?? stillFrame.value : stillFrame.value));
const frameIndex = computed(() => (frame.value === null ? 0 : Math.max(0, frames.value.indexOf(frame.value))));
const layers = computed(() => (isMovie.value ? [] : picture.value?.layers ?? []));

function showIndex(index: number) {
  const i = Math.max(0, Math.min(frames.value.length - 1, index));
  // going to the end of a sequence that is still growing follows it again
  pinned.value = i === frames.value.length - 1 && job.value?.status === 'rendering' ? null : frames.value[i];
  stop();
}

function step(delta: number) {
  showIndex(frameIndex.value + delta);
}

function togglePlay() {
  if (playing.value) {
    pinned.value = frame.value;
    stop();
  } else {
    play();
  }
}

/** The file on screen, as the application wrote it */
const currentFile = computed(() => {
  if (isMovie.value) return job.value?.lastRenderedFrame ?? null;
  return output.value && frame.value !== null ? outputFile(output.value, frame.value) : null;
});

// ============================================================ movies

const videoSrc = ref<string | null>(null);
const videoFailed = ref(false);

watch(() => (isMovie.value && settings.showPreview && job.value?.status === 'complete' ? job.value.lastRenderedFrame : null), async (path) => {
  videoSrc.value = null;
  videoFailed.value = false;
  if (!path) return;
  const result = await api().readVideo(path);
  if (currentFile.value !== path || !isMovie.value) return;
  if (!result?.success) videoFailed.value = true;
  else videoSrc.value = result.type === 'data' ? result.data : `file://${result.filePath}`;
}, { immediate: true });
watch(videoFailed, (failed) => { if (failed) videoSrc.value = null; });

// ============================================================ colour

const isColour = computed(() => !picture.value?.kind || picture.value.kind === 'colour');

const acesUnavailable = computed(() => {
  if (isMovie.value || (currentFile.value && output.value && !isExr(viewFile(output.value, frame.value ?? 0)))) {
    return 'The ACES view is for EXR files: this file holds finished display colours already';
  }
  if (picture.value && !isColour.value) return 'This layer holds data, not colours, so it has no display transform';
  return '';
});

const SPACE_SOURCE: Record<string, () => string> = {
  tag: () => 'as the file says',
  application: () => `as ${job.value ? APPLICATION_INFO[job.value.applicationType]?.label : 'the application'} wrote it`,
  setting: () => 'set in Settings',
  guess: () => 'worked out from the picture',
  default: () => 'the file doesn\'t say',
};

const spaceText = computed(() => {
  const space = picture.value?.space;
  return space ? `${space.label} (${SPACE_SOURCE[space.how]?.() ?? space.how})` : '';
});

// A black picture looks like one that wasn't read
const emptyText = computed(() => {
  const shown = layers.value.length > 1 ? layers.value.find(l => l.id === picture.value?.layer) : undefined;
  return `${shown ? shown.label : 'This file'} is empty on this frame`;
});

const acesTitle = computed(() => acesUnavailable.value || [
  settings.previewAces ? 'Shown through the ACES 2.0 display transform (SDR)' : 'Show through the ACES 2.0 display transform (SDR)',
  spaceText.value && `Colour space: ${spaceText.value}`,
].filter(Boolean).join('\n'));

const colourText = computed(() => {
  if (!picture.value?.space || !isColour.value) return '';
  return `${picture.value.space.label} → ${settings.previewAces ? 'ACES 2.0 SDR' : 'sRGB'}`;
});

// ============================================================ when there is no picture

const problemFile = computed(() => (settings.showPreview ? error.value && currentFile.value : null) || (videoFailed.value ? currentFile.value : null));

const message = computed<{ icon: IconName; title: string; text?: string }>(() => {
  if (!settings.showPreview) return { icon: 'visibility_off', title: 'The preview is off', text: 'Turn it on with the eye button above' };
  if (videoFailed.value) return { icon: 'movie', title: 'This movie can\'t be played here', text: getFileName(currentFile.value ?? '') };
  if (error.value) return { icon: 'image', title: 'This frame can\'t be shown', text: error.value.message };
  if (!job.value) return { icon: 'image', title: 'Nothing rendered yet', text: 'Frames show here as they are rendered' };
  if (isMovie.value && job.value.status !== 'complete') return { icon: 'movie', title: 'The movie shows here when it is finished' };
  if (loading.value || frames.value.length) return { icon: 'image', title: '' };
  if (job.value.status === 'rendering') return { icon: 'image', title: 'Waiting for the first frame' };
  if (job.value.status === 'complete') return { icon: 'image', title: 'No frames to show', text: 'RenderQ doesn\'t know where this job wrote its files' };
  return { icon: 'image', title: 'Not rendered yet', text: job.value.fileName };
});

function openExternally() {
  if (problemFile.value) api().openFileWithDefaultApp(problemFile.value);
}

function showInFolder() {
  if (currentFile.value) api().openInExplorer(currentFile.value);
}

// ============================================================ zoom and full view

const viewRef = ref<HTMLElement | null>(null);
const { zoom, percent, panning, style: pictureStyle, fit, zoomTo, zoomBy, handleWheel, startPan } = useZoomPan(
  viewRef,
  () => (isMovie.value ? null : picture.value),
);

// Another job starts with its newest frame, fitted
watch(() => job.value?.id, () => {
  pinned.value = null;
  fit();
});

const fullButton = ref<HTMLButtonElement | null>(null);

async function toggleFull() {
  full.value = !full.value;
  await nextTick();
  fullButton.value?.focus({ preventScroll: true });
}

/** The page's keyboard shortcuts for the preview; returns whether the key was one of them */
function handleKey(key: string): boolean {
  const sequence = frames.value.length > 1 && !isMovie.value;
  switch (key.toLowerCase()) {
    case 'arrowleft': if (!sequence) return false; step(-1); return true;
    case 'arrowright': if (!sequence) return false; step(1); return true;
    case 'p': if (!sequence) return false; togglePlay(); return true;
    case 'f': toggleFull(); return true;
    case 'a': if (acesUnavailable.value) return false; settings.togglePreviewAces(); return true;
    case '0': fit(); return true;
    case '1': zoomTo(1); return true;
    case '+':
    case '=': zoomBy(1.25); return true;
    case '-': zoomBy(0.8); return true;
    default: return false;
  }
}

defineExpose({ handleKey, toggleFull });
</script>

<style lang="scss">
.preview-pane {
  &--full {
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    background-color: var(--color-background);
  }

  &__header {
    container: preview-header / inline-size;

    .select { width: auto; min-width: 60px; }
  }

  &__output { flex: 0 1 190px; }
  &__layer { flex: 0 1 170px; }
}

.preview-view {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  // Neutral in both themes: colours are judged against it
  background-color: #111;
  color-scheme: dark;

  .empty-state {
    color: #a8a8a8;

    &__title { color: #e0e0e0; }
  }

  &--zoomed { cursor: grab; }
  &--panning { cursor: grabbing; }

  &__image {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: none;
    user-select: none;
  }

  &__note {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: 90%;
    transform: translate(-50%, -50%);
    text-align: center;
    color: #a8a8a8;
    pointer-events: none;
  }

  &__video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  &__loading {
    position: absolute;
    top: 10px;
    right: 10px;
    color: #fff;
    filter: drop-shadow(0 0 2px rgb(0 0 0 / 0.8));
  }
}

.preview-transport {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px var(--spacing-sm);
  background-color: var(--color-surface);
  border-top: 1px solid var(--color-border);

  .slider { flex: 1; min-width: 60px; margin: 0 6px; }

  &__frame {
    @include mono;
    min-width: 92px;
    text-align: right;
    white-space: nowrap;
    color: var(--color-text-secondary);

    strong { color: var(--color-text-primary); }
  }

  &__fps {
    @include mono(11px);
    min-width: 46px;
    text-align: right;
    white-space: nowrap;
    color: var(--color-text-secondary);
  }
}

.preview-info {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  padding: 4px 12px;
  @include mono(11px);
  white-space: nowrap;
  color: var(--color-text-secondary);
  background-color: var(--color-surface);
  border-top: 1px solid var(--color-border);

  &__file {
    flex: 1;
    min-width: 0;
    @include truncate;
  }

  &__colour { @include truncate; }
  &__zoom { min-width: 34px; text-align: right; }
}
</style>
