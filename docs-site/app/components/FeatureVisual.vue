<template>
  <LayerPicker v-if="feature.visual === 'layers'" />
  <AcesCompare v-else-if="feature.visual === 'aces'" />
  <AgentChat v-else-if="feature.visual === 'agent'" story="render" />
  <AgentChat v-else-if="feature.visual === 'agent-error'" story="error" />
  <ToolList v-else-if="feature.visual === 'tools'" />
  <ShotFrame v-else :name="feature.shot!" :alt="`RenderQ: ${feature.title}`" />
</template>

<script setup lang="ts">
// A feature shows a screenshot, or something to try
defineProps<{ feature: { title: string; shot?: string; visual?: string } }>();
</script>
