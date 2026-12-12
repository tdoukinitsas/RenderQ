<template>
  <button type="button" class="shot" :style="{ '--ratio': `${width} / ${height}` }" :aria-label="`Enlarge: ${alt}`" @click="open(shot(name), alt)">
    <img
      :src="shot(name)"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="eager ? 'eager' : 'lazy'"
      :fetchpriority="eager ? 'high' : undefined"
      decoding="async"
    />
    <span class="shot__zoom"><SiteIcon name="open_in_full" :size="18" /></span>
  </button>
</template>

<script setup lang="ts">
import sizes from '../data/shots.json';

const props = defineProps<{ name: string; alt: string; eager?: boolean }>();

// Written by scripts/screenshots/capture.mjs, with the pictures
const [width, height] = (sizes as Record<string, number[]>)[props.name] ?? [1920, 1080];
const { shot } = useSite();
const { open } = useLightbox();
</script>
