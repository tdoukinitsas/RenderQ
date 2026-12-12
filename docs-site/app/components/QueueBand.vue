<template>
  <!-- The site's motif: the app's queue without its words. Finished jobs are dim, one is filling up, the rest wait. -->
  <div class="band" :class="{ 'band--live': live }" :style="{ '--at': at }" aria-hidden="true">
    <div v-for="i in rows" :key="i" class="band__job" :style="{ '--i': i - 1, '--color': `var(--app-${QUEUE[(i - 1) % QUEUE.length]})` }"><i /></div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  rows?: number;
  /** How far the queue is: 1.4 is one job done and the second at 40% */
  at?: number;
  /** Carries on rendering from there, slowly, until the last job is done */
  live?: boolean;
}>(), { rows: 7, at: 1.4, live: false });

// The same jobs as in the screenshots
const QUEUE = ['blender', 'blender', 'nuke', 'houdini', 'cinema4d', 'maya', 'aftereffects'];
</script>
