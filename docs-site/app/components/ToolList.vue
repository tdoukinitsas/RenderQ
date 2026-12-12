<template>
  <dl class="tools">
    <div v-for="group in GROUPS" :key="group.name">
      <dt>{{ group.name }}</dt>
      <dd><code v-for="tool in group.tools" :key="tool">{{ tool }}</code></dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
// electron/mcpTools.js, in the order an agent tends to need them
const GROUPS = [
  { name: 'Read the queue', tools: ['get_queue_status', 'list_jobs', 'get_job', 'list_render_apps', 'get_render_log'] },
  { name: 'Change it', tools: ['add_jobs', 'update_job', 'move_jobs', 'duplicate_job', 'reset_jobs', 'remove_jobs', 'clear_queue'] },
  { name: 'Queue files', tools: ['save_queue', 'load_queue'] },
  { name: 'Render', tools: ['start_queue', 'render_jobs', 'pause_queue', 'resume_queue', 'stop_queue'] },
  { name: 'Follow along', tools: ['wait_for_events'] },
];
</script>
