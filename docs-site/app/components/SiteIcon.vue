<template>
  <svg class="icon" :width="size" :height="size" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
    <path :d="ICONS[name as IconName]" />
  </svg>
</template>

<script setup lang="ts">
import { ICONS, type IconName } from '../data/icons';

withDefaults(defineProps<{ name: string; size?: number }>(), { size: 22 });
</script>
