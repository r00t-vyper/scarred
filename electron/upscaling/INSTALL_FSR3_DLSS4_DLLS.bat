@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Scarred - FSR 3 / DLSS 4 Official DLL Setup

cd /d "%~dp0"
set "FSR3_BIN=%~dp0fsr3\bin"
set "DLSS4_BIN=%~dp0dlss4\bin"

if not exist "%FSR3_BIN%" mkdir "%FSR3_BIN%"
if not exist "%DLSS4_BIN%" mkdir "%DLSS4_BIN%"

echo ================================================================
echo   Scarred - Official FSR 3 ^& DLSS 4 Native DLL Helper
echo ================================================================
echo.

:: Optional: drag-and-drop or pass an extracted official SDK folder to copy DLLs automatically
if "%~1"=="" goto :check_status
set "SRC=%~1"
echo Scanning supplied SDK folder: "%SRC%"
for %%F in (amd_fidelityfx_dx12.dll ffx_fsr3_x64.dll) do (
  for /r "%SRC%" %%P in (%%F) do (
    if exist "%%~fP" (
      copy /y "%%~fP" "%FSR3_BIN%\%%F" >nul
      echo   [COPIED] FSR 3: %%F
    )
  )
)
for %%F in (nvngx_dlss.dll nvngx_dlssg.dll nvngx_dlssd.dll sl.interposer.dll) do (
  for /r "%SRC%" %%P in (%%F) do (
    if exist "%%~fP" (
      copy /y "%%~fP" "%DLSS4_BIN%\%%F" >nul
      echo   [COPIED] DLSS 4: %%F
    )
  )
)
echo.

:check_status
echo Current binary status (folder: "%DLSS4_BIN%"):
echo   [FSR 3 WebGL2 Built-in]  READY (runs on all GPUs with zero DLLs)
for %%F in (amd_fidelityfx_dx12.dll ffx_fsr3_x64.dll) do (
  if exist "%FSR3_BIN%\%%F" (
    echo   [FSR 3 Native]  FOUND:   %%F
  ) else (
    echo   [FSR 3 Native]  MISSING: %%F (optional DX12 boost)
  )
)
for %%F in (nvngx_dlss.dll nvngx_dlssg.dll nvngx_dlssd.dll sl.interposer.dll) do (
  if exist "%DLSS4_BIN%\%%F" (
    echo   [DLSS 4 Native] FOUND:   %%F
  ) else (
    echo   [DLSS 4 Native] MISSING: %%F
  )
)

echo.
echo NOTE: nvngx_dlssg.dll Frame Gen badge requires sl.interposer.dll in the SAME folder.
echo NOTE: The built EXE reads from resources\upscaling\dlss4\bin\ (rebuild or copy there).
echo.
echo Official SDK Download Links (proprietary binaries cannot be bundled):
echo   NVIDIA DLSS 4 SDK:        https://github.com/NVIDIA/DLSS/releases
echo   NVIDIA Streamline SDK:    https://github.com/NVIDIA-RTX/Streamline/releases
echo   AMD FidelityFX FSR 3 SDK: https://github.com/GPUOpen-LibrariesAndSDKs/FidelityFX-SDK/releases
echo.
echo Tip: Drag an extracted SDK folder onto this .bat file to copy DLLs automatically.
pause
exit /b 0
