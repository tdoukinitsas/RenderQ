<template>
  <div class="modal-overlay" @click.self="$emit('cancel')">
    <div ref="dialogRef" class="modal overwrite-modal" role="alertdialog" aria-modal="true" aria-labelledby="overwrite-title" aria-describedby="overwrite-text">
      <div class="modal__header">
        <AppIcon name="warning" :size="22" class="overwrite-modal__icon" />
        <h2 id="overwrite-title">{{ existing.length }} {{ existing.length === 1 ? 'frame exists' : 'frames exist' }} already</h2>
        <button class="btn btn--ghost btn--icon" aria-label="Close" title="Cancel (Esc)" @click="$emit('cancel')"><AppIcon name="close" :size="20" /></button>
      </div>

      <div class="modal__body">
        <p id="overwrite-text">
          The output folder of <strong>{{ job.fileName }}</strong> holds frames {{ framesToRangeString(existing) }}.
        </p>
        <p class="overwrite-modal__path" :title="job.outputDir">{{ job.outputDir }}</p>

        <div class="field">
          <label class="field__label" for="overwrite-range">Frames to render</label>
          <input id="overwrite-range" v-model="range" class="input input--mono" type="text" placeholder="1-10, 50-60" @keydown.enter="renderRange" />
          <span class="field__help">
            {{ missing.length ? `The ${missing.length} missing ${missing.length === 1 ? 'frame is' : 'frames are'} filled in. Change them if you want others.` : 'No frames are missing. Enter the ones to render again.' }}
          </span>
        </div>
      </div>

      <div class="modal__footer">
        <button class="btn btn--ghost" @click="$emit('cancel')">Cancel</button>
        <button class="btn btn--danger" title="Render the whole range again, replacing the files that exist" @click="$emit('overwrite')">Overwrite All</button>
        <button class="btn btn--primary" :disabled="!frames.length" autofocus @click="renderRange">
          Render {{ frames.length }} {{ frames.length === 1 ? 'Frame' : 'Frames' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { RenderJob } from '~/stores/renderQueue';
import { useModalDialog } from '~/composables/useModalDialog';
import { framesToRangeString, jobFrames, parseFrameRanges } from '~/utils/helpers';

const props = defineProps<{
  job: RenderJob;
  existingFrames: Array<{ frame: number; file: string }>;
}>();

const emit = defineEmits<{
  (e: 'overwrite'): void;
  (e: 'adjust', frameRange: string): void;
  (e: 'cancel'): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
useModalDialog(dialogRef, () => emit('cancel'));

const existing = computed(() => props.existingFrames.map(f => f.frame));
const missing = computed(() => {
  const have = new Set(existing.value);
  return jobFrames(props.job).filter(f => !have.has(f));
});

const range = ref(framesToRangeString(missing.value));
const frames = computed(() => parseFrameRanges(range.value));

function renderRange() {
  if (frames.value.length) emit('adjust', range.value.trim());
}
</script>

<style lang="scss">
.overwrite-modal {
  &__icon { color: var(--color-warning-text); }

  &__path {
    margin: 4px 0 20px;
    @include mono;
    @include truncate;
    color: var(--color-text-secondary);
  }
}
</style>
