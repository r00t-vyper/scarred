@echo off
title SCARRED (OpenGL Hardware GPU)
set "APP_EXE=%~dp0..\..\Scarred.exe"
if not exist "%APP_EXE%" set "APP_EXE=%~dp0..\Scarred.exe"
if exist "%APP_EXE%" (
  start "" "%APP_EXE%" --backend=opengl --unlock-fps
) else (
  echo Launching SCARRED via Electron (OpenGL)...
  npx electron . --backend=opengl --unlock-fps
)
