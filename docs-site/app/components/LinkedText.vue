<template>
  <!-- A text from app/data with links written as [words](https://address) -->
  <template v-for="(part, i) in parts" :key="i"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a><template v-else>{{ part.text }}</template></template>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ text: string }>();
// Splitting on the two groups gives: text, words, address, text, words, address, ...
const parts = computed(() => {
  const pieces = props.text.split(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/);
  return pieces.flatMap((text, i) => (i % 3 === 2 || !text ? [] : [{ text, href: i % 3 === 1 ? pieces[i + 1] : undefined }]));
});
</script>
