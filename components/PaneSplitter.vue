<template>
  <div
    class="splitter"
    :class="[`splitter--${axis}`, { 'splitter--dragging': dragging === axis }]"
    role="separator"
    tabindex="0"
    :aria-orientation="axis === 'x' ? 'vertical' : 'horizontal'"
    :aria-label="label"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="value"
    :title="`Drag to resize · double-click to reset · Enter to hide the ${axis === 'x' ? 'queue' : 'preview'}`"
    @pointerdown="startDrag(axis, $event)"
    @dblclick="axis === 'x' ? resetX() : resetY()"
    @keydown="splitterKey(axis, $event)"
  >
    <span class="splitter__grip" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { usePaneLayout } from '~/composables/usePaneLayout';

const props = defineProps<{ axis: 'x' | 'y'; label: string }>();

const { dragging, startDrag, splitterKey, resetX, resetY, queueRatio, previewRatio } = usePaneLayout();
const value = computed(() => Math.round((props.axis === 'x' ? queueRatio.value : previewRatio.value) * 100));
</script>

<style lang="scss">
.splitter {
  flex: 0 0 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--color-surface);
  border: 0 solid var(--color-border);
  touch-action: none;
  user-select: none;
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
  @include focus-inset;

  &--x {
    cursor: col-resize;
    border-width: 0 1px;
  }

  &--y {
    cursor: row-resize;
    border-width: 1px 0;
  }

  &__grip {
    width: 4px;
    height: 16px;
    color: var(--color-text-secondary);
    background-image: radial-gradient(circle, currentColor 1px, transparent 1.4px);
    background-size: 4px 5.33px;
    background-position: center;
    opacity: 0.8;
    pointer-events: none;
  }

  &--y &__grip {
    width: 16px;
    height: 4px;
    background-size: 5.33px 4px;
  }

  &:hover,
  &--dragging {
    background-color: var(--color-surface-hover);
    border-color: var(--color-accent);

    .splitter__grip { color: var(--color-accent-text); opacity: 1; }
  }
}
</style>
