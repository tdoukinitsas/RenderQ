<template>
  <svg class="icon" :width="size" :height="size" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
    <path :d="ICONS[name]" />
  </svg>
</template>

<script setup lang="ts">
import { ICONS, type IconName } from '~/utils/icons';

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 18 });
</script>
