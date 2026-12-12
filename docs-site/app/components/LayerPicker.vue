<template>
  <!-- A small copy of the app's preview: pick a layer of a real EXR frame. The pictures were made by RenderQ's own reader. -->
  <figure class="viewer">
    <div class="viewer__bar">
      <span class="viewer__title">Preview</span>
      <div class="viewer__layers" role="group" aria-label="Layer">
        <button v-for="l in LAYERS" :key="l.id" type="button" :aria-pressed="l.id === layer.id" @click="layer = l">{{ l.name }}</button>
      </div>
    </div>
    <div class="viewer__view">
      <img
        v-for="l in shown"
        :key="l.id"
        :class="{ 'is-on': l.id === layer.id }"
        :src="asset(`frames/${l.id}.webp`)"
        :alt="l.id === layer.id ? l.alt : ''"
        width="1600"
        height="900"
        loading="lazy"
        decoding="async"
      />
    </div>
    <figcaption class="viewer__info">
      <span>sh010_beauty_1048.exr</span>
      <span aria-live="polite">{{ layer.note }}</span>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';

const COLOUR = 'ACEScg, ACES 2.0 SDR view';
const LAYERS = [
  { id: 'combined', name: 'Combined', note: COLOUR, alt: 'The finished frame: a clay figure on a rocky shore looks across the sea to a lighthouse at sunset' },
  { id: 'depth', name: 'Depth', note: 'Near is light, far is dark', alt: 'The same frame as depth: the figure is white, the lighthouse light grey and the sky black' },
  { id: 'normal', name: 'Normal', note: 'Directions as colours', alt: 'The same frame as surface normals, in pinks, blues and purples' },
  { id: 'cryptoobject00', name: 'Cryptomatte', note: 'One colour for each object', alt: 'The same frame with every object in its own flat colour' },
  { id: 'diffuse_color', name: 'Diffuse colour', note: COLOUR, alt: 'The same frame with only the colours of the materials, without any light' },
  { id: 'glossy_direct', name: 'Glossy direct', note: COLOUR, alt: 'The same frame with only the reflected light: bright streaks on the sea and the mirror ball' },
];

const { asset } = useSite();
const layer = ref(LAYERS[0]!);
// A layer is loaded when it is first chosen, and stays so that switching back is instant
const shown = reactive([LAYERS[0]!]);
watch(layer, (l) => { if (!shown.includes(l)) shown.push(l); });
</script>
