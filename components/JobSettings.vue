<template>
  <div class="job-settings">
    <div v-if="job.error" class="notice notice--error" role="alert">
      <AppIcon name="error" :size="16" /><span>{{ job.error }}</span>
    </div>
    <div v-else-if="failedFramesText" class="notice" role="status">
      <AppIcon name="warning" :size="16" />
      <span>{{ failedFramesText }}<template v-if="job.failedFramesError"><br />{{ job.failedFramesError }}</template></span>
    </div>

    <!-- Frames, resolution and output: the same for every application -->
    <section class="job-settings__section">
      <h4>Frames and output</h4>
      <div class="job-settings__grid">
        <div class="field">
          <label class="checkbox">
            <input type="checkbox" :checked="job.useCustomFrameRange" :disabled="locked" @change="toggleCustomFrameRange" />
            <span>Custom frame range</span>
          </label>
          <input
            v-if="job.useCustomFrameRange"
            type="text"
            class="input input--sm input--mono"
            aria-label="Frame range"
            :value="job.frameRanges"
            :disabled="locked"
            placeholder="1-100, 150-200, 250"
            title="Frames and ranges, separated by commas"
            @input="emit('update', { frameRanges: ($event.target as HTMLInputElement).value })"
          />
          <span v-else class="job-settings__value">{{ job.originalFrameStart }} - {{ job.originalFrameEnd }} <small>from the file</small></span>
        </div>

        <!-- Nuke jobs render their Write nodes as set up in the comp -->
        <div v-if="!isNuke" class="field">
          <label class="checkbox">
            <input type="checkbox" :checked="!!settings.resolution" :disabled="locked" @change="toggleCustomResolution" />
            <span>Custom resolution</span>
          </label>
          <div v-if="settings.resolution" class="job-settings__resolution">
            <input type="number" class="input input--sm input--mono" aria-label="Width" min="1" max="16384" :value="settings.resolution.x" :disabled="locked" @input="setResolution('x', $event)" />
            <span>×</span>
            <input type="number" class="input input--sm input--mono" aria-label="Height" min="1" max="16384" :value="settings.resolution.y" :disabled="locked" @input="setResolution('y', $event)" />
          </div>
          <span v-else class="job-settings__value">
            {{ job.resolution.x }} × {{ job.resolution.y }}{{ job.resolution.percentage !== 100 ? ` at ${job.resolution.percentage}%` : '' }} <small>from the file</small>
          </span>
        </div>

        <div class="field">
          <span class="field__label">Format</span>
          <span class="job-settings__value">{{ job.format }} · {{ job.fps }} fps</span>
        </div>
      </div>

      <div v-if="!isNuke" class="field">
        <label class="checkbox">
          <input type="checkbox" :checked="customOutput" :disabled="locked" @change="setSetting('outputPath', customOutput ? undefined : job.outputPath)" />
          <span>Custom output path</span>
        </label>
        <div class="job-settings__output">
          <input
            v-if="customOutput"
            type="text"
            class="input input--sm input--mono"
            aria-label="Output path"
            :value="settings.outputPath"
            :disabled="locked"
            placeholder="C:\renders\output_####"
            @input="setSetting('outputPath', ($event.target as HTMLInputElement).value)"
          />
          <span v-else class="job-settings__value job-settings__path" :title="job.outputPath">{{ job.outputPath || 'No output path' }}</span>
          <button class="btn btn--icon btn--sm" title="Open output folder" aria-label="Open output folder" @click="openOutputFolder">
            <AppIcon name="folder_open" :size="16" />
          </button>
        </div>
      </div>
    </section>

    <!-- Blender -->
    <section v-if="job.applicationType === ApplicationType.BLENDER" class="job-settings__section">
      <h4>Blender</h4>
      <div class="job-settings__grid">
        <label class="field">
          <span class="field__label">Render engine</span>
          <select class="select select--sm" :value="settings.engine || ''" :disabled="locked" @change="setSetting('engine', value($event) || undefined)">
            <option value="">From the file ({{ job.renderEngine }})</option>
            <option value="CYCLES">Cycles</option>
            <option value="BLENDER_EEVEE">EEVEE</option>
            <option value="BLENDER_EEVEE_NEXT">EEVEE Next</option>
            <option value="BLENDER_WORKBENCH">Workbench</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">Compute device</span>
          <select
            class="select select--sm"
            :value="settings.cyclesDevice || ''"
            :disabled="locked || (!!settings.engine && settings.engine !== 'CYCLES')"
            @change="setSetting('cyclesDevice', value($event) || undefined)"
          >
            <option value="">From the file</option>
            <option v-for="backend in gpuBackends" :key="backend" :value="backend">{{ backend }}</option>
          </select>
        </label>
        <label
          class="field"
          title="Blender reloads the file once per process. Smaller chunks spread the frames of split view layers evenly (complete frames arrive sooner); movies are always written in one go."
        >
          <span class="field__label">Frames per Blender process</span>
          <input
            type="number"
            class="input input--sm"
            min="1"
            :value="settings.chunkSize || ''"
            :disabled="locked || movieOnly"
            :placeholder="settings.splitViewLayers ? 'Auto (100)' : 'Auto (whole range)'"
            @change="setSetting('chunkSize', parseInt(value($event), 10) || undefined)"
          />
        </label>
      </div>

      <div v-if="(job.viewLayers?.length || 0) > 1" class="job-settings__group">
        <span class="field__label">View layers</span>
        <div class="job-settings__choices">
          <label v-for="layer in job.viewLayers" :key="layer.name" class="checkbox">
            <input type="checkbox" :checked="selectedLayers.includes(layer.name)" :disabled="locked" @change="toggleLayer(layer.name, checked($event))" />
            <span>{{ layer.name }}</span>
          </label>
        </div>
        <label
          class="checkbox"
          title="Renders every view layer in its own Blender process (much less memory). Use it when each view layer writes its own outputs (e.g. File Output nodes per layer). Each layer's main output goes to a sub-folder named after the layer."
        >
          <input
            type="checkbox"
            :checked="!!settings.splitViewLayers"
            :disabled="locked || selectedLayers.length < 2"
            @change="setSetting('splitViewLayers', checked($event) || undefined)"
          />
          <span>Render view layers separately</span>
        </label>
      </div>

      <div class="job-settings__group">
        <label class="checkbox" title="Frames whose output file already exists are not rendered again. Stop and start at any time: the render continues where it left off.">
          <input type="checkbox" :checked="settings.skipExisting !== false" :disabled="locked || movieOnly" @change="setSetting('skipExisting', checked($event) ? undefined : false)" />
          <span>Skip frames that are already rendered{{ movieOnly ? ' (not for movie output)' : '' }}</span>
        </label>
        <label class="checkbox" title="Python drivers and scripts stored in the file run, as when you open it in Blender and allow auto-run.">
          <input type="checkbox" :checked="settings.allowPythonScripts !== false" :disabled="locked" @change="setSetting('allowPythonScripts', checked($event) ? undefined : false)" />
          <span>Allow Python drivers and scripts</span>
        </label>
        <div v-if="settings.allowPythonScripts === false && (job.pythonDriverCount || 0) > 0" class="notice">
          <AppIcon name="warning" :size="16" /><span>This file has {{ job.pythonDriverCount }} Python driver(s); they will not evaluate with scripts disabled.</span>
        </div>
        <label class="checkbox" title="Start Blender with factory settings: ignores your preferences and add-ons (GPU devices then come only from 'Compute device').">
          <input type="checkbox" :checked="!!settings.factoryStartup" :disabled="locked" @change="setSetting('factoryStartup', checked($event) || undefined)" />
          <span>Factory startup (no preferences or add-ons)</span>
        </label>
      </div>

      <details class="job-settings__script" :open="!!settings.preRenderPython">
        <summary>Pre-render Python</summary>
        <textarea
          class="input input--mono"
          rows="4"
          spellcheck="false"
          aria-label="Pre-render Python"
          :value="settings.preRenderPython || ''"
          :disabled="locked"
          placeholder="# runs inside Blender before rendering&#10;# available: bpy, scene, layer (view layer of a split render, else None)"
          @change="setSetting('preRenderPython', value($event).trim() || undefined)"
        />
      </details>
    </section>

    <!-- Maya -->
    <section v-else-if="job.applicationType === ApplicationType.MAYA" class="job-settings__section">
      <h4>Maya</h4>
      <div class="job-settings__grid">
        <label class="field">
          <span class="field__label">Renderer</span>
          <select class="select select--sm" :value="settings.renderer || ''" :disabled="locked" @change="setSetting('renderer', value($event) || undefined)">
            <option value="">From the file</option>
            <option value="arnold">Arnold</option>
            <option value="vray">V-Ray</option>
            <option value="renderman">RenderMan</option>
            <option value="redshift">Redshift</option>
            <option value="mayaSoftware">Maya Software</option>
            <option value="mayaHardware2">Maya Hardware 2.0</option>
          </select>
        </label>
      </div>
    </section>

    <!-- Nuke -->
    <section v-else-if="isNuke" class="job-settings__section">
      <h4>Nuke</h4>
      <p v-if="job.nukeVersion" class="job-settings__value">
        {{ job.nukeVersion }}{{ licenseLabel ? ` · ${licenseLabel}` : '' }}{{ job.nukeGuiMode ? ' · GUI mode (hidden)' : '' }}
        <small v-if="job.nukeGuiMode && job.nukeGuiReason">{{ job.nukeGuiReason }}</small>
      </p>

      <div v-if="(job.writeNodes?.length || 0) > 0" class="job-settings__group">
        <span class="field__label">Write nodes</span>
        <label
          v-for="write in job.writeNodes"
          :key="write.name"
          class="checkbox"
          :title="write.connected ? write.file : `${write.file} (no input: nothing to render)`"
        >
          <input type="checkbox" :checked="selectedWrites.includes(write.name)" :disabled="locked || !write.connected" @change="toggleWrite(write.name, checked($event))" />
          <span>{{ write.name }} <small>{{ writeSummary(write) }}</small></span>
        </label>
        <div v-for="write in writesWithoutFrameNumber" :key="`nf-${write.name}`" class="notice">
          <AppIcon name="warning" :size="16" />
          <span>{{ write.name }} writes "{{ getFileName(write.file) }}": there is no frame number (####) in the file name, so every frame overwrites the same file.</span>
        </div>
      </div>
      <div v-else class="notice"><AppIcon name="warning" :size="16" /><span>No Write nodes found in this comp.</span></div>

      <div class="job-settings__grid">
        <label class="field" title="Nuke loads the comp once per process. Smaller chunks restart Nuke now and then (frees memory on long renders).">
          <span class="field__label">Frames per Nuke process</span>
          <input type="number" class="input input--sm" min="1" :value="settings.chunkSize || ''" :disabled="locked" placeholder="Auto (all in one process)" @change="setSetting('chunkSize', parseInt(value($event), 10) || undefined)" />
        </label>
      </div>

      <div class="job-settings__group">
        <label class="checkbox" title="Frames whose output files already exist are not rendered again. Stop and start at any time: the render continues where it left off.">
          <input type="checkbox" :checked="settings.skipExisting !== false" :disabled="locked || movieWrite" @change="setSetting('skipExisting', checked($event) ? undefined : false)" />
          <span>Skip frames that are already rendered{{ movieWrite ? ' (not for movie output)' : '' }}</span>
        </label>
        <label class="checkbox" title="Render even if Nuke reports errors while loading the comp (e.g. a gizmo knob expression), as the Nuke GUI does. Off: such errors stop the job.">
          <input type="checkbox" :checked="settings.ignoreLoadErrors !== false" :disabled="locked" @change="setSetting('ignoreLoadErrors', checked($event) ? undefined : false)" />
          <span>Ignore errors while loading the comp (like the Nuke GUI)</span>
        </label>
        <div v-if="(job.loadErrors?.length || 0) > 0" class="notice">
          <AppIcon name="warning" :size="16" /><span>Loading the comp reported: {{ (job.loadErrors || []).join('; ') }}</span>
        </div>
      </div>

      <details class="job-settings__script" :open="!!settings.preRenderPython">
        <summary>Pre-render Python</summary>
        <textarea
          class="input input--mono"
          rows="4"
          spellcheck="false"
          aria-label="Pre-render Python"
          :value="settings.preRenderPython || ''"
          :disabled="locked"
          placeholder="# runs inside Nuke after the comp is loaded&#10;# available: nuke, tcl(cmd) - e.g. tcl('knob Grade1.white 1.2')&#10;# Nuke Indie: use tcl(), it allows only 10 Python Node objects"
          @change="setSetting('preRenderPython', value($event).trim() || undefined)"
        />
      </details>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { RenderJob } from '~/stores/renderQueue';
import { ApplicationType, type NukeWriteNodeInfo } from '~/types/applications';
import { framesToRangeString, getFileName } from '~/utils/helpers';

const props = defineProps<{ job: RenderJob }>();
const emit = defineEmits<{ (e: 'update', updates: Partial<RenderJob>): void }>();

const locked = computed(() => props.job.status === 'rendering');
const isNuke = computed(() => props.job.applicationType === ApplicationType.NUKE);

// Job settings override the file's and the application's (unset keys = defaults)
const settings = computed<Record<string, any>>(() => (props.job.appSettings || {}) as Record<string, any>);

function setSetting(key: string, next: unknown) {
  const all = { ...settings.value };
  if (next === undefined) delete all[key];
  else all[key] = next;
  emit('update', { appSettings: Object.keys(all).length > 0 ? all as RenderJob['appSettings'] : undefined });
}

const value = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;
const checked = (e: Event) => (e.target as HTMLInputElement).checked;

// GPU back ends for Blender's device list, asked for once for all jobs
const gpuBackends = ref<string[]>(['CPU']);
onMounted(async () => {
  if (props.job.applicationType !== ApplicationType.BLENDER) return;
  try {
    const capabilities = await (window as any).electronAPI?.getGpuCapabilities?.();
    if (capabilities?.supportedBackends) gpuBackends.value = capabilities.supportedBackends;
  } catch (e) {
    console.error('Failed to get GPU capabilities:', e);
  }
});

// ============================================================ frames, resolution, output

function toggleCustomFrameRange() {
  const { job } = props;
  emit('update', {
    useCustomFrameRange: !job.useCustomFrameRange,
    frameRanges: job.useCustomFrameRange ? `${job.originalFrameStart}-${job.originalFrameEnd}` : job.frameRanges,
  });
}

function toggleCustomResolution() {
  const { x, y, percentage } = props.job.resolution;
  setSetting('resolution', settings.value.resolution ? undefined : { x, y, percentage: percentage || 100 });
}

function setResolution(axis: 'x' | 'y', e: Event) {
  setSetting('resolution', { ...settings.value.resolution, [axis]: parseInt(value(e), 10) || props.job.resolution[axis] });
}

// (an empty path while typing keeps the field open)
const customOutput = computed(() => settings.value.outputPath !== undefined);

function openOutputFolder() {
  (window as any).electronAPI?.openInExplorer(props.job.outputDir);
}

// ============================================================ Blender

// The file writes a movie and no pre-render script could switch it to images: no chunks, no skipping
const movieOnly = computed(() => !!props.job.isVideoOutput && !settings.value.preRenderPython);

/** Add or remove a name from a choice; the file's own choice is stored as "no override" */
function choose(key: string, all: string[], fromFile: string[], current: string[], name: string, on: boolean) {
  const next = all.filter(n => (n === name ? on : current.includes(n)));
  if (next.length === 0) return;   // at least one
  const same = next.length === fromFile.length && next.every((n, i) => n === fromFile[i]);
  setSetting(key, same ? undefined : next);
}

const layers = computed(() => props.job.viewLayers || []);
const fileLayers = computed(() => layers.value.filter(l => l.use).map(l => l.name));
const selectedLayers = computed<string[]>(() => (settings.value.viewLayers?.length ? settings.value.viewLayers : fileLayers.value));
const toggleLayer = (name: string, on: boolean) =>
  choose('viewLayers', layers.value.map(l => l.name), fileLayers.value, selectedLayers.value, name, on);

// ============================================================ Nuke

const LICENSE_LABELS: Record<string, string> = {
  nuke: 'Nuke', 'nuke-interactive': 'Nuke (interactive licence)', nukex: 'NukeX',
  'nukex-interactive': 'NukeX (interactive licence)', indie: 'Indie', nc: 'Non-commercial',
};
const licenseLabel = computed(() => LICENSE_LABELS[props.job.nukeLicense || ''] || '');

const writes = computed(() => props.job.writeNodes || []);
const compWrites = computed(() => writes.value.filter(w => !w.disabled && w.connected).map(w => w.name));
const selectedWrites = computed<string[]>(() => (settings.value.writes?.length ? settings.value.writes : compWrites.value));
const toggleWrite = (name: string, on: boolean) =>
  choose('writes', writes.value.map(w => w.name), compWrites.value, selectedWrites.value, name, on);

const selectedWriteInfos = computed(() => writes.value.filter(w => selectedWrites.value.includes(w.name)));
const writesWithoutFrameNumber = computed(() => selectedWriteInfos.value.filter(w => !w.movie && !w.hasFrameNumber));
const movieWrite = computed(() => selectedWriteInfos.value.some(w => w.movie));

function writeSummary(write: NukeWriteNodeInfo) {
  return [
    write.fileType || write.class,
    write.disabled ? 'disabled in comp' : '',
    !write.connected ? 'no input' : '',
    write.useLimit ? `frames ${write.first}-${write.last}` : '',
  ].filter(Boolean).join(' · ');
}

// ============================================================ skipped frames

const failedFramesText = computed(() => {
  const frames = props.job.failedFrames ?? [];
  if (!frames.length) return '';
  const one = frames.length === 1;
  const what = `${frames.length} ${one ? 'frame' : 'frames'} failed twice and ${one ? 'was' : 'were'} skipped: ${framesToRangeString(frames)}.`;
  return props.job.status === 'complete' ? `${what} Reset the job and render it again to fill the ${one ? 'gap' : 'gaps'}.` : what;
});
</script>

<style lang="scss">
.job-settings {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
  padding: 12px var(--spacing-md) var(--spacing-md);
  border-left: 4px solid var(--job-color);
  background-color: var(--color-surface);
  cursor: default;

  &__section {
    display: flex;
    flex-direction: column;
    gap: 12px;

    & + & {
      padding-top: 12px;
      border-top: 1px solid var(--color-border);
    }

    h4 { @include overline; }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px var(--spacing-md);
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__choices {
    display: flex;
    flex-wrap: wrap;
    gap: 6px var(--spacing-md);
  }

  &__value {
    @include mono;
    min-height: 26px;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: 6px;
  }

  small {
    font-family: var(--font-sans);
    font-size: 12px;
    color: var(--color-text-secondary);
  }

  &__resolution,
  &__output {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__path {
    display: block;
    flex: 1;
    min-width: 0;
    line-height: 26px;
    @include truncate;
  }

  &__script {
    summary {
      width: fit-content;
      font-size: 12px;
      font-weight: 500;
      color: var(--color-text-secondary);
      cursor: pointer;

      &:hover { color: var(--color-text-primary); }
    }

    textarea { margin-top: 6px; }
  }
}
</style>
