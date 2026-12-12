# RenderQ

A desktop application for managing render queues across multiple 3D and compositing applications, built with Nuxt 3, Vue 3, and Electron.

![RenderQ](public/renderq-screenshot.jpg)

Built with AI assistance using Claude Opus 5.5, Claude Opus 4.5, Claude Sonnet 4.5 and GPT 5.2

## Supported Applications

| Application | Extensions | Platforms |
|------------|-----------|-----------|
| **Blender** | `.blend` | Windows, macOS, Linux |
| **Cinema 4D** | `.c4d` | Windows, macOS |
| **Houdini** | `.hip`, `.hiplc`, `.hipnc` | Windows, macOS, Linux |
| **After Effects** | `.aep`, `.aepx` | Windows, macOS |
| **Nuke** | `.nk`, `.nknc`, `.nkind` | Windows, macOS, Linux |
| **Maya** | `.ma`, `.mb` | Windows, macOS, Linux |

## Features

- **Multi-Application Support**: Render Blender, Cinema 4D, Houdini, After Effects, Nuke and Maya files from a single queue
- **Batch Rendering**: Add multiple scene files to a render queue
- **Custom Frame Ranges**: Set optional frame ranges for each file (supports multiple ranges like "1-10, 50-60, 100")
- **Overwrite Protection**: Warns when rendering would overwrite existing frames with options to skip or adjust
- **Progress Tracking**: 
  - Each job is a row in its application's color that fills up as it renders
  - Estimated time remaining and the time of day the queue finishes, always in the header
  - Color-coded status (outlined=pending, yellow=rendering, green=complete, red=error)
- **Live Preview**: Shows the latest rendered frame as soon as it's available
  - Shows the selected job, or with nothing selected the one rendering, or the last one that rendered
  - Multilayer EXR: pick the layer to see (beauty, depth, normals, mattes...), and the output when a scene writes several files per frame
  - ACES view: see EXR frames through the ACES 2.0 SDR display transform instead of plain sRGB
  - Zoom (scroll, Fit, 1:1) and pan to check detail; full view with `F`
  - Step through rendered frames with ←/→ or the scrubber, or play the sequence back
- **Queue Management**: Multi-select jobs (Ctrl/Shift-click, Ctrl+A) to move, reset or remove them together; right-click to duplicate, move to top/bottom or open folders
- **System Monitoring**: Real-time CPU, RAM, GPU, and VRAM usage as bars (with sparklines), a history graph, spawned processes with their output, and the app log
- **Flexible Layout**: Panels keep their proportions when the window is resized, can be hidden from the header, and the layout is remembered between sessions (double-click a divider to reset it)
- **Dark and Light Themes**: Or follow the system (Settings > Appearance)
- **Keyboard & Accessibility**: Shortcuts for everything (press `?` for the list), keyboard-resizable dividers, screen-reader labels and announcements, visible focus rings, reduced-motion support
- **Pause/Resume**: Stop rendering mid-queue and resume later
- **Unattended Renders**: An error doesn't end an overnight session. A failed job doesn't stop the queue, and Blender and Nuke skip a frame that keeps failing instead of giving up on the job (Settings > General > Continue after render errors)
- **Queue Persistence**: 
  - Auto-saves queue to recover from crashes
  - Save/load queue to JSON files
- **Desktop Notifications**: Alerts when renders complete or encounter errors
- **Updates**: RenderQ tells you about a new version, downloads it and installs it when you say so (see [Updating](#updating))
- **Application Auto-Detection**: Finds installed applications automatically
- **AI Agents (MCP Server)**: Let Claude, Codex, Cursor and other agents build the queue, start renders and follow them to the end, with one-click setup in Settings > MCP Server (see [AI Agents](#ai-agents-mcp-server))

## Requirements

- Windows 10/11, macOS 10.15+, or Linux
- Node.js 18+ 
- One or more supported applications installed:
  - Blender 2.80+ (tested with 3.x and 4.x)
  - Cinema 4D R21+
  - Houdini 18+
  - After Effects CC 2020+
  - Nuke 12+
- NVIDIA GPU (optional, for GPU usage monitoring via nvidia-smi)

## Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/blender-render-queue.git
cd blender-render-queue
```

2. Install dependencies:
```bash
npm install
```

3. Run in development mode:
```bash
npm run electron:dev
```

4. Build for production:
```bash
npm run electron:build
```

### Updating
RenderQ looks for a new version on GitHub when it starts and every few hours (also: Settings > General > **Check for Updates**). It asks before it downloads one, and again before it restarts to install it; **When I Quit** leaves the installation until you close RenderQ. It never asks during a render, and can't restart during one. On macOS, which only lets signed apps update themselves, it opens the download page instead.

**On Windows**, RenderQ's files can't be replaced while it runs, and connected AI agents keep the MCP server running in the background even when RenderQ's window is closed. **Restart and Install** closes both, installs the update without further questions and opens RenderQ again; if RenderQ is installed for all users, Windows asks for administrator permission. An installer that you start yourself tells you what is running and closes it when you click **Install**; **Cancel** leaves everything running. If RenderQ is rendering, stop the render first. Afterwards, start a new agent session, or reconnect RenderQ in the agent, to use the MCP server again.

## Usage

### Adding Files
1. Click "Add Files" to select scene files from any supported application
2. You can also drag & drop files directly into the queue
3. The application will automatically detect the file type and read settings where possible
4. Supported extensions: `.blend`, `.c4d`, `.hip`, `.hiplc`, `.hipnc`, `.aep`, `.aepx`, `.nk`, `.nknc`, `.nkind`, `.ma`, `.mb`

### Setting Frame Ranges
- By default, the frame range from the scene file is used (when available)
- Check "Custom Frame Range" to specify your own range
- Supports multiple ranges: `1-100, 150-200, 250-300`
- Supports individual frames: `1, 5, 10, 15`

### Application Configuration
Each application has its own settings tab:
- **Blender**: Render engine, device (CPU/GPU), view layers, skipping rendered frames, pre-render Python (see Blender Jobs)
- **Cinema 4D**: Take name, thread count
- **Houdini**: Render node path (e.g., `/out/mantra1`)
- **After Effects**: Composition name, multi-frame rendering
- **Nuke**: Write node, continue on error

### Rendering
1. Click "Start Rendering" to begin
2. Use "Pause" to temporarily stop rendering
3. Use "Stop" to cancel the current render
4. Jobs with missing applications are automatically skipped with an error
5. A job that fails is marked with its error and the queue carries on with the next one (turn off **Continue after render errors** in Settings to stop the queue instead)

### When a Frame Fails (Blender and Nuke)
With **Continue after render errors** on (the default):
- When Blender or Nuke exits or reports an error on a frame, the render continues from that frame.
- A frame that fails twice is skipped and the render carries on with the next one.
- Before the job ends, the skipped frames get one more try, so the next job in the queue (say, a Nuke comp reading this job's EXRs) starts with as many frames as possible.
- Frames that still fail leave the job **Complete** with a warning listing them. Reset the job and render it again to fill the gaps; with "Skip frames that are already rendered" on, only the missing frames are rendered.
- Movie outputs can't continue part way: a failed movie fails the job, and the queue moves on.

### Blender Jobs
- Blender loads the file once per run of frames (`-s … -e … -a`), not once per frame. Movie outputs are always written in a single run.
- **Skip frames that are already rendered** (on by default): before rendering, RenderQ asks Blender which output files already exist and only renders the rest. Stop, pause or close RenderQ at any time; starting again continues where it left off. Empty placeholder files left by an interrupted render are removed.
- **View layers**: choose which of the file's view layers to render. **Render view layers separately** runs one Blender process per layer (much less memory), interleaved in chunks (**Frames per Blender process**, default 100) so complete frames arrive progressively. File Output nodes fed only by other layers are muted; each layer's main output goes to a sub-folder named after the layer.
- **Allow Python drivers & scripts** (on by default): the file's Python drivers and scripts run, as in Blender with auto-run enabled. The job card warns when a file has Python drivers and scripts are off.
- Renders use your Blender preferences and add-ons (GPU devices included); **Factory startup** ignores them.
- **Pre-render Python**: code run inside Blender before rendering, with `bpy`, `scene` and `layer` (the view layer of a split render) available, e.g. to call a set-up script stored in the file.
- A process that crashes while rendering continues from the frame it stopped at (see [When a Frame Fails](#when-a-frame-fails-blender-and-nuke)).

### Overwrite Warning
For Blender jobs this appears only when "Skip frames that are already rendered" is off.
When frames already exist in the output directory:
- **Overwrite**: Delete existing frames and render everything
- **Adjust Range**: Render only missing frames

### Queue Management
- **Save Queue**: Export the current queue to a JSON file
- **Load Queue**: Import a previously saved queue
- Auto-saves continuously to prevent data loss

### AI Agents (MCP Server)
RenderQ includes a [Model Context Protocol](https://modelcontextprotocol.io) server, so an AI agent can run the queue for you. Ask it to "render shots 010 to 040 at 1920x1080 and tell me when they're done": it can add the files, set them up, start the render and follow it until it finishes, dealing with errors along the way. Everything it does appears in the RenderQ window as it happens.

**Setting up**
1. Open **Settings > MCP Server** and turn on **Enable the MCP server**.
2. Click **Install** next to your agent: Claude Desktop, Claude Code, OpenAI Codex (CLI, IDE extension and app), Cursor, VS Code (Copilot agent mode), Windsurf or Gemini CLI. RenderQ adds itself to the agent's MCP settings, keeping the rest of the file and saving a backup next to it (`*.renderq-backup`).
3. Restart the agent, or start a new session.

The agent runs a small bridge inside RenderQ's own executable, so nothing else needs installing. If RenderQ is closed when the agent needs it, the bridge starts it. For other MCP clients, **Copy as JSON** gives the command to run, and **Copy URL and token** gives the Streamable HTTP endpoint (`http://127.0.0.1:47770/mcp`). The access token changes every time RenderQ starts.

ChatGPT's app can only reach MCP servers on the internet, not programs on your computer; use Codex instead.

**What agents can do**

| Area | Tools |
|------|-------|
| Read the queue | `get_queue_status` (state, progress, time remaining, estimated completion time), `list_jobs`, `get_job`, `list_render_apps`, `get_render_log` |
| Edit the queue | `add_jobs`, `update_job` (frame range, resolution, output path, engine, view layers, Write nodes...), `remove_jobs`, `move_jobs`, `duplicate_job`, `reset_jobs`, `clear_queue` |
| Queue files | `save_queue`, `load_queue` (replace or append) |
| Render | `start_queue` (every pending job), `render_jobs` (only the given jobs), `pause_queue`, `resume_queue`, `stop_queue` |
| Follow progress | `wait_for_events`: waits for the next event (job added, ready, started, progress, completed or failed; queue started, paused, completed or stopped...) and returns it with a short status |

Events are also pushed to agents that support MCP notifications (logging messages, and updates to the `renderq://queue/status` and `renderq://queue/jobs` resources).

Renders an agent starts never stop to ask about frames that already exist. By default, Blender and Nuke follow each job's **Skip frames that are already rendered** setting and other applications render only the missing frames; the agent can choose `skip` or `overwrite` instead.

**Security**
- The server only listens on `127.0.0.1` and needs an access token. RenderQ keeps the token in a file only your user can read (`<user data>/mcp/server.json`), and it rejects requests from web pages.
- Pre-render Python scripts and per-job executable paths run code on your computer, so agents can't set them unless you turn on **Let agents set scripts and executables**.
- Turning the server off stops it at once. Agents that try to use RenderQ are told it is turned off, and they don't start it.

### Keyboard Shortcuts
Press `?` (or F1) in the app for the full list. The main ones:

| Keys | Action |
|------|--------|
| `Ctrl+I` | Add scene files |
| `Ctrl+O` / `Ctrl+S` | Load / save the queue |
| `Space` | Start, pause or resume rendering |
| `↑` / `↓` (with `Shift` to extend) | Select jobs |
| `Alt+↑` / `Alt+↓` | Move the selected jobs |
| `Enter` / `Delete` / `Ctrl+D` | Show settings / remove / duplicate |
| `←` / `→` | Previous / next rendered frame |
| `P` | Play or stop the rendered frames |
| `A` | ACES view on or off |
| `F`, `0`, `1` | Full view, zoom to fit, actual size |

### Screenshots for the docs site
Every picture on the docs site, and the one at the top of this page, is taken by a script. It runs the built UI in headless Chrome with a sample project (`scripts/screenshots/mock-electron-api.js`), so it needs no render application and doesn't touch your own queue.

```bash
npm run generate:electron                   # build the UI first
node scripts/screenshots/capture.mjs        # every screenshot, or name the ones you want
node scripts/screenshots/cards.mjs          # the pictures shown when a page is shared
node scripts/screenshots/capture.mjs --serve  # open the sample project in your own browser
```

It needs Node 22 or newer, and Chrome, Edge or Chromium. See `docs-site/README.md` for the site itself.

## Configuration

### Application Paths
The application automatically detects installations in common locations:

**Windows:**
- Blender: `C:\Program Files\Blender Foundation\`
- Cinema 4D: `C:\Program Files\Maxon\`, `C:\Program Files\Maxon Cinema 4D\`
- Houdini: `C:\Program Files\Side Effects Software\`
- After Effects: `C:\Program Files\Adobe\`
- Nuke: `C:\Program Files\Nuke*\`, `C:\Program Files\The Foundry\`

**macOS:**
- Blender: `/Applications/Blender*/`
- Cinema 4D: `/Applications/Maxon Cinema 4D*/`
- Houdini: `/Applications/Houdini/`
- After Effects: `/Applications/Adobe After Effects*/`
- Nuke: `/Applications/Nuke*/`

**Linux:**
- Blender: `/usr/bin/blender`, `/opt/blender*/`, `~/blender*/`
- Houdini: `/opt/hfs*`, `/opt/sidefx/`
- Nuke: `/usr/local/Nuke*/`, `/opt/Nuke*/`

You can also specify custom paths in Settings.

### Settings
Settings open as a page over the queue; rendering carries on behind it.
- **General**: Desktop notifications, whether the queue carries on after render errors, and checking for updates
- **Appearance**: Dark, light or the system's theme
- **Preview**: Turn the preview on or off, the ACES view, and the color space of EXR files that don't say what theirs is
- **MCP Server**: Turn the agent server on or off, change its port (default 47770), allow agents to set pre-render scripts and executable paths, and install it in agent apps

## Development

### Project Structure
```
blender-render-queue/
├── assets/
│   └── scss/           # SCSS styles (IBM Carbon design)
├── components/         # Vue components
├── composables/        # Shared page logic (useMcpBridge: the page's side of the MCP server)
├── electron/           # Electron main process (mcpServer.js, mcpBridge.js, mcpClients.js, mcpTools.js: MCP server; exr/: EXR reader and ACES view for the preview)
├── pages/              # Nuxt pages
├── public/             # Static assets
└── stores/             # Pinia stores
```

### Tech Stack
- **Frontend**: Nuxt 3, Vue 3, Pinia
- **Desktop**: Electron
- **Styling**: SCSS with IBM Carbon design language
- **System Info**: systeminformation package

### Available Scripts
- `npm run dev` - Start Nuxt dev server
- `npm run electron:dev` - Start Nuxt + Electron in dev mode
- `npm run electron:build` - Build production executable
- `npm run electron:preview` - Preview production build

## Command Line Reference

The application uses each software's command line interface for rendering:

### Blender
```bash
blender -b file.blend -f 10           # Render single frame
blender -b file.blend -s 1 -e 100 -a  # Render animation
```

### Cinema 4D
```bash
Commandline.exe -nogui -render file.c4d -frame 1 100 1
Commandline.exe -render file.c4d -take "Main Take"
```

### Houdini
```bash
hbatch -c "render -f 1 100 /out/mantra1" file.hip
hython -c "hou.node('/out/mantra1').render()"
```

### After Effects
```bash
aerender -project file.aep -s 1 -e 100 -comp "Main Comp"
aerender -project file.aep -RStemplate "Best Settings" -OMtemplate "Lossless"
```

### Nuke
```bash
nuke -F 1-100 -x script.nk       # Render frame range
nuke -F 1-100 -X Write1 script.nk  # Specific write node
```

## Troubleshooting

### Application not detected
1. Ensure the application is installed in a standard location
2. Or specify a custom path in Settings → [Application Name] tab

### GPU monitoring not working
- NVIDIA: Requires nvidia-smi in PATH
- AMD/Intel: GPU usage monitoring may be limited

### Preview not showing
- Ensure the output format is a supported image type (PNG, JPEG, EXR, TIFF)
- Colors look wrong in an EXR: hover over **ACES** in the preview to see which color space was found, and set the one for files without that information in Settings > Preview
- Check that the output directory is accessible

### "Missing App" status on jobs
- The required application for that file type is not configured
- Go to Settings and set the path for the application

### Render not starting
- Check that the scene file exists and is readable
- Verify the application path is correct in Settings
- Check the application's license status (some require valid licenses for command-line rendering)

## License

GNU AFFERO GENERAL PUBLIC LICENSE v3 - see [LICENSE](LICENSE) for details.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Open a Pull Request
