import { computed, reactive, ref, watch } from 'vue';
import type { UpdateState } from '~/types/electron';

/**
 * New versions of RenderQ: what electron/updater.js knows about them, and the dialog (components/UpdateModal.vue).
 * The dialog opens by itself once for each step (found, downloaded, failed) and waits while the queue renders; until
 * then, and after "Later", the button in the header leads to it.
 */

const state = reactive<UpdateState>({ phase: 'unavailable', currentVersion: '', version: null, percent: 0, canInstall: true, closesAgents: false });
const dialogOpen = ref(false);
const checking = ref(false);
const checked = ref<'newest' | 'failed' | null>(null);   // the answer to "Check for Updates"
let prompted = '';

const api = () => (window as any).electronAPI;
const hasUpdate = computed(() => state.phase !== 'unavailable' && state.phase !== 'idle');

async function check() {
  checking.value = true;
  checked.value = null;
  try {
    const result = await api().checkForUpdates();
    if (!result?.success) checked.value = 'failed';
    else if (hasUpdate.value) dialogOpen.value = true;
    else checked.value = 'newest';
  } finally {
    checking.value = false;
  }
}

/** Once, from the page. `busy`: something else needs the user, so the dialog waits */
function listen(busy: () => boolean) {
  watch([() => state.phase, () => state.version, busy], () => {
    if (state.phase === 'downloading') prompted = '';   // how every download ends is news
    const step = `${state.phase} ${state.version}`;
    if (busy() || step === prompted || !['available', 'ready', 'failed'].includes(state.phase)) return;
    prompted = step;
    dialogOpen.value = true;
  });
  api()?.onUpdateState?.((next: UpdateState) => Object.assign(state, next));
  api()?.getUpdateState?.().then((now: UpdateState) => Object.assign(state, now));
}

export function useUpdater() {
  return {
    state, hasUpdate, dialogOpen, checking, checked, check, listen,
    download: () => api().downloadUpdate(),
    install: () => api().installUpdate(),
    openPage: (page: 'whats-new' | 'download') => api().openUpdatePage(page),
  };
}
