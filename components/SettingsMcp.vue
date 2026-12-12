<template>
  <p class="field__help">
    Lets AI agents such as Claude, Codex or Cursor run this queue through the Model Context Protocol: add scene files, change jobs, load and
    save queues, start and stop renders, and follow progress, finish times and errors. Everything an agent does shows here as it happens.
  </p>

  <SettingsToggle label="Enable the MCP server" :model-value="settings.mcpEnabled" @update:model-value="settings.setMcpEnabled($event)">
    Runs on this computer only (127.0.0.1), protected by an access token. Connected agents can start RenderQ when they need it.
  </SettingsToggle>

  <div class="mcp-status" :class="`mcp-status--${statusKind}`" role="status"><i aria-hidden="true" />{{ statusText }}</div>

  <div class="field">
    <label class="field__label" for="mcp-port">Port</label>
    <div class="field__row">
      <input id="mcp-port" v-model.number="port" class="input input--mono mcp-port" type="number" min="1024" max="65535" @keydown.enter="applyPort" />
      <button v-if="port !== settings.mcpPort" class="btn btn--primary" @click="applyPort">Use</button>
    </div>
    <span v-if="portError" class="field__help field__help--error">{{ portError }}</span>
    <span v-else class="field__help">Normally {{ DEFAULT_MCP_PORT }}. Connected agents find a new port by themselves.</span>
  </div>

  <SettingsToggle label="Let agents set scripts and executables" :model-value="settings.mcpAllowScripts" @update:model-value="settings.setMcpAllowScripts($event)">
    Pre-render Python (Blender, Nuke) and a job's own executable run code on this computer. While this is off, agents can change every other job
    setting, but not these.
  </SettingsToggle>

  <h3 class="settings-pane__group">Connect an agent</h3>
  <p class="field__help">
    Adds RenderQ to the agent's own MCP settings. Its other settings are kept, and a backup of the file is saved next to it. The agent runs a
    small bridge inside RenderQ, so nothing else needs installing.
  </p>

  <div class="mcp-clients">
    <div v-for="client in clients" :key="client.id" class="mcp-client">
      <div class="mcp-client__text">
        <div class="mcp-client__name">
          {{ client.name }}
          <span class="badge" :class="STATE[stateOf(client)].badge">{{ STATE[stateOf(client)].label }}</span>
        </div>
        <span v-if="client.description" class="field__help">{{ client.description }}</span>
        <span class="mcp-client__path" :title="client.configPath">{{ client.configPath }}</span>
        <span v-if="messages[client.id] || client.error" class="field__help" :class="{ 'field__help--error': messages[client.id]?.error ?? true }">
          {{ messages[client.id]?.text ?? client.error }}
        </span>
      </div>
      <button class="btn btn--sm" :disabled="busy === client.id" @click="install(client)">
        {{ client.state === 'installed' ? 'Reinstall' : client.state === 'outdated' ? 'Update' : 'Install' }}
      </button>
      <button v-if="client.state !== 'not-installed'" class="btn btn--sm" :disabled="busy === client.id" @click="uninstall(client)">Remove</button>
      <button class="btn btn--icon btn--sm" :title="`Copy the settings to add to ${client.name} by hand`" :aria-label="`Copy the settings for ${client.name}`" @click="copyClient(client)">
        <AppIcon :name="copied === client.id ? 'check' : 'content_copy'" :size="16" />
      </button>
    </div>
    <p v-if="clientsError" class="field__help field__help--error">{{ clientsError }}</p>
  </div>
  <p class="field__help">
    ChatGPT only connects to MCP servers on the internet, not to programs on your computer. Use OpenAI Codex instead.
  </p>

  <h3 class="settings-pane__group">Other agents</h3>
  <div class="field">
    <span class="field__label">Command (stdio)</span>
    <span class="field__help">Run this with the environment variable <code>ELECTRON_RUN_AS_NODE=1</code>. Most agents take it as a JSON entry.</span>
    <pre class="mcp-code">{{ commandLine || '…' }}</pre>
    <button class="btn btn--sm mcp-copy" :disabled="!genericConfig" @click="copy(genericConfig, 'generic')">
      <AppIcon :name="copied === 'generic' ? 'check' : 'content_copy'" :size="16" />{{ copied === 'generic' ? 'Copied' : 'Copy as JSON' }}
    </button>
  </div>
  <div class="field">
    <span class="field__label">Streamable HTTP</span>
    <span class="field__help">For agents that connect over HTTP. They can't start RenderQ, and the token is a new one every time RenderQ starts.</span>
    <pre class="mcp-code">{{ status?.url || `http://127.0.0.1:${settings.mcpPort}/mcp` }}
Authorization: Bearer {{ status?.token ? '•'.repeat(12) : '(enable the server first)' }}</pre>
    <button class="btn btn--sm mcp-copy" :disabled="!status?.token" @click="copy(`URL: ${status!.url}\nAuthorization: Bearer ${status!.token}`, 'http')">
      <AppIcon :name="copied === 'http' ? 'check' : 'content_copy'" :size="16" />{{ copied === 'http' ? 'Copied' : 'Copy URL and token' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { DEFAULT_MCP_PORT, useSettingsStore } from '~/stores/settings';
import type { McpClientStatus, McpServerStatus } from '~/types/electron';

const settings = useSettingsStore();
const api = () => (window as any).electronAPI;

// ============================================================ server

const status = ref<McpServerStatus | null>(null);

const statusKind = computed(() => {
  if (!settings.mcpEnabled) return 'off';
  const state = status.value?.state;
  return state === 'running' ? 'on' : state === 'error' ? 'error' : state === 'stopped' ? 'off' : 'starting';
});

const statusText = computed(() => {
  const s = status.value;
  if (!settings.mcpEnabled) return 'Off';
  if (!s || s.state === 'starting') return 'Starting…';
  if (s.state === 'error') return `Not running: ${s.error}`;
  if (s.state !== 'running') return 'Stopped';
  const names = [...new Set(s.sessions.map(x => x.name.replace(/ \(via renderq-mcp\)$/, '')))];
  const agents = s.sessions.length ? `${s.sessions.length} ${s.sessions.length === 1 ? 'agent' : 'agents'} connected (${names.join(', ')})` : 'no agents connected';
  return `Running at ${s.url}, ${agents}`;
});

const port = ref(settings.mcpPort);
const portError = ref('');

function applyPort() {
  const next = Number(port.value);
  const valid = Number.isInteger(next) && next >= 1024 && next <= 65535;
  portError.value = valid ? '' : 'Enter a port between 1024 and 65535.';
  if (valid && next !== settings.mcpPort) settings.setMcpPort(next);
}

// ============================================================ agents

const clients = ref<McpClientStatus[]>([]);
const clientsError = ref('');
const messages = reactive<Record<string, { text: string; error: boolean }>>({});
const busy = ref<string | null>(null);
const genericConfig = ref('');
const commandLine = ref('');

const STATE = {
  installed: { label: 'Connected', badge: 'badge--success' },
  outdated: { label: 'Needs an update', badge: 'badge--warning' },
  detected: { label: 'Not connected', badge: '' },
  missing: { label: 'Not found', badge: '' },
};
const stateOf = (c: McpClientStatus) => (c.state === 'installed' || c.state === 'outdated' ? c.state : c.detected ? 'detected' : 'missing');

async function refreshClients() {
  const result = await api()?.mcpGetClients?.();
  if (!result) return;
  if (result.success) clients.value = result.clients;
  clientsError.value = result.success ? '' : result.error || 'The agents\' settings could not be read';
  // For other agents: the usual "mcpServers" entry
  const snippet = await api().mcpClientSnippet?.('claude-desktop');
  if (!snippet?.success) return;
  genericConfig.value = snippet.text;
  try {
    const entry = JSON.parse(snippet.text).mcpServers.renderq;
    commandLine.value = [entry.command, ...entry.args].map((a: string) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  } catch { /* only the JSON can be copied */ }
}

async function change(client: McpClientStatus, action: () => Promise<{ text: string; error: boolean }>) {
  busy.value = client.id;
  try {
    messages[client.id] = await action();
  } finally {
    busy.value = null;
    await refreshClients();
  }
}

const install = (client: McpClientStatus) => change(client, async () => {
  const result = await api().mcpInstallClient(client.id);
  if (!result.success) return { text: result.error || 'RenderQ could not be added', error: true };
  if (!settings.mcpEnabled) settings.setMcpEnabled(true);
  return { text: `Added. ${result.restartHint || ''}`.trim(), error: false };
});

const uninstall = (client: McpClientStatus) => change(client, async () => {
  const result = await api().mcpUninstallClient(client.id);
  return result.success ? { text: 'Removed.', error: false } : { text: result.error || 'RenderQ could not be removed', error: true };
});

// ============================================================ clipboard

const copied = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

function copy(text: string, key: string) {
  api()?.copyText?.(text);
  copied.value = key;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copied.value = null; }, 2000);
}

async function copyClient(client: McpClientStatus) {
  const result = await api().mcpClientSnippet(client.id);
  if (result.success) copy(result.text, client.id);
  else messages[client.id] = { text: result.error || 'The settings could not be written out', error: true };
}

onMounted(async () => {
  api()?.onMcpStatus?.((next: McpServerStatus) => { status.value = next; });
  refreshClients();
  status.value = (await api()?.mcpGetStatus?.()) ?? null;
});
onUnmounted(() => {
  api()?.removeAllListeners?.('mcp-status');
  clearTimeout(copiedTimer);
});
</script>

<style lang="scss">
.mcp-status {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  font-size: 13px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-md);

  i {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: var(--color-text-disabled);
  }

  &--on i { background-color: var(--color-success); }
  &--starting i { background-color: var(--color-warning); }
  &--error i { background-color: var(--color-danger); }
}

.field__row > .mcp-port { flex: 0 0 140px; }

.mcp-clients {
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-md);
  overflow: hidden;
}

.mcp-client {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  background-color: var(--color-surface);

  & + & { border-top: 1px solid var(--color-border); }

  &__text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  &__name {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    font-weight: 600;
  }

  &__path {
    @include mono(11px);
    @include truncate;
    color: var(--color-text-secondary);
  }
}

.mcp-code {
  padding: 10px 12px;
  @include mono;
  white-space: pre-wrap;
  word-break: break-all;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius-md);
}

.mcp-copy { align-self: flex-start; }
</style>
