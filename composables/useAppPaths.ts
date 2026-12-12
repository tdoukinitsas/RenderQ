import { useRenderQueueStore, type RenderJob } from '~/stores/renderQueue';
import { useSettingsStore } from '~/stores/settings';
import { ApplicationType, type AppInstallation } from '~/types/applications';

/** The executables jobs render with: finding installed applications, and which one a job uses */
export function useAppPaths() {
  const queue = useRenderQueueStore();
  const settings = useSettingsStore();

  function getAppPathForType(app: ApplicationType): string {
    return settings.applicationPaths?.[app] || (app === ApplicationType.BLENDER ? queue.blenderPath : '') || '';
  }

  function getAppPathForJob(job: RenderJob): string {
    return job.appExecutablePath || getAppPathForType(job.applicationType || ApplicationType.BLENDER);
  }

  // After Effects renders with aerender; older versions saved the application itself
  const toAerender = (path: string) => path.replace(/afterfx\.exe$/i, 'aerender.exe');

  function migrateJobPaths() {
    for (const job of queue.jobs) {
      if (job.applicationType !== ApplicationType.AFTER_EFFECTS || !/afterfx\.exe$/i.test(job.appExecutablePath || '')) continue;
      queue.updateJob(job.id, { appExecutablePath: toAerender(job.appExecutablePath!) });
    }
  }

  /** Look for installed applications, and use the first of each that has no path yet */
  async function detectApps() {
    const api = (window as any).electronAPI;
    const finders: [ApplicationType, string][] = [
      [ApplicationType.BLENDER, 'findBlenderInstallations'],
      [ApplicationType.CINEMA4D, 'findCinema4DInstallations'],
      [ApplicationType.HOUDINI, 'findHoudiniInstallations'],
      [ApplicationType.AFTER_EFFECTS, 'findAfterEffectsInstallations'],
      [ApplicationType.NUKE, 'findNukeInstallations'],
      [ApplicationType.MAYA, 'findMayaInstallations'],
    ];
    const found = await Promise.all(finders.map(([, find]) => api[find]?.() ?? []));

    for (const [i, [app]] of finders.entries()) {
      const installations: AppInstallation[] = found[i] || [];
      queue.setAppInstallations(app, installations);
      // the command line renderer (Commandline, aerender, Render) rather than the application itself
      const executable = (a: AppInstallation) => a.commandLinePath || a.path;
      const saved = settings.applicationPaths?.[app];

      if (saved && app === ApplicationType.AFTER_EFFECTS && toAerender(saved) !== saved) {
        settings.setAppPath(app, toAerender(saved));
      } else if (app === ApplicationType.NUKE && installations.length) {
        // a version that was uninstalled is replaced as well, with the newest
        if (!saved || (api.pathExists && !(await api.pathExists(saved)))) {
          const newest = [...installations].sort((a, b) => String(b.version).localeCompare(String(a.version), undefined, { numeric: true }))[0];
          settings.setAppPath(app, executable(newest));
        }
      } else if (!saved && installations.length) {
        settings.setAppPath(app, executable(installations[0]));
      }
    }

    queue.setBlenderInstallations((found[0] || []) as any[]);
    if (settings.applicationPaths?.blender) queue.setBlenderPath(settings.applicationPaths.blender);

    migrateJobPaths();
    queue.validateJobApplications();
  }

  return { getAppPathForType, getAppPathForJob, migrateJobPaths, detectApps };
}
