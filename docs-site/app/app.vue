<template>
  <div class="site">
    <SiteHeader />
    <main id="main">
      <NuxtPage />
    </main>
    <SiteFooter />
    <SiteLightbox />
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import displayFont from '@fontsource/ibm-plex-sans-condensed/files/ibm-plex-sans-condensed-latin-700-normal.woff2?url';

// The headline face is needed for the first paint
useHead({ link: [{ rel: 'preload', as: 'font', type: 'font/woff2', href: displayFont, crossorigin: '' }] });

const { detect } = useDownloads();
onMounted(detect);
</script>
