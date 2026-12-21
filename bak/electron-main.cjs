const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('path');

app.setPath('userData', path.join(app.getPath('temp'), 'highline-electron-cache'));

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-frame-rate-limit');
app.commandLine.appendSwitch('disable-gpu-vsync');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-pinch');

function createWindow() {
  Menu.setApplicationMenu(null);

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'pointerLock' || permission === 'fullscreen');
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  win.webContents.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase();

    if (input.type === 'keyDown' && input.alt && key === 'enter') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
      return;
    }

    if (
      (input.control && ['w', 'r', 't', 'n', 'q', 's', 'p', 'f', '+', '-', '='].includes(key)) ||
      ['f5', 'f12'].includes(key)
    ) {
      event.preventDefault();
    }
  });

  win.loadFile(path.join(__dirname, 'dist', 'index.html'));

  win.webContents.once('did-finish-load', async () => {
    const gpu = await win.webContents.executeJavaScript(`
      (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
        return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'no debug info';
      })()
    `);
    console.log('ACTIVE GPU:', gpu);
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
