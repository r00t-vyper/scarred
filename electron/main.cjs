'use strict';

/**
 * SCARRED — Windows / Desktop Electron Main Process
 *
 * - Reads saved GPU preferences synchronously BEFORE app.whenReady() so Chromium
 *   initializes with the exact selected ANGLE backend (DirectX 11 / Vulkan / OpenGL).
 * - Automatically falls back from Vulkan -> DirectX 11 if a GPU driver crashes at startup.
 * - Serves dist/ over a privileged `app://scarred` origin (preserving localStorage saves
 *   across restarts with zero open TCP ports or firewall warnings).
 * - Disables background throttling and sleep dimming for full Windows hardware speed.
 */

const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { app, BrowserWindow, ipcMain, powerSaveBlocker, protocol } = require('electron');
const {
  DEFAULT_GPU_PREFS,
  applyCliOverrides,
  buildChromiumGpuSwitches,
  sanitizeGpuPrefs,
} = require('./gpuFlags.cjs');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PREFS_FILE = () => path.join(app.getPath('userData'), 'electron-gpu-prefs.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function loadGpuPrefsSync() {
  try {
    const parsed = JSON.parse(fs.readFileSync(PREFS_FILE(), 'utf8'));
    return sanitizeGpuPrefs(parsed);
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.warn('[SCARRED GPU] Failed to read saved GPU prefs, using defaults:', err.message);
    }
  }
  return { ...DEFAULT_GPU_PREFS };
}

function saveGpuPrefsSync(prefs) {
  try {
    const file = PREFS_FILE();
    const payload = JSON.stringify(sanitizeGpuPrefs(prefs), null, 2);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, payload, 'utf8');
  } catch (err) {
    console.warn('[SCARRED GPU] Failed to persist GPU prefs:', err.message);
  }
}

let gpuPrefsWriteChain = Promise.resolve();
function saveGpuPrefsAsync(prefs) {
  const file = PREFS_FILE();
  const payload = JSON.stringify(sanitizeGpuPrefs(prefs), null, 2);
  gpuPrefsWriteChain = gpuPrefsWriteChain
    .then(async () => {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, payload, 'utf8');
    })
    .catch((err) => {
      console.warn('[SCARRED GPU] Failed to persist GPU prefs:', err.message);
    });
  return gpuPrefsWriteChain;
}

// ---------------------------------------------------------------------------
// Pre-ready GPU & ANGLE Backend Initialization (MUST run before app.whenReady)
// ---------------------------------------------------------------------------
const initialPrefs = applyCliOverrides(loadGpuPrefsSync(), process.argv);
const gpuLaunch = buildChromiumGpuSwitches(initialPrefs, process.platform);
let currentPrefs = gpuLaunch.prefs;

for (const [key, value] of gpuLaunch.switches) {
  if (value === null) {
    app.commandLine.appendSwitch(key);
  } else {
    app.commandLine.appendSwitch(key, value);
  }
}

// Prevent Chromium from permanently blocking WebGL after transient driver resets
app.disableDomainBlockingFor3DAPIs();

// Register stable privileged origin so saves, audio, and pointer lock behave identically to HTTPS
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

console.log(
  `[SCARRED GPU] Backend=${gpuLaunch.effectiveBackend.toUpperCase()} Flags=${gpuLaunch.cliFlags.join(' ')}`,
);

let mainWindow = null;
let sleepBlockerId = null;
let bootStabilityTimer = null;
let rendererStable = false;
let embeddedMpHost = null;

async function stopEmbeddedHost() {
  if (!embeddedMpHost) return;
  const active = embeddedMpHost;
  embeddedMpHost = null;
  try {
    await active.stop();
  } catch (err) {
    console.warn('[SCARRED HOST] Error stopping embedded server:', err.message);
  }
}

// Automatic Vulkan -> DirectX 11 crash guard
app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU') return;
  console.warn('[SCARRED GPU] GPU process exited unexpectedly:', details.reason, details.exitCode);
  if ((gpuLaunch.effectiveBackend === 'vulkan' || gpuLaunch.effectiveBackend === 'dx12') && !rendererStable) {
    const isDx12 = gpuLaunch.effectiveBackend === 'dx12';
    const fallbackPrefs = {
      ...currentPrefs,
      vulkanFailedOnce: isDx12 ? currentPrefs.vulkanFailedOnce : true,
      dx12FailedOnce: isDx12 ? true : currentPrefs.dx12FailedOnce,
      graphicsBackend: process.platform === 'win32' ? 'dx11' : 'opengl',
    };
    saveGpuPrefsSync(fallbackPrefs);
    app.relaunch({ args: process.argv.slice(1).filter((a) => !a.startsWith('--backend=')) });
    app.exit(0);
  }
});

function registerDistProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let reqPath = decodeURIComponent(url.pathname || '/');
      if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
      const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(DIST_DIR, normalized);

      if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      let missingOrDir = false;
      try {
        const st = await fs.promises.stat(filePath);
        missingOrDir = st.isDirectory();
      } catch {
        missingOrDir = true;
      }
      if (missingOrDir) {
        const reqExt = path.extname(filePath).toLowerCase();
        if (reqExt && reqExt !== '.html') {
          return new Response('Not Found', { status: 404 });
        }
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.promises.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      });
    } catch (err) {
      return new Response(`Asset load error: ${err.message}`, { status: 500 });
    }
  });
}

function createWindow() {
  const width = currentPrefs.resolutionWidth || 1280;
  const height = currentPrefs.resolutionHeight || 720;

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 540,
    title: 'Scarred',
    icon: path.join(__dirname, '..', 'icon.ico'),
    backgroundColor: '#0e0b09',
    fullscreen: Boolean(currentPrefs.fullscreen),
    fullscreenable: true,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      webgl: true,
      spellcheck: false,
    },
  });

  // Never spawn an external browser window or extra tab
  mainWindow.setMenu(null);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const notifyFullscreen = (isFs) => {
    currentPrefs = sanitizeGpuPrefs({ ...currentPrefs, fullscreen: Boolean(isFs) });
    saveGpuPrefsAsync(currentPrefs);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('scarred:fullscreen-changed', Boolean(isFs));
    }
  };
  mainWindow.on('enter-full-screen', () => notifyFullscreen(true));
  mainWindow.on('leave-full-screen', () => notifyFullscreen(false));

  // Keep Escape strictly inside the game (pause/menus) — only F11 or Settings exits fullscreen
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && mainWindow) {
      const next = !mainWindow.isFullScreen();
      mainWindow.setFullScreen(next);
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.show();
    // Mark Vulkan healthy after 8 seconds of live rendering
    bootStabilityTimer = setTimeout(() => {
      rendererStable = true;
      if (currentPrefs.vulkanFailedOnce && gpuLaunch.effectiveBackend === 'vulkan') {
        currentPrefs = { ...currentPrefs, vulkanFailedOnce: false };
        saveGpuPrefsAsync(currentPrefs);
      }
    }, 8000);
  });

  mainWindow.on('closed', () => {
    if (bootStabilityTimer) {
      clearTimeout(bootStabilityTimer);
      bootStabilityTimer = null;
    }
    mainWindow = null;
  });

  const devUrl = process.env.SCARRED_DEV_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadURL('app://scarred/index.html');
  }
}

function registerIpcHandlers() {
  ipcMain.handle('scarred:set-vsync', (_evt, enabled) => {
    currentPrefs = sanitizeGpuPrefs({ ...currentPrefs, vsyncEnabled: Boolean(enabled) });
    saveGpuPrefsSync(currentPrefs);
    return { ok: true };
  });

  ipcMain.handle('scarred:set-frame-limit', (_evt, fps) => {
    currentPrefs = sanitizeGpuPrefs({ ...currentPrefs, frameLimitFps: Number(fps) || 0 });
    saveGpuPrefsAsync(currentPrefs);
    return { ok: true };
  });

  ipcMain.handle('scarred:set-resolution', (_evt, payload) => {
    const w = payload && payload.width ? Number(payload.width) : null;
    const h = payload && payload.height ? Number(payload.height) : null;
    const preset = payload && payload.preset ? String(payload.preset) : 'native';
    currentPrefs = sanitizeGpuPrefs({
      ...currentPrefs,
      resolutionWidth: w,
      resolutionHeight: h,
      resolutionPreset: preset,
    });
    saveGpuPrefsAsync(currentPrefs);
    if (mainWindow && !mainWindow.isFullScreen() && w && h) {
      mainWindow.setContentSize(w, h, true);
      mainWindow.center();
    }
    return { ok: true };
  });

  ipcMain.handle('scarred:set-latency-mode', (_evt, mode) => {
    currentPrefs = sanitizeGpuPrefs({ ...currentPrefs, nvidiaReflex: String(mode || 'on') });
    saveGpuPrefsAsync(currentPrefs);
    return { ok: true };
  });

  ipcMain.handle('scarred:set-graphics-backend', (_evt, payload) => {
    const api = payload && payload.api ? String(payload.api) : 'auto';
    currentPrefs = sanitizeGpuPrefs({
      ...currentPrefs,
      graphicsBackend: api,
      vulkanFailedOnce: api === 'vulkan' ? false : currentPrefs.vulkanFailedOnce,
      dx12FailedOnce: api === 'dx12' ? false : currentPrefs.dx12FailedOnce,
    });
    saveGpuPrefsAsync(currentPrefs);
    return { ok: true, effectiveBackend: gpuLaunch.effectiveBackend };
  });

  ipcMain.handle('scarred:set-fullscreen', (_evt, fullscreen) => {
    const flag = Boolean(fullscreen);
    currentPrefs = sanitizeGpuPrefs({ ...currentPrefs, fullscreen: flag });
    saveGpuPrefsAsync(currentPrefs);
    if (mainWindow) mainWindow.setFullScreen(flag);
    return { ok: true, fullscreen: flag };
  });

  ipcMain.handle('scarred:get-fullscreen', () => {
    return Boolean(mainWindow ? mainWindow.isFullScreen() : currentPrefs.fullscreen);
  });

  ipcMain.handle('scarred:get-gpu-info', async () => {
    try {
      const [info, features] = await Promise.all([
        app.getGPUInfo('basic'),
        Promise.resolve(app.getGPUFeatureStatus()),
      ]);
      return {
        effectiveBackend: gpuLaunch.effectiveBackend,
        fallbackTriggered: gpuLaunch.fallbackTriggered,
        cliFlags: gpuLaunch.cliFlags,
        features,
        gpuDevice: info && Array.isArray(info.gpuDevice) ? info.gpuDevice : [],
      };
    } catch (err) {
      return {
        effectiveBackend: gpuLaunch.effectiveBackend,
        fallbackTriggered: gpuLaunch.fallbackTriggered,
        cliFlags: gpuLaunch.cliFlags,
        error: err.message,
      };
    }
  });

  const sendUpscalerProgress = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('scarred:upscaler-download-progress', payload);
    }
  };

  ipcMain.handle('scarred:get-upscaler-status', () => {
    try {
      // eslint-disable-next-line global-require
      const { scanUpscalerStatus } = require(path.join(__dirname, 'upscaling', 'nativeBridge.cjs'));
      return scanUpscalerStatus(undefined, app.getPath('userData'));
    } catch (err) {
      return {
        baseDir: path.join(__dirname, 'upscaling'),
        fsr3: { webgl2RuntimeActive: true, shadersPresent: false, nativeDx12Present: false, files: {} },
        dlss4: {
          nativeNgxPresent: false,
          frameGenDllPresent: false,
          rayReconDllPresent: false,
          streamlineInterposerPresent: false,
          files: {},
        },
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('scarred:ensure-upscaler-dlls', async () => {
    try {
      // eslint-disable-next-line global-require
      const { ensureDlss4Dlls } = require(path.join(__dirname, 'upscaling', 'nativeBridge.cjs'));
      return await ensureDlss4Dlls({
        userDataDir: app.getPath('userData'),
        onProgress: sendUpscalerProgress,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendUpscalerProgress({ state: 'error', percent: 0, doneCount: 0, totalCount: 3, error: msg });
      return {
        baseDir: path.join(__dirname, 'upscaling'),
        fsr3: { webgl2RuntimeActive: true, shadersPresent: false, nativeDx12Present: false, files: {} },
        dlss4: {
          nativeNgxPresent: false,
          frameGenDllPresent: false,
          rayReconDllPresent: false,
          streamlineInterposerPresent: false,
          files: {},
        },
        error: msg,
      };
    }
  });

  ipcMain.handle('scarred:ensure-reflex2-dlls', async () => {
    const sendReflexProgress = (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('scarred:reflex2-download-progress', payload);
      }
    };
    try {
      // eslint-disable-next-line global-require
      const { ensureReflex2Dlls } = require(path.join(__dirname, 'upscaling', 'nativeBridge.cjs'));
      return await ensureReflex2Dlls({
        userDataDir: app.getPath('userData'),
        onProgress: sendReflexProgress,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendReflexProgress({ state: 'error', percent: 0, doneCount: 0, totalCount: 2, error: msg });
      return {
        baseDir: path.join(__dirname, 'upscaling'),
        fsr3: { webgl2RuntimeActive: true, shadersPresent: false, nativeDx12Present: false, files: {} },
        dlss4: {
          nativeNgxPresent: false,
          frameGenDllPresent: false,
          rayReconDllPresent: false,
          streamlineInterposerPresent: false,
          files: {},
        },
        reflex2: {
          reflexDllPresent: false,
          streamlineInterposerPresent: false,
          files: {},
        },
        error: msg,
      };
    }
  });

  ipcMain.handle('scarred:mp-host-start', async (_evt, options) => {
    try {
      await stopEmbeddedHost();
      let bundlePath = path.join(__dirname, 'mpServerBundle.cjs');
      const unpackedPath = bundlePath.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1');
      if (unpackedPath !== bundlePath && fs.existsSync(unpackedPath)) {
        bundlePath = unpackedPath;
      }
      try {
        await fs.promises.access(bundlePath);
      } catch {
        return { ok: false, error: 'Embedded multiplayer server bundle not found. Rebuild with BUILD_WINDOWS_EXE.bat.' };
      }
      const safeOpts = options && typeof options === 'object' ? options : {};
      const workerOpts = {
        seed: Number.isFinite(Number(safeOpts.seed)) ? Number(safeOpts.seed) : 430720,
        worldName: typeof safeOpts.worldName === 'string' ? safeOpts.worldName.slice(0, 32) : 'Scarred Valley',
        weatherPreset: typeof safeOpts.weatherPreset === 'string' ? safeOpts.weatherPreset : 'clear',
        startingBiome: typeof safeOpts.startingBiome === 'string' ? safeOpts.startingBiome : 'sage_plains',
        playMode: safeOpts.playMode === 'creative' ? 'creative' : 'survival',
        difficulty: safeOpts.difficulty === 'scavenger' || safeOpts.difficulty === 'hardcore' ? safeOpts.difficulty : 'frontier',
        lootDifficulty: typeof safeOpts.lootDifficulty === 'string' ? safeOpts.lootDifficulty : 'scarce',
        pvpEnabled: Boolean(safeOpts.pvpEnabled),
        maxPlayers: Number.isFinite(Number(safeOpts.maxPlayers)) ? Math.max(2, Math.min(32, Number(safeOpts.maxPlayers))) : 12,
        password: typeof safeOpts.password === 'string' ? safeOpts.password.slice(0, 128) : '',
        host: safeOpts.lanHost === true ? '0.0.0.0' : '127.0.0.1',
        port: 0,
      };
      const workerCode = `
        const { parentPort, workerData } = require('worker_threads');
        const mpBundle = require(workerData.bundlePath);
        let server = null;
        (async () => {
          if (typeof mpBundle.startEmbeddedMpServer !== 'function') {
            parentPort.postMessage({ type: 'error', error: 'Embedded multiplayer server export missing.' });
            return;
          }
          server = await mpBundle.startEmbeddedMpServer(workerData.opts);
          parentPort.postMessage({
            type: 'ready',
            port: server.port,
            wsUrl: server.wsUrl,
            status: server.handle.getStatus(true),
          });
        })().catch((err) => {
          parentPort.postMessage({ type: 'error', error: err && err.message ? err.message : String(err) });
        });
        parentPort.on('message', async (msg) => {
          if (msg && msg.type === 'stop') {
            try { if (server) await server.stop(); } catch {}
            parentPort.postMessage({ type: 'stopped' });
            process.exit(0);
          }
        });
      `;
      const worker = new Worker(workerCode, {
        eval: true,
        workerData: { bundlePath, opts: workerOpts },
      });
      let ready;
      try {
        ready = await new Promise((resolve, reject) => {
          const onMsg = (msg) => {
            if (msg && msg.type === 'ready') {
              worker.off('message', onMsg);
              worker.off('error', onErr);
              resolve(msg);
            } else if (msg && msg.type === 'error') {
              worker.off('message', onMsg);
              worker.off('error', onErr);
              reject(new Error(msg.error || 'Failed to start embedded multiplayer worker.'));
            }
          };
          const onErr = (err) => {
            worker.off('message', onMsg);
            worker.off('error', onErr);
            reject(err);
          };
          worker.on('message', onMsg);
          worker.on('error', onErr);
        });
      } catch (err) {
        void worker.terminate();
        throw err;
      }
      embeddedMpHost = {
        port: ready.port,
        wsUrl: ready.wsUrl,
        handle: { getStatus: () => ready.status },
        stop: () =>
          new Promise((resolve) => {
            let settled = false;
            let timer = null;
            const done = () => {
              if (settled) return;
              settled = true;
              if (timer) clearTimeout(timer);
              resolve();
            };
            worker.once('exit', done);
            worker.once('message', (m) => { if (m && m.type === 'stopped') done(); });
            try { worker.postMessage({ type: 'stop' }); } catch { done(); }
            timer = setTimeout(() => { void worker.terminate().finally(done); }, 2500);
            timer.unref?.();
          }),
      };
      return {
        ok: true,
        port: ready.port,
        wsUrl: ready.wsUrl,
        status: ready.status,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('scarred:mp-host-stop', async () => {
    await stopEmbeddedHost();
    return { ok: true };
  });

  ipcMain.handle('scarred:mp-host-status', () => {
    if (!embeddedMpHost) return { running: false };
    return {
      running: true,
      port: embeddedMpHost.port,
      wsUrl: embeddedMpHost.wsUrl,
      status: embeddedMpHost.handle.getStatus(false),
    };
  });

  ipcMain.handle('scarred:relaunch', () => {
    saveGpuPrefsSync(currentPrefs);
    const cleanedArgs = process.argv
      .slice(1)
      .filter((a) => !a.startsWith('--backend=') && a !== '--unlock-fps' && a !== '--disable-vsync');
    app.relaunch({ args: cleanedArgs });
    app.exit(0);
    return { ok: true };
  });

  ipcMain.handle('scarred:quit', async () => {
    saveGpuPrefsSync(currentPrefs);
    await stopEmbeddedHost();
    if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) {
      powerSaveBlocker.stop(sleepBlockerId);
    }
    app.quit();
    return { ok: true };
  });
}

app.whenReady().then(() => {
  try {
    sleepBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  } catch {
    // ignore if unsupported
  }
  registerDistProtocol();
  registerIpcHandlers();
  createWindow();

  // Check and auto-download missing official NVIDIA DLSS DLLs in the background (never blocks launch)
  try {
    // eslint-disable-next-line global-require
    const { ensureDlss4Dlls } = require(path.join(__dirname, 'upscaling', 'nativeBridge.cjs'));
    setTimeout(() => {
      void ensureDlss4Dlls({
        userDataDir: app.getPath('userData'),
        onProgress: (payload) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('scarred:upscaler-download-progress', payload);
          }
        },
      }).catch(() => {
        // Offline / blocked network must never crash launch
      });
    }, 1200);
  } catch {
    // ignore if bridge missing
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  void stopEmbeddedHost();
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) {
    powerSaveBlocker.stop(sleepBlockerId);
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (bootStabilityTimer) {
    clearTimeout(bootStabilityTimer);
    bootStabilityTimer = null;
  }
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) {
    powerSaveBlocker.stop(sleepBlockerId);
    sleepBlockerId = null;
  }
  void stopEmbeddedHost();
});
