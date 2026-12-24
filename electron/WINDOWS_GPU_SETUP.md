# Windows Electron Build & Hardware GPU Acceleration

All DirectX 11, DirectX 12 (Reflex 2 / D3D11on12), Vulkan, and OpenGL desktop files are ready in `electron/`:

- `electron/main.cjs` — Loads saved GPU preferences before Chromium initializes, applies ANGLE hardware flags, disables background throttling, prevents sleep dimming, serves `dist/` over `app://scarred` (preserving saves across backend switches), and auto-falls back from Vulkan or DirectX 12 to DirectX 11 if a driver crashes at startup.
- `electron/preload.cjs` — Exposes the secure `window.scarredElectron` IPC bridge for live Display settings, Reflex 2 Streamline binary checks, and relaunching.
- `electron/gpuFlags.cjs` — Shared ANGLE switch builder for DirectX 11, DirectX 12 (`--use-angle=d3d11on12` for native D3D12 / Reflex 2 queue compatibility), Vulkan, OpenGL, discrete GPU binding (`--force_high_performance_gpu`), zero-copy GPU rasterization, and unlocked frame rates.
- `electron/launchers/*.bat` — Ready-to-use Windows launchers for forcing DirectX 11, DirectX 12, Vulkan, or OpenGL.
- `electron-builder.json` — Windows x64 NSIS installer and portable `.exe` packaging config.

## Build on Windows (Node/npm)

1. Install desktop build tools once (not bundled in web dev environment):
   ```bash
   npm install -D electron electron-builder
   ```
2. Build the game and launch with full hardware GPU speed:
   ```bash
   npm run build
   npm run electron:dx11
   # or (DirectX 12 + NVIDIA Reflex 2 compatibility)
   npm run electron:dx12
   # or
   npm run electron:vulkan
   # or
   npm run electron:opengl
   ```
3. Package a Windows `.exe` installer and portable build:
   ```bash
   npm run electron:build:win
   ```

## Full GPU Performance Notes

- Switching **Renderer API** (Auto / DX11 / DX12 / Vulkan / OpenGL) inside Settings saves the choice immediately to `electron-gpu-prefs.json` in Windows AppData and prompts a **Relaunch** button so Electron restarts with the selected driver backend.
- Selecting **DX12** enables Chromium ANGLE's D3D11on12 backend on Windows so NVIDIA Reflex 2 Streamline binaries can run cleanly against DirectX 12.
- Turning **VSync: OFF** or choosing a **Frame Limit > 60 FPS** passes `--disable-frame-rate-limit` and `--disable-gpu-vsync` on Electron launch for full high-refresh monitor speeds.
- On hybrid laptops (NVIDIA Optimus / AMD Switchable Graphics), `--force_high_performance_gpu` requests the discrete GPU automatically. You can also set `SCARRED.exe` to **High Performance** in Windows Settings -> System -> Display -> Graphics.
