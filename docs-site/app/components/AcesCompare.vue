<template>
  <!-- The same EXR frame through plain sRGB and through RenderQ's ACES view, with a divider to drag -->
  <figure class="viewer">
    <div class="viewer__view viewer__view--split" :style="{ '--split': `${split}%` }">
      <img :src="asset('frames/srgb.webp')" alt="The frame in plain sRGB: the sun is a flat patch of yellow" width="1600" height="900" loading="lazy" decoding="async" />
      <img class="viewer__over" :src="asset('frames/combined.webp')" alt="The frame through ACES: the sun fades softly into an orange sky" width="1600" height="900" loading="lazy" decoding="async" />
      <i class="viewer__divider" aria-hidden="true" />
      <input v-model.number="split" type="range" min="0" max="100" aria-label="How much of the frame is shown in plain sRGB" :aria-valuetext="`${split}% sRGB, ${100 - split}% ACES`" />
    </div>
    <figcaption class="viewer__info">
      <span>Plain sRGB</span>
      <span>ACES 2.0 SDR</span>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const { asset } = useSite();
const split = ref(42);
</script>
