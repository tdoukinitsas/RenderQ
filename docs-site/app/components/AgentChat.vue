<template>
  <!-- An example of an agent at work. The tools and what they return are RenderQ's own. -->
  <figure class="chat" :aria-label="label">
    <template v-for="(line, i) in lines" :key="i">
      <p v-if="line.who === 'you'" class="chat__you">{{ line.text }}</p>
      <p v-else-if="line.who === 'agent'" class="chat__agent">{{ line.text }}</p>
      <div v-else class="chat__tool">
        <SiteIcon name="check" :size="18" />
        <code>{{ line.tool }}</code>
        <span>{{ line.text }}</span>
      </div>
    </template>
  </figure>
</template>

<script setup lang="ts">
const props = defineProps<{ story: 'render' | 'error' }>();

interface Line { who?: 'you' | 'agent'; tool?: string; text: string }

const STORIES: Record<string, { label: string; lines: Line[] }> = {
  render: {
    label: 'Example: an agent renders four shots',
    lines: [
      { who: 'you', text: "Render shots 010 to 040 of Lighthouse tonight, and tell me when they'll be done." },
      { tool: 'list_render_apps', text: 'Blender 5.3 is ready' },
      { tool: 'add_jobs', text: '4 scenes, 486 frames' },
      { tool: 'start_queue', text: 'rendering sh010' },
      { tool: 'get_queue_status', text: 'finishes tomorrow at 02:14' },
      { who: 'agent', text: "All four shots are in the queue and sh010 is rendering. They should be done at about 02:14. I'll keep an eye on them." },
      { tool: 'wait_for_events', text: 'queue completed' },
      { who: 'agent', text: 'All 486 frames are rendered, with no errors.' },
    ],
  },
  error: {
    label: 'Example: an agent fills in two frames that failed',
    lines: [
      { tool: 'wait_for_events', text: 'sh030 completed, 2 frames skipped' },
      { tool: 'get_render_log', text: 'out of GPU memory at frames 1077 and 1078' },
      { tool: 'update_job', text: '20 frames per Blender process' },
      { tool: 'render_jobs', text: 'sh030 again, only the missing frames' },
      { who: 'agent', text: 'Shot 030 ran out of GPU memory on two frames. I set Blender to restart every 20 frames, which frees its memory, and started those two again.' },
      { tool: 'wait_for_events', text: 'sh030 completed' },
      { who: 'agent', text: 'Both frames are there now. The queue should finish at 03:21.' },
    ],
  },
};
const { label, lines } = STORIES[props.story]!;
</script>
