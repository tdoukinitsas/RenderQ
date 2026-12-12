<template>
  <div class="gauge" :style="{ '--gauge-color': color }">
    <div class="gauge__text">
      <span class="gauge__label">{{ label }}</span>
      <span class="gauge__detail" :title="detail">{{ detail }}</span>
      <span class="gauge__value">{{ Math.round(value) }}%</span>
    </div>
    <div class="gauge__bar" role="meter" :aria-label="label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(value)">
      <div class="gauge__fill" :style="{ width: `${Math.min(100, value)}%` }" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label: string;
  /** Percent */
  value: number;
  detail?: string;
  color: string;
}>();
</script>

<style lang="scss">
.gauge {
  &__text {
    display: flex;
    align-items: baseline;
    gap: var(--spacing-sm);
    margin-bottom: 4px;
    white-space: nowrap;
  }

  &__label {
    min-width: 40px;
    font-size: 12px;
    font-weight: 600;
  }

  &__detail {
    flex: 1;
    min-width: 0;
    @include mono(11px);
    @include truncate;
    color: var(--color-text-secondary);
  }

  &__value {
    @include mono(14px);
    font-weight: 600;
  }

  &__bar {
    height: 8px;
    background-color: var(--color-background);
    border: 1px solid var(--color-border);
    border-radius: var(--border-radius-sm);
    overflow: hidden;
  }

  &__fill {
    height: 100%;
    background-color: var(--gauge-color);
    transition: width var(--transition-base);
  }
}
</style>
