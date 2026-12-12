<template>
  <div class="site">
    <SiteHeader />
    <main id="main" class="lost">
      <div class="container">
        <p class="eyebrow">Error {{ error.statusCode }}</p>
        <h1 class="display display--xl">{{ error.statusCode === 404 ? 'This frame is missing' : 'Something went wrong' }}</h1>
        <p class="hero__lead">{{ error.statusCode === 404 ? "There's no page at this address. It may have moved." : 'Reload the page to try again.' }}</p>
        <div class="hero__cta"><a :href="asset('')" class="btn btn--brand">Go to the home page</a></div>
      </div>
    </main>
    <SiteFooter />
  </div>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app';

const { error } = defineProps<{ error: NuxtError }>();
const { asset } = useSite();
useHead({ title: 'RenderQ: page not found', meta: [{ name: 'robots', content: 'noindex' }] });
</script>
