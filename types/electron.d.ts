// Type definitions for the Electron API exposed to the renderer

import type { ApplicationType, AppInstallation } from './applications';
import type { RenderedFile } from '../utils/renderOutputs';

// Re-export for convenience
export type { ApplicationType, AppInstallation };

export interface BlenderInstallation {
  version: string;
  path: string;
  folder: string;
}

export interface BlendInfo {
  frameStart: number;
  frameEnd: number;
  fps: number;
  outputPath: string;
  outputDir: string;
  outputPattern: string;
  renderEngine: string;
  resolution: {
    x: number;
    y: number;
    percentage: number;
  };
  format: string;
}

// ============================================================
// MULTI-APPLICATION SCENE INFO
// ============================================================

export interface SceneInfo {
  success: boolean;
  applicationType?: ApplicationType;
  frameStart?: number;
  frameEnd?: number;
  fps?: number;
  outputPath?: string;
  outputDir?: string;
  outputPattern?: string;
  format?: string;
  isVideoOutput?: boolean;
  isDefaults?: boolean; // True if values are defaults (non-Blender)
  renderEngine?: string;
  resolution?: {
    x: number;
    y: number;
    percentage: number;
  };
  error?: string;
}

// ============================================================
// MULTI-APPLICATION RENDER PARAMS
// ============================================================

export interface AppRenderParams {
  appPath: string;
  sceneFile: string;
  frameRanges: string;
  jobId: string;
  appType?: ApplicationType;
  appSettings?: {
    // Cinema 4D
    take?: string;
    threads?: number;
    noGui?: boolean;
    // Houdini
    renderNode?: string;
    // After Effects
    composition?: string;
    renderSettings?: string;
    outputModule?: string;
    multiFrameRendering?: boolean;
    maxCpuPercent?: number;
    // Nuke
    writeNode?: string;
    continueOnError?: boolean;
    verbose?: number;
    cacheSize?: string;
  };
  /** Continue a paused job (Blender, Nuke) */
  resume?: boolean;
  /** Blender, Nuke: skip a frame that fails twice instead of failing the job */
  skipFailedFrames?: boolean;
}

export interface ExistingFramesResult {
  exists: boolean;
  frames: Array<{
    frame: number;
    file: string;
  }>;
  error?: string;
}

export interface RenderParams {
  blenderPath: string;
  blendFile: string;
  frameRanges: string;
  jobId: string;
}

export interface RenderProgressData {
  jobId: string;
  frame: number;
  currentSample?: number;
  totalSamples?: number;
  currentTile?: number;
  totalTiles?: number;
  currentFrameIndex: number;
  totalFrames: number;
}

export interface FrameRenderedData {
  jobId: string;
  frame: number;
  /** The scene's own output file (null when the scene only writes through File Output nodes) */
  outputPath: string | null;
  /** Blender, Nuke: every file written for the frame */
  files?: RenderedFile[];
  /** Blender, separate view layers: the layer this frame belongs to */
  layer?: string | null;
  currentFrameIndex: number;
  totalFrames: number;
}

/** Frames of a job that were on disk already (Blender, Nuke) */
export interface JobFilesData {
  jobId: string;
  layer?: string | null;
  files: RenderedFile[];
}

export interface RenderCompleteData {
  jobId: string;
  /** Blender, Nuke: frames skipped after failing twice */
  failedFrames?: number[];
  failedFramesError?: string;
}

export interface RenderErrorData {
  jobId: string;
  frame: number;
  error: string;
}

export interface SystemInfo {
  cpu: {
    usage: number;
    cores: number;
  };
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  gpu: {
    name: string;
    usage: number;
    vram: {
      used: number;
      total: number;
      percentage: number;
    };
  };
}

export interface GpuDevice {
  name: string;
  vendor: 'NVIDIA' | 'AMD' | 'Intel' | 'Apple';
  vram: number;
  backends: ('CUDA' | 'OPTIX' | 'HIP' | 'ONEAPI' | 'METAL')[];
}

export interface GpuCapabilities {
  hasGpu: boolean;
  devices: GpuDevice[];
  supportedBackends: ('CPU' | 'CUDA' | 'OPTIX' | 'HIP' | 'ONEAPI' | 'METAL')[];
}

export interface SaveQueueResult {
  success: boolean;
  filePath?: string;
  canceled?: boolean;
  error?: string;
}

export interface LoadQueueResult {
  success: boolean;
  queue?: any[];
  filePath?: string;
  canceled?: boolean;
  error?: string;
}

export interface ImageReadResult {
  success: boolean;
  data?: string;
  path?: string;
  error?: string;
}

export interface ExrLayer {
  id: string;
  label: string;
  kind: 'colour' | 'crypto' | 'normal' | 'vector' | 'depth' | 'grey';
}

export interface ExrImageResult extends ImageReadResult {
  /** Size of the frame in the file (the picture may be smaller, see maxSize) */
  width?: number;
  height?: number;
  layer?: string;
  layers?: ExrLayer[];
  kind?: ExrLayer['kind'];
  /** What the picture was read as, and how that was found out (colour layers) */
  space?: { label: string; how: string } | null;
  /** The layer holds nothing on this frame (a black picture) */
  empty?: boolean;
  /** A newer request of the same group replaced this one */
  superseded?: boolean;
}

export interface ElectronAPI {
  // ============================================================
  // MULTI-APPLICATION SUPPORT
  // ============================================================
  
  // App Detection (unified)
  findAppInstallations(appType: ApplicationType): Promise<AppInstallation[]>;
  findAllAppInstallations(): Promise<Record<ApplicationType, AppInstallation[]>>;
  
  // App-specific detection
  findBlenderInstallations(): Promise<BlenderInstallation[]>;
  findCinema4DInstallations(): Promise<AppInstallation[]>;
  findHoudiniInstallations(): Promise<AppInstallation[]>;
  findAfterEffectsInstallations(): Promise<AppInstallation[]>;
  findNukeInstallations(): Promise<AppInstallation[]>;
  pathExists(p: string): Promise<boolean>;
  detectNukeLicenses(params: { appPath: string }): Promise<{ success: boolean; results?: { license: string; label: string; ok: boolean; version?: string; detail?: string }[]; error?: string }>;
  findMayaInstallations(): Promise<AppInstallation[]>;
  
  // Browse (unified)
  browseAppPath(appType?: ApplicationType): Promise<string | null>;
  browseSceneFiles(appTypes?: ApplicationType[]): Promise<string[]>;
  
  // Scene Info (unified)
  getSceneInfo(params: { appPath: string; sceneFile: string; appType?: ApplicationType; appSettings?: any }): Promise<SceneInfo>;
  
  // Rendering (unified)
  startAppRender(params: AppRenderParams): Promise<{ success: boolean; error?: string }>;
  
  // ============================================================
  // LEGACY BLENDER-SPECIFIC
  // ============================================================
  browseBlenderPath(): Promise<string | null>;
  browseBlendFiles(): Promise<string[]>;
  getBlendInfo(params: { blenderPath: string; blendFile: string }): Promise<BlendInfo>;
  checkExistingFrames(params: {
    outputDir: string;
    outputPattern: string;
    frameStart: number;
    frameEnd: number;
  }): Promise<ExistingFramesResult>;
  startRender(params: RenderParams): Promise<{ success: boolean; error?: string }>;
  
  // ============================================================
  // RENDER CONTROL
  // ============================================================
  pauseRender(): Promise<{ success: boolean }>;
  resumeRender(): Promise<{ success: boolean }>;
  stopRender(): Promise<{ success: boolean }>;
  
  // ============================================================
  // SYSTEM
  // ============================================================
  getSystemInfo(): Promise<SystemInfo | null>;
  getGpuCapabilities(): Promise<GpuCapabilities>;
  
  // ============================================================
  // QUEUE PERSISTENCE
  // ============================================================
  saveQueue(params: { queue: any[]; filePath?: string }): Promise<SaveQueueResult>;
  /** Without a filePath, asks the user with a file dialog */
  loadQueue(params?: { filePath?: string }): Promise<LoadQueueResult>;
  autoSaveQueue(queue: any[]): Promise<{ success: boolean; error?: string }>;
  loadAutoSavedQueue(): Promise<{ success: boolean; queue: any[]; error?: string }>;
  
  // ============================================================
  // SETTINGS
  // ============================================================
  getSettings(): Promise<any>;
  saveSettings(settings: any): Promise<{ success: boolean }>;
  
  // ============================================================
  // NOTIFICATIONS
  // ============================================================
  showNotification(params: { title: string; message: string }): Promise<{ success: boolean }>;
  
  // ============================================================
  // FILES
  // ============================================================
  watchOutputDir(outputDir: string): Promise<{ success: boolean; error?: string }>;
  /** maxSize: longest side of the picture (playback) */
  readImage(imagePath: string, options?: { maxSize?: number }): Promise<ImageReadResult>;
  openInExplorer(filePath: string): Promise<{ success: boolean }>;
  
  // ============================================================
  // EXR LAYERS
  // ============================================================
  getExrLayers(params: { exrPath: string }): Promise<{ success: boolean; layers?: ExrLayer[]; error?: string }>;
  readExrLayer(params: {
    exrPath: string;
    /** Layer id; another file's id or a name finds the closest one, empty: the main picture */
    layer?: string;
    /** Through the ACES 2.0 SDR display transform instead of plain sRGB */
    aces?: boolean;
    maxSize?: number;
    /** Colour space the application wrote the file in */
    hint?: string;
    /** Colour space of files that don't say (Settings) */
    untagged?: string;
    /** Waiting requests of the same group are dropped for the newest one */
    group?: string;
  }): Promise<ExrImageResult>;
  
  // ============================================================
  // VIDEO
  // ============================================================
  isVideoFile(filePath: string): Promise<boolean>;
  readVideo(videoPath: string): Promise<{ success: boolean; data?: string; error?: string }>;
  
  // ============================================================
  // EVENT LISTENERS
  // ============================================================
  onRenderProgress(callback: (data: RenderProgressData) => void): void;
  onRenderComplete(callback: (data: RenderCompleteData) => void): void;
  onRenderError(callback: (data: RenderErrorData) => void): void;
  onRenderPaused(callback: (data: { jobId: string }) => void): void;
  onRenderOutput(callback: (data: { jobId: string; output: string }) => void): void;
  onFrameRendered(callback: (data: FrameRenderedData) => void): void;
  onJobFiles(callback: (data: JobFilesData) => void): void;
  onNewFrameAvailable(callback: (data: { path: string; filename: string }) => void): void;

  // Process + log monitoring
  getSpawnedProcesses?: () => Promise<{ success: boolean; processes?: any[]; error?: string }>;
  getSpawnedProcessLog?: (processId: string) => Promise<{ success: boolean; log?: string; error?: string }>;
  discardSpawnedProcess?: (processId: string) => Promise<{ success: boolean; error?: string }>;
  getAppLog?: () => Promise<{ success: boolean; lines?: string[]; error?: string }>;
  onProcessUpdate?: (callback: (data: any) => void) => void;
  onAppLog?: (callback: (data: { line: string }) => void) => void;
  
  // Updates
  getUpdateState(): Promise<UpdateState>;
  onUpdateState(callback: (state: UpdateState) => void): void;
  /** Finds out whether there is a new version; the answer is in the state. Not successful: couldn't reach GitHub */
  checkForUpdates(): Promise<{ success: boolean }>;
  downloadUpdate(): Promise<void>;
  /** Closes RenderQ and installs the downloaded update */
  installUpdate(): Promise<void>;
  openUpdatePage(page: 'whats-new' | 'download'): Promise<void>;

  // MCP server (agents)
  mcpGetStatus(): Promise<McpServerStatus | null>;
  mcpGetClients(): Promise<{ success: boolean; clients?: McpClientStatus[]; error?: string }>;
  mcpInstallClient(clientId: string): Promise<{ success: boolean; files?: string[]; restartHint?: string; error?: string }>;
  mcpUninstallClient(clientId: string): Promise<{ success: boolean; files?: string[]; error?: string }>;
  mcpClientSnippet(clientId: string): Promise<{ success: boolean; language?: 'json' | 'toml'; file?: string; text?: string; error?: string }>;
  onMcpStatus(callback: (status: McpServerStatus) => void): void;
  onMcpRequest(callback: (request: { id: number; method: string; params: any }) => void): void;
  mcpRespond(response: { id: number; ok: boolean; result?: any; error?: string }): void;
  mcpEmitEvent(event: { type: string; [key: string]: any }): void;
  mcpRendererReady(): void;
  onMcpHello(callback: () => void): void;
  copyText(text: string): void;

  removeAllListeners(channel: string): void;
}

export interface UpdateState {
  /** unavailable: RenderQ runs from its source code and can't be updated */
  phase: 'unavailable' | 'idle' | 'available' | 'downloading' | 'ready' | 'failed';
  currentVersion: string;
  /** The new version, when there is one */
  version: string | null;
  /** Of the download */
  percent: number;
  /** False on macOS: the user downloads the new version from the website */
  canInstall: boolean;
  /** Installing closes the MCP server that connected agents use */
  closesAgents: boolean;
}

export interface McpServerStatus {
  enabled: boolean;
  allowScripts: boolean;
  state: 'stopped' | 'starting' | 'running' | 'error';
  error: string | null;
  port: number;
  url: string;
  /** Access token for direct HTTP connections (changes every launch) */
  token: string | null;
  /** Bridge launcher script that agent configs run */
  launcherPath: string;
  sessions: { name: string; version: string; lastSeen: number }[];
}

export interface McpClientStatus {
  id: string;
  name: string;
  description: string;
  /** The client's config folder exists */
  detected: boolean;
  state: 'installed' | 'outdated' | 'not-installed';
  configPath: string;
  error: string | null;
  restartHint: string;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};
