/**
 * Updates from RenderQ's GitHub releases: looks for a new version, downloads it and starts its installer, each only when
 * the user says so. The page shows it all (composables/useUpdater.ts, components/UpdateModal.vue); this file keeps the
 * state and sends it there whenever it changes.
 *
 * Nothing from the release but its version number reaches the page: the page can run Node code, so it must never show
 * text from the internet (release notes).
 */
const { app, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');

const SITE = 'https://tdoukinitsas.github.io/RenderQ/';
const FIRST_CHECK = 5 * 1000;                // not while the app is still starting
const CHECK_EVERY = 4 * 60 * 60 * 1000;      // a render queue stays open for days

// macOS only lets an app replace itself when it is signed, and RenderQ isn't: there the website has the new version
const canInstall = process.platform !== 'darwin';

/**
 * @param {object} options
 * @param {() => import('electron').BrowserWindow | null} options.getWindow
 * @param {() => boolean} options.isRendering A render process is running: no update is installed then
 * @param {() => boolean} options.closesAgents Installing also closes the MCP server of connected agents
 */
function setupUpdater({ getWindow, isRendering, closesAgents }) {
  const state = {
    /** unavailable (not an installed app) | idle | available | downloading | ready | failed */
    phase: app.isPackaged ? 'idle' : 'unavailable',
    currentVersion: app.getVersion(),
    version: null,
    percent: 0,
    canInstall,
  };
  const snapshot = () => ({ ...state, closesAgents: closesAgents() });

  function set(changes) {
    const wasDownloading = state.phase === 'downloading';
    Object.assign(state, changes);
    const window = getWindow();
    if (!window) return;
    window.webContents.send('update-state', snapshot());
    // The taskbar button shows the download, unless it shows a render
    const downloading = state.phase === 'downloading';
    if (process.platform === 'win32' && (downloading || wasDownloading) && !isRendering()) window.setProgressBar(downloading ? state.percent / 100 : -1);
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;   // a downloaded update that isn't installed right away

  autoUpdater.on('update-available', (info) => set({ phase: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => set({ phase: 'idle', version: null }));
  autoUpdater.on('download-progress', (progress) => set({ percent: progress.percent }));
  autoUpdater.on('update-downloaded', (info) => set({ phase: 'ready', version: info.version, percent: 100 }));
  autoUpdater.on('error', (error) => {
    console.error('Updater:', error?.message ?? error);
    // Downloads report their own errors below; this is an installer that didn't start
    if (state.phase === 'ready') set({ phase: 'failed' });
  });

  async function check() {
    if (state.phase === 'unavailable') return { success: false };
    if (state.phase !== 'downloading' && state.phase !== 'ready') {
      try {
        await autoUpdater.checkForUpdates();
      } catch {
        return { success: false };            // offline, most likely
      }
    }
    return { success: true };
  }

  async function download() {
    if (!canInstall || (state.phase !== 'available' && state.phase !== 'failed')) return;
    set({ phase: 'downloading', percent: 0 });
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      set({ phase: 'failed' });
    }
  }

  ipcMain.handle('get-update-state', snapshot);
  ipcMain.handle('check-for-updates', check);
  ipcMain.handle('download-update', download);
  ipcMain.handle('install-update', () => {
    if (state.phase === 'ready' && !isRendering()) autoUpdater.quitAndInstall();
  });
  ipcMain.handle('open-update-page', (event, page) => {
    const line = /^(\d+)\.(\d+)\./.exec(state.version ?? '');
    return shell.openExternal(page === 'whats-new' ? `${SITE}whats-new/${line ? `${line[1]}-${line[2]}/` : ''}` : `${SITE}#download`);
  });

  if (app.isPackaged) {
    setTimeout(check, FIRST_CHECK);
    setInterval(check, CHECK_EVERY);
  }
}

module.exports = { setupUpdater };
