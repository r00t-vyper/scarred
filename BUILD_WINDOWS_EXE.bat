@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Scarred - Windows EXE Builder

:: Move to project root even when run from Explorer or another directory
cd /d "%~dp0"

echo ================================================================
echo   Scarred - Optimized Windows x64 Standalone EXE Builder
echo   Standalone app + built-in encrypted multiplayer + FSR 3 / DLSS 4
echo ================================================================
echo.

:: 1. Verify Node.js & npm (flat goto-based check so quotes/parens in PATH never crash cmd.exe)
where node >nul 2>&1
if not errorlevel 1 goto :have_node
if exist "C:\nodejs\node.exe" set "PATH=C:\nodejs;!PATH!"
:have_node
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found on PATH.
  echo Install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found on PATH.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [1/5] Detected Node.js %NODE_VER%

:: 2. Install/sync dependencies if missing (handles stale node_modules after updates)
set "NEED_NPM_INSTALL=0"
if not exist "node_modules" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\peerjs\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\ws\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\express\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\three\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\react\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\react-dom\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\lucide-react\package.json" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\.bin\vite.cmd" set "NEED_NPM_INSTALL=1"
if not exist "node_modules\.bin\esbuild.cmd" set "NEED_NPM_INSTALL=1"

if "%NEED_NPM_INSTALL%"=="1" (
  echo [2/5] Installing/updating project dependencies...
  call npm install --legacy-peer-deps
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
) else (
  echo [2/5] Project dependencies found. Checking Electron desktop packager...
)

if not exist "node_modules\peerjs\package.json" (
  echo [ERROR] peerjs is still missing from node_modules.
  echo         Your package.json may be outdated - pull the latest changes from GitHub,
  echo         or run: npm install --legacy-peer-deps peerjs
  pause
  exit /b 1
)

:: Ensure electron & electron-builder are installed locally
if not exist "node_modules\.bin\electron.cmd" (
  echo       Installing electron and electron-builder...
  call npm install --legacy-peer-deps -D electron electron-builder
  if errorlevel 1 (
    echo [ERROR] Failed to install electron / electron-builder.
    pause
    exit /b 1
  )
) else if not exist "node_modules\.bin\electron-builder.cmd" (
  echo       Installing electron-builder...
  call npm install --legacy-peer-deps -D electron-builder
  if errorlevel 1 (
    echo [ERROR] Failed to install electron-builder.
    pause
    exit /b 1
  )
)

:: 3. Optimized production Vite build (minified, tree-shaken, no dev server)
echo.
echo [3/5] Building optimized production bundle...
set "NODE_ENV=production"
if exist "dist" rmdir /s /q "dist"
call npm run build
if errorlevel 1 (
  echo [ERROR] Production build failed. Check errors above.
  pause
  exit /b 1
)

:: 4. Bundle embedded authoritative multiplayer server (zero external Node/npm needed!)
echo.
echo [4/5] Bundling embedded multiplayer server into electron\mpServerBundle.cjs...
call npx esbuild server/mpServer.ts --bundle --platform=node --target=node20 --format=cjs --outfile=electron/mpServerBundle.cjs --external:electron --external:bufferutil --external:utf-8-validate
if errorlevel 1 (
  echo [ERROR] Failed to bundle embedded multiplayer server.
  pause
  exit /b 1
)

:: 5. Package standalone Windows x64 executable (NSIS installer + portable EXE + upscaling + MP server)
echo.
echo [5/5] Packaging standalone Windows x64 EXE into release\ ...
if exist "release" rmdir /s /q "release"
set "ICON_FILE=%~dp0icon.ico"
if not exist "!ICON_FILE!" goto :build_no_icon
echo       Found icon.ico - embedding custom icon into Windows EXE.
call npx electron-builder --win --x64 --config electron-builder.json -c.win.icon="!ICON_FILE!"
goto :after_build
:build_no_icon
call npx electron-builder --win --x64 --config electron-builder.json
:after_build
if errorlevel 1 (
  echo [ERROR] electron-builder failed.
  pause
  exit /b 1
)

:: Locate the built portable executable (prefers win-unpacked\Scarred.exe for instant launch)
set "LAUNCH_EXE="
if not exist "release\win-unpacked\Scarred.exe" goto :find_release_exe
set "LAUNCH_EXE=%~dp0release\win-unpacked\Scarred.exe"
goto :after_find_exe
:find_release_exe
for /r "release" %%f in (*.exe) do if not defined LAUNCH_EXE set "LAUNCH_EXE=%%f"
:after_find_exe

:: Create Scarred.lnk shortcut next to this script pointing to the built EXE
set "SHORTCUT_PATH=%~dp0Scarred.lnk"
if not defined LAUNCH_EXE goto :after_shortcut
set "SHORTCUT_ICON="
if exist "%~dp0icon.ico" set "SHORTCUT_ICON=%~dp0icon.ico"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut($env:SHORTCUT_PATH); $s.TargetPath = $env:LAUNCH_EXE; $s.WorkingDirectory = [System.IO.Path]::GetDirectoryName($env:LAUNCH_EXE); if ($env:SHORTCUT_ICON) { $s.IconLocation = $env:SHORTCUT_ICON }; $s.Save()"
if errorlevel 1 (
  echo [WARN] Could not create shortcut Scarred.lnk.
) else (
  echo       Created shortcut: !SHORTCUT_PATH!
)
:after_shortcut

echo.
echo ================================================================
echo   BUILD COMPLETE!
echo   Output folder: %~dp0release\
if defined LAUNCH_EXE echo   Executable:    %LAUNCH_EXE%
if exist "%SHORTCUT_PATH%" echo   Shortcut:      %SHORTCUT_PATH%
echo.
echo   - Zero Node.js or npm required on player PCs (all bundled)
echo   - Encrypted room-code multiplayer + optional password built in
echo   - AMD FSR 3 Temporal + Frame Gen included (runs on all GPUs)
echo   - DLSS 4 RTX tier check + Streamline/NGX drop-in folder ready
echo     (Run resources\upscaling\INSTALL_FSR3_DLSS4_DLLS.bat for official DLLs)
echo   - Starts in native fullscreen; Escape opens menus only
echo   - Press F11 or use Settings -> Display to toggle fullscreen
echo   - Switch DirectX 11 / Vulkan / OpenGL inside Settings -> Display
echo ================================================================
echo.

if not defined LAUNCH_EXE goto :done
choice /c YN /n /m "Launch Scarred now in its own fullscreen window? [Y/N]: "
if errorlevel 2 goto :done
start "" "%LAUNCH_EXE%" --fullscreen --unlock-fps

:done
exit /b 0
