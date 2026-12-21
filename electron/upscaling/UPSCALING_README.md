# SCARRED Upscaling Resources (FSR 1.0 & DLSS Status)

This folder is bundled automatically inside the compiled Windows standalone package (`resources/upscaling/`).

## AMD FSR 1.0 (Active on Every GPU)
- **Built right into SCARRED** with zero extra downloads or DLLs required.
- Uses a real WebGL2 **EASU** (Edge-Adaptive Spatial Upsampling) + **RCAS** (Robust Contrast-Adaptive Sharpening) two-pass pipeline.
- Works identically on **NVIDIA**, **AMD**, and **Intel** GPUs under DirectX 11, Vulkan, and OpenGL backends.
- Quality modes render at lower internal resolution and upscale sharply to native screen resolution:
  - `Ultra Perf` (0.50× — up to ~75% less fragment load)
  - `Performance` (0.59× — ~65% less fragment load)
  - `Balanced` (0.67× — ~55% less fragment load)
  - `Quality` (0.77× — ~40% less fragment load)
  - `Native AA` (1.00× — full resolution + RCAS sharpening)

## NVIDIA DLSS (Auto-Detected & Safely Gated)
- SCARRED probes your GPU adapter string (`WEBGL_debug_renderer_info` + Electron `app.getGPUInfo()`).
- On non-NVIDIA or non-RTX GPUs (or when running in a Chromium/WebGL2 runtime without the native DirectX 12 `nvngx_dlss.dll` NGX bridge), **DLSS is automatically grayed out** in **Settings → Graphics** with a clear reason.
- Use **FSR 1.0** for full hardware upscaling performance on every Windows GPU.
