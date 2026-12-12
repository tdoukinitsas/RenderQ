<template>
  <label class="field">
    <span class="field__label">{{ label }}</span>
    <input
      class="input"
      :class="{ 'input--mono': mono, 'settings-input--number': type === 'number' }"
      :type="type"
      :min="type === 'number' ? 0 : undefined"
      :value="modelValue ?? (type === 'number' ? 0 : '')"
      :placeholder="placeholder"
      @change="$emit('change', ($event.target as HTMLInputElement).value)"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
    />
    <span class="field__help"><slot /></span>
  </label>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  label: string;
  modelValue?: string | number | null;
  type?: 'text' | 'number';
  placeholder?: string;
  mono?: boolean;
}>(), { modelValue: null, type: 'text', placeholder: '', mono: false });
defineEmits<{ (e: 'change', value: string): void }>();
</script>

<style lang="scss">
.settings-input--number { max-width: 140px; }
</style>
