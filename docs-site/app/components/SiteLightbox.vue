<template>
  <ClientOnly>
    <Teleport to="body">
      <div v-if="current" class="lightbox" role="dialog" aria-modal="true" :aria-label="current.alt" @click.self="close">
        <button ref="closeButton" type="button" class="lightbox__close" aria-label="Close" @click="close">
          <SiteIcon name="close" :size="26" />
        </button>
        <img :src="current.src" :alt="current.alt" />
      </div>
    </Teleport>
  </ClientOnly>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

const { current, close } = useLightbox();
const closeButton = ref<HTMLButtonElement | null>(null);
let returnFocus: HTMLElement | null = null;

watch(current, async (value) => {
  document.documentElement.style.overflow = value ? 'hidden' : '';
  if (value) {
    returnFocus = document.activeElement as HTMLElement | null;
    await nextTick();
    closeButton.value?.focus();
  } else {
    returnFocus?.focus();
    returnFocus = null;
  }
});

const onKey = (event: KeyboardEvent) => {
  if (!current.value) return;
  if (event.key === 'Escape') close();
  // The close button is the only control in here, so the focus stays on it
  if (event.key === 'Tab') { event.preventDefault(); closeButton.value?.focus(); }
};
onMounted(() => document.addEventListener('keydown', onKey));
onUnmounted(() => document.removeEventListener('keydown', onKey));
</script>
