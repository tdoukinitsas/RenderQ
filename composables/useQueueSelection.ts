import { nextTick, ref } from 'vue';
import { useRenderQueueStore, type JobMenuAction } from '~/stores/renderQueue';

/** Selecting jobs (click, Ctrl/Shift, arrow keys), which ones show their settings, and the actions on the selection. */

export interface SelectModifiers { ctrl: boolean; shift: boolean; context?: boolean }

const expandedJobIds = ref(new Set<string>());
let anchorId: string | null = null;   // where Shift ranges start

export function useQueueSelection() {
  const queue = useRenderQueueStore();

  function toggleExpanded(jobId: string) {
    if (!expandedJobIds.value.delete(jobId)) expandedJobIds.value.add(jobId);
  }

  /** Select only this job (null: none) */
  function selectOnly(jobId: string | null) {
    queue.selectJob(jobId);
    anchorId = jobId;
  }

  function select(jobId: string, modifiers: SelectModifiers) {
    const ids = queue.selectedJobIds;

    // Right-click keeps a selection that includes the job, so the menu acts on all of it
    if (modifiers.context) {
      if (!ids.includes(jobId)) selectOnly(jobId);
      return;
    }

    if (modifiers.shift) {
      const order = queue.jobs.map(j => j.id);
      const anchor = anchorId && order.includes(anchorId) ? anchorId : queue.selectedJobId ?? jobId;
      const [from, to] = [order.indexOf(anchor), order.indexOf(jobId)].sort((a, b) => a - b);
      const range = order.slice(from, to + 1);
      queue.setSelection(modifiers.ctrl ? [...new Set([...ids, ...range])] : range, jobId);
      return;
    }

    if (modifiers.ctrl) {
      if (ids.includes(jobId)) {
        const primary = queue.selectedJobId === jobId ? undefined : queue.selectedJobId;
        queue.setSelection(ids.filter(id => id !== jobId), primary);
      } else {
        queue.setSelection([...ids, jobId], jobId);
      }
      anchorId = jobId;
      return;
    }

    // Plain click: select only this job, or deselect it when it is the only one selected
    selectOnly(ids.length === 1 && ids[0] === jobId ? null : jobId);
  }

  function selectAll() {
    if (queue.jobs.length === 0) return;
    queue.setSelection(queue.jobs.map(j => j.id), queue.selectedJobId ?? queue.jobs[0].id);
  }

  function focusJob(jobId: string) {
    nextTick(() => {
      const el = document.querySelector<HTMLElement>(`[data-job-id="${CSS.escape(jobId)}"]`);
      el?.focus();
      el?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** ↑/↓ and Home/End move the selection; with Shift they extend it */
  function moveTo(index: number, extend: boolean) {
    const job = queue.jobs[Math.max(0, Math.min(queue.jobs.length - 1, index))];
    if (!job) return;
    if (extend) select(job.id, { ctrl: false, shift: true });
    else selectOnly(job.id);
    focusJob(job.id);
  }

  function moveBy(delta: number, extend: boolean) {
    const current = queue.jobs.findIndex(j => j.id === queue.selectedJobId);
    moveTo(current === -1 ? (delta > 0 ? 0 : queue.jobs.length - 1) : current + delta, extend);
  }

  /** The whole selection when the job is part of it, else just the job */
  function targets(jobId: string) {
    const ids = queue.selectedJobIds;
    return ids.length > 1 && ids.includes(jobId) ? [...ids] : [jobId];
  }

  /** Remove jobs, then select the job that took the first one's place */
  function remove(ids: string[]) {
    const first = queue.jobs.findIndex(j => ids.includes(j.id));
    queue.removeJobs(ids);
    const next = queue.jobs[Math.min(first, queue.jobs.length - 1)];
    if (first !== -1 && next && queue.selectedJobIds.length === 0) {
      selectOnly(next.id);
      focusJob(next.id);
    }
  }

  function runAction(jobId: string, action: JobMenuAction) {
    switch (action) {
      case 'duplicate': {
        const copyId = queue.duplicateJob(jobId);
        if (copyId) {
          selectOnly(copyId);
          focusJob(copyId);
        }
        break;
      }
      case 'moveTop':
      case 'moveBottom':
        queue.moveJobsToEdge(targets(jobId), action === 'moveTop' ? 'top' : 'bottom');
        focusJob(jobId);
        break;
      case 'reset':
        queue.resetJobs(targets(jobId));
        break;
      case 'remove':
        remove(targets(jobId));
        break;
    }
  }

  return { expandedJobIds, toggleExpanded, selectOnly, select, selectAll, focusJob, moveTo, moveBy, targets, remove, runAction };
}
