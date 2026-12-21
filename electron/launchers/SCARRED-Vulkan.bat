@echo off
title SCARRED (Vulkan Hardware GPU)
set "APP_EXE=%~dp0..\..\Scarred.exe"
if not exist "%APP_EXE%" set "APP_EXE=%~dp0..\Scarred.exe"
if exist "%APP_EXE%" (
  start "" "%APP_EXE%" --backend=vulkan --unlock-fps
) else (
  echo Launching SCARRED via Electron (Vulkan)...
  npx electron . --backend=vulkan --unlock-fps
)
