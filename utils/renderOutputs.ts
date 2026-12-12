// The files a job writes, grouped into sequences: its main output and, for Blender File Output nodes or several Nuke
// Write nodes, every extra one. Kept as a pattern plus frame numbers, so a long multi-output render stays small.

/** A file reported by the render engines (frame-rendered / job-files events) */
export interface RenderedFile {
  frame: number;
  path: string;
  /** Written by the scene's own output (not by an extra File Output / Write node) */
  main: boolean;
  /** Colour space the application wrote it in, when the file itself doesn't say */
  space?: string;
  /** Picture to show for a format the preview can't read (Nuke) */
  previewPath?: string;
}

interface FilePattern {
  prefix: string;
  suffix: string;
  /** Digits of the frame number; 0: a single file without a frame number */
  pad: number;
}

/** A sequence of files */
export interface RenderOutput extends FilePattern {
  id: string;
  main: boolean;
  space?: string;
  view?: FilePattern;
  /** Frames on disk, sorted */
  frames: number[];
  /** The frame written last */
  last: number | null;
}

export interface LabelledOutput extends RenderOutput {
  label: string;
  format: string;
}

// Formats an <img> or the EXR reader can show
const VIEWABLE = /\.(exr|png|jpe?g|tiff?|webp|bmp|gif)$/i;

export function isExr(path: string | null | undefined) {
  return /\.exr$/i.test(path || '');
}

export function isViewable(path: string | null | undefined) {
  return VIEWABLE.test(path || '');
}

/** Split a path around its frame number: the last number in the file name that equals `frame` */
function splitPath(path: string, frame: number | null): FilePattern & { frame: number } {
  const nameStart = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
  const extStart = path.lastIndexOf('.') > nameStart ? path.lastIndexOf('.') : path.length;
  const runs = [...path.slice(nameStart, extStart).matchAll(/\d+/g)];
  const wanted = frame === null ? undefined : runs.filter(m => Number(m[0]) === Math.abs(frame)).pop();
  // other applications may report a wrong frame number: the last number in the name counts then
  const run = wanted ?? runs.pop();
  if (!run) return { prefix: path, suffix: '', pad: 0, frame: frame ?? 0 };
  const at = nameStart + run.index!;
  return {
    prefix: path.slice(0, at),
    suffix: path.slice(at + run[0].length),
    pad: run[0].length,
    frame: wanted ? Math.abs(frame!) : Number(run[0]),
  };
}

function joinPath(pattern: FilePattern, frame: number) {
  return pattern.pad ? pattern.prefix + String(frame).padStart(pattern.pad, '0') + pattern.suffix : pattern.prefix;
}

export function outputFile(output: RenderOutput, frame: number) {
  return joinPath(output, frame);
}

/** The file to show for a frame: the frame itself, or its viewable copy */
export function viewFile(output: RenderOutput, frame: number) {
  return joinPath(output.view ?? output, frame);
}

function insertSorted(frames: number[], frame: number) {
  let lo = 0;
  let hi = frames.length;
  if (!hi || frame > frames[hi - 1]) { frames.push(frame); return; }
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid] < frame) lo = mid + 1;
    else hi = mid;
  }
  if (frames[lo] !== frame) frames.splice(lo, 0, frame);
}

/** Add files to a job's outputs. `rendered`: written just now (the preview follows these), not found on disk. */
export function addOutputFiles(outputs: RenderOutput[], files: RenderedFile[], rendered: boolean) {
  for (const file of files) {
    if (!file.path) continue;
    const part = splitPath(file.path, Number.isFinite(file.frame) ? file.frame : null);
    const id = `${part.prefix}${part.pad ? '#' : ''}${part.suffix}`.toLowerCase();
    let output = outputs.find(o => o.id === id);
    if (!output) {
      outputs.push({ id, prefix: part.prefix, suffix: part.suffix, pad: part.pad, main: !!file.main, frames: [], last: null });
      output = outputs[outputs.length - 1];
    }
    if (file.main) output.main = true;
    if (file.space) output.space = file.space;
    if (part.pad) output.pad = Math.min(output.pad, part.pad);   // unpadded names get longer with the frame number
    if (file.previewPath && !isViewable(file.path)) {
      const { prefix, suffix, pad } = splitPath(file.previewPath, part.frame);
      output.view = { prefix, suffix, pad };
    }
    if (part.pad) insertSorted(output.frames, part.frame);
    else output.frames = [part.frame];
    if (rendered || output.last === null) output.last = part.frame;
  }
}

/** Outputs from a list of files (queues saved by older versions) */
export function outputsFromPaths(paths: unknown): RenderOutput[] {
  const outputs: RenderOutput[] = [];
  const files = (Array.isArray(paths) ? paths : []).filter((p): p is string => typeof p === 'string' && !!p);
  addOutputFiles(outputs, files.map(path => ({ frame: NaN, path, main: true })), true);
  return outputs;
}

/** Outputs read from a queue file: keep only what is well formed */
export function cleanOutputs(value: unknown): RenderOutput[] {
  return (Array.isArray(value) ? value : []).filter(o => o && typeof o.id === 'string' && typeof o.prefix === 'string'
    && typeof o.suffix === 'string' && Number.isInteger(o.pad) && Array.isArray(o.frames)
    && o.frames.length > 0 && o.frames.every((f: unknown) => Number.isInteger(f)));
}

/** The sequence shown first: the scene's output, or the most beauty-like one when the scene has none */
export function defaultOutput<T extends RenderOutput>(outputs: T[]): T | null {
  return outputs.find(o => o.main)
    ?? outputs.find(o => /beauty|combined|comp(?:osite)?(?:[^a-z]|$)|rgba?(?:[^a-z]|$)/i.test(outputStem(o)))
    ?? outputs[0] ?? null;
}

function outputStem(output: FilePattern) {
  const path = output.prefix + output.suffix;
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1).replace(/\.[^.]*$/, '');
  return name.replace(/^[\s._-]+|[\s._-]+$/g, '');
}

function outputFolder(output: FilePattern) {
  return output.prefix.split(/[\\/]/).slice(-2, -1)[0] || '';
}

/** Names for the output menu: what tells the files apart (shot_010_beauty_####.exr next to shot_010_data_####.exr: beauty, data) */
export function labelOutputs(outputs: RenderOutput[]): LabelledOutput[] {
  const stems = outputs.map(outputStem);
  let common = stems[0] ?? '';
  for (const stem of stems) {
    while (!stem.startsWith(common)) common = common.slice(0, -1);
  }
  if (stems.some(s => s.length > common.length && !/[\s._-]$/.test(common) && !/^[\s._-]/.test(s.slice(common.length)))) {
    common = common.replace(/[^\s._-]*$/, '');   // only whole words
  }
  const names = outputs.map((o, i) => (outputs.length > 1 && stems[i].slice(common.length).replace(/^[\s._-]+/, ''))
    || outputFolder(o) || stems[i]);
  const mains = outputs.filter(o => o.main).length;
  return outputs.map((o, i) => {
    let label = names[i];
    if (names.filter(n => n === label).length > 1 && outputFolder(o)) label = `${outputFolder(o)} / ${label}`;
    if (o.main) label = mains > 1 ? `Main: ${label}` : 'Main output';
    const format = (/\.([^.\\/]+)$/.exec(o.pad ? o.suffix : o.prefix)?.[1] ?? '').toUpperCase();
    return { ...o, label, format };
  });
}
