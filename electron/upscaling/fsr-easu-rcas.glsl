// SCARRED — Bundled AMD FSR 1.0 Spatial Upscaler Reference Shaders
// EASU (Edge-Adaptive Spatial Upsampling) + RCAS (Robust Contrast-Adaptive Sharpening)
// Active in WebGL2 across NVIDIA, AMD, and Intel GPUs on Windows without external SDK binaries.
// Runtime compiled shader lives in src/engine/fsrUpscaler.ts.

#define FSR_QUALITY_SCALE_ULTRA_PERF 0.50
#define FSR_QUALITY_SCALE_PERF       0.59
#define FSR_QUALITY_SCALE_BALANCED   0.67
#define FSR_QUALITY_SCALE_QUALITY    0.77
#define FSR_QUALITY_SCALE_NATIVE_AA  1.00

// See UPSCALING_README.md for NVIDIA DLSS capability probing and native NGX integration notes.
