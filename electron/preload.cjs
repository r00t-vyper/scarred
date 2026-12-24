'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scarredElectron', {
  platform: process.platform,
  setVSync: (enabled) => ipcRenderer.invoke('scarred:set-vsync', Boolean(enabled)),
  setFrameLimit: (fps) => ipcRenderer.invoke('scarred:set-frame-limit', Number(fps) || 0),
  setResolution: (width, height, preset) =>
    ipcRenderer.invoke('scarred:set-resolution', { width, height, preset }),
  setLatencyMode: (mode) => ipcRenderer.invoke('scarred:set-latency-mode', String(mode || 'on')),
  setGraphicsBackend: (api, chromiumFlags) =>
    ipcRenderer.invoke('scarred:set-graphics-backend', { api, chromiumFlags }),
  setFullscreen: (fullscreen) => ipcRenderer.invoke('scarred:set-fullscreen', Boolean(fullscreen)),
  isFullscreen: () => ipcRenderer.invoke('scarred:get-fullscreen'),
  onFullscreenChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_evt, isFs) => callback(Boolean(isFs));
    ipcRenderer.on('scarred:fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('scarred:fullscreen-changed', handler);
  },
  getGpuInfo: () => ipcRenderer.invoke('scarred:get-gpu-info'),
  getUpscalerStatus: () => ipcRenderer.invoke('scarred:get-upscaler-status'),
  ensureUpscalerDlls: () => ipcRenderer.invoke('scarred:ensure-upscaler-dlls'),
  onUpscalerDownloadProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_evt, payload) => callback(payload);
    ipcRenderer.on('scarred:upscaler-download-progress', handler);
    return () => ipcRenderer.removeListener('scarred:upscaler-download-progress', handler);
  },
  ensureReflex2Dlls: () => ipcRenderer.invoke('scarred:ensure-reflex2-dlls'),
  onReflex2DownloadProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_evt, payload) => callback(payload);
    ipcRenderer.on('scarred:reflex2-download-progress', handler);
    return () => ipcRenderer.removeListener('scarred:reflex2-download-progress', handler);
  },
  startHostServer: (options) => ipcRenderer.invoke('scarred:mp-host-start', options),
  stopHostServer: () => ipcRenderer.invoke('scarred:mp-host-stop'),
  getHostStatus: () => ipcRenderer.invoke('scarred:mp-host-status'),
  relaunch: (chromiumFlags) => ipcRenderer.invoke('scarred:relaunch', chromiumFlags),
  quitApp: () => ipcRenderer.invoke('scarred:quit'),
});
