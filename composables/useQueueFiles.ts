import { upgradeSavedJob, useRenderQueueStore, type RenderJob } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { useAppPaths } from '~/composables/useAppPaths';
import { useQueueSelection } from '~/composables/useQueueSelection';
import { ApplicationType, getAppTypeFromExtension } from '~/types/applications';
import { getFileName, tidyPath } from '~/utils/helpers';

const DEFAULT_ENGINE: Record<ApplicationType, string> = {
  [ApplicationType.BLENDER]: 'CYCLES',
  [ApplicationType.CINEMA4D]: 'Standard',
  [ApplicationType.HOUDINI]: 'Mantra',
  [ApplicationType.AFTER_EFFECTS]: 'AE Render',
  [ApplicationType.NUKE]: 'Nuke',
  [ApplicationType.MAYA]: 'Maya',
};

export interface AddSceneOptions {
  frameRanges?: string;
  appSettings?: Record<string, any>;
  position?: 'end' | 'top' | number;
}

/** Adding scene files to the queue, and saving and loading queue files */
export function useQueueFiles() {
  const queue = useRenderQueueStore();
  const settings = useSettingsStore();
  const { getAppPathForType, migrateJobPaths } = useAppPaths();
  const { expandedJobIds, selectOnly } = useQueueSelection();
  const api = () => (window as any).electronAPI;

  // ============================================================ scene files

  /**
   * Add scene files as jobs: a "Reading" job for every file at once, then each scene is read in turn.
   * The options are for agents (MCP add_jobs): overrides applied once a scene is read, and where to insert.
   */
  function loadSceneFiles(paths: string[], options: AddSceneOptions = {}): { jobIds: string[]; done: Promise<void> } {
    if (!api()) return { jobIds: [], done: Promise.resolve() };

    const added = paths.map((path) => {
      const filePath = tidyPath(path);
      const app = getAppTypeFromExtension(filePath) || ApplicationType.BLENDER;
      const id = queue.generateId();
      queue.addJob({
        id,
        filePath,
        fileName: getFileName(filePath),
        applicationType: app,
        status: 'loading',
        originalFrameStart: 1,
        originalFrameEnd: 1,
        frameRanges: '1-1',
        renderEngine: DEFAULT_ENGINE[app],
      });
      return { id, filePath, app };
    });
    const jobIds = added.map(a => a.id);

    if (options.position !== undefined && options.position !== 'end' && jobIds.length) {
      queue.moveJobsTo(jobIds, options.position === 'top' ? 0 : Math.min(options.position, queue.jobs.length - jobIds.length));
    }

    const done = (async () => {
      for (const { id, filePath, app } of added) {
        if (!queue.jobs.some(j => j.id === id)) continue;   // removed while it waited for its turn
        try {
          queue.updateJob(id, await readScene(filePath, app, options));
        } catch (e: any) {
          console.error('Error reading scene file:', e);
          queue.updateJob(id, { status: 'error', error: e?.message || 'The scene could not be read' });
        }
      }
    })();
    return { jobIds, done };
  }

  async function readScene(filePath: string, app: ApplicationType, options: AddSceneOptions): Promise<Partial<RenderJob>> {
    const info = api().getSceneInfo
      ? await api().getSceneInfo({
        appPath: getAppPathForType(app),
        sceneFile: filePath,
        appType: app,
        // Nuke: the licence to open the comp with
        appSettings: JSON.parse(JSON.stringify((settings.appSettings as any)?.[app] || {})),
      })
      : { success: true, ...(await api().getBlendInfo({ blenderPath: queue.blenderPath, blendFile: filePath })) };
    if (!info.success) throw new Error(info.error || 'The scene could not be read');

    return {
      originalFrameStart: info.frameStart,
      originalFrameEnd: info.frameEnd,
      frameRanges: `${info.frameStart}-${info.frameEnd}`,
      outputPath: info.outputPath,
      outputDir: info.outputDir,
      renderEngine: info.renderEngine || DEFAULT_ENGINE[app],
      format: info.format,
      resolution: info.resolution || { x: 1920, y: 1080, percentage: 100 },
      fps: info.fps,
      isVideoOutput: info.isVideoOutput || false,
      viewLayers: info.viewLayers,
      pythonDriverCount: info.pythonDriverCount,
      writeNodes: info.writeNodes,
      loadErrors: info.loadErrors,
      nukeVersion: info.nukeVersion,
      nukeLicense: info.nukeLicense,
      nukeGuiMode: info.nukeGuiMode,
      nukeGuiReason: info.nukeGuiReason,
      ...(options.frameRanges ? { frameRanges: options.frameRanges, useCustomFrameRange: true } : {}),
      ...(options.appSettings ? { appSettings: { ...options.appSettings } } : {}),
      // last: agents are told the job is ready as soon as the status changes
      status: 'idle',
    };
  }

  async function browseForScenes() {
    const paths = await (api()?.browseSceneFiles ?? api()?.browseBlendFiles)?.();
    if (paths?.length) loadSceneFiles(paths);
  }

  // ============================================================ queue files

  async function writeQueue(filePath: string | null) {
    const data = JSON.parse(JSON.stringify({ jobs: queue.jobs, blenderPath: queue.blenderPath }));
    const result = await api().saveQueue({ queue: data, filePath });
    if (result?.success && result.filePath) {
      queue.currentQueueFile = result.filePath;
      queue.hasUnsavedChanges = false;
    }
    return result;
  }

  /** Save to the queue's file, or ask for one */
  async function saveQueue(saveAs = false) {
    try {
      const result = await writeQueue(saveAs ? null : queue.currentQueueFile);
      if (result?.error) console.error('Save queue error:', result.error);
    } catch (e) {
      console.error('Save queue failed:', e);
    }
  }

  /** Save without a dialog (MCP save_queue); returns the path written */
  async function saveQueueToFile(filePath: string): Promise<string> {
    const result = await writeQueue(filePath);
    if (!result?.success || !result.filePath) throw new Error(result?.error || 'Could not save the queue file');
    return result.filePath;
  }

  async function loadQueue() {
    try {
      const result = await api().loadQueue();
      if (result?.success && result.queue) applyQueue(result.queue, result.filePath, 'replace');
      else if (result?.error) console.error('Load queue error:', result.error);
    } catch (e) {
      console.error('Load queue failed:', e);
    }
  }

  /** Load without a dialog (MCP load_queue); returns the ids of the jobs it added */
  async function loadQueueFromFile(filePath: string, mode: 'replace' | 'append'): Promise<string[]> {
    const result = await api().loadQueue({ filePath });
    if (!result?.success || !result.queue) throw new Error(result?.error || 'Could not read the queue file');
    return applyQueue(result.queue, result.filePath, mode);
  }

  function applyQueue(file: any, filePath: string, mode: 'replace' | 'append'): string[] {
    const loaded: RenderJob[] = (Array.isArray(file?.jobs) ? file.jobs : []).filter((j: any) => j?.filePath).map((j: any) => ({
      ...upgradeSavedJob(j),
      // nothing is running for them now
      status: ['rendering', 'paused', 'loading'].includes(j.status) ? 'idle' : j.status || 'idle',
    }));
    if (mode === 'append') {
      // a queue can be appended to itself: copies get their own ids
      const taken = new Set(queue.jobs.map(j => j.id));
      for (const job of loaded) {
        if (!job.id || taken.has(job.id)) job.id = queue.generateId();
        taken.add(job.id);
      }
      queue.reorderJobs([...queue.jobs, ...loaded]);
      queue.hasUnsavedChanges = true;
    } else {
      queue.jobs = loaded;
      queue.currentJobIndex = -1;
      selectOnly(null);
      expandedJobIds.value.clear();
      if (file?.blenderPath) queue.setBlenderPath(file.blenderPath);
      queue.currentQueueFile = filePath;
      queue.hasUnsavedChanges = false;
      queue.autoSave();
    }
    migrateJobPaths();
    queue.validateJobApplications();
    return loaded.map(j => j.id);
  }

  return { loadSceneFiles, browseForScenes, saveQueue, saveQueueToFile, loadQueue, loadQueueFromFile };
}
