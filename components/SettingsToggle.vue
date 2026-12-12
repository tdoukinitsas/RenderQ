<template>
  <label class="checkbox settings-toggle">
    <input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', ($event.target as HTMLInputElement).checked)" />
    <span>
      <span class="settings-toggle__label">{{ label }}</span>
      <span class="field__help"><slot /></span>
    </span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ label: string; modelValue: boolean }>();
defineEmits<{ (e: 'update:modelValue', value: boolean): void }>();
</script>

<style lang="scss">
.settings-toggle {
  &__label {
    display: block;
    font-weight: 500;
  }

  .field__help {
    display: block;
    margin-top: 2px;
  }
}
</style>
