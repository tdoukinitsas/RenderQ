// Mock of the Electron preload API (window.electronAPI), so the RenderQ UI runs in a plain browser with a sample queue:
// one job or more per application, live system stats, and real rendered frames for the preview (frames/, made with
// RenderQ's own EXR reader). scripts/screenshots/capture.mjs uses it for the docs site. Nothing here is loaded by the app.
//
// To look around in it: node scripts/screenshots/capture.mjs --serve
(() => {
  const GB = 1024 ** 3;
  const listeners = {};

  // The screenshots are taken late in the evening, so the finish time reads like an overnight render
  const RealDate = Date;
  const evening = new RealDate();
  evening.setHours(...(localStorage.getItem('mock.clock') || '22:41').split(':'), 0, 0);
  const shift = evening.getTime() - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + shift])); }
    static now() { return RealDate.now() + shift; }
  };

  // The frames there are pictures of; any other frame shows the one before it
  const FRAMES = { lighthouse: [1001, 1032, 1048], turntable: [10] };
  const LAYERS = [
    { id: 'Beauty.Combined', label: 'Combined', kind: 'colour' }, { id: 'Beauty.Diffuse Color', label: 'Diffuse Color', kind: 'colour' },
    { id: 'Beauty.Glossy Direct', label: 'Glossy Direct', kind: 'colour' }, { id: 'Beauty.Emission', label: 'Emission', kind: 'colour' },
    { id: 'Beauty.Depth', label: 'Depth', kind: 'depth' }, { id: 'Beauty.Normal', label: 'Normal', kind: 'normal' },
    { id: 'Beauty.CryptoObject00', label: 'CryptoObject00', kind: 'crypto' },
  ];
  function picture(path, layer = LAYERS[0], aces = true) {
    const shot = /turntable/i.test(path) ? 'turntable' : 'lighthouse';
    const frame = Number(/(\d+)\.\w+$/.exec(path)?.[1] ?? 0);
    const shown = FRAMES[shot].filter(f => f <= frame).pop() ?? FRAMES[shot][0];
    const part = layer !== LAYERS[0] && shot === 'lighthouse' ? layer.label.toLowerCase().replace(/ /g, '_') : aces ? 'aces' : 'srgb';
    return `/frames/${shot}_${String(shown).padStart(4, '0')}_${part}.jpg`;
  }

  // Usage of a machine that renders on the GPU: busy while a frame renders, and the processor takes over for a few
  // seconds between frames (saving, and getting the next one ready)
  const FRAME_SECONDS = 47;
  function usage(seconds) {
    const at = ((seconds % FRAME_SECONDS) + FRAME_SECONDS) % FRAME_SECONDS;
    const wobble = (amount, speed) => amount * (Math.sin(seconds / speed) + 0.6 * Math.sin(seconds / speed * 2.7 + 1));
    const between = at < 7 ? Math.sin(at / 7 * Math.PI) : 0;
    const clamp = v => Math.max(0, Math.min(100, v));
    return {
      cpu: clamp(24 + wobble(2.5, 3) + 52 * between), memory: clamp(64 + wobble(0.5, 30) + 3 * between),
      gpu: clamp(97 + wobble(1.2, 2) - 78 * between), vram: clamp(72 + wobble(0.4, 20) - 9 * between),
    };
  }

  let tick = 20;
  function systemInfo() {
    const now = usage(tick++);
    return {
      cpu: { usage: now.cpu, cores: 16, model: 'AMD Ryzen 9 7950X', speed: 4.5, physicalCores: 16, threads: 32 },
      memory: { used: 64 * GB * now.memory / 100, total: 64 * GB, percentage: now.memory, speed: 6000, type: 'DDR5', slots: 2, totalSlots: 4 },
      gpu: { name: 'NVIDIA GeForce RTX 4090', usage: now.gpu, vram: { used: 24564 * now.vram / 100, total: 24564, percentage: now.vram } },
    };
  }

  // An image sequence a job has written (see utils/renderOutputs.ts)
  const sequence = (dir, name, ext, from, to, extra = {}) => ({
    id: `${dir}\\${name}#.${ext}`.toLowerCase(), prefix: `${dir}\\${name}`, suffix: `.${ext}`, pad: 4, main: true,
    frames: Array.from({ length: to - from + 1 }, (_, i) => from + i), last: to, ...extra,
  });
  const base = {
    useCustomFrameRange: false, resolution: { x: 1920, y: 1080, percentage: 100 }, fps: 24,
    progress: 0, currentFrame: 0, totalFrames: 0, currentSample: 0, totalSamples: 0, elapsedTime: 0,
    estimatedTimeRemaining: 0, lastRenderedFrame: null, error: null, renderStartTime: null, frameTimes: [],
    isVideoOutput: false, outputs: [], lastRenderedAt: null,
  };
  const P = 'D:\\Projects\\Lighthouse';
  const queue = [
    {
      ...base, id: 'job-1', applicationType: 'blender', status: 'complete', progress: 100,
      filePath: `${P}\\assets\\clay_figure_turntable.blend`, fileName: 'clay_figure_turntable.blend',
      originalFrameStart: 1, originalFrameEnd: 100, frameRanges: '1-100', currentFrame: 100, totalFrames: 100, fps: 25,
      outputDir: `${P}\\renders\\turntable`, outputPath: `${P}\\renders\\turntable\\clay_figure_turntable_####.exr`,
      outputs: [sequence(`${P}\\renders\\turntable`, 'clay_figure_turntable_', 'exr', 1, 100)], lastRenderedAt: 1, elapsedTime: 868000,
      renderEngine: 'CYCLES', format: 'OPEN_EXR', viewLayers: [{ name: 'ViewLayer', use: true }],
    },
    {
      ...base, id: 'job-2', applicationType: 'blender', status: 'rendering',
      filePath: `${P}\\shots\\sh010_lighting_v014.blend`, fileName: 'sh010_lighting_v014.blend',
      originalFrameStart: 1001, originalFrameEnd: 1120, frameRanges: '1001-1120',
      outputDir: `${P}\\renders\\sh010`, outputPath: `${P}\\renders\\sh010\\sh010_beauty_####.exr`,
      renderEngine: 'CYCLES', format: 'OPEN_EXR_MULTILAYER', progress: 40, currentFrame: 48, totalFrames: 120, currentFrameNumber: 1049,
      currentSample: 312, totalSamples: 512, estimatedTimeRemaining: (62 * 60 + 24) * 1000, renderPhase: 'render',
      outputs: [
        sequence(`${P}\\renders\\sh010`, 'sh010_beauty_', 'exr', 1001, 1048),
        sequence(`${P}\\renders\\sh010`, 'sh010_mattes_', 'exr', 1001, 1048, { main: false }),
      ],
      lastRenderedFrame: `${P}\\renders\\sh010\\sh010_beauty_1048.exr`,
      viewLayers: [{ name: 'Beauty', use: true }, { name: 'Figure', use: true }, { name: 'Sea', use: true }],
      appSettings: { cyclesDevice: 'OPTIX' },
    },
    {
      ...base, id: 'job-3', applicationType: 'nuke', status: 'idle',
      filePath: `${P}\\comp\\sh010_comp_v012.nk`, fileName: 'sh010_comp_v012.nk',
      originalFrameStart: 1001, originalFrameEnd: 1120, frameRanges: '1001-1120',
      outputDir: `${P}\\comp\\out`, outputPath: `${P}\\comp\\out\\sh010_comp_####.exr`,
      renderEngine: 'Nuke', format: 'OPEN_EXR', nukeVersion: 'Nuke 16.0v5', nukeLicense: 'nukex',
      writeNodes: [
        { name: 'Write_EXR', class: 'Write', file: 'D:/Projects/Lighthouse/comp/out/sh010_comp_####.exr', fileType: 'exr', disabled: false, connected: true, movie: false, hasFrameNumber: true, useLimit: false, first: null, last: null },
        { name: 'Write_Review', class: 'Write', file: 'D:/Projects/Lighthouse/comp/review/sh010_v012.mov', fileType: 'mov', disabled: false, connected: true, movie: true, hasFrameNumber: false, useLimit: false, first: null, last: null },
        { name: 'Write_Mattes', class: 'Write', file: 'D:/Projects/Lighthouse/comp/out/sh010_mattes_####.exr', fileType: 'exr', disabled: true, connected: true, movie: false, hasFrameNumber: true, useLimit: false, first: null, last: null },
      ],
    },
    {
      ...base, id: 'job-4', applicationType: 'houdini', status: 'idle',
      filePath: `${P}\\fx\\ocean_sim_v004.hip`, fileName: 'ocean_sim_v004.hip',
      originalFrameStart: 1, originalFrameEnd: 240, frameRanges: '1-240',
      outputDir: `${P}\\fx\\render`, outputPath: `${P}\\fx\\render\\ocean.$F4.exr`,
      renderEngine: 'Karma', format: 'EXR', renderNode: '/out/karma1',
    },
    {
      ...base, id: 'job-5', applicationType: 'cinema4d', status: 'idle',
      filePath: `${P}\\mograph\\title_card.c4d`, fileName: 'title_card.c4d',
      originalFrameStart: 0, originalFrameEnd: 150, frameRanges: '0-150',
      outputDir: `${P}\\mograph\\out`, outputPath: `${P}\\mograph\\out\\title_card_####.png`,
      renderEngine: 'Redshift', format: 'PNG', resolution: { x: 3840, y: 2160, percentage: 100 }, fps: 25,
    },
    {
      ...base, id: 'job-6', applicationType: 'maya', status: 'idle',
      filePath: `${P}\\anim\\keeper_turntable.ma`, fileName: 'keeper_turntable.ma',
      originalFrameStart: 1, originalFrameEnd: 100, frameRanges: '1-100',
      outputDir: `${P}\\anim\\images`, outputPath: `${P}\\anim\\images\\keeper_turntable.####.exr`,
      renderEngine: 'arnold', format: 'EXR',
    },
    {
      ...base, id: 'job-7', applicationType: 'aftereffects', status: 'idle',
      filePath: `${P}\\edit\\lighthouse_trailer.aep`, fileName: 'lighthouse_trailer.aep',
      originalFrameStart: 0, originalFrameEnd: 1439, frameRanges: '0-1439',
      outputDir: `${P}\\edit\\exports`, outputPath: `${P}\\edit\\exports\\lighthouse_trailer.mp4`,
      renderEngine: 'AE Render', format: 'H.264', isVideoOutput: true, composition: 'Trailer_Main',
    },
  ];

  for (const job of queue) job.totalFrames ||= job.originalFrameEnd - job.originalFrameStart + 1;

  const install = (version, path) => [{ version, path, commandLinePath: path, folder: path }];
  const installs = {
    blender: install('5.3.0', 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe'),
    cinema4d: install('2026.1', 'C:\\Program Files\\Maxon Cinema 4D 2026\\Commandline.exe'),
    houdini: install('21.0.440', 'C:\\Program Files\\Side Effects Software\\Houdini 21.0.440\\bin\\hython.exe'),
    aftereffects: install('2026', 'C:\\Program Files\\Adobe\\Adobe After Effects 2026\\Support Files\\aerender.exe'),
    nuke: install('16.0v5', 'C:\\Program Files\\Nuke16.0v5\\Nuke16.0.exe'),
    maya: install('2026', 'C:\\Program Files\\Autodesk\\Maya2026\\bin\\Render.exe'),
  };
  const appPaths = Object.fromEntries(Object.entries(installs).map(([k, v]) => [k, v[0].path]));

  const startedAt = Date.now() - 41 * 60 * 1000;
  const processes = [
    { id: 'p1', pid: 18244, name: 'blender', status: 'running', startedAt, lastUpdate: Date.now(),
      commandLine: `"blender.exe" -b "${P}\\shots\\sh010_lighting_v014.blend" -E CYCLES -s 1001 -e 1120 -a -- --cycles-device OPTIX` },
    { id: 'p2', pid: 9120, name: 'blender', status: 'exited', exitCode: 0, startedAt: startedAt - 15 * 60 * 1000, endedAt: startedAt,
      commandLine: `"blender.exe" -b "${P}\\assets\\clay_figure_turntable.blend" -E CYCLES -s 1 -e 100 -a` },
  ];
  const blenderLog = Array.from({ length: 12 }, (_, i) =>
    `Fra:${1037 + i} Mem:6812.4M (Peak 7120.9M) | Time:00:${String(48 + (i * 7) % 11).padStart(2, '0')}.${String(10 + i * 3).slice(-2)} | Sample 512/512\nSaved: '${P}\\renders\\sh010\\sh010_beauty_${1037 + i}.exr'`).join('\n')
    + '\nFra:1049 Mem:6814.0M (Peak 7120.9M) | Time:00:31.07 | Remaining:00:20.41 | Sample 312/512';
  const appLog = [
    '[21:44:07] RenderQ 2.7.0 started',
    '[21:44:08] Found Blender 5.3.0, Cinema 4D 2026.1, Houdini 21.0.440, After Effects 2026, Nuke 16.0v5, Maya 2026',
    '[21:44:09] Restored auto-saved queue (7 jobs)',
    '[21:45:15] Starting job: clay_figure_turntable.blend (Blender, frames 1-100)',
    '[21:59:43] Finished job: clay_figure_turntable.blend in 14m 28s',
    '[21:59:44] Starting job: sh010_lighting_v014.blend (Blender, frames 1001-1120, OptiX)',
  ];

  const ok = (extra = {}) => Promise.resolve({ success: true, ...extra });
  const api = {
    getAppVersion: () => Promise.resolve('2.7.0'),
    getUpdateState: () => Promise.resolve({ phase: 'idle', currentVersion: '2.7.0', version: null, percent: 0, canInstall: true, closesAgents: true }),
    getSettings: () => Promise.resolve({ applicationPaths: appPaths, autoSave: true, notifications: true, previewAces: true, mcpEnabled: true }),
    saveSettings: () => ok(),
    loadAutoSavedQueue: () => ok({ queue: JSON.parse(JSON.stringify(queue)) }),
    autoSaveQueue: () => ok(),
    getSystemInfo: () => Promise.resolve(systemInfo()),
    getGpuCapabilities: () => Promise.resolve({
      hasGpu: true, devices: [{ name: 'NVIDIA GeForce RTX 4090', vendor: 'NVIDIA' }],
      supportedBackends: ['CPU', 'CUDA', 'OPTIX'],
    }),
    findBlenderInstallations: () => Promise.resolve(installs.blender),
    findCinema4DInstallations: () => Promise.resolve(installs.cinema4d),
    findHoudiniInstallations: () => Promise.resolve(installs.houdini),
    findAfterEffectsInstallations: () => Promise.resolve(installs.aftereffects),
    findNukeInstallations: () => Promise.resolve(installs.nuke),
    findMayaInstallations: () => Promise.resolve(installs.maya),
    findAllAppInstallations: () => Promise.resolve(installs),
    detectNukeLicenses: () => ok({ results: [{ license: 'nukex', label: 'NukeX', ok: true, version: '16.0v5' }, { license: 'indie', label: 'Nuke Indie', ok: false, detail: 'No licence found' }] }),
    pathExists: () => Promise.resolve(true),
    readImage: path => ok({ data: picture(path) }),
    readExrLayer: ({ exrPath, layer, aces }) => {
      const shown = LAYERS.find(l => l.id === layer) || LAYERS[0];
      return ok({
        data: picture(exrPath, shown, aces), width: 1920, height: 1080, layer: shown.id, layers: LAYERS, kind: shown.kind,
        space: shown.kind === 'colour' ? { label: 'ACEScg', how: 'tag' } : null,
      });
    },
    getExrLayers: () => ok({ layers: [] }),
    mcpGetStatus: () => Promise.resolve({
      enabled: true, allowScripts: false, state: 'running', error: null, port: 47770, url: 'http://127.0.0.1:47770/mcp', token: 'mock',
      launcherPath: '', sessions: [{ name: 'claude-code', version: '2', lastSeen: Date.now() }],
    }),
    mcpGetClients: () => ok({ clients: [
      ['claude-desktop', 'Claude Desktop', '', true, 'AppData\\Roaming\\Claude\\claude_desktop_config.json'],
      ['claude-code', 'Claude Code', '', true, '.claude.json'],
      ['codex', 'OpenAI Codex', 'Codex CLI, IDE extension and app', true, '.codex\\config.toml'],
      ['cursor', 'Cursor', '', false, '.cursor\\mcp.json'],
      ['vscode', 'VS Code', 'GitHub Copilot agent mode', false, 'AppData\\Roaming\\Code\\User\\mcp.json'],
      ['windsurf', 'Windsurf', '', false, '.codeium\\windsurf\\mcp_config.json'],
      ['gemini', 'Gemini CLI', '', false, '.gemini\\settings.json'],
    ].map(([id, name, description, installed, file]) => ({
      id, name, description, detected: true, state: installed ? 'installed' : 'not-installed', configPath: `C:\\Users\\me\\${file}`, error: null, restartHint: '',
    })) }),
    mcpClientSnippet: () => ok({ text: JSON.stringify({ mcpServers: { renderq: { command: 'C:\\Program Files\\RenderQ\\RenderQ.exe', args: ['C:\\Users\\me\\AppData\\Roaming\\RenderQ\\renderq-mcp.cjs'] } } }, null, 2) }),
    getSpawnedProcesses: () => ok({ processes }),
    getSpawnedProcessLog: (id) => ok({ log: id === 'p1' ? blenderLog : 'Blender quit' }),
    getAppLog: () => ok({ lines: appLog }),
    setWindowTitle: (t) => { document.title = t; },
  };

  // Once the app has mounted: a queue that is rendering, and some history for the system monitor
  function stage() {
    const pinia = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$pinia;
    const q = pinia._s.get('renderQueue');
    const monitor = pinia._s.get('systemMonitor');
    q.currentJobIndex = q.jobs.findIndex((j) => j.status === 'rendering');
    q.isRendering = true;
    q.runDoneIds = ['job-1'];
    q.totalProgress = 37;
    q.totalEstimatedTime = (3 * 60 + 33) * 60 * 1000;
    q.estimatedAt = Date.now();
    const history = Array.from({ length: 600 }, (_, i) => usage(tick - 600 + i));
    Object.assign(monitor.history, {
      cpu: history.map(u => u.cpu), memory: history.map(u => u.memory), gpu: history.map(u => u.gpu), gpuVram: history.map(u => u.vram),
      timestamps: history.map((_, i) => Date.now() - (600 - i) * 1000),
    });
    return { pinia, q, monitor };
  }

  window.__renderqMock = { listeners, queue, stage };
  window.electronAPI = new Proxy(api, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && prop.startsWith('on')) {
        return (cb) => { listeners[prop] = cb; };
      }
      // Anything else (dialogs, render control, shell actions) is a harmless no-op
      return () => ok();
    },
  });
})();
