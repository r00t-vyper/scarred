'use strict';

/**
 * SCARRED — Upscaler Runtime Scanner & Automatic DLL Fetcher (FSR 3 & DLSS 4)
 *
 * - Scans packaged `resources/upscaling/`, dev `electron/upscaling/`, and writable
 *   `<userData>/upscaling/` (for Program Files installs without admin permissions).
 * - Validates every DLL for non-trivial size (>= 16 KB) and Windows PE/MZ header
 *   so HTML error pages or partial downloads are never treated as valid binaries.
 * - On launch (non-blocking), `ensureDlss4Dlls()` checks whether the 3 official
 *   NVIDIA DLSS SDK binaries are present and downloads any missing files from
 *   NVIDIA's public GitHub repository with atomic `.part` -> `.dll` rename and
 *   live progress callbacks.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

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

const DLSS4_AUTO_DOWNLOAD_URLS = {
  'nvngx_dlss.dll': 'https://github.com/NVIDIA/DLSS/raw/main/lib/Windows_x86_64/rel/nvngx_dlss.dll',
  'nvngx_dlssg.dll': 'https://github.com/NVIDIA/DLSS/raw/main/lib/Windows_x86_64/rel/nvngx_dlssg.dll',
  'nvngx_dlssd.dll': 'https://github.com/NVIDIA/DLSS/raw/main/lib/Windows_x86_64/rel/nvngx_dlssd.dll',
};

const REFLEX2_FILES = [
  'sl.reflex.dll',
  'sl.interposer.dll',
];

const REFLEX2_AUTO_DOWNLOAD_URLS = {
  'sl.reflex.dll': 'https://github.com/NVIDIAGameWorks/Streamline/raw/main/bin/x64/sl.reflex.dll',
  'sl.interposer.dll': 'https://github.com/NVIDIAGameWorks/Streamline/raw/main/bin/x64/sl.interposer.dll',
};

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'raw.githubusercontent.com',
  'media.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);
const MIN_DLL_BYTES = 16 * 1024;
const MAX_REDIRECTS = 6;
const SOCKET_TIMEOUT_MS = 30000;

let activeDownloadPromise = null;
let activeReflex2DownloadPromise = null;

function resolveUpscalingBaseDirs(userDataDir) {
  const dirs = [];
  const pushUnique = (d) => {
    if (!d) return;
    const norm = path.normalize(d);
    if (!dirs.includes(norm)) dirs.push(norm);
  };
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    pushUnique(path.join(process.resourcesPath, 'upscaling'));
  }
  if (typeof process.execPath === 'string' && process.execPath) {
    pushUnique(path.join(path.dirname(process.execPath), 'resources', 'upscaling'));
  }
  if (typeof userDataDir === 'string' && userDataDir) {
    pushUnique(path.join(userDataDir, 'upscaling'));
  }
  pushUnique(__dirname);
  if (typeof process.cwd === 'function') {
    pushUnique(path.join(process.cwd(), 'resources', 'upscaling'));
    pushUnique(path.join(process.cwd(), 'electron', 'upscaling'));
  }
  return dirs;
}

function resolveUpscalingBaseDir(userDataDir) {
  const dirs = resolveUpscalingBaseDirs(userDataDir);
  for (const dir of dirs) {
    if (fs.existsSync(dir)) return dir;
  }
  return __dirname;
}

function canWriteDir(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.write-test-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveWritableDlss4BinDir(userDataDir) {
  const candidates = [];
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'upscaling', 'dlss4', 'bin'));
  }
  if (typeof userDataDir === 'string' && userDataDir) {
    candidates.push(path.join(userDataDir, 'upscaling', 'dlss4', 'bin'));
  }
  candidates.push(path.join(__dirname, 'dlss4', 'bin'));

  for (const dir of candidates) {
    if (canWriteDir(dir)) return dir;
  }
  return candidates[candidates.length - 1];
}

function isValidNonEmptyTextFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 32;
  } catch {
    return false;
  }
}

function isGitLfsPointer(filePath) {
  let fd;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 1024) return false;
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(Math.min(stat.size, 64));
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return buf.toString('utf8', 0, n).startsWith('version https://git-lfs.github.com/spec/');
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

function findValidFileAcrossDirs(baseDirs, relPath, validator) {
  for (const base of baseDirs) {
    const candidate = path.join(base, relPath);
    if (validator(candidate)) return candidate;
  }
  return null;
}

const _upscalerScanCache = new Map();
const UPSCALER_SCAN_TTL_MS = 30000;

function scanUpscalerStatus(overrideBaseDir, userDataDir, forceRefresh = false) {
  const baseDirs = overrideBaseDir
    ? [overrideBaseDir]
    : resolveUpscalingBaseDirs(userDataDir);
  const cacheKey = baseDirs.join('|');
  const now = Date.now();
  if (!forceRefresh) {
    const cached = _upscalerScanCache.get(cacheKey);
    if (cached && now - cached.at < UPSCALER_SCAN_TTL_MS) {
      return cached.result;
    }
  }
  const primaryDir = baseDirs.find((d) => fs.existsSync(d)) || baseDirs[0] || __dirname;

  try {
    const fsr3Files = {};
    let shadersPresent = true;
    for (const file of FSR3_SHADER_FILES) {
      const ok = Boolean(findValidFileAcrossDirs(baseDirs, path.join('fsr3', file), isValidNonEmptyTextFile));
      fsr3Files[file] = ok;
      if (!ok) shadersPresent = false;
    }

    let nativeDx12Present = false;
    for (const dll of FSR3_NATIVE_DLLS) {
      const ok = Boolean(findValidFileAcrossDirs(baseDirs, path.join('fsr3', 'bin', dll), isValidPeDll));
      fsr3Files[dll] = ok;
      if (ok) nativeDx12Present = true;
    }

    const dlss4Files = {};
    let resolvedDlssBinDir = path.join(primaryDir, 'dlss4', 'bin');
    for (const dll of DLSS4_FILES) {
      const found = findValidFileAcrossDirs(baseDirs, path.join('dlss4', 'bin', dll), isValidPeDll);
      dlss4Files[dll] = Boolean(found);
      if (found) resolvedDlssBinDir = path.dirname(found);
    }

    const reflex2Files = {};
    for (const dll of REFLEX2_FILES) {
      const found =
        findValidFileAcrossDirs(baseDirs, path.join('reflex2', 'bin', dll), isValidPeDll) ||
        findValidFileAcrossDirs(baseDirs, path.join('dlss4', 'bin', dll), isValidPeDll);
      reflex2Files[dll] = Boolean(found);
    }

    const result = {
      baseDir: primaryDir,
      dlssBinDir: resolvedDlssBinDir,
      fsr3: {
        webgl2RuntimeActive: true,
        shadersPresent,
        nativeDx12Present,
        files: fsr3Files,
      },
      dlss4: {
        nativeNgxPresent: Boolean(dlss4Files['nvngx_dlss.dll']),
        frameGenDllPresent: Boolean(dlss4Files['nvngx_dlssg.dll']),
        rayReconDllPresent: Boolean(dlss4Files['nvngx_dlssd.dll']),
        streamlineInterposerPresent: Boolean(dlss4Files['sl.interposer.dll']),
        files: dlss4Files,
      },
      reflex2: {
        reflexDllPresent: Boolean(reflex2Files['sl.reflex.dll']),
        streamlineInterposerPresent: Boolean(reflex2Files['sl.interposer.dll']),
        files: reflex2Files,
      },
    };
    _upscalerScanCache.set(cacheKey, { at: now, result });
    return result;
  } catch (err) {
    return {
      baseDir: primaryDir,
      dlssBinDir: path.join(primaryDir, 'dlss4', 'bin'),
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
      reflex2: {
        reflexDllPresent: false,
        streamlineInterposerPresent: false,
        files: {},
      },
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function downloadFileHttps(urlStr, destPath, onProgress, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }
    if (parsed.protocol !== 'https:' || !ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) {
      reject(new Error(`Blocked unexpected download host: ${parsed.hostname}`));
      return;
    }

    const partPath = `${destPath}.part`;
    const req = https.get(
      parsed,
      {
        headers: {
          'User-Agent': 'SCARRED-Game-Launcher/1.0.0',
          Accept: 'application/octet-stream,*/*',
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error(`Too many redirects downloading ${path.basename(destPath)}`));
            return;
          }
          const nextUrl = new URL(res.headers.location, parsed).toString();
          downloadFileHttps(nextUrl, destPath, onProgress, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`HTTP ${status} downloading ${path.basename(destPath)}`));
          return;
        }

        const totalBytes = Number(res.headers['content-length'] || 0) || 0;
        let receivedBytes = 0;
        let lastEmitMs = 0;
        let failed = false;

        const out = fs.createWriteStream(partPath);
        const fail = (err) => {
          if (failed) return;
          failed = true;
          try {
            out.destroy();
          } catch {
            // ignore
          }
          try {
            if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
          } catch {
            // ignore
          }
          reject(err);
        };

        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          const now = Date.now();
          if (typeof onProgress === 'function' && now - lastEmitMs >= 150) {
            lastEmitMs = now;
            onProgress(receivedBytes, totalBytes);
          }
        });

        res.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => {
          out.close(() => {
            if (failed) return;
            if (totalBytes > 0 && receivedBytes < totalBytes) {
              fail(new Error(`Incomplete download for ${path.basename(destPath)} (${receivedBytes}/${totalBytes})`));
              return;
            }
            if (!isValidPeDll(partPath)) {
              const reason = isGitLfsPointer(partPath)
                ? `Git LFS pointer returned instead of binary DLL (verify LFS redirect): ${path.basename(destPath)}`
                : `Downloaded file failed PE/MZ header check: ${path.basename(destPath)}`;
              fail(new Error(reason));
              return;
            }
            try {
              if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
              fs.renameSync(partPath, destPath);
              if (typeof onProgress === 'function') {
                onProgress(receivedBytes, totalBytes || receivedBytes);
              }
              resolve(destPath);
            } catch (err) {
              fail(err);
            }
          });
        });

        res.pipe(out);
      },
    );

    req.setTimeout(SOCKET_TIMEOUT_MS, () => {
      req.destroy(new Error(`Timeout downloading ${path.basename(destPath)}`));
    });
    req.on('error', (err) => {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {
        // ignore
      }
      reject(err);
    });
  });
}

async function ensureDlss4Dlls(opts = {}) {
  const { userDataDir, onProgress } = opts;
  if (activeDownloadPromise) return activeDownloadPromise;

  activeDownloadPromise = (async () => {
    const emit = (payload) => {
      if (typeof onProgress === 'function') {
        try {
          onProgress(payload);
        } catch {
          // ignore callback errors
        }
      }
    };

    const initialStatus = scanUpscalerStatus(undefined, userDataDir);
    const entries = Object.entries(DLSS4_AUTO_DOWNLOAD_URLS);
    const missing = entries.filter(([name]) => !initialStatus.dlss4.files[name]);

    if (missing.length === 0) {
      emit({
        state: 'ready',
        percent: 100,
        doneCount: entries.length,
        totalCount: entries.length,
        status: initialStatus,
      });
      return initialStatus;
    }

    const targetDir = resolveWritableDlss4BinDir(userDataDir);
    emit({
      state: 'checking',
      percent: 0,
      doneCount: entries.length - missing.length,
      totalCount: entries.length,
      targetDir,
      status: initialStatus,
    });

    const errors = [];
    let completed = entries.length - missing.length;

    for (const [fileName, url] of missing) {
      const destPath = path.join(targetDir, fileName);
      emit({
        state: 'downloading',
        file: fileName,
        receivedBytes: 0,
        totalBytes: 0,
        percent: Math.round((completed / entries.length) * 100),
        doneCount: completed,
        totalCount: entries.length,
        targetDir,
      });

      try {
        await downloadFileHttps(url, destPath, (receivedBytes, totalBytes) => {
          const fileFrac = totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
          const overallPct = Math.round(((completed + fileFrac) / entries.length) * 100);
          emit({
            state: 'downloading',
            file: fileName,
            receivedBytes,
            totalBytes,
            percent: overallPct,
            doneCount: completed,
            totalCount: entries.length,
            targetDir,
          });
        });
        completed++;
      } catch (err) {
        errors.push(`${fileName}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const finalStatus = scanUpscalerStatus(undefined, userDataDir);
    if (errors.length > 0) {
      emit({
        state: 'error',
        percent: Math.round((completed / entries.length) * 100),
        doneCount: completed,
        totalCount: entries.length,
        targetDir,
        error: errors.join(' | '),
        status: finalStatus,
      });
    } else {
      emit({
        state: 'ready',
        percent: 100,
        doneCount: entries.length,
        totalCount: entries.length,
        targetDir,
        status: finalStatus,
      });
    }
    return finalStatus;
  })();

  try {
    return await activeDownloadPromise;
  } finally {
    activeDownloadPromise = null;
  }
}

async function ensureReflex2Dlls(opts = {}) {
  const { userDataDir, onProgress } = opts;
  if (activeReflex2DownloadPromise) return activeReflex2DownloadPromise;

  activeReflex2DownloadPromise = (async () => {
    const emit = (payload) => {
      if (typeof onProgress === 'function') {
        try {
          onProgress(payload);
        } catch {
          // ignore callback errors
        }
      }
    };

    const initialStatus = scanUpscalerStatus(undefined, userDataDir);
    const entries = Object.entries(REFLEX2_AUTO_DOWNLOAD_URLS);
    const missing = entries.filter(([name]) => !initialStatus.reflex2?.files?.[name]);

    if (missing.length === 0) {
      emit({
        state: 'ready',
        percent: 100,
        doneCount: entries.length,
        totalCount: entries.length,
        status: initialStatus,
      });
      return initialStatus;
    }

    const targetDir = resolveWritableDlss4BinDir(userDataDir);
    emit({
      state: 'checking',
      percent: 0,
      doneCount: entries.length - missing.length,
      totalCount: entries.length,
      targetDir,
      status: initialStatus,
    });

    const errors = [];
    let completed = entries.length - missing.length;

    for (const [fileName, url] of missing) {
      const destPath = path.join(targetDir, fileName);
      emit({
        state: 'downloading',
        file: fileName,
        receivedBytes: 0,
        totalBytes: 0,
        percent: Math.round((completed / entries.length) * 100),
        doneCount: completed,
        totalCount: entries.length,
        targetDir,
      });

      try {
        await downloadFileHttps(url, destPath, (receivedBytes, totalBytes) => {
          const fileFrac = totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
          const overallPct = Math.round(((completed + fileFrac) / entries.length) * 100);
          emit({
            state: 'downloading',
            file: fileName,
            receivedBytes,
            totalBytes,
            percent: overallPct,
            doneCount: completed,
            totalCount: entries.length,
            targetDir,
          });
        });
        completed++;
      } catch (err) {
        errors.push(`${fileName}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const finalStatus = scanUpscalerStatus(undefined, userDataDir);
    if (errors.length > 0) {
      emit({
        state: 'error',
        percent: Math.round((completed / entries.length) * 100),
        doneCount: completed,
        totalCount: entries.length,
        targetDir,
        error: errors.join(' | '),
        status: finalStatus,
      });
    } else {
      emit({
        state: 'ready',
        percent: 100,
        doneCount: entries.length,
        totalCount: entries.length,
        targetDir,
        status: finalStatus,
      });
    }
    return finalStatus;
  })();

  try {
    return await activeReflex2DownloadPromise;
  } finally {
    activeReflex2DownloadPromise = null;
  }
}

module.exports = {
  FSR3_SHADER_FILES,
  FSR3_NATIVE_DLLS,
  DLSS4_FILES,
  DLSS4_AUTO_DOWNLOAD_URLS,
  REFLEX2_FILES,
  REFLEX2_AUTO_DOWNLOAD_URLS,
  resolveUpscalingBaseDir,
  resolveUpscalingBaseDirs,
  resolveWritableDlss4BinDir,
  scanUpscalerStatus,
  ensureDlss4Dlls,
  ensureReflex2Dlls,
};
