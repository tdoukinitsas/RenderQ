<template>
  <div class="modal-overlay" @click.self="close">
    <div ref="dialogRef" class="modal update-modal" role="dialog" aria-modal="true" aria-labelledby="update-title" tabindex="-1">
      <div class="modal__header">
        <AppIcon :name="state.phase === 'failed' ? 'warning' : 'download'" :size="22" :class="state.phase === 'failed' ? 'update-modal__warning' : 'update-modal__icon'" />
        <h2 id="update-title">{{ title }}</h2>
        <button class="btn btn--ghost btn--icon" aria-label="Close" title="Close (Esc)" @click="close"><AppIcon name="close" :size="20" /></button>
      </div>

      <div class="modal__body update-modal__body">
        <template v-if="state.phase === 'downloading'">
          <div class="update-modal__progress">
            <div class="progress" role="progressbar" aria-label="Download" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
              <div class="progress__fill" :style="{ width: `${state.percent}%` }" />
            </div>
            <span>{{ percent }}%</span>
          </div>
          <p>You can carry on working. RenderQ tells you when it's ready.</p>
        </template>

        <template v-else-if="state.phase === 'ready'">
          <p>RenderQ saves the queue, closes, installs the update and opens again. You can also leave it until you quit.</p>
          <p v-if="rendering" class="notice"><AppIcon name="info" :size="16" />RenderQ is rendering. You can restart when the queue is done.</p>
          <p v-if="state.closesAgents" class="notice">
            <AppIcon name="info" :size="16" />The update also closes the MCP server that your AI agents use. Afterwards, start a new agent session or reconnect RenderQ in the agent.
          </p>
        </template>

        <p v-else-if="state.phase === 'failed'">Try again, or download RenderQ {{ state.version }} from the website. The log in the monitor says what went wrong.</p>

        <template v-else>
          <p v-if="state.canInstall">You have {{ state.currentVersion }}. RenderQ downloads the update in the background, then asks before it restarts.</p>
          <p v-else>You have {{ state.currentVersion }}. Download the new version from the website and replace RenderQ in your Applications folder.</p>
        </template>

        <button v-if="state.phase !== 'failed'" class="btn update-modal__news" @click="updater.openPage('whats-new')">
          See what's new in {{ line }}<AppIcon name="open_in_new" :size="16" />
        </button>
      </div>

      <div class="modal__footer">
        <button v-if="state.phase === 'downloading'" class="btn" @click="close">Hide</button>
        <template v-else-if="state.phase === 'ready'">
          <button class="btn btn--ghost" @click="close">When I Quit</button>
          <button class="btn btn--primary" :disabled="rendering" @click="updater.install()">Restart and Install</button>
        </template>
        <template v-else-if="state.phase === 'failed'">
          <button class="btn btn--ghost" @click="openDownloadPage">Open Download Page</button>
          <button class="btn btn--primary" @click="updater.download()">Try Again</button>
        </template>
        <template v-else>
          <button class="btn btn--ghost" @click="close">Later</button>
          <button v-if="state.canInstall" class="btn btn--primary" @click="updater.download()">Download Update</button>
          <button v-else class="btn btn--primary" @click="openDownloadPage">Open Download Page</button>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useModalDialog } from '~/composables/useModalDialog';
import { useUpdater } from '~/composables/useUpdater';

defineProps<{ rendering: boolean }>();

const updater = useUpdater();
const { state } = updater;

const close = () => { updater.dialogOpen.value = false; };
const dialogRef = ref<HTMLElement | null>(null);
useModalDialog(dialogRef, close);

const percent = computed(() => Math.round(state.percent));
const line = computed(() => state.version?.split('.').slice(0, 2).join('.'));
const title = computed(() => {
  switch (state.phase) {
    case 'downloading': return `Downloading RenderQ ${state.version}`;
    case 'ready': return `RenderQ ${state.version} is ready to install`;
    case 'failed': return 'The update didn\'t work';
    default: return `RenderQ ${state.version} is available`;
  }
});

function openDownloadPage() {
  updater.openPage('download');
  close();
}
</script>

<style lang="scss">
.update-modal {
  max-width: 500px;

  &__icon { color: var(--color-accent-text); }
  &__warning { color: var(--color-warning-text); }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  &__progress {
    display: flex;
    align-items: center;
    gap: 12px;

    .progress { flex: 1; }

    span {
      @include mono;
      min-width: 4ch;
      text-align: right;
    }
  }

  &__news { align-self: flex-start; }
}
</style>
