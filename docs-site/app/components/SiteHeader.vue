<template>
  <header class="nav" @keydown.esc="closeMenu">
    <a class="skip" href="#main">Skip to content</a>
    <div class="nav__inner">
      <NuxtLink to="/" class="brand" @click="menuOpen = false">
        <img :src="asset('icon.svg')" alt="" width="34" height="34" />
        <span>RenderQ</span>
      </NuxtLink>

      <nav id="site-menu" class="nav__links" :class="{ 'is-open': menuOpen }" aria-label="Main menu">
        <NuxtLink :to="{ path: '/', hash: '#features' }" @click="menuOpen = false">Features</NuxtLink>
        <NuxtLink :to="{ path: '/', hash: '#mcp' }" @click="menuOpen = false">AI agents</NuxtLink>
        <NuxtLink :to="{ path: '/', hash: '#faq' }" @click="menuOpen = false">Questions</NuxtLink>
        <NuxtLink :to="{ path: '/', hash: '#download' }" @click="menuOpen = false">Download</NuxtLink>
        <a href="https://github.com/tdoukinitsas/RenderQ" target="_blank" rel="noopener noreferrer">GitHub</a>
      </nav>

      <div class="nav__actions">
        <NuxtLink to="/whats-new/" class="nav__new" @click="menuOpen = false">
          <span>What's New</span>
          <b>{{ shortVersion }}</b>
        </NuxtLink>
        <button
          ref="toggle"
          type="button"
          class="nav__toggle"
          :aria-expanded="menuOpen"
          aria-controls="site-menu"
          :aria-label="menuOpen ? 'Close the menu' : 'Menu'"
          @click="menuOpen = !menuOpen"
        >
          <SiteIcon :name="menuOpen ? 'close' : 'menu'" :size="24" />
        </button>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const { asset, shortVersion } = useSite();
const menuOpen = ref(false);
const toggle = ref<HTMLButtonElement | null>(null);

function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  toggle.value?.focus();
}
</script>
