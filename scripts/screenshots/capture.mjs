// Takes every screenshot of RenderQ that the docs site and the README use: the built UI (.output/public) runs in headless
// Chrome with the sample project of mock-electron-api.js, so no render application and no real queue is involved.
//
//   npm run generate:electron                        build the UI first
//   node scripts/screenshots/capture.mjs             every screenshot
//   node scripts/screenshots/capture.mjs queue nuke  only these
//   node scripts/screenshots/capture.mjs --serve     keep the sample project open in your own browser instead
//
// The whole set also copies the sample frame and its layers for the site's layer picker and ACES view. The social cards
// show some of these pictures: run cards.mjs afterwards.
//
// Needs Node 22 or newer and Chrome, Edge or Chromium (set CHROME to its path if it isn't found).
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openChrome } from './chrome.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const app = join(root, '.output', 'public');
const SITE = join(root, 'docs-site', 'public', 'screenshots');
const FRAMES = join(root, 'docs-site', 'public', 'frames');
const SIZES = join(root, 'docs-site', 'app', 'data', 'shots.json');

// ============================================================ the shots
//
// size: the window in CSS pixels; scale: how many pixels each of those becomes; clip: the element to cut out (pad: with a margin)
// layout: the panes, as RenderQ remembers them; clock: the time of day (22:41 otherwise)
// setup: runs in the page, with the stores and the helpers below

const layout = (extra = {}) => ({
  shown: { queue: true, preview: true, monitor: true }, queueRatio: 0.36, previewRatio: 0.64, monitorTab: 'Bars', graphDuration: 600, ...extra,
});
const PREVIEW_ONLY = { queue: false, preview: true, monitor: false };
const QUEUE_ONLY = { queue: true, preview: false, monitor: false };

const SHOTS = [
  { name: 'main', size: [1536, 864], scale: 1.25, layout: layout(), setup: ({ select }) => select('job-2') },
  { name: 'queue', size: [1180, 720], scale: 1.6, layout: layout({ shown: QUEUE_ONLY }), setup: ({ select }) => select('job-2') },
  {
    name: 'job_settings', size: [1020, 790], scale: 1.8, layout: layout({ shown: QUEUE_ONLY }),
    setup: async ({ q, expand }) => {
      // Jobs can't be edited while they render, so the turntable is the one rendering here
      Object.assign(q.jobs[0], { status: 'rendering', progress: 72, currentFrame: 72, currentFrameNumber: 73, currentSample: 96, totalSamples: 256, estimatedTimeRemaining: 4 * 60_000 + 3000 });
      Object.assign(q.jobs[1], { status: 'idle', progress: 0, currentFrame: 0, totalFrames: 82, useCustomFrameRange: true, frameRanges: '1001-1060, 1075, 1100-1120' });
      Object.assign(q, { currentJobIndex: 0, runDoneIds: [], totalProgress: 3, totalEstimatedTime: 4.6 * 3_600_000 });
      await expand('job-2');
    },
  },
  { name: 'nuke', size: [1020, 790], scale: 1.8, layout: layout({ shown: QUEUE_ONLY }), setup: ({ expand }) => expand('job-3') },
  {
    name: 'multiselect', size: [1020, 640], scale: 1.8, layout: layout({ shown: QUEUE_ONLY }),
    setup: async ({ select, menu }) => { select('job-3'); select('job-5', { shiftKey: true }); menu('job-4', 430, 12); },
  },
  {
    name: 'overwrite', size: [1020, 640], scale: 1.8, layout: layout({ shown: QUEUE_ONLY }),
    setup: async ({ q, click, api, wait }) => {
      // Frames 1-62 of the simulation were rendered before the workstation was restarted
      api.checkExistingFrames = () => Promise.resolve({ success: true, exists: true, frames: Array.from({ length: 62 }, (_, i) => ({ frame: i + 1, file: '' })) });
      q.isRendering = false;
      q.currentJobIndex = -1;
      for (const [i, time] of [868_000, 5_940_000, 1_287_000].entries()) Object.assign(q.jobs[i], { status: 'complete', progress: 100, currentFrame: q.jobs[i].totalFrames, elapsedTime: time });
      await wait();
      await click('.queue-pane__footer .btn--primary');
    },
  },
  {
    name: 'zoom', size: [1060, 640], scale: 1.8, layout: layout({ shown: PREVIEW_ONLY }), clip: '.preview-pane',
    setup: async ({ click, pan }) => { await click('.preview-pane__zoom .segmented__item:last-child'); await pan(-300, -420); },
  },
  { name: 'fullview', size: [1536, 864], scale: 1.25, layout: layout(), setup: ({ click }) => click('[aria-label="Full view"]') },
  { name: 'finish', size: [1536, 864], scale: 5, layout: layout(), clip: '.clock-pair', pad: [12, 6] },
  {
    name: 'overnight', clock: '02:37', size: [1180, 720], scale: 1.6, layout: layout({ shown: QUEUE_ONLY }),
    setup: ({ q, select }) => {
      const set = (id, values) => Object.assign(q.jobs.find(j => j.id === id), values);
      const done = (id, time, more) => { const job = q.jobs.find(j => j.id === id); set(id, { status: 'complete', progress: 100, currentFrame: job.totalFrames, elapsedTime: time, ...more }); };
      done('job-2', 5_940_000, { failedFrames: [1077, 1078], failedFramesError: 'System is out of GPU memory' });
      done('job-3', 1_287_000);
      set('job-4', { status: 'error', progress: 12, error: 'Render process exited with code 3: No license could be found' });
      done('job-5', 2_056_000);
      set('job-6', { status: 'rendering', progress: 64, currentFrame: 64, currentFrameNumber: 65, elapsedTime: 1_310_000, estimatedTimeRemaining: 738_000 });
      q.currentJobIndex = 5;
      q.runDoneIds = ['job-1', 'job-2', 'job-3', 'job-4', 'job-5'];
      q.totalProgress = 71;
      q.totalEstimatedTime = 2_640_000;
      q.estimatedAt = Date.now();
      select(null);
    },
  },
  { name: 'monitor', size: [860, 500], scale: 2.2, layout: layout({ shown: { queue: false, preview: false, monitor: true }, monitorTab: 'Graph' }), clip: '.monitor-pane' },
  {
    name: 'processes', size: [940, 600], scale: 2, layout: layout({ shown: { queue: false, preview: false, monitor: true }, monitorTab: 'Processes' }), clip: '.monitor-pane',
    setup: ({ click }) => click('.process'),
  },
  { name: 'mcp', size: [1060, 790], scale: 1.8, layout: layout(), setup: ({ settings }) => settings('MCP server') },
  { name: 'settings', size: [960, 600], scale: 2, layout: layout(), setup: ({ settings }) => settings('Nuke') },
  { name: 'appearance', size: [960, 560], scale: 2, layout: layout(), setup: ({ settings }) => settings('Appearance') },
  { name: 'shortcuts', size: [1100, 840], scale: 1.75, layout: layout(), setup: ({ click }) => click('[aria-label="Keyboard shortcuts"]') },
  {
    name: 'workspace', size: [1536, 864], scale: 1.25,
    layout: layout({ shown: { queue: true, preview: true, monitor: false }, queueRatio: 0.27 }), setup: ({ select }) => select('job-2'),
  },
];

// Runs in the page: builds the helpers that the setups above get
function helpers() {
  const { stage } = window.__renderqMock;
  const wait = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
  const find = selector => document.querySelector(selector) ?? (() => { throw new Error(`Nothing matches ${selector}`); })();
  const row = id => find(`[data-job-id="${id}"] .job__row`);
  const click = async (selector) => { find(selector).click(); await wait(); };
  return {
    ...stage(), wait, click, api: window.electronAPI,
    select: (id, keys = {}) => id
      ? row(id).dispatchEvent(new MouseEvent('click', { bubbles: true, ...keys }))
      : find('.queue-pane__content').click(),
    expand: async (id) => { row(id).click(); await wait(); find(`[data-job-id="${id}"] .job__button`).click(); await wait(); },
    menu: (id, x, y) => {
      const box = row(id).getBoundingClientRect();
      row(id).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + x, clientY: box.top + y }));
    },
    pan: async (x, y) => {
      const view = find('.preview-view');
      const box = view.getBoundingClientRect();
      const at = (type, dx, dy) => new PointerEvent(type, { bubbles: true, button: 0, buttons: 1, pointerId: 1, clientX: box.left + box.width / 2 + dx, clientY: box.top + box.height / 2 + dy });
      view.setPointerCapture = () => {};
      view.dispatchEvent(at('pointerdown', 0, 0));
      view.dispatchEvent(at('pointermove', x / 2, y / 2));
      view.dispatchEvent(at('pointermove', x, y));
      view.dispatchEvent(at('pointerup', x, y));
      await wait();
    },
    settings: async (section) => {
      await click('[aria-label="Settings"]');
      const item = [...document.querySelectorAll('.settings-nav__item')].find(i => i.textContent.trim() === section);
      if (!item) throw new Error(`No settings section called ${section}`);
      item.click();
      await wait(300);
      document.activeElement?.blur?.();
    },
  };
}

// ============================================================ the sample project, served like the app

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };

function serve() {
  if (!existsSync(join(app, 'index.html'))) throw new Error('The UI is not built: run "npm run generate:electron" first');
  // The mock must be there before the app starts; ?stage also sets the sample render going
  const inject = `<script src="/mock.js"></script><script>if (location.search.includes('stage')) {
    const timer = setInterval(() => { if (document.querySelector('.job')) { clearInterval(timer); window.__renderqMock.stage(); } }, 100);
  }</script>`;
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replaceAll('\\', '/');
    try {
      const file = path === '/' ? join(app, 'index.html') : path === '/mock.js' ? join(here, 'mock-electron-api.js')
        : path.startsWith('/frames/') ? join(here, path) : join(app, path);
      let body = readFileSync(file);
      if (path === '/') body = body.toString('utf8').replace('<head>', `<head>${inject}`);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

// ============================================================ capturing

async function capture(page, url, shot) {
  const [width, height] = shot.size;
  await page.size(width, height, shot.scale);
  // The layout is read when the app starts, so it is set on a page of the same origin first
  await page.go(`${url}icon.svg`);
  await page.run(`localStorage.setItem('renderq.layout.v2', ${JSON.stringify(JSON.stringify(shot.layout))}); localStorage.setItem('renderq.theme', 'dark'); localStorage.setItem('mock.clock', '${shot.clock ?? '22:41'}')`);
  await page.go(url);
  await page.run(`(async () => {
    for (let i = 0; i < 100 && !document.querySelector('.job, .pane-bar'); i++) await new Promise(r => setTimeout(r, 50));
    await document.fonts.ready;
    await new Promise(r => setTimeout(r, 400));
    const helpers = (${helpers})();
    await helpers.wait(300);
    await (${shot.setup ?? (() => {})})(helpers);
    await helpers.wait(700);
    await Promise.all([...document.images].map(image => image.decode().catch(() => {})));
  })()`);

  const box = shot.clip ? await page.run(`(() => { const b = document.querySelector('${shot.clip}').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; })()`) : [0, 0, width, height];
  const [padX, padY] = shot.pad ?? [0, 0];
  const [x, y, w, h] = [box[0] - padX, box[1] - padY, box[2] + 2 * padX, box[3] + 2 * padY];
  const save = async (path, options) => {
    const { data } = await page.send('Page.captureScreenshot', { ...options, clip: { x, y, width: w, height: h, scale: 1 } });
    writeFileSync(path, Buffer.from(data, 'base64'));
  };
  await save(join(SITE, `${shot.name}.webp`), { format: 'webp', quality: 90 });
  // The README shows the main window (GitHub, and the app's own build, read it from here)
  if (shot.name === 'main') await save(join(root, 'public', 'renderq-screenshot.jpg'), { format: 'jpeg', quality: 90 });
  return [Math.round(w * shot.scale), Math.round(h * shot.scale)];
}

/** The sample frame as the site's layer picker and ACES view show it */
async function copyFrames() {
  mkdirSync(FRAMES, { recursive: true });
  const pictures = { combined: 'aces', srgb: 'srgb', depth: 'depth', normal: 'normal', cryptoobject00: 'cryptoobject00', diffuse_color: 'diffuse_color', glossy_direct: 'glossy_direct' };
  for (const [name, part] of Object.entries(pictures)) {
    await sharp(join(here, 'frames', `lighthouse_1048_${part}.jpg`)).resize(1600).webp({ quality: 82 }).toFile(join(FRAMES, `${name}.webp`));
  }
}

const args = process.argv.slice(2);
const { server, url } = await serve();
if (args.includes('--serve')) {
  console.log(`RenderQ with the sample project: ${url}?stage (Ctrl+C to stop)`);
} else {
  const unknown = args.filter(a => !SHOTS.some(s => s.name === a));
  if (unknown.length) throw new Error(`No such shot: ${unknown.join(', ')}. There are: ${SHOTS.map(s => s.name).join(', ')}`);
  const sizes = existsSync(SIZES) ? JSON.parse(readFileSync(SIZES, 'utf8')) : {};
  const page = await openChrome();
  try {
    for (const shot of SHOTS.filter(s => !args.length || args.includes(s.name))) {
      sizes[shot.name] = await capture(page, url, shot);
      console.log(`${shot.name}: ${sizes[shot.name].join(' x ')}`);
    }
    if (page.problems.length) console.warn(`The page reported:\n${page.problems.join('\n')}`);
  } finally {
    await page.close();
    server.close();
  }
  if (!args.length) await copyFrames();
  const lines = SHOTS.filter(s => sizes[s.name]).map(s => `  "${s.name}": [${sizes[s.name].join(', ')}]`);
  writeFileSync(SIZES, `{\n${lines.join(',\n')}\n}\n`);
}
