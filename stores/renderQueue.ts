import { defineStore } from 'pinia';
import {
  ApplicationType,
  APPLICATION_INFO,
  type AppInstallation,
  type ApplicationRenderSettings,
  type BlenderViewLayerInfo,
  type NukeWriteNodeInfo,
} from '~/types/applications';
import { getFileName, jobFrames } from '~/utils/helpers';
import { addOutputFiles, cleanOutputs, outputsFromPaths, type RenderedFile, type RenderOutput } from '~/utils/renderOutputs';

/**
 * Render job - supports all application types
 * Legacy alias: BlendJob is now RenderJob
 */
export interface RenderJob {
  id: string;
  filePath: string;
  fileName: string;
  
  // Application type
  applicationType: ApplicationType;
  
  // Per-job application executable override (optional)
  appExecutablePath?: string;
  
  // Frame range
  frameRanges: string;
  useCustomFrameRange: boolean;
  originalFrameStart: number;
  originalFrameEnd: number;
  
  // Output settings
  outputPath: string;
  outputDir: string;
  format: string;
  resolution: {
    x: number;
    y: number;
    percentage: number;
  };
  fps: number;
  
  // Render engine (Blender-specific, but kept for compatibility)
  renderEngine: string;
  
  // Status
  status: 'idle' | 'rendering' | 'paused' | 'complete' | 'error' | 'missing-app' | 'loading';
  progress: number;
  currentFrame: number;
  totalFrames: number;
  currentSample: number;
  totalSamples: number;
  elapsedTime: number;
  estimatedTimeRemaining: number;
  lastRenderedFrame: string | null;
  error: string | null;
  renderStartTime: number | null;
  frameTimes: number[];
  failedFrames?: number[];               // frames skipped after failing (Blender, Nuke): the job completes with a warning
  failedFramesError?: string | null;     // why the last of them failed
  
  // Output type
  isVideoOutput: boolean;
  outputs: RenderOutput[];               // the image sequences written so far (main output, File Output nodes...)
  lastRenderedAt: number | null;         // when the job last wrote a frame or finished
  
  // Application-specific settings
  appSettings?: ApplicationRenderSettings;
  
  // App-specific fields
  // Blender
  viewLayers?: BlenderViewLayerInfo[];   // from the file
  pythonDriverCount?: number;            // drivers that need "Allow Python drivers & scripts"
  currentLayer?: string | null;          // view layer being rendered (split renders)
  currentFrameNumber?: number;           // scene frame being rendered
  renderPhase?: 'probe' | 'render' | null;
  // Cinema 4D
  takeName?: string;
  // Houdini
  renderNode?: string;
  // After Effects
  composition?: string;
  renderSettingsTemplate?: string;
  outputModuleTemplate?: string;
  // Nuke
  writeNode?: string;                    // legacy
  writeNodes?: NukeWriteNodeInfo[];      // from the comp
  loadErrors?: string[];                 // errors Nuke reported while loading the comp
  nukeVersion?: string;
  nukeLicense?: string;
  nukeGuiMode?: boolean;                 // renders in Nuke's GUI mode (hidden): a node only loads there
  nukeGuiReason?: string | null;
}

// Legacy type alias for backwards compatibility
export type BlendJob = RenderJob;

/** Actions in a job's context menu (applied to every selected job where it makes sense) */
export type JobMenuAction = 'duplicate' | 'moveTop' | 'moveBottom' | 'reset' | 'remove';

export interface RenderQueueState {
  jobs: RenderJob[];
  currentJobIndex: number;
  isRendering: boolean;
  isPaused: boolean;
  /** Rendering only these jobs (an agent's render_jobs); null renders every pending job */
  runJobIds: string[] | null;
  /** Jobs this run has finished (or failed) so far */
  runDoneIds: string[];
  
  // Legacy - kept for backwards compatibility
  blenderPath: string;
  blenderInstallations: { version: string; path: string; folder: string }[];
  
  // Multi-application installations
  appInstallations: Record<ApplicationType, AppInstallation[]>;
  
  totalProgress: number;
  totalEstimatedTime: number;         // time left for the run...
  estimatedAt: number;                // ...as worked out then
  
  // Queue file state
  currentQueueFile: string | null;
  hasUnsavedChanges: boolean;
  
  // Selection state
  selectedJobId: string | null;       // the job shown in the preview (last clicked)
  selectedJobIds: string[];           // every selected job (Ctrl/Shift-click), includes selectedJobId
}

const AUTO_SAVE_DELAY_MS = 500;
const AUTO_SAVE_MAX_WAIT_MS = 5000;   // while a render updates the queue all the time
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let autoSaveDueSince = 0;

/** A job from a saved queue, with the fields newer versions expect */
export function upgradeSavedJob(job: any): RenderJob {
  const { renderedFramePaths, exrLayers: _layers, lastPreviewPath: _preview, ...rest } = job;
  const outputs = cleanOutputs(job.outputs);
  return {
    ...rest,
    // some jobs added by agents were saved with their whole path as the name
    fileName: getFileName(job.filePath),
    applicationType: job.applicationType ?? ApplicationType.BLENDER,
    frameTimes: job.frameTimes ?? [],
    isVideoOutput: job.isVideoOutput ?? false,
    outputs: outputs.length || job.isVideoOutput ? outputs : outputsFromPaths(renderedFramePaths),
    lastRenderedAt: job.lastRenderedAt ?? null,
  };
}

export const useRenderQueueStore = defineStore('renderQueue', {
  state: (): RenderQueueState => ({
    jobs: [],
    currentJobIndex: -1,
    isRendering: false,
    isPaused: false,
    runJobIds: null,
    runDoneIds: [],
    
    // Legacy
    blenderPath: '',
    blenderInstallations: [],
    
    // Multi-app installations
    appInstallations: {
      [ApplicationType.BLENDER]: [],
      [ApplicationType.CINEMA4D]: [],
      [ApplicationType.HOUDINI]: [],
      [ApplicationType.AFTER_EFFECTS]: [],
      [ApplicationType.NUKE]: [],
      [ApplicationType.MAYA]: [],
    },
    
    totalProgress: 0,
    totalEstimatedTime: 0,
    estimatedAt: 0,
    
    // Queue file
    currentQueueFile: null,
    hasUnsavedChanges: false,
    
    // Selection
    selectedJobId: null,
    selectedJobIds: [],
  }),

  getters: {
    hasJobs: (state) => state.jobs.length > 0,
    
    currentJob: (state): RenderJob | null => {
      if (state.currentJobIndex >= 0 && state.currentJobIndex < state.jobs.length) {
        return state.jobs[state.currentJobIndex];
      }
      return null;
    },

    // The job currently selected for preview (or current rendering job if none selected)
    selectedJob: (state): RenderJob | null => {
      if (state.selectedJobId) {
        return state.jobs.find(j => j.id === state.selectedJobId) || null;
      }
      // Default to current rendering job
      if (state.currentJobIndex >= 0 && state.currentJobIndex < state.jobs.length) {
        return state.jobs[state.currentJobIndex];
      }
      return null;
    },

    /** The job the preview shows: the selected one, else the one rendering, else the one that rendered last */
    previewJob: (state): RenderJob | null => {
      const selected = state.selectedJobId ? state.jobs.find(j => j.id === state.selectedJobId) : undefined;
      if (selected) return selected;
      if (state.isRendering && state.jobs[state.currentJobIndex]) return state.jobs[state.currentJobIndex];
      let latest: RenderJob | null = null;
      for (const job of state.jobs) {
        // (jobs finished by older versions have no time: the last one in the list)
        const rendered = job.lastRenderedAt || job.status === 'complete';
        if (rendered && (job.lastRenderedAt ?? 0) >= (latest?.lastRenderedAt ?? 0)) latest = job;
      }
      return latest;
    },

    pendingJobs: (state) => state.jobs.filter(j => j.status === 'idle'),

    /** Pending jobs the current run will render (all of them, or the ones picked with runJobIds) */
    runnablePendingJobs: (state) => state.jobs.filter(j => j.status === 'idle' && (!state.runJobIds || state.runJobIds.includes(j.id))),
    
    completedJobs: (state) => state.jobs.filter(j => j.status === 'complete'),
    
    errorJobs: (state) => state.jobs.filter(j => j.status === 'error'),
    
    missingAppJobs: (state) => state.jobs.filter(j => j.status === 'missing-app'),
    
    /**
     * Get installations for a specific application
     */
    getAppInstallations: (state) => (appType: ApplicationType): AppInstallation[] => {
      return state.appInstallations[appType] || [];
    },
    
    /**
     * Check if an application has any installations
     */
    hasAppInstallations: (state) => (appType: ApplicationType): boolean => {
      return (state.appInstallations[appType]?.length || 0) > 0;
    },
    
    /**
     * Get application info for a job
     */
    getJobAppInfo: () => (job: RenderJob) => {
      return APPLICATION_INFO[job.applicationType];
    },

    /** The jobs of the current run: finished in it, rendering, and still to come */
    runJobs: (state): RenderJob[] => state.jobs.filter((j, i) => state.runDoneIds.includes(j.id) || i === state.currentJobIndex
      || (j.status === 'idle' && (!state.runJobIds || state.runJobIds.includes(j.id)))),
  },

  actions: {
    generateId(): string {
      return `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    },

    addJob(jobData: Partial<RenderJob>) {
      const job: RenderJob = {
        id: jobData.id || this.generateId(),
        filePath: '',
        fileName: '',
        applicationType: ApplicationType.BLENDER, // Default, should be overridden
        frameRanges: '',
        useCustomFrameRange: false,
        originalFrameStart: 1,
        originalFrameEnd: 250,
        outputPath: '',
        outputDir: '',
        renderEngine: 'CYCLES',
        format: 'PNG',
        resolution: { x: 1920, y: 1080, percentage: 100 },
        fps: 24,
        status: 'idle',
        progress: 0,
        currentFrame: 0,
        totalFrames: 0,
        currentSample: 0,
        totalSamples: 0,
        elapsedTime: 0,
        estimatedTimeRemaining: 0,
        lastRenderedFrame: null,
        error: null,
        renderStartTime: null,
        frameTimes: [],
        isVideoOutput: false,
        outputs: [],
        lastRenderedAt: null,
        ...jobData,
      };

      // Calculate total frames
      job.totalFrames = jobFrames(job).length;

      this.jobs.push(job);
      this.hasUnsavedChanges = true;
      this.autoSave();
    },

    removeJob(id: string) {
      this.removeJobs([id]);
    },

    removeJobs(ids: string[]) {
      // The job being rendered (or paused mid-render) stays until it is stopped
      const busyId = this.isRendering ? this.currentJob?.id : undefined;
      const remove = new Set(ids.filter(id => id !== busyId && this.jobs.find(j => j.id === id)?.status !== 'rendering'));
      if (remove.size === 0) return;
      this.reorderJobs(this.jobs.filter(j => !remove.has(j.id)));
      this.selectedJobIds = this.selectedJobIds.filter(id => !remove.has(id));
      if (this.selectedJobId && remove.has(this.selectedJobId)) {
        this.selectJob(this.selectedJobIds[this.selectedJobIds.length - 1] ?? null, { keepSelection: true });
      }
      this.hasUnsavedChanges = true;
    },

    /** Replace the job order, keeping currentJobIndex on the job that is rendering */
    reorderJobs(jobs: RenderJob[]) {
      const currentId = this.currentJob?.id;
      this.jobs = jobs;
      if (currentId) this.currentJobIndex = this.jobs.findIndex(j => j.id === currentId);
      this.autoSave();
    },

    duplicateJob(id: string) {
      const index = this.jobs.findIndex(j => j.id === id);
      // a job still reading its scene has nothing to copy yet
      if (index === -1 || this.jobs[index].status === 'loading') return;
      const source = JSON.parse(JSON.stringify(this.jobs[index])) as RenderJob;
      const copy: RenderJob = {
        ...source,
        id: this.generateId(),
        status: source.status === 'missing-app' ? 'missing-app' : 'idle',
        progress: 0,
        currentFrame: 0,
        currentSample: 0,
        totalSamples: 0,
        elapsedTime: 0,
        estimatedTimeRemaining: 0,
        lastRenderedFrame: null,
        lastRenderedAt: null,
        error: source.status === 'missing-app' ? source.error : null,
        renderStartTime: null,
        frameTimes: [],
        outputs: [],
        failedFrames: [],
        failedFramesError: null,
      };
      const jobs = [...this.jobs];
      jobs.splice(index + 1, 0, copy);
      this.reorderJobs(jobs);
      this.hasUnsavedChanges = true;
      return copy.id;
    },

    /** Move jobs (in their current order) to the top or bottom of the queue */
    moveJobsToEdge(ids: string[], edge: 'top' | 'bottom') {
      const move = new Set(ids);
      const moving = this.jobs.filter(j => move.has(j.id));
      const rest = this.jobs.filter(j => !move.has(j.id));
      this.reorderJobs(edge === 'top' ? [...moving, ...rest] : [...rest, ...moving]);
      this.hasUnsavedChanges = true;
    },

    /** Move jobs one place up (-1) or down (+1); a block stops at the edge of the queue */
    moveJobsBy(ids: string[], delta: -1 | 1) {
      const move = new Set(ids);
      const jobs = [...this.jobs];
      // Walk towards the edge being moved to; a job only swaps with an unselected neighbour,
      // so selected jobs already at the edge hold back the ones behind them.
      for (let k = 0; k < jobs.length; k++) {
        const i = delta < 0 ? k : jobs.length - 1 - k;
        const target = i + delta;
        if (!move.has(jobs[i].id) || target < 0 || target >= jobs.length || move.has(jobs[target].id)) continue;
        [jobs[i], jobs[target]] = [jobs[target], jobs[i]];
      }
      this.reorderJobs(jobs);
      this.hasUnsavedChanges = true;
    },

    /** Put finished, failed or paused jobs back to pending */
    resetJobs(ids: string[]) {
      for (const id of ids) {
        const job = this.jobs.find(j => j.id === id);
        if (!job || job.status === 'rendering' || job.status === 'idle' || job.status === 'loading' || job.status === 'missing-app') continue;
        this.updateJob(id, {
          status: 'idle',
          progress: 0,
          currentFrame: 0,
          elapsedTime: 0,
          estimatedTimeRemaining: 0,
          lastRenderedFrame: null,
          error: null,
          renderStartTime: null,
          frameTimes: [],
          outputs: [],
          lastRenderedAt: null,
          failedFrames: [],
          failedFramesError: null,
        });
      }
    },

    updateJob(id: string, updates: Partial<RenderJob>) {
      const job = this.jobs.find(j => j.id === id);
      if (job) {
        Object.assign(job, updates);
        
        // Recalculate total frames if frame range changed
        if (updates.frameRanges !== undefined || updates.useCustomFrameRange !== undefined) {
          job.totalFrames = jobFrames(job).length;
        }
        
        this.autoSave();
      }
    },

    /** Move jobs (in their current order) to a gap in the queue: before the job now at `index`, or the end */
    moveJobsTo(ids: string[], index: number) {
      const move = new Set(ids);
      const moving = this.jobs.filter(j => move.has(j.id));
      const jobs = [...this.jobs.slice(0, index).filter(j => !move.has(j.id)), ...moving, ...this.jobs.slice(index).filter(j => !move.has(j.id))];
      if (jobs.every((j, i) => j === this.jobs[i])) return;
      this.reorderJobs(jobs);
      this.hasUnsavedChanges = true;
    },

    clearCompleted() {
      this.removeJobs(this.jobs.filter(j => j.status === 'complete').map(j => j.id));
    },

    clearAll() {
      this.jobs = [];
      this.currentJobIndex = -1;
      this.selectJob(null);
      this.autoSave();
    },

    setBlenderPath(path: string) {
      this.blenderPath = path;
    },

    /**
     * Set installations for a specific application type
     */
    setAppInstallations(appType: ApplicationType, installations: AppInstallation[]) {
      this.appInstallations[appType] = installations;
      
      // Keep legacy blenderInstallations in sync
      if (appType === ApplicationType.BLENDER) {
        this.blenderInstallations = installations.map(i => ({
          version: i.version,
          path: i.path,
          folder: i.folder,
        }));
      }
    },
    
    /**
     * Update job status to missing-app if no installation found
     */
    validateJobApplications() {
      for (const job of this.jobs) {
        const hasInstallations = (this.appInstallations[job.applicationType]?.length || 0) > 0;
        const hasOverridePath = !!job.appExecutablePath;
        
        if (!hasInstallations && !hasOverridePath && job.status === 'idle') {
          job.status = 'missing-app';
          job.error = `${APPLICATION_INFO[job.applicationType].name} is not installed or not found`;
        } else if ((hasInstallations || hasOverridePath) && job.status === 'missing-app') {
          // Restore to idle if app is now available
          job.status = 'idle';
          job.error = null;
        }
      }
    },

    setBlenderInstallations(installations: { version: string; path: string; folder: string }[]) {
      this.blenderInstallations = installations;
      if (installations.length > 0 && !this.blenderPath) {
        this.blenderPath = installations[0].path;
      }
    },

    selectJob(jobId: string | null, { keepSelection = false }: { keepSelection?: boolean } = {}) {
      this.selectedJobId = jobId;
      if (!keepSelection) this.selectedJobIds = jobId ? [jobId] : [];
    },

    /** Set the multi-selection; the preview shows `primary` (or the last selected job) */
    setSelection(ids: string[], primary?: string | null) {
      const valid = ids.filter(id => this.jobs.some(j => j.id === id));
      this.selectedJobIds = valid;
      const next = primary !== undefined ? primary : valid[valid.length - 1] ?? null;
      this.selectJob(next && valid.includes(next) ? next : valid[valid.length - 1] ?? null, { keepSelection: true });
    },

    /** Record files a job wrote (`rendered`: just now; otherwise they were on disk already) */
    addJobFiles(jobId: string, files: RenderedFile[], { rendered }: { rendered: boolean }) {
      const job = this.jobs.find(j => j.id === jobId);
      if (!job || !files.length) return;
      if (!job.outputs) job.outputs = [];
      addOutputFiles(job.outputs, files, rendered);
      if (rendered) job.lastRenderedAt = Date.now();
      this.autoSave();
    },

    /** Progress and time left of the run */
    updateTotalProgress() {
      let total = 0;
      let done = 0;
      let pending = 0;
      let current = 0;
      for (const job of this.runJobs) {
        if (job.status === 'error') continue;
        const frames = jobFrames(job).length;
        // progress is unit-agnostic (a Blender job may count frames x view layers)
        const rendered = job.status === 'complete' ? frames : job.status === 'idle' ? 0 : (job.progress / 100) * frames;
        total += frames;
        done += rendered;
        if (job.status === 'idle') pending += frames;
        else current += frames - rendered;
      }
      this.totalProgress = total > 0 ? (done / total) * 100 : 0;

      const averages = this.jobs.filter(j => j.frameTimes.length > 0)
        .map(j => j.frameTimes.reduce((a, b) => a + b, 0) / j.frameTimes.length);
      if (!averages.length) return;
      const average = averages.reduce((a, b) => a + b, 0) / averages.length;
      this.totalEstimatedTime = (this.currentJob?.estimatedTimeRemaining || current * average) + pending * average;
      this.estimatedAt = Date.now();
    },

    /** Save the queue for the next start. Changes are collected: a render updates its job many times a second. */
    autoSave() {
      const now = Date.now();
      if (autoSaveTimer) clearTimeout(autoSaveTimer);
      else autoSaveDueSince = now;
      const delay = Math.max(0, Math.min(AUTO_SAVE_DELAY_MS, autoSaveDueSince + AUTO_SAVE_MAX_WAIT_MS - now));
      autoSaveTimer = setTimeout(() => this.autoSaveNow(), delay);
    },

    /** Write changes that are still waiting (the window is closing) */
    flushAutoSave() {
      if (autoSaveTimer) this.autoSaveNow();
    },

    async autoSaveNow() {
      if (autoSaveTimer) clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        // Filter out jobs that are still loading (incomplete)
        const queueData = this.jobs
          .filter(job => job.status !== 'loading')
          .map(job => ({
          id: job.id,
          filePath: job.filePath,
          fileName: job.fileName,
          applicationType: job.applicationType,
          appExecutablePath: job.appExecutablePath,
          frameRanges: job.frameRanges,
          useCustomFrameRange: job.useCustomFrameRange,
          originalFrameStart: job.originalFrameStart,
          originalFrameEnd: job.originalFrameEnd,
          outputPath: job.outputPath,
          outputDir: job.outputDir,
          renderEngine: job.renderEngine,
          format: job.format,
          resolution: {
            x: job.resolution.x,
            y: job.resolution.y,
            percentage: job.resolution.percentage,
          },
          fps: job.fps,
          status: job.status === 'rendering' || job.status === 'paused' || job.status === 'loading' ? 'idle' : job.status,
          progress: job.status === 'complete' ? 100 : 0,
          currentFrame: 0,
          totalFrames: job.totalFrames,
          currentSample: 0,
          totalSamples: 0,
          elapsedTime: job.status === 'complete' ? job.elapsedTime : 0,
          estimatedTimeRemaining: 0,
          lastRenderedFrame: job.lastRenderedFrame,
          lastRenderedAt: job.lastRenderedAt,
          error: job.status === 'missing-app' ? job.error : null,
          renderStartTime: null,
          frameTimes: [],
          isVideoOutput: job.isVideoOutput ?? false,
          outputs: job.outputs ?? [],
          // App-specific settings
          appSettings: job.appSettings,
          viewLayers: job.viewLayers,
          pythonDriverCount: job.pythonDriverCount,
          takeName: job.takeName,
          renderNode: job.renderNode,
          composition: job.composition,
          renderSettingsTemplate: job.renderSettingsTemplate,
          outputModuleTemplate: job.outputModuleTemplate,
          writeNode: job.writeNode,
          writeNodes: job.writeNodes,
          loadErrors: job.loadErrors,
          nukeVersion: job.nukeVersion,
          nukeLicense: job.nukeLicense,
          nukeGuiMode: job.nukeGuiMode,
          nukeGuiReason: job.nukeGuiReason,
          failedFrames: job.status === 'complete' ? (job.failedFrames ?? []) : [],
          failedFramesError: job.status === 'complete' ? (job.failedFramesError ?? null) : null,
        }));
        
        try {
          // Convert reactive objects to plain objects for IPC serialization
          const plainQueueData = JSON.parse(JSON.stringify(queueData));
          await (window as any).electronAPI.autoSaveQueue(plainQueueData);
        } catch (error) {
          console.error('Failed to auto-save queue:', error);
        }
      }
    },

    async loadAutoSaved() {
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        const result = await (window as any).electronAPI.loadAutoSavedQueue();
        if (result.success && result.queue && result.queue.length > 0) {
          this.jobs = result.queue.filter((job: any) => job?.filePath).map(upgradeSavedJob);

          this.selectJob(null);
          // Validate that applications are available
          this.validateJobApplications();
        }
      }
    },

    /** A new run: every pending job, or only jobIds */
    beginRun(jobIds: string[] | null) {
      this.runJobIds = jobIds?.length ? [...jobIds] : null;
      this.runDoneIds = [];
      this.totalProgress = 0;
      this.totalEstimatedTime = 0;
    },

    startRendering() {
      this.isRendering = true;
      this.isPaused = false;
      
      // Find first pending job of this run (skip missing-app jobs)
      const pendingIndex = this.jobs.findIndex(j => j.status === 'idle' && (!this.runJobIds || this.runJobIds.includes(j.id)));
      if (pendingIndex !== -1) {
        this.currentJobIndex = pendingIndex;
      }
    },

    pauseRendering() {
      this.isPaused = true;
      if (this.currentJob) {
        this.updateJob(this.currentJob.id, { status: 'paused' });
      }
    },

    resumeRendering() {
      this.isPaused = false;
      if (this.currentJob && this.currentJob.status === 'paused') {
        this.updateJob(this.currentJob.id, { status: 'rendering' });
      }
    },

    stopRendering() {
      this.isRendering = false;
      this.isPaused = false;
      this.runJobIds = null;
      if (this.currentJob) {
        this.updateJob(this.currentJob.id, { status: 'idle', progress: 0, currentFrame: 0, currentSample: 0, totalSamples: 0 });
      }
      this.currentJobIndex = -1;
    },

    /** Finish the current job; frames it skipped after failing leave it complete with a warning */
    completeCurrentJob({ failedFrames = [], failedFramesError = null }: { failedFrames?: number[]; failedFramesError?: string | null } = {}) {
      if (this.currentJob) {
        this.runDoneIds.push(this.currentJob.id);
        this.updateJob(this.currentJob.id, { 
          status: 'complete', 
          progress: 100,
          lastRenderedAt: Date.now(),
          elapsedTime: this.currentJob.renderStartTime 
            ? Date.now() - this.currentJob.renderStartTime 
            : 0,
          failedFrames,
          failedFramesError: failedFrames.length ? failedFramesError : null,
        });
      }
      this.advanceToNextPending();
      this.updateTotalProgress();
    },

    /** Fail the current job; with continueQueue the queue moves on to the next pending job */
    errorCurrentJob(error: string, { continueQueue = false }: { continueQueue?: boolean } = {}) {
      if (this.currentJob) {
        this.runDoneIds.push(this.currentJob.id);
        this.updateJob(this.currentJob.id, { status: 'error', error });
      }
      if (continueQueue) {
        this.advanceToNextPending();
        this.updateTotalProgress();
      } else {
        this.isRendering = false;
        this.currentJobIndex = -1;
        this.runJobIds = null;
      }
    },

    /** Move to the next pending job (jobs can be moved or reset above the one that just finished) */
    advanceToNextPending() {
      const nextPendingIndex = this.jobs.findIndex(j => j.status === 'idle' && (!this.runJobIds || this.runJobIds.includes(j.id)));
      if (nextPendingIndex !== -1) {
        this.currentJobIndex = nextPendingIndex;
      } else {
        this.isRendering = false;
        this.currentJobIndex = -1;
      }
    },
  },
});
