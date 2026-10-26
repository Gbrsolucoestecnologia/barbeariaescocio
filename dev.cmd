@echo off
rem Inicia API + frontend em modo desenvolvimento (garante o Node instalado via winget no PATH)
set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS_Microsoft.Winget.Source_8wekyb3d8bbwe\node-v24.20.0-win-x64;%PATH%"
set "PORT=3001"
cd /d "%~dp0"
npm run dev
