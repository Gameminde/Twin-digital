@echo off
setlocal EnableExtensions EnableDelayedExpansion
title LEM-INT-MOUVEMENT - Launch
color 0B

rem ===========================================================================
rem  LEM-INT-MOUVEMENT - launcher for a PC that is already set up.
rem
rem  Assumes dependencies are installed (see setup-new-pc.bat). Builds the
rem  workspaces, starts the hardware agent and the web dashboard, and opens the
rem  browser. Stop with Ctrl+C in this window.
rem
rem  TWO MODES, because the previous version contradicted itself:
rem    start-sbg-dashboard.bat            -> BUILT bundle (vite preview)
rem    start-sbg-dashboard.bat --dev      -> live dev server (vite, HMR)
rem
rem  The old launcher always ran `npm run build` and then `npm run start:field`,
rem  which starts `vite` — the DEV server. The build it had just spent a minute
rem  on was never served. On a bench used for measurement that is the wrong way
rem  round: the operator waits for a build and then runs unbuilt code.
rem
rem  If the agent port is already held by another process, this says so and
rem  stops, because a second agent cannot bind it and the dashboard would
rem  otherwise keep talking to the OLD process silently.
rem ===========================================================================

set "APP_DIR=%~dp0"
set "AGENT_PORT=48732"
set "WEB_PORT=5173"
set "DASHBOARD_URL=http://localhost:%WEB_PORT%"
set "MODE=built"
if /I "%~1"=="--dev" set "MODE=dev"

echo ===================================================
echo         LEM-INT-MOUVEMENT  -  Launch
echo ===================================================
echo.
echo   Mode: %MODE%
echo.

pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Cannot enter the application folder: %APP_DIR%
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not on PATH.
  echo         Install Node.js LTS, then run setup-new-pc.bat once, then this again.
  pause
  exit /b 1
)

call :CheckPort %AGENT_PORT% AGENT_PID
if defined AGENT_PID (
  echo [ERROR] Port %AGENT_PORT% is already in use by PID %AGENT_PID%.
  echo         An SBG Ops agent is most likely already running.
  echo         The dashboard would keep talking to THAT process, which may be an
  echo         older build. Stop it first, then run this launcher again.
  echo.
  echo         To stop it:   taskkill /PID %AGENT_PID% /F
  pause
  exit /b 1
)

call :CheckPort %WEB_PORT% WEB_PID
if defined WEB_PID (
  echo [ERROR] Port %WEB_PORT% is already in use by PID %WEB_PID%.
  echo         Close the other dashboard window, then run this launcher again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [INFO] Dependencies are missing. Running setup instead...
  echo.
  call "%APP_DIR%setup-new-pc.bat"
  exit /b %errorlevel%
)

echo [INFO] Building workspaces ^(shared packages, protocol decoders, agent, web^)...
call npm run build
if errorlevel 1 (
  echo [ERROR] Build failed. Review the messages above before using it.
  pause
  exit /b 1
)

rem The built bundle lives in apps\web\dist. Asking for it and not finding it is
rem an error worth stopping on: `vite preview` would otherwise start, serve
rem nothing, and the browser tab would show an empty page with no explanation.
if /I "%MODE%"=="built" (
  if not exist "apps\web\dist\index.html" (
    echo [ERROR] The build reported success but apps\web\dist\index.html is missing.
    pause
    exit /b 1
  )
)

start "SBG Dashboard Browser" cmd /c "timeout /t 6 /nobreak >nul & start "" "%DASHBOARD_URL%""

if /I "%MODE%"=="dev" (
  echo [INFO] Starting hardware agent and DEV dashboard ^(hot reload^)...
  echo [INFO] The build above is not what you will see: this mode recompiles live.
) else (
  echo [INFO] Starting hardware agent and BUILT dashboard ^(apps\web\dist^)...
)
echo [INFO] Dashboard: %DASHBOARD_URL%
echo [INFO] Stop: press Ctrl+C in this window.
echo.

if /I "%MODE%"=="dev" (
  call npm run start:field
) else (
  call npm run start:field:built
)

popd >nul 2>&1
echo.
echo [INFO] Stopped.
pause
exit /b 0

:CheckPort
set "%~2="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%~1 .*LISTENING" 2^>nul') do (
  set "%~2=%%P"
  goto :eof
)
goto :eof
