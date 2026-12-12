<template>
  <!-- Which installation of an application renders its jobs -->
  <div class="app-path">
    <div class="field" role="radiogroup" :aria-label="`${info.label} installation`">
      <span class="field__label">Installation</span>
      <button
        v-for="choice in choices"
        :key="choice.path"
        class="app-path__choice"
        role="radio"
        :aria-checked="choice.path === current"
        @click="choose(choice.path)"
      >
        <AppIcon :name="choice.path === current ? 'check' : 'terminal'" />
        <span class="app-path__text">
          <span class="app-path__version">{{ choice.label }}</span>
          <span class="app-path__file" :title="choice.path">{{ choice.path }}</span>
        </span>
      </button>
      <span v-if="loaded && !choices.length" class="field__help">No {{ info.label }} was found in the usual folders. Choose its executable below.</span>
    </div>

    <div class="field">
      <label class="field__label" :for="`path-${app}`">Another executable</label>
      <div class="field__row">
        <input
          :id="`path-${app}`"
          v-model.trim="typed"
          class="input input--mono"
          type="text"
          :placeholder="EXECUTABLE[app].placeholder"
          @keydown.enter="useTyped"
        />
        <button v-if="typed && typed !== current" class="btn btn--primary" @click="useTyped">Use</button>
        <button class="btn" @click="browse">Browse…</button>
      </div>
      <span v-if="error" class="field__help field__help--error">{{ error }}</span>
      <span v-else class="field__help">{{ EXECUTABLE[app].help }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRenderQueueStore } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { APPLICATION_INFO, ApplicationType, type AppInstallation } from '~/types/applications';

const props = defineProps<{ app: ApplicationType }>();

const queue = useRenderQueueStore();
const settings = useSettingsStore();
const api = () => (window as any).electronAPI;

const EXECUTABLE: Record<ApplicationType, { placeholder: string; help: string }> = {
  [ApplicationType.BLENDER]: { placeholder: 'C:\\Program Files\\Blender Foundation\\Blender\\blender.exe', help: 'blender.exe' },
  [ApplicationType.CINEMA4D]: { placeholder: 'Path to Commandline.exe', help: 'Commandline.exe, in the Cinema 4D folder.' },
  [ApplicationType.HOUDINI]: { placeholder: 'Path to hbatch.exe', help: 'hbatch.exe, in the bin folder of Houdini.' },
  [ApplicationType.AFTER_EFFECTS]: { placeholder: 'Path to aerender.exe', help: 'aerender.exe, in the Support Files folder. RenderQ doesn\'t use the After Effects application itself.' },
  [ApplicationType.NUKE]: { placeholder: 'Path to Nuke.exe', help: 'Nuke.exe, with its version in the name.' },
  [ApplicationType.MAYA]: { placeholder: 'Path to Render.exe', help: 'Render.exe, in the bin folder of Maya.' },
};

const info = computed(() => APPLICATION_INFO[props.app]);
const current = computed(() => settings.applicationPaths[props.app] || '');

const found = ref<AppInstallation[]>([]);
const loaded = ref(false);
const typed = ref('');
const error = ref('');

// The command line renderer where there is one, not the application with its window
const executable = (i: AppInstallation) => i.commandLinePath || i.path;

const choices = computed(() => {
  const list = found.value.map(i => ({ path: executable(i), label: `${info.value.label} ${i.version}` }));
  if (current.value && !list.some(c => c.path === current.value)) list.push({ path: current.value, label: 'Chosen by you' });
  return list;
});

const FINDERS: Record<ApplicationType, string> = {
  [ApplicationType.BLENDER]: 'findBlenderInstallations',
  [ApplicationType.CINEMA4D]: 'findCinema4DInstallations',
  [ApplicationType.HOUDINI]: 'findHoudiniInstallations',
  [ApplicationType.AFTER_EFFECTS]: 'findAfterEffectsInstallations',
  [ApplicationType.NUKE]: 'findNukeInstallations',
  [ApplicationType.MAYA]: 'findMayaInstallations',
};

onMounted(async () => {
  try {
    found.value = (await api()[FINDERS[props.app]]?.()) || [];
  } catch (e) {
    console.error(`Failed to look for ${info.value.label}:`, e);
  }
  loaded.value = true;
});

function choose(path: string) {
  settings.setAppPath(props.app, path);
  if (props.app === ApplicationType.BLENDER) queue.setBlenderPath(path);
  // Jobs whose application was missing can render now
  if (!queue.getAppInstallations(props.app).some((i: AppInstallation) => executable(i) === path)) {
    queue.setAppInstallations(props.app, [
      ...queue.getAppInstallations(props.app),
      { type: props.app, version: 'Custom', path, folder: 'Custom Installation' },
    ]);
  }
  queue.validateJobApplications();
}

async function useTyped() {
  error.value = '';
  if (!typed.value) return;
  if (api().pathExists && !(await api().pathExists(typed.value))) {
    error.value = 'There is no file at this path.';
    return;
  }
  choose(typed.value);
  typed.value = '';
}

async function browse() {
  const path = await api().browseAppPath?.(props.app);
  if (!path) return;
  error.value = '';
  typed.value = '';
  choose(path);
}
</script>

<style lang="scss">
.app-path {
  display: flex;
  flex-direction: column;
  gap: 18px;

  &__choice {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 6px 12px;
    text-align: left;
    color: var(--color-text-secondary);
    background-color: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--border-radius-md);
    cursor: pointer;
    transition: background-color var(--transition-fast), border-color var(--transition-fast);

    &:hover {
      background-color: var(--color-surface-hover);
      border-color: var(--color-accent);
    }

    &[aria-checked='true'] {
      color: var(--color-accent-text);
      background-color: var(--color-accent-subtle);
      border-color: var(--color-accent);
    }
  }

  &__text { min-width: 0; }

  &__version {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  &__file {
    display: block;
    @include mono(11px);
    @include truncate;
    color: var(--color-text-secondary);
  }
}
</style>
