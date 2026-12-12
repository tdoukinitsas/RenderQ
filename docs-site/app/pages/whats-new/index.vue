<template>
  <div>
    <section class="news-hero">
      <div class="container">
        <p class="eyebrow">Release notes</p>
        <h1 class="display display--xl">What's new in RenderQ</h1>
        <p class="hero__lead">Each release in plain words, newest first. New here? Take the tour to see everything RenderQ does.</p>
        <NuxtLink to="/" class="btn btn--ghost">Take the tour</NuxtLink>
      </div>
    </section>

    <section class="container news-cards" aria-label="Latest releases">
      <NuxtLink v-for="(release, i) in releases" :key="release.slug" :to="`/whats-new/${release.slug}/`" class="news-card" :class="`tone-${release.tone}`">
        <div class="news-card__copy">
          <span v-if="i === 0" class="new-badge">Latest</span>
          <b class="news-card__version">{{ release.version }}</b>
          <h2 class="display display--md">{{ release.title }}</h2>
          <p>{{ release.summary }}</p>
          <span class="news-card__go">Read more</span>
        </div>
        <img :src="shot(release.shot)" alt="" loading="lazy" />
      </NuxtLink>
    </section>

    <section class="container history">
      <h2 class="display display--md">Earlier releases</h2>
      <ol>
        <li v-for="entry in timeline" :key="entry.version">
          <b>{{ entry.version }}</b>
          <div>
            <h3>{{ entry.title }}</h3>
            <p>{{ entry.text }}</p>
            <p class="history__meta">
              <a :href="releaseUrl(entry.tag)" target="_blank" rel="noopener noreferrer" :aria-label="`RenderQ ${entry.version} on GitHub`">On GitHub</a>
            </p>
          </div>
        </li>
      </ol>
    </section>
  </div>
</template>

<script setup lang="ts">
import { releases, releaseUrl, timeline } from '../../data/releases';

const { shot } = useSite();

usePageSeo('whatsNew');
</script>
