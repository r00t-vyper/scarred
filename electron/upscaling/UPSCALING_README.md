# Scarred — Upscaling Architecture (AMD FSR 3 & NVIDIA DLSS 4)

## AMD FSR 3 (Works Out of the Box on Every GPU)
Scarred ships a genuine multi-pass **FSR 3 Temporal Super Resolution & Frame Generation** pipeline in pure WebGL2 (`src/engine/fsrUpscaler.ts`) with zero external DLL requirements:
1. **Halton(2,3) 8-Phase Jitter** — sub-pixel projection jitter for temporal edge reconstruction.
2. **Hardware DepthTexture + 3D Camera Reprojection** — exact per-pixel motion vectors (`uInvViewProj` / `uPrevViewProj`).
3. **3×3 YCoCg Variance Clipping** — anti-ghosting temporal accumulation with depth disocclusion rejection.
4. **Optional FSR 3 Frame Generation** — optical-flow motion-vector midpoint interpolation between consecutive accumulated frames.
5. **RCAS Sharpening** — Robust Contrast-Adaptive Sharpening final presentation pass.

Reference GLSL shader sources and preset metadata are included in `fsr3/`:
- `fsr3/ffx_fsr3_temporal.glsl`
- `fsr3/ffx_fsr3_optical_flow_fg.glsl`
- `fsr3/ffx_fsr3_rcas.glsl`
- `fsr3/fsr3-config.json`

Optional official AMD FidelityFX DX12 binaries (`amd_fidelityfx_dx12.dll`, `ffx_fsr3_x64.dll`) can be placed into `fsr3/bin/`.

## NVIDIA DLSS 4 (Transformer SR + Multi-Frame Generation)
Scarred detects your NVIDIA RTX tier accurately at runtime:
- **RTX 50 Series**: DLSS 4 Transformer SR (Preset K) + Multi-Frame Generation up to **4×**
- **RTX 40 Series**: DLSS 4 Transformer SR (Preset K) + **2×** Frame Generation
- **RTX 20 / 30 Series**: DLSS 4 Transformer SR (Preset K) only
- **GTX / AMD / Intel**: DLSS 4 stays disabled/grayed out (use **FSR 3** instead)

Because NVIDIA proprietary NGX/Streamline DLLs cannot be legally redistributed or fabricated, Scarred ships the full integration manifest, C/C++ DX12 interop header contract, runtime disk scanner (`nativeBridge.cjs`), and empty `dlss4/bin/` drop-in directory:
- `dlss4/dlss4-manifest.json`
- `dlss4/dlss4_streamline_bridge.h`
- `dlss4/bin/` — place official signed `nvngx_dlss.dll`, `nvngx_dlssg.dll`, `nvngx_dlssd.dll`, and `sl.interposer.dll` here.

Run **`INSTALL_FSR3_DLSS4_DLLS.bat`** (or drag an extracted official SDK folder onto it) to verify or install the native binaries into `resources/upscaling/{fsr3,dlss4}/bin/`.
