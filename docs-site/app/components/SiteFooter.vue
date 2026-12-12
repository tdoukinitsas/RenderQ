<template>
  <footer class="foot">
    <div class="container foot__grid">
      <div>
        <NuxtLink to="/" class="brand">
          <img :src="asset('icon.svg')" alt="" width="34" height="34" />
          <span>RenderQ</span>
        </NuxtLink>
        <p class="foot__line">
          Made by <a href="https://github.com/tdoukinitsas" target="_blank" rel="noopener noreferrer">Thomas Doukinitsas</a>
        </p>
        <p class="foot__line">
          Open source under <a href="https://www.gnu.org/licenses/agpl-3.0.en.html" target="_blank" rel="noopener noreferrer">AGPL-3.0</a>
        </p>
      </div>

      <nav class="foot__links" aria-label="Footer">
        <NuxtLink :to="{ path: '/', hash: '#features' }">Features</NuxtLink>
        <NuxtLink to="/whats-new/">What's New</NuxtLink>
        <NuxtLink :to="{ path: '/', hash: '#download' }">Download</NuxtLink>
        <NuxtLink :to="{ path: '/', hash: '#faq' }">Questions</NuxtLink>
        <a href="https://github.com/tdoukinitsas/RenderQ" target="_blank" rel="noopener noreferrer">Source code on GitHub</a>
        <a href="https://github.com/tdoukinitsas/RenderQ/issues" target="_blank" rel="noopener noreferrer">Report a problem</a>
      </nav>

      <p class="foot__small">
        Blender, Cinema 4D, Houdini, After Effects, Nuke and Maya are trademarks of their owners, who are not connected with RenderQ.
      </p>
    </div>
  </footer>
</template>

<script setup lang="ts">
const { asset } = useSite();
</script>
