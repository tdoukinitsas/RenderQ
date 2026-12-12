<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div
      ref="dialogRef"
      class="modal shortcuts-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      tabindex="-1"
    >
      <div class="modal__header">
        <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
        <button class="btn btn--ghost btn--icon" aria-label="Close" title="Close (Esc)" @click="$emit('close')"><AppIcon name="close" :size="20" /></button>
      </div>

      <div class="modal__body shortcuts-modal__body">
        <section v-for="group in groups" :key="group.title" class="shortcuts-group">
          <h3>{{ group.title }}</h3>
          <dl>
            <div v-for="item in group.items" :key="item.action" class="shortcuts-row">
              <dt>
                <template v-for="(combo, i) in item.keys" :key="combo">
                  <span v-if="i > 0" class="shortcuts-or">or</span>
                  <kbd v-for="part in keyParts(combo)" :key="part">{{ part }}</kbd>
                </template>
              </dt>
              <dd>{{ item.action }}</dd>
            </div>
          </dl>
        </section>
        <p class="shortcuts-note">Shortcuts are paused while you type in a field.</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useModalDialog } from '~/composables/useModalDialog';

const emit = defineEmits<{ (e: 'close'): void }>();

const dialogRef = ref<HTMLElement | null>(null);
useModalDialog(dialogRef, () => emit('close'));

// "Ctrl+Shift+S" -> Ctrl, Shift, S (the + key itself stays whole)
function keyParts(combo: string) {
  return combo === '+' ? ['+'] : combo.split('+');
}

const mod = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';

const groups = [
  {
    title: 'Queue',
    items: [
      { keys: [`${mod}+I`], action: 'Add scene files' },
      { keys: [`${mod}+O`], action: 'Load a queue' },
      { keys: [`${mod}+S`], action: 'Save the queue' },
      { keys: [`${mod}+Shift+S`], action: 'Save the queue as…' },
      { keys: ['Space'], action: 'Start, pause or resume rendering' },
    ],
  },
  {
    title: 'Jobs',
    items: [
      { keys: ['↑', '↓'], action: 'Select the previous / next job' },
      { keys: ['Shift+↑', 'Shift+↓'], action: 'Extend the selection' },
      { keys: ['Home', 'End'], action: 'Select the first / last job' },
      { keys: [`${mod}+A`], action: 'Select all jobs' },
      { keys: [`${mod}+Click`, 'Shift+Click'], action: 'Add to the selection / select a range' },
      { keys: ['Alt+↑', 'Alt+↓'], action: 'Move the selected jobs up / down' },
      { keys: ['Enter'], action: 'Show or hide the job’s settings' },
      { keys: [`${mod}+D`], action: 'Duplicate the job' },
      { keys: ['Delete'], action: 'Remove the selected jobs' },
      { keys: ['Shift+F10'], action: 'Open the job’s menu' },
      { keys: ['Esc'], action: 'Clear the selection' },
    ],
  },
  {
    title: 'Preview',
    items: [
      { keys: ['←', '→'], action: 'Previous / next rendered frame' },
      { keys: ['P'], action: 'Play or stop the sequence' },
      { keys: ['A'], action: 'ACES view of EXR files on or off' },
      { keys: ['F'], action: 'Full view (Esc to leave)' },
      { keys: ['0'], action: 'Zoom to fit' },
      { keys: ['1'], action: 'Actual size (100%)' },
      { keys: ['+', '-'], action: 'Zoom in / out (or scroll; drag to pan)' },
    ],
  },
  {
    title: 'Layout',
    items: [
      { keys: ['Tab'], action: 'Focus a divider, then ←/→ or ↑/↓ to resize the panes' },
      { keys: ['Enter'], action: 'On a divider: hide the queue / preview' },
      { keys: ['Double-click'], action: 'On a divider: back to the default sizes' },
      { keys: ['?', 'F1'], action: 'Show these shortcuts' },
    ],
  },
];
</script>

<style lang="scss">
.shortcuts-modal {
  max-width: 820px;

  &__body {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: var(--spacing-lg) var(--spacing-xl);
  }
}

.shortcuts-group h3 {
  @include overline;
  margin-bottom: var(--spacing-sm);
}

.shortcuts-row {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  min-height: 30px;
  font-size: 13px;

  dt {
    flex: 0 0 150px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
  }

  dd { color: var(--color-text-secondary); }

  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    @include mono(11px);
    background-color: var(--color-background);
    border: 1px solid var(--color-border);
    border-radius: var(--border-radius-sm);
  }
}

.shortcuts-or {
  margin: 0 2px;
  font-size: 11px;
  color: var(--color-text-secondary);
}

.shortcuts-note {
  grid-column: 1 / -1;
  font-size: 12px;
  color: var(--color-text-secondary);
}
</style>
