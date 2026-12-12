<template>
  <div v-if="release">
    <nav class="release-nav" aria-label="Releases">
      <div class="container">
        <NuxtLink to="/whats-new/">All releases</NuxtLink>
        <NuxtLink v-for="r in releases" :key="r.slug" :to="`/whats-new/${r.slug}/`" :aria-current="r.slug === release.slug ? 'page' : undefined">{{ r.version }}</NuxtLink>
      </div>
    </nav>

    <section class="release-hero" :class="`tone-${release.tone}`">
      <QueueBand class="release-hero__band" live />
      <div class="container">
        <p class="eyebrow">RenderQ {{ release.version }}</p>
        <h1 class="display display--xl">{{ release.title }}</h1>
        <p class="hero__lead">{{ release.lead }}</p>
        <div class="hero__cta">
          <NuxtLink :to="{ path: '/', hash: '#download' }" class="btn btn--brand"><SiteIcon name="download" />Download RenderQ</NuxtLink>
        </div>
        <ul class="release-jump">
          <li v-for="s in release.sections" :key="s.id"><a :href="`#${s.id}`" @click.prevent="jump(s.id)">{{ s.kicker }}</a></li>
        </ul>
      </div>
    </section>

    <section v-for="s in release.sections" :id="s.id" :key="s.id" class="rel" :class="[`rel--${s.layout}`, `tone-${s.tone}`, { 'rel--beside': s.visual?.startsWith('agent') }]">
      <div v-reveal class="container rel__grid">
        <div class="rel__copy">
          <p class="kicker">{{ s.kicker }}</p>
          <h2 class="display display--lg">{{ s.title }}</h2>
          <p class="lede"><LinkedText :text="s.text" /></p>
          <ul class="ticks">
            <li v-for="point in s.points" :key="point">{{ point }}</li>
          </ul>
        </div>
        <FeatureVisual :feature="s" />
      </div>
    </section>

    <section class="more">
      <div class="container">
        <h2 class="display display--lg">Also in {{ release.version }}</h2>
        <div class="more__grid">
          <article v-for="m in release.more" :key="m.title" v-reveal>
            <SiteIcon :name="m.icon" :size="38" />
            <h3>{{ m.title }}</h3>
            <p>{{ m.text }}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="closing">
      <div class="container">
        <p v-if="release.fixes" class="fixes"><strong>Fixed:</strong> {{ release.fixes }}</p>
        <p class="closing__links">
          <a :href="releaseUrl(release.tag)" target="_blank" rel="noopener noreferrer">This release on GitHub</a>
          <NuxtLink to="/whats-new/">Earlier releases</NuxtLink>
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { PageKey } from '../../composables/usePageSeo';
import { releases, releaseUrl } from '../../data/releases';

// RenderQ's update dialog links to the page of a new version, and not every version has one
definePageMeta({
  middleware: (to) => {
    const version = String(to.params.version);
    if (/^\d+-\d+$/.test(version) && !releases.some(r => r.slug === version)) return navigateTo('/whats-new/', { replace: true });
  },
});

const release = releases.find(r => r.slug === useRoute().params.version);
if (!release) throw createError({ statusCode: 404, statusMessage: 'There is no such release' });

const jump = (id: string) => {
  const top = (document.getElementById(id)?.getBoundingClientRect().top ?? 0) + window.scrollY - 114;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
};

usePageSeo(release.slug as PageKey);
</script>
