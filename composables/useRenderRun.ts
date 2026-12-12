import { nextTick, ref } from 'vue';
import { useRenderQueueStore, type RenderJob } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { useAppPaths } from '~/composables/useAppPaths';
import type { ExistingFramesPolicy } from '~/composables/useMcpBridge';
import { ApplicationType, APPLICATION_INFO } from '~/types/applications';
import { framesToRangeString, getFileName, jobFrames, tidyPath } from '~/utils/helpers';
import type { RenderedFile } from '~/utils/renderOutputs';

export interface RenderRunHooks {
  /** The run ended before the queue was done */
  onStopped: (reason: 'stopped' | 'error') => void;
  onQueueDone: (summary: Record<string, any>) => void;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Rendering the queue: starting, pausing and stopping it, one job after another, and what the renderers report */
export function useRenderRun({ onStopped, onQueueDone }: RenderRunHooks) {
  const queue = useRenderQueueStore();
  const settings = useSettingsStore();
  const { getAppPathForJob } = useAppPaths();
  const api = () => (window as any).electronAPI;

  // ============================================================ announcements (screen readers) and notifications

  const politeMessage = ref('');
  const urgentMessage = ref('');

  function announce(message: string, urgent = false) {
    const target = urgent ? urgentMessage : politeMessage;
    target.value = '';
    nextTick(() => { target.value = message; });   // set again, so a repeated message is read again
  }

  function notify(title: string, message: string) {
    if (settings.notifications) api().showNotification({ title, message });
  }

  // ============================================================ starting

  const overwriteWarning = ref<{ job: RenderJob; existingFrames: { frame: number; file: string }[] } | null>(null);

  // Runs started by an agent (MCP) never wait on a dialog: this says what to do with frames that exist already.
  // null: the user started it, the warning asks.
  let existingPolicy: ExistingFramesPolicy | null = null;
  // Settings for this run only (skipExisting from the policy), kept for pause and resume
  const runOverrides = new Map<string, Record<string, any>>();

  /** Start a run: every pending job, or only jobIds (agents) */
  async function beginRender({ jobIds = null, existingFrames, fromAgent = false }: {
    jobIds?: string[] | null;
    existingFrames?: ExistingFramesPolicy;
    fromAgent?: boolean;
  } = {}) {
    existingPolicy = fromAgent ? existingFrames ?? 'default' : null;
    runOverrides.clear();
    queue.beginRun(jobIds);
    for (const job of queue.jobs) {
      if (job.status !== 'idle' || getAppPathForJob(job)) continue;
      const app = APPLICATION_INFO[job.applicationType || ApplicationType.BLENDER]?.label || 'The application';
      queue.updateJob(job.id, { status: 'missing-app', error: `${app} is not set up: choose its path in Settings` });
    }
    await startNextJob();
  }

  async function startNextJob() {
    const job = queue.runnablePendingJobs[0];
    if (job) await checkAndStartJob(job);
  }

  /** Blender and Nuke skip frames that exist by themselves; for the others, look for them first */
  async function checkAndStartJob(job: RenderJob) {
    const frames = jobFrames(job);
    if (!frames.length) return;

    if (job.applicationType === ApplicationType.BLENDER || job.applicationType === ApplicationType.NUKE) {
      if (existingPolicy === 'skip' || existingPolicy === 'overwrite') {
        runOverrides.set(job.id, { skipExisting: existingPolicy === 'skip' });
        startJob(job);
        return;
      }
      if ((job.appSettings as any)?.skipExisting !== false || existingPolicy === 'default') {
        startJob(job);
        return;
      }
    } else if (existingPolicy === 'overwrite') {
      startJob(job);
      return;
    }

    const result = await api().checkExistingFrames({
      outputDir: job.outputDir,
      outputPattern: job.outputPath ? getFileName(job.outputPath) : '',
      frameStart: frames[0],
      frameEnd: frames[frames.length - 1],
    });
    if (!result?.exists || !result.frames.length) {
      startJob(job);
    } else if (!existingPolicy) {
      overwriteWarning.value = { job, existingFrames: result.frames };
    } else {
      // an agent's run renders the frames that are missing
      const existing = new Set(result.frames.map((f: any) => f.frame));
      const missing = frames.filter(f => !existing.has(f));
      if (!missing.length) {
        queue.addJobFiles(job.id, result.frames.map((f: any) => ({ frame: f.frame, path: f.file, main: true })), { rendered: false });
        skipJob(job);
        return;
      }
      queue.updateJob(job.id, { frameRanges: framesToRangeString(missing), useCustomFrameRange: true });
      startJob(job);
    }
  }

  /** Every frame exists already: the job is done */
  function skipJob(job: RenderJob) {
    queue.isRendering = true;
    queue.isPaused = false;
    queue.currentJobIndex = queue.jobs.findIndex(j => j.id === job.id);
    queue.updateJob(job.id, { renderStartTime: null, error: null });
    queue.completeCurrentJob();
    announce(`Skipped ${job.fileName}: all frames already exist`);
    continueQueue();
  }

  function startJob(job: RenderJob, { resume = false } = {}) {
    if (resume) {
      // the job carries on from the frames that are done
      queue.isRendering = true;
      queue.isPaused = false;
      queue.updateJob(job.id, { status: 'rendering', renderStartTime: Date.now(), error: null, failedFrames: [], failedFramesError: null });
    } else {
      queue.startRendering();
      queue.updateJob(job.id, {
        status: 'rendering',
        renderStartTime: Date.now(),
        progress: 0,
        currentFrame: 0,
        currentFrameNumber: undefined,
        currentSample: 0,
        totalSamples: 0,
        estimatedTimeRemaining: 0,
        frameTimes: [],
        outputs: [],
        error: null,
        failedFrames: [],
        failedFramesError: null,
      });
    }
    announce(`${resume ? 'Resumed rendering' : 'Rendering'} ${job.fileName}`);

    const frameRanges = job.useCustomFrameRange ? job.frameRanges : `${job.originalFrameStart}-${job.originalFrameEnd}`;
    if (api().startAppRender) {
      api().startAppRender(JSON.parse(JSON.stringify({
        appPath: getAppPathForJob(job),
        sceneFile: job.filePath,
        frameRanges,
        jobId: job.id,
        appType: job.applicationType || ApplicationType.BLENDER,
        appSettings: { ...renderSettings(job), ...(runOverrides.get(job.id) || {}) },
        resume,
        skipFailedFrames: settings.continueOnRenderErrors,
      })));
    } else {
      api().startRender({ blenderPath: queue.blenderPath, blendFile: job.filePath, frameRanges, jobId: job.id });
    }
  }

  /** Settings for the renderer: the application's, then the job's own */
  function renderSettings(job: RenderJob): Record<string, any> {
    const app = job.applicationType || ApplicationType.BLENDER;
    const general = { ...((settings.appSettings as any)?.[app] || {}) };
    const own: Record<string, any> = job.appSettings || {};
    switch (app) {
      case ApplicationType.BLENDER: {
        // The general engine and device are defaults, not choices: passing them would force every file into Cycles
        delete general.engine;
        delete general.device;
        const blender: Record<string, any> = { ...general, ...own };
        if (blender.splitViewLayers) {
          blender.splitLayers = blender.viewLayers?.length ? blender.viewLayers : (job.viewLayers || []).filter(l => l.use).map(l => l.name);
          if (!blender.splitLayers.length) blender.splitViewLayers = false;
        }
        return blender;
      }
      case ApplicationType.NUKE:
        // general: licence, GPU, threads, cache; the rest is per job
        delete general.writeNode;
        delete general.continueOnError;
        delete general.verbose;
        return { ...general, ...own };
      case ApplicationType.CINEMA4D:
        return { ...general, ...own, take: job.takeName || own.take || general.take };
      case ApplicationType.HOUDINI:
        return { ...general, ...own, renderNode: job.renderNode || own.renderNode || general.renderNode };
      case ApplicationType.AFTER_EFFECTS:
        return { ...general, ...own, composition: job.composition || own.composition || general.composition };
      default:
        return { ...general, ...own };
    }
  }

  // The answers to the warning about existing frames
  function overwriteExisting() {
    const job = overwriteWarning.value?.job;
    overwriteWarning.value = null;
    if (job) startJob(job);
  }

  function renderFrames(frameRanges: string) {
    const job = overwriteWarning.value?.job;
    overwriteWarning.value = null;
    if (!job) return;
    queue.updateJob(job.id, { frameRanges, useCustomFrameRange: true });
    startJob(job);
  }

  function cancelOverwrite() {
    overwriteWarning.value = null;
    if (queue.isRendering) stopRendering();   // it came up between two jobs: the queue stops here
  }

  // ============================================================ pausing and stopping

  async function pauseRendering() {
    await api().pauseRender();
    queue.pauseRendering();
    announce('Rendering paused');
  }

  async function resumeRendering() {
    await api().resumeRender();
    queue.resumeRendering();
    if (queue.currentJob) startJob(queue.currentJob, { resume: true });
  }

  async function stopRendering() {
    await api().stopRender();
    onStopped('stopped');
    queue.stopRendering();
    announce('Rendering stopped');
  }

  function toggleRendering() {
    if (!queue.isRendering) {
      if (queue.pendingJobs.length) beginRender();
    } else if (queue.isPaused) {
      resumeRendering();
    } else {
      pauseRendering();
    }
  }

  // ============================================================ what the renderers report

  /** After a job finished or failed: the next one, or the queue is done */
  function continueQueue() {
    if (queue.runnablePendingJobs.length) {
      if (queue.isRendering) startNextJob();
      return;
    }
    const finished = queue.jobs.filter(j => queue.runDoneIds.includes(j.id));
    const failed = finished.filter(j => j.status === 'error');
    const skippedFrames = finished.reduce((n, j) => n + (j.status === 'complete' ? j.failedFrames?.length ?? 0 : 0), 0);
    onQueueDone({
      completedJobs: finished.filter(j => j.status === 'complete').length,
      failedJobs: failed.length,
      skippedFrames,
      failed: failed.map(j => ({ jobId: j.id, fileName: j.fileName, error: j.error })),
    });
    queue.isRendering = false;
    queue.currentJobIndex = -1;
    queue.runJobIds = null;
    runOverrides.clear();
    const problems = [
      failed.length ? `${plural(failed.length, 'job')} failed` : '',
      skippedFrames ? `${plural(skippedFrames, 'frame')} skipped` : '',
    ].filter(Boolean).join(', ');
    announce(problems ? `Render queue finished: ${problems}` : 'All render jobs are complete', !!problems);
    notify('Queue Complete', problems ? `Render queue finished: ${problems}.` : 'All render jobs have been completed!');
  }

  function handleProgress(data: any) {
    const job = queue.currentJob;
    if (!job || job.id !== data.jobId) return;
    if (data.phase === 'probe') {
      // looking for frames that exist; a resumed job keeps the progress it shows
      queue.updateJob(job.id, { renderPhase: 'probe' });
      return;
    }
    const updates: Partial<RenderJob> = {};
    if (data.doneCount !== undefined) {
      // Blender and Nuke count finished frames (x view layers), with the ones skipped because they exist
      updates.progress = data.totalFrames > 0 ? (data.doneCount / data.totalFrames) * 100 : 0;
      updates.currentFrame = data.doneCount;
      updates.totalFrames = data.totalFrames;
      if (data.phase !== undefined) updates.renderPhase = data.phase;
      if (data.nukeGuiMode !== undefined) Object.assign(updates, { nukeGuiMode: data.nukeGuiMode, nukeGuiReason: data.nukeGuiReason });
      if (data.layer !== undefined) updates.currentLayer = data.layer;
      if (data.frame !== undefined) updates.currentFrameNumber = data.frame;
      if (data.frameDone) Object.assign(updates, { currentSample: 0, totalSamples: 0 });
      if (data.failedFrames !== undefined) Object.assign(updates, { failedFrames: data.failedFrames, failedFramesError: data.failedFramesError ?? null });
      if (data.renderedCount > 0 && data.elapsedMs !== undefined) {
        const average = data.elapsedMs / data.renderedCount;   // of the frames rendered just now
        updates.elapsedTime = data.elapsedMs;
        updates.estimatedTimeRemaining = (data.totalFrames - data.doneCount) * average;
        if (data.frameDone) {
          // the queue's estimate counts frames, a split job counts frames x view layers
          const frames = jobFrames(job).length;
          updates.frameTimes = [average * (frames > 0 ? data.totalFrames / frames : 1)];
        }
      }
    } else {
      updates.progress = (data.currentFrameIndex / data.totalFrames) * 100;
      updates.currentFrame = data.currentFrameIndex + 1;
    }
    if (data.currentSample !== undefined && data.totalSamples !== undefined) {
      updates.currentSample = data.currentSample;
      updates.totalSamples = data.totalSamples;
    }
    queue.updateJob(job.id, updates);
    queue.updateTotalProgress();
  }

  // After Effects also "writes" lines like "Finished Composition: Main"
  const isFile = (path: unknown): path is string => typeof path === 'string' && /[\\/]/.test(path) && /\.\w{2,5}$/.test(path);

  function handleFrame(data: any) {
    const job = queue.currentJob;
    if (!job || job.id !== data.jobId) return;
    const written: RenderedFile[] = data.files
      ?? (isFile(data.outputPath) && !job.isVideoOutput ? [{ frame: data.frame, path: data.outputPath, main: true }] : []);
    const last = isFile(data.outputPath) ? data.outputPath : written[0]?.path;
    if (last) queue.updateJob(job.id, { lastRenderedFrame: tidyPath(last) });

    if (data.doneCount === undefined && job.renderStartTime) {
      // (Blender and Nuke send their times with the progress)
      const elapsed = Date.now() - job.renderStartTime;
      const done = data.currentFrameIndex + 1;
      const average = elapsed / done;
      queue.updateJob(job.id, {
        currentFrame: done,
        progress: (done / data.totalFrames) * 100,
        elapsedTime: elapsed,
        estimatedTimeRemaining: (data.totalFrames - done) * average,
        frameTimes: [...job.frameTimes, average],
        currentSample: 0,
        totalSamples: 0,
      });
    }
    // last: the preview reads the new frame as soon as it is added
    queue.addJobFiles(job.id, written.map(f => ({ ...f, path: tidyPath(f.path) })), { rendered: true });
    queue.updateTotalProgress();
  }

  function handleComplete(data: any) {
    const failed: number[] = data.failedFrames ?? [];
    queue.completeCurrentJob({ failedFrames: failed, failedFramesError: data.failedFramesError ?? null });
    const name = queue.jobs.find(j => j.id === data.jobId)?.fileName || 'job';
    const skipped = failed.length ? ` - ${plural(failed.length, 'frame')} failed and ${failed.length === 1 ? 'was' : 'were'} skipped (${framesToRangeString(failed)})` : '';
    announce(`Finished rendering ${name}${skipped}`, !!skipped);
    notify(skipped ? 'Render Complete With Skipped Frames' : 'Render Complete', `Finished rendering ${name}${skipped}`);
    continueQueue();
  }

  function handleError(data: any) {
    const name = queue.currentJob?.fileName;
    // a failed job doesn't stop the queue (unless turned off in Settings): the next one may still render
    const goOn = settings.continueOnRenderErrors && queue.isRendering;
    if (!goOn) onStopped('error');
    queue.errorCurrentJob(data.error, { continueQueue: goOn });
    announce(`Render error${name ? ` in ${name}` : ''}: ${data.error}`, true);
    notify('Render Error', `${name ? `${name}: ` : ''}${data.error}${goOn ? ' - continuing with the next job' : ''}`);
    if (goOn) continueQueue();
  }

  function listen() {
    api().onRenderProgress(handleProgress);
    api().onFrameRendered(handleFrame);
    api().onJobFiles?.((data: any) => {
      queue.addJobFiles(data.jobId, (data.files ?? []).map((f: RenderedFile) => ({ ...f, path: tidyPath(f.path) })), { rendered: false });
    });
    api().onRenderComplete(handleComplete);
    api().onRenderError(handleError);
    api().onRenderPaused((data: any) => queue.updateJob(data.jobId, { status: 'paused' }));
  }

  function stopListening() {
    for (const channel of ['render-progress', 'frame-rendered', 'job-files', 'render-complete', 'render-error', 'render-paused']) {
      api()?.removeAllListeners(channel);
    }
  }

  return {
    politeMessage, urgentMessage,
    overwriteWarning, overwriteExisting, renderFrames, cancelOverwrite,
    beginRender, pauseRendering, resumeRendering, stopRendering, toggleRendering,
    listen, stopListening,
  };
}
