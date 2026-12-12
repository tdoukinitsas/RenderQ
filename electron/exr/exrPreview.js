/**
 * Previews of EXR frames, for the preview panel.
 *
 * Files are decoded in a few worker threads (see exrWorker.js), so previews work while Blender, Nuke or anything else
 * renders. The finished pictures are kept, so playing a sequence again is immediate.
 */
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

const IDLE_MS = 60000;                       // workers without work are closed
const CACHE_BYTES = 256 * 1024 * 1024;
const RETRY_MS = [150, 300, 600, 1200, 2400];   // a frame that has just been reported may still be being written

class ExrPreview {
  /** @param {{ sharp: Function, workers?: number | (() => number) }} o  workers: how many may run at once */
  constructor({ sharp, workers = 3 }) {
    this.sharp = sharp;
    this.maxWorkers = typeof workers === 'function' ? workers : () => workers;
    this.workers = [];
    this.queue = [];
    this.nextId = 1;
    this.cache = new Map();
    this.cacheBytes = 0;
    this.spaces = new Map();                 // sequence -> guessed colour space, so it can't change halfway
  }

  /** The layers of a file: [{ id, label, kind }], main image first. */
  layers(file) {
    return this._run('layers', file, {});
  }

  /**
   * @param {string} file
   * @param {object} o  layer    name of the layer ('' = main image)
   *                    aces     show through the ACES 2.0 SDR view instead of plain sRGB
   *                    maxSize  longest side in pixels (0 = full size)
   *                    hint     colour space the rendering application gave the file
   *                    untagged colour space of files that don't say ('auto' = find out)
   *                    group    a newer request of the same group replaces this one while it waits
   * @returns {{ data: string, width, height, layer, layers, kind, space, empty }}  width/height: size of the frame itself
   */
  async image(file, { group = '', ...options } = {}) {
    const { mtimeMs, size } = await fs.promises.stat(file);
    const key = JSON.stringify([file, mtimeMs, size, options]);
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const sequence = file.replace(/\d+(?=\.\w+$)/, '#');
    const known = this.spaces.get(sequence);
    const image = await this._run('image', file, { ...options, untagged: known && options.untagged === 'auto' ? known : options.untagged }, group);
    if (image.space?.how === 'guess') this.spaces.set(sequence, image.space.label);
    if (known && image.space?.how === 'setting' && options.untagged === 'auto') image.space.how = 'guess';

    const jpeg = await this.sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.length),
      { raw: { width: image.width, height: image.height, channels: 3 } })
      .jpeg({ quality: options.maxSize ? 85 : 93, chromaSubsampling: options.maxSize ? '4:2:0' : '4:4:4' })
      .toBuffer();
    const result = {
      data: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      width: image.fullWidth,
      height: image.fullHeight,
      layer: image.layer,
      layers: image.layers,
      kind: image.kind,
      space: image.space,
      empty: image.empty,
    };
    this._remember(key, result);
    return result;
  }

  close() {
    for (const w of this.workers) w.thread.terminate();
    this.workers = [];
  }

  // ---------------------------------------------------------------- cache

  _remember(key, result) {
    this.cache.set(key, result);
    this.cacheBytes += result.data.length;
    for (const [old, value] of this.cache) {
      if (this.cacheBytes <= CACHE_BYTES || old === key) break;
      this.cache.delete(old);
      this.cacheBytes -= value.data.length;
    }
  }

  // ---------------------------------------------------------------- workers

  async _run(op, file, options, group = '') {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this._post({ op, file, options, group });
      } catch (error) {
        if (!error.retry || attempt >= RETRY_MS.length) throw error;
        await new Promise((resolve) => { setTimeout(resolve, RETRY_MS[attempt]); });
      }
    }
  }

  _post(task) {
    return new Promise((resolve, reject) => {
      if (task.group) {
        for (const waiting of this.queue.filter((t) => t.group === task.group)) {
          waiting.reject(Object.assign(new Error('Replaced by a newer request'), { superseded: true }));
        }
        this.queue = this.queue.filter((t) => t.group !== task.group);
      }
      this.queue.push({ ...task, resolve, reject });
      this._next();
    });
  }

  _next() {
    while (this.queue.length && this.workers.filter((w) => w.task).length < this.maxWorkers()) {
      const task = this.queue[0];
      const idle = this.workers.filter((w) => !w.task);
      const worker = idle.find((w) => w.lastFile === task.file) || idle[0] || this._start();   // prefer the one that has this file
      this.queue.shift();
      clearTimeout(worker.idleTimer);
      worker.task = task;
      worker.lastFile = task.file;
      worker.thread.postMessage({ id: this.nextId++, op: task.op, file: task.file, options: task.options });
    }
  }

  _start() {
    const worker = { thread: new Worker(path.join(__dirname, 'exrWorker.js')), task: null, lastFile: '', idleTimer: null };
    const drop = () => { this.workers = this.workers.filter((w) => w !== worker); };
    worker.thread.unref();
    worker.thread.on('message', ({ result, error, retry }) => {
      const { task } = worker;
      worker.task = null;
      worker.idleTimer = setTimeout(() => { drop(); worker.thread.terminate(); }, IDLE_MS);
      worker.idleTimer.unref?.();
      if (error) task.reject(Object.assign(new Error(error), { retry }));
      else task.resolve(result);
      this._next();
    });
    worker.thread.on('error', (error) => {   // out of memory, for example
      drop();
      clearTimeout(worker.idleTimer);
      worker.task?.reject(error);
      this._next();
    });
    this.workers.push(worker);
    return worker;
  }
}

module.exports = { ExrPreview };
