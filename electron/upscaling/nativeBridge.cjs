'use strict';

/**
 * SCARRED — Native Upscaler Runtime Scanner (FSR 3 & DLSS 4)
 *
 * Inspects packaged `resources/upscaling/` (or dev `electron/upscaling/`) to report
 * verified shader assets and optional official vendor binaries.
 * Proprietary DLLs are validated for non-trivial size and Windows PE/MZ magic header
 * so empty or placeholder files are never misreported as functional native libraries.
 */

const fs = require('fs');
const path = require('path');

const FSR3_SHADER_FILES = [
  'ffx_fsr3_temporal.glsl',
  'ffx_fsr3_optical_flow_fg.glsl',
  'ffx_fsr3_rcas.glsl',
];

const FSR3_NATIVE_DLLS = [
  'amd_fidelityfx_dx12.dll',
  'ffx_fsr3_x64.dll',
];

const DLSS4_FILES = [
  'nvngx_dlss.dll',
  'nvngx_dlssg.dll',
  'nvngx_dlssd.dll',
  'sl.interposer.dll',
];

const MIN_DLL_BYTES = 16 * 1024;

function resolveUpscalingBaseDir() {
  const candidates = [];
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'upscaling'));
  }
  if (typeof process.execPath === 'string' && process.execPath) {
    candidates.push(path.join(path.dirname(process.execPath), 'resources', 'upscaling'));
  }
  candidates.push(__dirname);
  if (typeof process.cwd === 'function') {
    candidates.push(path.join(process.cwd(), 'resources', 'upscaling'));
    candidates.push(path.join(process.cwd(), 'electron', 'upscaling'));
  }
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return __dirname;
}

function isValidNonEmptyTextFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 32;
  } catch {
    return false;
  }
}

function isValidPeDll(filePath) {
  let fd;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < MIN_DLL_BYTES) return false;
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, header, 0, 2, 0);
    return bytesRead === 2 && header[0] === 0x4d && header[1] === 0x5a; // "MZ"
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

function scanUpscalerStatus(overrideBaseDir) {
  const baseDir = overrideBaseDir || resolveUpscalingBaseDir();
  const fsr3Dir = path.join(baseDir, 'fsr3');
  const fsr3BinDir = path.join(fsr3Dir, 'bin');
  const dlss4Dir = path.join(baseDir, 'dlss4');
  const dlss4BinDir = path.join(dlss4Dir, 'bin');

  try {
    const fsr3Files = {};
    let shadersPresent = true;
    for (const file of FSR3_SHADER_FILES) {
      const ok = isValidNonEmptyTextFile(path.join(fsr3Dir, file));
      fsr3Files[file] = ok;
      if (!ok) shadersPresent = false;
    }

    let nativeDx12Present = false;
    for (const dll of FSR3_NATIVE_DLLS) {
      const ok = isValidPeDll(path.join(fsr3BinDir, dll));
      fsr3Files[dll] = ok;
      if (ok) nativeDx12Present = true;
    }

    const dlss4Files = {};
    for (const dll of DLSS4_FILES) {
      dlss4Files[dll] = isValidPeDll(path.join(dlss4BinDir, dll));
    }

    return {
      baseDir,
      fsr3: {
        webgl2RuntimeActive: true,
        shadersPresent,
        nativeDx12Present,
        files: fsr3Files,
      },
      dlss4: {
        nativeNgxPresent: Boolean(dlss4Files['nvngx_dlss.dll']),
        frameGenDllPresent: Boolean(dlss4Files['nvngx_dlssg.dll'] && dlss4Files['sl.interposer.dll']),
        rayReconDllPresent: Boolean(dlss4Files['nvngx_dlssd.dll']),
        streamlineInterposerPresent: Boolean(dlss4Files['sl.interposer.dll']),
        files: dlss4Files,
      },
    };
  } catch (err) {
    return {
      baseDir,
      fsr3: {
        webgl2RuntimeActive: true,
        shadersPresent: false,
        nativeDx12Present: false,
        files: {},
      },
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
}

module.exports = {
  FSR3_SHADER_FILES,
  FSR3_NATIVE_DLLS,
  DLSS4_FILES,
  resolveUpscalingBaseDir,
  scanUpscalerStatus,
};
