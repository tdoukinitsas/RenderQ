<template>
  <a :href="href" class="platform">
    <span class="platform__name">{{ info.name }}</span>
    <span class="platform__req">{{ info.requires }}</span>
    <span class="platform__cta"><SiteIcon name="download" />{{ info.button }}<small>about {{ info.size }} MB</small></span>
  </a>
</template>

<script setup lang="ts">
import { PLATFORMS, type PlatformKey } from '../composables/useDownloads';

const props = defineProps<{ platform: PlatformKey; href: string }>();
const info = PLATFORMS[props.platform];
</script>
