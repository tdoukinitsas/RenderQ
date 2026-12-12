<template>
  <!-- Over the panes, below the header: renders (and the clocks) carry on behind it -->
  <section ref="pageRef" class="settings-page" role="dialog" aria-labelledby="settings-title" tabindex="-1" @keydown.esc="handleEscape">
    <nav class="settings-nav" aria-label="Settings">
      <h2 id="settings-title" class="settings-nav__title">Settings</h2>
      <template v-for="group in GROUPS" :key="group.title">
        <h3 class="settings-nav__group">{{ group.title }}</h3>
        <button
          v-for="item in group.items"
          :key="item.id"
          class="settings-nav__item"
          :aria-current="section === item.id ? 'page' : undefined"
          @click="section = item.id"
        >
          <AppIcon v-if="item.icon" :name="item.icon" />
          <i v-else class="settings-nav__swatch" :style="{ backgroundColor: `var(--app-${item.id})` }" />
          <span>{{ item.label }}</span>
          <AppIcon v-if="item.app && !settings.applicationPaths[item.app]" name="info" :size="14" title="Not set up" />
        </button>
      </template>
    </nav>

    <div ref="bodyRef" class="settings-page__body">
      <div class="settings-pane">
        <header class="settings-pane__header">
          <h2>{{ current.label }}</h2>
          <button class="btn" title="Close settings (Esc)" @click="$emit('close')"><AppIcon name="close" :size="16" />Close</button>
        </header>

        <template v-if="section === 'general'">
          <SettingsToggle label="Save the queue automatically" :model-value="settings.autoSave" @update:model-value="settings.toggleAutoSave()">
            The queue is brought back after a restart or a crash.
          </SettingsToggle>
          <SettingsToggle label="Desktop notifications" :model-value="settings.notifications" @update:model-value="settings.toggleNotifications()">
            When a job finishes or fails, and when the queue is done.
          </SettingsToggle>
          <SettingsToggle label="Continue after render errors" :model-value="settings.continueOnRenderErrors" @update:model-value="settings.toggleContinueOnRenderErrors()">
            A failed job doesn't stop the queue. Blender and Nuke try a failed frame once more, then skip it and carry on; skipped frames get
            one last try before the job ends, so later jobs that use them aren't left short.
          </SettingsToggle>

          <h3 class="settings-pane__group">Updates</h3>
          <div class="field">
            <div class="field__row">
              <button v-if="updater.hasUpdate.value" class="btn btn--primary" @click="updater.dialogOpen.value = true">Show the Update</button>
              <button v-else class="btn" :disabled="updater.checking.value || updater.state.phase === 'unavailable'" @click="updater.check()">Check for Updates</button>
            </div>
            <span class="field__help" role="status">{{ updateStatus }}</span>
          </div>
        </template>

        <template v-else-if="section === 'appearance'">
          <div class="field">
            <span id="theme-label" class="field__label">Theme</span>
            <div class="segmented segmented--lg settings-pane__fit" role="radiogroup" aria-labelledby="theme-label">
              <button v-for="t in THEMES" :key="t.id" class="segmented__item" role="radio" :aria-checked="settings.theme === t.id" @click="settings.setTheme(t.id)">{{ t.label }}</button>
            </div>
            <span class="field__help">System follows the Windows or macOS setting. The preview keeps its dark surround in every theme.</span>
          </div>
        </template>

        <template v-else-if="section === 'preview'">
          <SettingsToggle label="Show the preview" :model-value="settings.showPreview" @update:model-value="settings.togglePreview()">
            Shows frames as they are rendered. While it is off no frames are read from disk.
          </SettingsToggle>
          <SettingsToggle label="ACES view" :model-value="settings.previewAces" @update:model-value="settings.togglePreviewAces()">
            Shows EXR files through the ACES 2.0 display transform (SDR, sRGB display) instead of plain sRGB. Also in the preview's toolbar, and
            on the A key. Only the preview changes, never your files.
          </SettingsToggle>
          <label class="field">
            <span class="field__label">EXR files that don't say their colour space</span>
            <select class="select" :value="settings.previewUntagged" @change="settings.setPreviewUntagged(($event.target as HTMLSelectElement).value as UntaggedSpace)">
              <option value="auto">Work it out (recommended)</option>
              <option value="lin_rec709">Linear Rec.709</option>
              <option value="acescg">ACEScg</option>
              <option value="acescct">ACEScct</option>
            </select>
            <span class="field__help">Most files name their colour space, or the application that rendered them tells RenderQ. This is for the others.</span>
          </label>
        </template>

        <SettingsMcp v-else-if="section === 'mcp'" />

        <!-- Applications -->
        <template v-else-if="current.app">
          <SettingsAppPath :key="current.app" :app="current.app" />

          <template v-if="section === 'cinema4d'">
            <h3 class="settings-pane__group">Rendering</h3>
            <SettingsInput label="Take" :model-value="apps.cinema4d.take" placeholder="Main" @change="save('cinema4d', { take: $event })">
              Left empty, the scene's active take is rendered.
            </SettingsInput>
            <SettingsInput label="Threads" type="number" :model-value="apps.cinema4d.threads" @change="save('cinema4d', { threads: Number($event) || 0 })">
              0 uses every processor core.
            </SettingsInput>
          </template>

          <template v-else-if="section === 'houdini'">
            <h3 class="settings-pane__group">Rendering</h3>
            <SettingsInput label="Render node" mono :model-value="apps.houdini.renderNode ?? '/out/mantra1'" placeholder="/out/mantra1" @change="save('houdini', { renderNode: $event })">
              Path of the ROP to render, such as /out/mantra1 or /out/karma1.
            </SettingsInput>
          </template>

          <template v-else-if="section === 'aftereffects'">
            <h3 class="settings-pane__group">Rendering</h3>
            <SettingsInput label="Composition" :model-value="apps.aftereffects.composition" placeholder="Main Comp" @change="save('aftereffects', { composition: $event })">
              Left empty, every item in the project's render queue is rendered.
            </SettingsInput>
            <SettingsToggle label="Multi-frame rendering" :model-value="!!apps.aftereffects.multiFrameRendering" @update:model-value="save('aftereffects', { multiFrameRendering: $event })">
              Renders several frames at once.
            </SettingsToggle>
          </template>

          <template v-else-if="section === 'nuke'">
            <h3 class="settings-pane__group">Rendering</h3>
            <label class="field">
              <span class="field__label">Licence</span>
              <select class="select" :value="apps.nuke.licenseMode || 'auto'" @change="save('nuke', { licenseMode: ($event.target as HTMLSelectElement).value })">
                <option value="auto">Automatic (.nkind Indie, .nknc Non-commercial, .nk the first that works)</option>
                <option value="nuke">Nuke</option>
                <option value="nuke-interactive">Nuke, interactive licence (-i)</option>
                <option value="nukex">NukeX</option>
                <option value="nukex-interactive">NukeX, interactive licence (-i)</option>
                <option value="indie">Nuke Indie</option>
                <option value="nc">Nuke Non-commercial</option>
              </select>
              <span class="field__help">Indie only opens .nkind comps, and Non-commercial only .nknc and .nk. Full Nuke opens neither .nkind nor .nknc.</span>
            </label>
            <div>
              <button class="btn" :disabled="detecting" @click="detectLicenses">
                <AppIcon v-if="detecting" name="progress_activity" class="icon--spin" :size="16" />{{ detecting ? 'Checking licences…' : 'Check which licences work' }}
              </button>
              <ul v-if="licenses.length" class="license-list">
                <li v-for="l in licenses" :key="l.license" :class="{ 'license-list__missing': !l.ok }">
                  <AppIcon :name="l.ok ? 'check' : 'close'" :size="16" />{{ l.label }} <small>{{ l.ok ? l.version : l.detail }}</small>
                </li>
              </ul>
              <p v-if="licenseError" class="field__help field__help--error">{{ licenseError }}</p>
            </div>
            <label class="field">
              <span class="field__label">Mode</span>
              <select class="select" :value="apps.nuke.nukeMode || 'auto'" @change="save('nuke', { nukeMode: ($event.target as HTMLSelectElement).value })">
                <option value="auto">Automatic (terminal, or a hidden GUI when a node needs it)</option>
                <option value="terminal">Terminal only</option>
                <option value="gui">GUI (hidden window)</option>
              </select>
              <span class="field__help">Some gizmos only load in Nuke's GUI, such as .gzind gizmos in Nuke Indie. Automatic renders those comps in the GUI, without a window.</span>
            </label>
            <SettingsToggle label="Use the GPU" :model-value="apps.nuke.gpu !== false" @update:model-value="save('nuke', { gpu: $event })">
              For ZDefocus, Kronos, BlinkScript and other GPU nodes. Otherwise Nuke renders them on the processor.
            </SettingsToggle>
            <SettingsInput label="Threads" type="number" :model-value="apps.nuke.threads" @change="save('nuke', { threads: Number($event) || 0 })">
              0 uses every processor core.
            </SettingsInput>
            <SettingsInput label="Cache memory" mono :model-value="apps.nuke.cacheSize" placeholder="Nuke's default" @change="save('nuke', { cacheSize: $event.trim() })">
              The most memory Nuke's cache may use, such as 16G.
            </SettingsInput>
          </template>

          <p v-else-if="section === 'blender' || section === 'maya'" class="field__help">
            {{ section === 'blender' ? 'Engine, device, view layers and scripts' : 'The renderer' }} can be set for each job: open its settings in the queue.
          </p>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useUpdater } from '~/composables/useUpdater';
import { useSettingsStore, type ThemeSetting, type UntaggedSpace } from '~/stores/settings';
import { APPLICATION_INFO, ApplicationType } from '~/types/applications';
import type { IconName } from '~/utils/icons';

const emit = defineEmits<{ (e: 'close'): void }>();
const settings = useSettingsStore();

interface Section { id: string; label: string; icon?: IconName; app?: ApplicationType }

const GROUPS: { title: string; items: Section[] }[] = [
  {
    title: 'RenderQ',
    items: [
      { id: 'general', label: 'General', icon: 'tune' },
      { id: 'appearance', label: 'Appearance', icon: 'contrast' },
      { id: 'preview', label: 'Preview', icon: 'image' },
      { id: 'mcp', label: 'MCP server', icon: 'hub' },
    ],
  },
  { title: 'Applications', items: Object.values(APPLICATION_INFO).map(app => ({ id: app.type, label: app.label, app: app.type })) },
];
const THEMES: { id: ThemeSetting; label: string }[] = [
  { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }, { id: 'system', label: 'System' },
];

const section = ref('general');
const current = computed(() => GROUPS.flatMap(g => g.items).find(i => i.id === section.value)!);

const pageRef = ref<HTMLElement | null>(null);
const bodyRef = ref<HTMLElement | null>(null);
watch(section, () => bodyRef.value?.scrollTo(0, 0), { flush: 'post' });

// Settings of the applications, saved as they are changed
const apps = computed(() => settings.appSettings as Record<string, Record<string, any>>);
const save = (app: string, changes: Record<string, unknown>) => settings.updateAppSettings(app as any, changes as any);

// ============================================================ updates

const updater = useUpdater();
const updateStatus = computed(() => {
  const { phase, currentVersion, version } = updater.state;
  if (phase === 'unavailable') return 'Only for the installed app: this copy runs from its source code.';
  if (updater.hasUpdate.value) return `You have ${currentVersion}, and ${version} is ${phase === 'ready' ? 'ready to install' : 'available'}.`;
  if (updater.checking.value) return 'Checking…';
  if (updater.checked.value === 'failed') return 'RenderQ couldn\'t check for updates. Is this computer online?';
  if (updater.checked.value === 'newest') return `${currentVersion} is the newest version.`;
  return `You have ${currentVersion}. RenderQ looks for a new version when it starts and every few hours, and asks before it installs one.`;
});

// ============================================================ Nuke licences

interface LicenseResult { license: string; label: string; ok: boolean; version?: string; detail?: string }
const detecting = ref(false);
const licenses = ref<LicenseResult[]>([]);
const licenseError = ref('');

async function detectLicenses() {
  detecting.value = true;
  licenses.value = [];
  licenseError.value = '';
  try {
    const result = await (window as any).electronAPI.detectNukeLicenses({ appPath: settings.applicationPaths.nuke || '' });
    if (result.success) licenses.value = result.results;
    else licenseError.value = result.error;
  } finally {
    detecting.value = false;
  }
}

// ============================================================ focus

function handleEscape(e: KeyboardEvent) {
  e.stopPropagation();
  e.preventDefault();
  (document.activeElement as HTMLElement | null)?.blur();   // a field being edited is saved first
  emit('close');
}

let cameFrom: HTMLElement | null = null;
onMounted(() => {
  cameFrom = document.activeElement as HTMLElement | null;
  pageRef.value?.focus({ preventScroll: true });
});
onUnmounted(() => cameFrom?.focus?.({ preventScroll: true }));
</script>

<style lang="scss">
.settings-page {
  position: absolute;
  inset: 0;
  z-index: var(--z-overlay);
  display: flex;
  background-color: var(--color-background);

  &:focus { outline: none; }

  &__body {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 20px var(--spacing-lg) 40px;
  }
}

.settings-nav {
  flex: 0 0 220px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px var(--spacing-sm);
  overflow-y: auto;
  background-color: var(--color-surface);
  border-right: 1px solid var(--color-border);

  &__title {
    padding: 4px 12px 0;
    font-size: 18px;
  }

  &__group {
    @include overline;
    padding: var(--spacing-md) 12px 6px;
  }

  &__item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    padding: 0 12px;
    font-size: 13px;
    font-weight: 500;
    text-align: left;
    color: var(--color-text-secondary);
    background: none;
    border: none;
    border-radius: var(--border-radius-sm);
    cursor: pointer;
    transition: background-color var(--transition-fast), color var(--transition-fast);
    @include focus-inset;

    span { flex: 1; }

    &:hover {
      color: var(--color-text-primary);
      background-color: var(--color-surface-hover);
    }

    &[aria-current] {
      color: var(--color-accent-text);
      background-color: var(--color-accent-subtle);

      &::before {
        content: '';
        position: absolute;
        inset: 0 auto 0 0;
        width: 3px;
        background-color: var(--color-accent);
      }
    }
  }

  &__swatch {
    width: 12px;
    height: 12px;
    margin: 0 3px;
    border-radius: var(--border-radius-sm);
  }
}

// Settings read like prose: not wider than a page of it
.settings-pane {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 640px;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    h2 { font-size: 20px; }
  }

  &__group {
    padding-top: 18px;
    font-size: 15px;
    border-top: 1px solid var(--color-border);
  }

  &__fit { align-self: flex-start; }
}

.license-list {
  margin-top: 10px;
  font-size: 13px;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    line-height: 24px;
  }

  .icon { color: var(--color-success-text); }
  small { color: var(--color-text-secondary); }

  &__missing {
    color: var(--color-text-secondary);

    .icon { color: var(--color-text-disabled); }
  }
}

@media (max-width: 820px) {
  .settings-nav { flex-basis: 170px; }
}
</style>
