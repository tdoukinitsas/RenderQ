<template>
  <article :id="feature.id" v-reveal class="row" :class="{ 'row--flip': flip, 'row--lead': lead }">
    <div class="row__copy">
      <NuxtLink v-if="feature.isNew" :to="releasePath" class="new-badge">New in {{ shortVersion }}</NuxtLink>
      <h3 class="display display--md">{{ feature.title }}</h3>
      <p class="lede">{{ feature.text }}</p>
      <ul v-if="feature.points" class="ticks">
        <li v-for="point in feature.points" :key="point">{{ point }}</li>
      </ul>
    </div>
    <FeatureVisual :feature="feature" />
  </article>
</template>

<script setup lang="ts">
import type { TourFeature } from '../data/tour';

defineProps<{ feature: TourFeature; flip?: boolean; lead?: boolean }>();
const { shortVersion, releasePath } = useSite();
</script>
