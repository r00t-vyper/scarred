@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Scarred - Inno Setup Standalone Installer Builder

cd /d "%~dp0"

echo ================================================================
echo   SCARRED v1.0.0 - Inno Setup 6 Standalone Installer Builder
echo ================================================================
echo.

:: 1. Ensure BUILD_WINDOWS_EXE.bat has already produced release\win-unpacked\Scarred.exe
if not exist "release\win-unpacked\Scarred.exe" (
  echo [INFO] release\win-unpacked\Scarred.exe not found yet.
  echo        Run BUILD_WINDOWS_EXE.bat first, then run this script!
  pause
  exit /b 1
)

:: 2. Locate Inno Setup 6 compiler (ISCC.exe)
set "ISCC="
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%LocalAppData%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LocalAppData%\Programs\Inno Setup 6\ISCC.exe"
if not defined ISCC (
  for /f "delims=" %%p in ('where ISCC.exe 2^>nul') do if not defined ISCC set "ISCC=%%p"
)

if not defined ISCC (
  echo [ERROR] Inno Setup 6 (ISCC.exe) was not found.
  echo         Install Inno Setup 6 from https://jrsoftware.org/isdl.php
  echo         and run this script again.
  pause
  exit /b 1
)

echo [1/2] Found Inno Setup compiler: "%ISCC%"
echo [2/2] Packaging release\win-unpacked\* into release\SCARRED-v1.0.0-Setup.exe ...
echo.

"%ISCC%" "installer\SCARRED_Setup.iss"
if errorlevel 1 (
  echo.
  echo [ERROR] Inno Setup compilation failed. Check errors above.
  pause
  exit /b 1
)

echo.
echo ================================================================
echo   INSTALLER COMPLETE!
echo   Output: %~dp0release\SCARRED-v1.0.0-Setup.exe
echo.
echo   - Ships 100% standalone (zero Node.js or external deps needed)
echo   - Includes optional Desktop & Start Menu shortcuts
echo   - Includes optional DX11 / Vulkan / OpenGL Start Menu launchers
echo   - Clean uninstaller included automatically
echo ================================================================
echo.
pause
exit /b 0
