<template>
  <Teleport to="body">
    <div
      ref="menuEl"
      class="menu"
      role="menu"
      :aria-label="`Actions for ${job.fileName}`"
      :style="position"
      @keydown="handleKeydown"
      @contextmenu.prevent
    >
      <template v-if="count <= 1">
        <button class="menu__item" role="menuitem" @click="run(() => api().openInExplorer(job.outputDir))">
          <AppIcon name="folder_open" />Open Output Folder
        </button>
        <button class="menu__item" role="menuitem" @click="run(() => api().openInExplorer(job.filePath))">
          <AppIcon name="folder" />Open Project Folder
        </button>
        <button class="menu__item" role="menuitem" @click="run(() => api().openFileWithDefaultApp(job.filePath))">
          <AppIcon name="open_in_new" />Open Project in {{ appLabel }}
        </button>
        <div class="menu__divider" role="separator" />
        <button class="menu__item" role="menuitem" :disabled="job.status === 'loading'" @click="run(() => emit('action', 'duplicate'))">
          <AppIcon name="content_copy" />Duplicate
        </button>
      </template>
      <button class="menu__item" role="menuitem" :disabled="count <= 1 && isFirst" @click="run(() => emit('action', 'moveTop'))">
        <AppIcon name="vertical_align_top" />Move to Top{{ suffix }}
      </button>
      <button class="menu__item" role="menuitem" :disabled="count <= 1 && isLast" @click="run(() => emit('action', 'moveBottom'))">
        <AppIcon name="vertical_align_bottom" />Move to Bottom{{ suffix }}
      </button>
      <div class="menu__divider" role="separator" />
      <button class="menu__item" role="menuitem" :disabled="count <= 1 && !canReset" @click="run(() => emit('action', 'reset'))">
        <AppIcon name="restart_alt" />Reset to Pending{{ suffix }}
      </button>
      <button class="menu__item menu__item--danger" role="menuitem" :disabled="count <= 1 && isBusy" @click="run(() => emit('action', 'remove'))">
        <AppIcon name="delete" />Remove{{ suffix }}
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { RenderJob, JobMenuAction } from '~/stores/renderQueue';
import { APPLICATION_INFO } from '~/types/applications';

const props = defineProps<{
  job: RenderJob;
  /** Where it was opened (px in the window) */
  x: number;
  y: number;
  /** Jobs the actions apply to: the whole selection when the job is part of it */
  count: number;
  isFirst: boolean;
  isLast: boolean;
}>();

const emit = defineEmits<{
  (e: 'action', action: JobMenuAction): void;
  /** refocus: closed from the keyboard, the focus goes back to the job */
  (e: 'close', refocus?: boolean): void;
}>();

const api = () => (window as any).electronAPI;
const appLabel = computed(() => APPLICATION_INFO[props.job.applicationType]?.label ?? 'its application');
const suffix = computed(() => (props.count > 1 ? ` (${props.count} jobs)` : ''));
const isBusy = computed(() => props.job.status === 'rendering' || props.job.status === 'paused');
const canReset = computed(() => !['rendering', 'idle', 'loading', 'missing-app'].includes(props.job.status));

const menuEl = ref<HTMLElement | null>(null);
const position = ref({ left: `${props.x}px`, top: `${props.y}px` });

function run(action: () => void) {
  emit('close');
  action();
}

const items = () => Array.from(menuEl.value?.querySelectorAll<HTMLButtonElement>('.menu__item:not(:disabled)') ?? []);

// Arrow keys move between the items; Escape or Tab closes the menu
function handleKeydown(e: KeyboardEvent) {
  const list = items();
  const current = list.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape' || e.key === 'Tab') emit('close', true);
  else if (e.key === 'ArrowDown') list[(current + 1) % list.length]?.focus();
  else if (e.key === 'ArrowUp') list[(current - 1 + list.length) % list.length]?.focus();
  else if (e.key === 'Home') list[0]?.focus();
  else if (e.key === 'End') list[list.length - 1]?.focus();
  else {
    e.stopPropagation();   // the page's shortcuts are off while a menu is open
    return;
  }
  e.preventDefault();
  e.stopPropagation();
}

function closeOutside(e: Event) {
  if (!menuEl.value?.contains(e.target as Node)) emit('close');
}
const closeMenu = () => emit('close');

onMounted(() => {
  // Stay inside the window
  const { width, height } = menuEl.value!.getBoundingClientRect();
  position.value = {
    left: `${Math.max(4, Math.min(props.x, window.innerWidth - width - 4))}px`,
    top: `${Math.max(4, Math.min(props.y, window.innerHeight - height - 4))}px`,
  };
  items()[0]?.focus({ preventScroll: true });
  document.addEventListener('pointerdown', closeOutside, true);
  document.addEventListener('wheel', closeOutside, true);
  window.addEventListener('resize', closeMenu);
  window.addEventListener('blur', closeMenu);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', closeOutside, true);
  document.removeEventListener('wheel', closeOutside, true);
  window.removeEventListener('resize', closeMenu);
  window.removeEventListener('blur', closeMenu);
});
</script>
