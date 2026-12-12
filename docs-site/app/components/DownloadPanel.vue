<template>
  <section id="download" class="download">
    <div class="container">
      <p class="eyebrow">Free and open source</p>
      <h2 class="display display--lg">Download RenderQ {{ shortVersion }}</h2>
      <p v-if="detectedOS" class="download__hint">The right version for this computer:</p>

      <div class="download__grid">
        <PlatformCard v-for="key in suggested" :key="key" :platform="key" :href="links[key]" />
      </div>

      <div v-if="detectedOS === 'mac'" class="note">
        <h3>The first time you open it on macOS</h3>
        <p>RenderQ isn't notarised by Apple yet, so macOS may call it damaged. Move it to Applications, then run this once in Terminal:</p>
        <code>xattr -cr /Applications/RenderQ.app</code>
      </div>
      <div v-if="detectedOS === 'windows'" class="note">
        <h3>The first time you open it on Windows</h3>
        <p>RenderQ isn't code-signed yet, so Windows SmartScreen may step in. You only need to do this once:</p>
        <ol>
          <li>Choose <strong>More info</strong>.</li>
          <li>Choose <strong>Run anyway</strong>.</li>
        </ol>
      </div>

      <div v-if="others.length" class="download__more">
        <button type="button" class="btn btn--ghost" :aria-expanded="showAll" @click="showAll = !showAll">
          {{ showAll ? 'Hide other systems' : 'Show other systems' }}
        </button>
        <div v-if="showAll" class="download__grid">
          <PlatformCard v-for="key in others" :key="key" :platform="key" :href="links[key]" />
        </div>
      </div>

      <p class="download__formats">
        <span>Other formats:</span>
        <a v-for="format in formats" :key="format.href" :href="format.href">{{ format.label }}</a>
        <a href="https://github.com/tdoukinitsas/RenderQ/releases" target="_blank" rel="noopener noreferrer">All releases</a>
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const { shortVersion } = useSite();
const { detectedOS, suggested, others, links, formats } = useDownloads();
const showAll = ref(false);
</script>
