import { defineStore } from 'pinia';
import { 
  ApplicationType, 
  DEFAULT_APPLICATION_PATHS,
  type ApplicationPaths,
  type BlenderRenderSettings,
  type Cinema4DRenderSettings,
  type HoudiniRenderSettings,
  type AfterEffectsRenderSettings,
  type NukeRenderSettings,
} from '~/types/applications';

/**
 * Application-specific default settings
 */
export interface AppSpecificSettings {
  blender: BlenderRenderSettings;
  cinema4d: Cinema4DRenderSettings;
  houdini: HoudiniRenderSettings;
  aftereffects: AfterEffectsRenderSettings;
  nuke: NukeRenderSettings;
}

export type ThemeSetting = 'dark' | 'light' | 'system';
/** Colour space of EXR files that don't say what they are ('auto' works it out from the file and the application) */
export type UntaggedSpace = 'auto' | 'lin_rec709' | 'acescg' | 'acescct';

export interface SettingsState {
  // Legacy - kept for backwards compatibility
  blenderPath: string;
  
  // Multi-application paths
  applicationPaths: ApplicationPaths;
  
  // General settings
  autoSave: boolean;
  notifications: boolean;
  /** A failed job doesn't stop the queue, a frame that fails twice is skipped (Blender, Nuke) */
  continueOnRenderErrors: boolean;
  showPreview: boolean;
  previewScale: number;
  /** Show EXR frames through the ACES 2.0 SDR display transform instead of plain sRGB */
  previewAces: boolean;
  previewUntagged: UntaggedSpace;
  theme: ThemeSetting;

  // MCP server (lets agents drive the queue; see electron/mcpServer.js)
  mcpEnabled: boolean;
  mcpPort: number;
  /** Agents may set pre-render Python scripts and per-job executable paths */
  mcpAllowScripts: boolean;
  
  // Application-specific default settings
  appSettings: AppSpecificSettings;
}

const DEFAULT_APP_SETTINGS: AppSpecificSettings = {
  blender: {
    engine: 'CYCLES',
    device: 'GPU',
    threads: 0, // 0 = auto
  },
  cinema4d: {
    noGui: true,
    threads: 0,
  },
  houdini: {
    useHbatch: true,
    verbose: 1,
    threads: 0,
  },
  aftereffects: {
    multiFrameRendering: true,
    maxCpuPercent: 100,
    memoryUsage: {
      imageCachePercent: 50,
      maxMemPercent: 100,
    },
  },
  nuke: {
    licenseMode: 'auto',
    nukeMode: 'auto',
    gpu: true,
    threads: 0,
  },
};

export const DEFAULT_MCP_PORT = 47770;

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => ({
    // Legacy
    blenderPath: '',
    
    // Multi-app paths
    applicationPaths: { ...DEFAULT_APPLICATION_PATHS },
    
    // General
    autoSave: true,
    notifications: true,
    continueOnRenderErrors: true,
    showPreview: true,
    previewScale: 100,
    previewAces: false,
    previewUntagged: 'auto',
    theme: 'dark',

    // MCP server
    mcpEnabled: false,
    mcpPort: DEFAULT_MCP_PORT,
    mcpAllowScripts: false,
    
    // App-specific
    appSettings: { ...DEFAULT_APP_SETTINGS },
  }),

  getters: {
    /**
     * Get the executable path for a specific application
     */
    getAppPath: (state) => (appType: ApplicationType): string => {
      return state.applicationPaths[appType] || '';
    },
    
    /**
     * Check if an application is configured
     */
    isAppConfigured: (state) => (appType: ApplicationType): boolean => {
      return !!state.applicationPaths[appType];
    },
    
    /**
     * Get app-specific settings
     */
    getAppSettings: (state) => (appType: ApplicationType) => {
      switch (appType) {
        case ApplicationType.BLENDER:
          return state.appSettings.blender;
        case ApplicationType.CINEMA4D:
          return state.appSettings.cinema4d;
        case ApplicationType.HOUDINI:
          return state.appSettings.houdini;
        case ApplicationType.AFTER_EFFECTS:
          return state.appSettings.aftereffects;
        case ApplicationType.NUKE:
          return state.appSettings.nuke;
        default:
          return {};
      }
    },
  },

  actions: {
    async loadSettings() {
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        const settings = await (window as any).electronAPI.getSettings();
        if (settings) {
          // Legacy support
          this.blenderPath = settings.blenderPath || '';
          
          // Multi-app paths - migrate from legacy if needed
          if (settings.applicationPaths) {
            this.applicationPaths = {
              ...DEFAULT_APPLICATION_PATHS,
              ...settings.applicationPaths,
            };
          } else if (settings.blenderPath) {
            // Migrate legacy blender path
            this.applicationPaths = {
              ...DEFAULT_APPLICATION_PATHS,
              [ApplicationType.BLENDER]: settings.blenderPath,
            };
          }
          
          // General settings
          this.autoSave = settings.autoSave !== false;
          this.notifications = settings.notifications !== false;
          this.continueOnRenderErrors = settings.continueOnRenderErrors !== false;
          this.showPreview = settings.showPreview !== false;
          this.previewScale = settings.previewScale || 100;
          this.previewAces = settings.previewAces === true;
          this.previewUntagged = ['lin_rec709', 'acescg', 'acescct'].includes(settings.previewUntagged) ? settings.previewUntagged : 'auto';
          this.theme = ['light', 'system'].includes(settings.theme) ? settings.theme : 'dark';

          // MCP server
          this.mcpEnabled = settings.mcpEnabled === true;
          this.mcpPort = Number.isInteger(settings.mcpPort) ? settings.mcpPort : DEFAULT_MCP_PORT;
          this.mcpAllowScripts = settings.mcpAllowScripts === true;
          
          // App-specific settings
          if (settings.appSettings) {
            this.appSettings = {
              ...DEFAULT_APP_SETTINGS,
              ...settings.appSettings,
            };
          }
        }
      }
    },

    async saveSettings() {
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        // Convert reactive objects to plain objects for IPC serialization
        const plainSettings = JSON.parse(JSON.stringify({
          // Legacy
          blenderPath: this.blenderPath,
          
          // Multi-app
          applicationPaths: this.applicationPaths,
          
          // General
          autoSave: this.autoSave,
          notifications: this.notifications,
          continueOnRenderErrors: this.continueOnRenderErrors,
          showPreview: this.showPreview,
          previewScale: this.previewScale,
          previewAces: this.previewAces,
          previewUntagged: this.previewUntagged,
          theme: this.theme,

          // MCP server
          mcpEnabled: this.mcpEnabled,
          mcpPort: this.mcpPort,
          mcpAllowScripts: this.mcpAllowScripts,
          
          // App-specific
          appSettings: this.appSettings,
        }));
        await (window as any).electronAPI.saveSettings(plainSettings);
      }
    },

    /**
     * Set path for a specific application
     */
    setAppPath(appType: ApplicationType, path: string) {
      this.applicationPaths[appType] = path;
      
      // Keep legacy blenderPath in sync
      if (appType === ApplicationType.BLENDER) {
        this.blenderPath = path;
      }
      
      this.saveSettings();
    },

    /**
     * Legacy method - kept for backwards compatibility
     */
    setBlenderPath(path: string) {
      this.blenderPath = path;
      this.applicationPaths[ApplicationType.BLENDER] = path;
      this.saveSettings();
    },

    /**
     * Update app-specific settings
     */
    updateAppSettings<T extends keyof AppSpecificSettings>(
      appType: T,
      settings: Partial<AppSpecificSettings[T]>
    ) {
      this.appSettings[appType] = {
        ...this.appSettings[appType],
        ...settings,
      } as AppSpecificSettings[T];
      this.saveSettings();
    },

    /**
     * Update Blender-specific settings
     */
    updateBlenderSettings(settings: Partial<BlenderRenderSettings>) {
      this.appSettings.blender = { ...this.appSettings.blender, ...settings };
      this.saveSettings();
    },

    /**
     * Update Cinema 4D-specific settings
     */
    updateCinema4DSettings(settings: Partial<Cinema4DRenderSettings>) {
      this.appSettings.cinema4d = { ...this.appSettings.cinema4d, ...settings };
      this.saveSettings();
    },

    /**
     * Update Houdini-specific settings
     */
    updateHoudiniSettings(settings: Partial<HoudiniRenderSettings>) {
      this.appSettings.houdini = { ...this.appSettings.houdini, ...settings };
      this.saveSettings();
    },

    /**
     * Update After Effects-specific settings
     */
    updateAfterEffectsSettings(settings: Partial<AfterEffectsRenderSettings>) {
      this.appSettings.aftereffects = { ...this.appSettings.aftereffects, ...settings };
      this.saveSettings();
    },

    /**
     * Update Nuke-specific settings
     */
    updateNukeSettings(settings: Partial<NukeRenderSettings>) {
      this.appSettings.nuke = { ...this.appSettings.nuke, ...settings };
      this.saveSettings();
    },

    toggleAutoSave() {
      this.autoSave = !this.autoSave;
      this.saveSettings();
    },

    toggleNotifications() {
      this.notifications = !this.notifications;
      this.saveSettings();
    },

    toggleContinueOnRenderErrors() {
      this.continueOnRenderErrors = !this.continueOnRenderErrors;
      this.saveSettings();
    },

    togglePreview() {
      this.showPreview = !this.showPreview;
      this.saveSettings();
    },

    togglePreviewAces() {
      this.previewAces = !this.previewAces;
      this.saveSettings();
    },

    setPreviewUntagged(space: UntaggedSpace) {
      this.previewUntagged = space;
      this.saveSettings();
    },

    setTheme(theme: ThemeSetting) {
      this.theme = theme;
      this.saveSettings();
    },

    setPreviewScale(scale: number) {
      this.previewScale = scale;
      this.saveSettings();
    },

    setMcpEnabled(enabled: boolean) {
      this.mcpEnabled = enabled;
      this.saveSettings();
    },

    setMcpPort(port: number) {
      this.mcpPort = port;
      this.saveSettings();
    },

    setMcpAllowScripts(allow: boolean) {
      this.mcpAllowScripts = allow;
      this.saveSettings();
    },
  },
});
