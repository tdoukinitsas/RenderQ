<template>
  <!-- A hidden pane: its edge, widened into a bar that says what it holds. Click it or drag it to open the pane. -->
  <button
    type="button"
    class="pane-bar"
    :class="`pane-bar--${axis}`"
    :title="`Show ${pane.label.toLowerCase()}`"
    :aria-label="`Show ${pane.label.toLowerCase()}`"
    @pointerdown="handlePointerDown"
    @click="handleClick"
  >
    <AppIcon :name="pane.icon" />
    <span class="pane-bar__label">{{ pane.label }}</span>
    <span v-if="note" class="pane-bar__note">{{ note }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { PANES, usePaneLayout, type PaneId } from '~/composables/usePaneLayout';

const props = defineProps<{
  id: PaneId;
  /** x: a vertical bar beside the other panes, y: a horizontal one above or below */
  axis: 'x' | 'y';
  note?: string;
}>();

const { setPane, startDrag } = usePaneLayout();
const pane = computed(() => PANES.find(p => p.id === props.id)!);
let dragged = false;

async function handlePointerDown(e: PointerEvent) {
  dragged = false;
  dragged = await startDrag(props.axis, e, 4);
}

function handleClick() {
  if (!dragged) setPane(props.id, true);
  dragged = false;
}
</script>

<style lang="scss">
.pane-bar {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  flex: 0 0 28px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--color-text-secondary);
  background-color: var(--color-surface);
  border: 0 solid var(--color-border);
  cursor: pointer;
  touch-action: none;
  transition: color var(--transition-fast), background-color var(--transition-fast);
  @include focus-inset;

  &:hover {
    color: var(--color-accent-text);
    background-color: var(--color-surface-hover);
  }

  &--x {
    flex-direction: column;
    padding: var(--spacing-sm) 0;
    border-right-width: 1px;

    .pane-bar__label,
    .pane-bar__note { writing-mode: vertical-rl; }

    &:not(:first-child) { border-width: 0 0 0 1px; }
  }

  &--y {
    padding: 0 var(--spacing-md);
    border-bottom-width: 1px;

    &:not(:first-child) { border-width: 1px 0 0; }
  }

  &__note {
    @include mono(11px);
    font-weight: 400;
  }
}
</style>
