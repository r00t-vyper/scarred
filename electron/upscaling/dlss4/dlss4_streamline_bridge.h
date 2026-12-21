/**
 * SCARRED — NVIDIA DLSS 4 / Streamline Native DX12 Interop Bridge Contract
 *
 * Defines the C/C++ interface implemented by an optional Windows native addon
 * when pairing Scarred's renderer with official NVIDIA Streamline & NGX DLLs:
 *   - nvngx_dlss.dll    (DLSS 4 Transformer Super Resolution, Preset K)
 *   - nvngx_dlssg.dll   (DLSS 4 Multi-Frame Generation: 2x on RTX 40, up to 4x on RTX 50)
 *   - nvngx_dlssd.dll   (Optional Ray Reconstruction)
 *   - sl.interposer.dll (NVIDIA Streamline DX12 interposer)
 *
 * NOTE: Proprietary NVIDIA binaries are NOT bundled or spoofed.
 * Scarred probes `resources/upscaling/dlss4/bin/` at runtime and disables DLSS 4
 * honestly if either the RTX GPU or official binaries are absent.
 */

#pragma once

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum ScarredDlss4Quality {
  SCARRED_DLSS4_ULTRA_PERF  = 0, /* 50% internal resolution */
  SCARRED_DLSS4_PERFORMANCE = 1, /* 59% internal resolution */
  SCARRED_DLSS4_BALANCED    = 2, /* 67% internal resolution */
  SCARRED_DLSS4_QUALITY     = 3, /* 77% internal resolution */
  SCARRED_DLSS4_DLAA        = 4  /* 100% native Transformer AA */
} ScarredDlss4Quality;

typedef enum ScarredDlss4MfgFactor {
  SCARRED_DLSS4_MFG_OFF = 1,
  SCARRED_DLSS4_MFG_2X  = 2, /* RTX 40 / 50 */
  SCARRED_DLSS4_MFG_3X  = 3, /* RTX 50 */
  SCARRED_DLSS4_MFG_4X  = 4  /* RTX 50 */
} ScarredDlss4MfgFactor;

typedef struct ScarredDlss4Status {
  int32_t ngx_loaded;             /* 1 if nvngx_dlss.dll initialized cleanly */
  int32_t frame_gen_loaded;       /* 1 if nvngx_dlssg.dll + sl.interposer.dll ready */
  int32_t ray_recon_loaded;       /* 1 if nvngx_dlssd.dll loaded */
  int32_t rtx_series;             /* 0, 20, 30, 40, or 50 */
  int32_t max_mfg_factor;         /* 1, 2, or 4 */
} ScarredDlss4Status;

typedef struct ScarredDlss4FrameInputs {
  void* color_dx12_resource;      /* ID3D12Resource* internal-res color */
  void* depth_dx12_resource;      /* ID3D12Resource* hardware depth buffer */
  void* motion_dx12_resource;     /* ID3D12Resource* RG16F screen-space velocity */
  void* output_dx12_resource;     /* ID3D12Resource* full-res output */
  float jitter_offset_x;          /* Halton(2,3) sub-pixel X offset in pixels */
  float jitter_offset_y;          /* Halton(2,3) sub-pixel Y offset in pixels */
  float sharpness;                /* 0.0..1.0 */
  uint32_t reset_history;         /* 1 on scene cuts / teleports / world load */
  ScarredDlss4Quality quality;
  ScarredDlss4MfgFactor mfg_factor;
} ScarredDlss4FrameInputs;

int32_t scarred_dlss4_init(void* d3d12_device, const char* bin_dir_utf8, ScarredDlss4Status* out_status);
int32_t scarred_dlss4_evaluate(void* d3d12_command_list, const ScarredDlss4FrameInputs* inputs);
void    scarred_dlss4_shutdown(void);

#ifdef __cplusplus
}
#endif
