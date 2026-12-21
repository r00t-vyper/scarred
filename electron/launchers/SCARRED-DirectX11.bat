@echo off
title SCARRED (DirectX 11 Hardware GPU)
set "APP_EXE=%~dp0..\..\Scarred.exe"
if not exist "%APP_EXE%" set "APP_EXE=%~dp0..\Scarred.exe"
if exist "%APP_EXE%" (
  start "" "%APP_EXE%" --backend=dx11 --unlock-fps
) else (
  echo Launching SCARRED via Electron (DirectX 11)...
  npx electron . --backend=dx11 --unlock-fps
)
