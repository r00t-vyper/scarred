@echo off
title SCARRED (DirectX 12 / Reflex 2 Hardware GPU)
set "APP_EXE=%~dp0..\..\Scarred.exe"
if not exist "%APP_EXE%" set "APP_EXE=%~dp0..\Scarred.exe"
if exist "%APP_EXE%" (
  start "" "%APP_EXE%" --backend=dx12 --unlock-fps
) else (
  echo Launching SCARRED via Electron (DirectX 12 / Reflex 2)...
  npx electron . --backend=dx12 --unlock-fps
)
