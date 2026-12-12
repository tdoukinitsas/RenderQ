<template>
  <div class="app">
    <AppHeader
      :version="appVersion"
      :settings-open="settingsOpen"
      :inert="previewFull"
      @settings="settingsOpen = !settingsOpen"
      @close-settings="settingsOpen = false"
      @shortcuts="shortcutsOpen = true"
    />

    <div class="app__body">
      <main ref="panesRef" class="panes" :class="{ 'panes--dragging': dragging }" :inert="settingsOpen">
        <QueuePane
          v-if="shown.queue"
          :style="queueStyle"
          :inert="previewFull"
          @add-files="files.browseForScenes()"
          @drop-files="(paths) => files.loadSceneFiles(paths)"
          @load="files.loadQueue()"
          @save="files.saveQueue()"
          @start="run.beginRender()"
          @pause="run.pauseRendering()"
          @resume="run.resumeRendering()"
          @stop="run.stopRendering()"
        />
        <PaneBar v-else id="queue" axis="x" :note="queue.hasJobs ? `${queue.jobs.length}` : undefined" />

        <template v-if="rightShown">
          <PaneSplitter v-if="shown.queue" axis="x" label="Resize the queue" />
          <div ref="columnRef" class="panes__column" :style="rightStyle">
            <PreviewPane v-if="shown.preview" ref="previewRef" v-model:full="previewFull" :style="previewStyle" />
            <PaneBar v-else id="preview" axis="y" />
            <PaneSplitter v-if="shown.preview && shown.monitor" axis="y" label="Resize the preview" />
            <MonitorPane v-if="shown.monitor" :style="monitorStyle" :inert="previewFull" />
            <PaneBar v-else id="monitor" axis="y" />
          </div>
        </template>
        <template v-else>
          <PaneBar id="preview" axis="x" />
          <PaneBar id="monitor" axis="x" />
        </template>
      </main>

      <SettingsPage v-if="settingsOpen" @close="settingsOpen = false" />
    </div>

    <!-- Screen reader announcements: render started, finished, failed -->
    <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ politeMessage }}</div>
    <div class="sr-only" role="alert" aria-live="assertive" aria-atomic="true">{{ urgentMessage }}</div>

    <ShortcutsModal v-if="shortcutsOpen" @close="shortcutsOpen = false" />
    <UpdateModal v-if="updateOpen" :rendering="queue.isRendering" />
    <OverwriteWarningModal
      v-if="overwriteWarning"
      :job="overwriteWarning.job"
      :existing-frames="overwriteWarning.existingFrames"
      @overwrite="run.overwriteExisting()"
      @adjust="(range) => run.renderFrames(range)"
      @cancel="run.cancelOverwrite()"
    />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRenderQueueStore } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { useSystemMonitorStore } from '~/stores/systemMonitor';
import { useAppPaths } from '~/composables/useAppPaths';
import { useMcpBridge } from '~/composables/useMcpBridge';
import { usePaneLayout } from '~/composables/usePaneLayout';
import { useQueueFiles } from '~/composables/useQueueFiles';
import { useQueueSelection } from '~/composables/useQueueSelection';
import { useRenderRun } from '~/composables/useRenderRun';
import { useTheme } from '~/composables/useTheme';
import { useUpdater } from '~/composables/useUpdater';
import { formatTime, getFileName } from '~/utils/helpers';

const queue = useRenderQueueStore();
const settings = useSettingsStore();
const systemMonitor = useSystemMonitorStore();

const { shown, rightShown, dragging, panesRef, columnRef, queueStyle, rightStyle, previewStyle, monitorStyle, setPane, fitMonitor, restored, saveLayout } = usePaneLayout();
const selection = useQueueSelection();
const theme = useTheme();
const { getAppPathForType, getAppPathForJob, detectApps } = useAppPaths();
const files = useQueueFiles();
const run = useRenderRun({
  onStopped: reason => mcp.setStopReason(reason),
  onQueueDone: summary => mcp.markQueueCompleted(summary),
});
const { overwriteWarning, politeMessage, urgentMessage } = run;

// MCP server: agents read and edit the queue and drive renders (Settings > MCP server)
const mcp = useMcpBridge({
  addSceneFiles: (paths, options) => files.loadSceneFiles(paths, options),
  startRender: options => run.beginRender({ ...options, fromAgent: true }),
  pauseRender: () => run.pauseRendering(),
  resumeRender: () => run.resumeRendering(),
  stopRender: () => run.stopRendering(),
  saveQueueTo: filePath => files.saveQueueToFile(filePath),
  loadQueueFrom: (filePath, mode) => files.loadQueueFromFile(filePath, mode),
  getAppPathForType,
  getAppPathForJob,
});

// New versions: the dialog doesn't come up over a render or a question about one
const updater = useUpdater();
const updateOpen = updater.dialogOpen;
updater.listen(() => queue.isRendering || !!overwriteWarning.value);

const appVersion = ref('2.7.0');
const settingsOpen = ref(false);
const shortcutsOpen = ref(false);
const previewFull = ref(false);
const previewRef = ref<{ handleKey: (key: string) => boolean; toggleFull: () => void } | null>(null);

// ============================================================ keyboard shortcuts

const closest = (target: EventTarget | null, selector: string) => !!(target as HTMLElement | null)?.closest?.(selector);
// Keys typed into a field belong to the field, and Space and Enter to a focused button
const isField = (target: EventTarget | null) =>
  closest(target, 'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable=""], [contenteditable="true"]');
const isControl = (target: EventTarget | null) =>
  closest(target, 'button, a[href], input, select, textarea, summary, video, audio, [role="button"], [role="menuitem"], [role="separator"]');
// The keys that move through the queue scroll the other panes when one of those has the focus
const isInQueue = (target: EventTarget | null) =>
  !(target instanceof Element) || target === document.body || target === document.documentElement || closest(target, '.queue-pane');

const JOB_KEYS = ['Delete', 'Backspace', 'Enter', 'ArrowUp', 'ArrowDown', 'd', 'D'];

function handleKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;
  // Dialogs and the settings handle their own keys
  if (settingsOpen.value || overwriteWarning.value || shortcutsOpen.value || updateOpen.value) {
    if (settingsOpen.value && e.key === 'Escape') settingsOpen.value = false;
    return;
  }
  if (handleShortcut(e)) e.preventDefault();
}

function handleShortcut(e: KeyboardEvent): boolean {
  const typing = isField(e.target);
  const onControl = isControl(e.target);
  // A focused job row is what the keys act on: it is selected first
  const row = (e.target as HTMLElement | null)?.matches?.('[data-job-id]') ? (e.target as HTMLElement).dataset.jobId! : null;
  if (row && JOB_KEYS.includes(e.key) && !queue.selectedJobIds.includes(row)) selection.selectOnly(row);
  const selected = [...queue.selectedJobIds];

  if (e.key === 'Escape') {
    if (previewFull.value) {
      previewRef.value?.toggleFull();
      return true;
    }
    if (typing || !selected.length) return false;
    selection.selectOnly(null);
    return true;
  }
  if (typing) return false;

  if (e.key === 'F1' || e.key === '?') {
    shortcutsOpen.value = true;
    return true;
  }

  if (e.ctrlKey || e.metaKey) {
    if (e.altKey || e.shiftKey) return false;
    switch (e.key.toLowerCase()) {
      case 'i':
        files.browseForScenes();
        return true;
      case 'a':
        selection.selectAll();
        // the Edit menu's Select All may select the page's text as well
        setTimeout(() => window.getSelection()?.removeAllRanges(), 0);
        return true;
      case 'd':
        if (!queue.selectedJobId) return false;
        selection.runAction(queue.selectedJobId, 'duplicate');
        return true;
      default:
        return false;
    }
  }

  if (e.altKey) {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !selected.length) return false;
    queue.moveJobsBy(selected, e.key === 'ArrowUp' ? -1 : 1);
    if (queue.selectedJobId) selection.focusJob(queue.selectedJobId);
    return true;
  }

  switch (e.key) {
    case ' ':
      if (onControl) return false;
      run.toggleRendering();
      return true;
    case 'Delete':
    case 'Backspace':
      if (!selected.length || !isInQueue(e.target) || onControl) return false;
      selection.remove(selected);
      return true;
    case 'ArrowUp':
    case 'ArrowDown':
      if (!isInQueue(e.target) || previewFull.value) return false;
      selection.moveBy(e.key === 'ArrowUp' ? -1 : 1, e.shiftKey);
      return true;
    case 'Home':
    case 'End':
      if (!isInQueue(e.target) || onControl || previewFull.value) return false;
      selection.moveTo(e.key === 'Home' ? 0 : queue.jobs.length - 1, e.shiftKey);
      return true;
    case 'Enter':
      if (onControl || !queue.selectedJobId || previewFull.value) return false;
      selection.toggleExpanded(queue.selectedJobId);
      return true;
    case 'f':
    case 'F':
      if (!shown.preview) {
        setPane('preview', true);
        nextTick(() => previewRef.value?.toggleFull());
        return true;
      }
  }
  return previewRef.value?.handleKey(e.key) ?? false;
}

// ============================================================ window

function updateWindowTitle() {
  const api = (window as any).electronAPI;
  if (!api?.setWindowTitle) return;
  let title = `RenderQ v${appVersion.value} - ${queue.currentQueueFile ? getFileName(queue.currentQueueFile) : 'Unsaved Queue'}`;
  if (queue.isRendering && queue.totalEstimatedTime > 0) {
    title += ` (${Math.round(queue.totalProgress)}% Rendered, ${formatTime(queue.totalEstimatedTime)} left)`;
  }
  api.setWindowTitle(title);
  api.setTaskbarProgress?.(queue.isRendering ? queue.totalProgress / 100 : 0);
}
watch([() => queue.isRendering, () => queue.totalProgress, () => queue.currentQueueFile, appVersion], updateWindowTitle);

// A file dropped beside the queue would open in place of the app
const ignoreFileDrop = (e: DragEvent) => {
  if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'none';
};

function saveBeforeLeaving() {
  saveLayout();
  queue.flushAutoSave();
}

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('pagehide', saveBeforeLeaving);
  window.addEventListener('dragover', ignoreFileDrop);
  window.addEventListener('drop', ignoreFileDrop);

  // First launch: the monitor gets the height its bars need, once the fonts are in
  if (!restored) (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(fitMonitor));

  const api = (window as any).electronAPI;
  if (!api) return;
  systemMonitor.startMonitoring();
  await settings.loadSettings();
  theme.apply();
  await queue.loadAutoSaved();
  api.onMenuSaveQueue?.((saveAs: boolean) => files.saveQueue(saveAs));
  api.onMenuLoadQueue?.(() => files.loadQueue());

  try {
    appVersion.value = (await api.getAppVersion?.()) || appVersion.value;
  } catch (e) {
    console.warn('Failed to get app version:', e);
  }
  await detectApps();
  run.listen();
  updateWindowTitle();
  mcp.ready();   // agents can use the queue from now on
});

onUnmounted(() => {
  systemMonitor.stopMonitoring();
  run.stopListening();
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('pagehide', saveBeforeLeaving);
  window.removeEventListener('dragover', ignoreFileDrop);
  window.removeEventListener('drop', ignoreFileDrop);
  saveBeforeLeaving();
});
</script>

<style lang="scss">
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;

  &__body {
    position: relative;
    flex: 1;
    min-height: 0;
  }
}

.panes {
  display: flex;
  height: 100%;

  &__column {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  // Nothing under the pointer reacts while a splitter is dragged
  &--dragging .pane { pointer-events: none; }
}
</style>
