@echo off
setlocal EnableExtensions EnableDelayedExpansion
title LEM-INT-MOUVEMENT - New PC Setup
color 0B

rem ===========================================================================
rem  LEM-INT-MOUVEMENT - first-time setup on a NEW PC.
rem
rem  Run this ONCE after copying the project folder to the machine. It:
rem    1. checks for Node.js and offers to install it if missing
rem    2. installs every dependency (including native serialport bindings)
rem    3. builds the shared packages, protocol decoders, agent and web bundle
rem    4. runs the test suite so a broken install is caught here, not in the tank
rem    5. verifies the native serial binding actually loads
rem    6. creates a Desktop shortcut
rem    7. launches the dashboard
rem
rem  After this, use start-sbg-dashboard.bat for normal operation.
rem ===========================================================================

set "APP_DIR=%~dp0"
set "AGENT_PORT=48732"
set "WEB_PORT=5173"
set "DASHBOARD_URL=http://localhost:%WEB_PORT%"
set "NODE_VERSION=22.16.0"
set "NODE_MSI=node-v%NODE_VERSION%-x64.msi"
set "NODE_URL=https://nodejs.org/dist/v%NODE_VERSION%/%NODE_MSI%"
set "DOWNLOAD_DIR=%TEMP%\lem-mouvement-node-setup"

echo ===================================================
echo        LEM-INT-MOUVEMENT  -  New PC Setup
echo ===================================================
echo.
echo   Project folder: %APP_DIR%
echo.

pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Cannot enter the project folder: %APP_DIR%
  pause
  exit /b 1
)

rem ---------------------------------------------------------------- 1. Node
echo [1/7] Checking Node.js...
where node >nul 2>&1
if not errorlevel 1 (
  for /f "tokens=*" %%v in ('node --version') do echo      [OK] Node %%v found.
  goto :StepDeps
)

echo      [INFO] Node.js is not installed.
echo.
choice /C YN /N /M "      Download and install Node.js v%NODE_VERSION% now? (Y/N): "
if errorlevel 2 (
  echo      [ERROR] Node.js is required. Install Node.js LTS from https://nodejs.org
  echo             and run this script again.
  pause
  popd >nul 2>&1
  exit /b 1
)

if not exist "%DOWNLOAD_DIR%" mkdir "%DOWNLOAD_DIR%"
echo      [INFO] Downloading %NODE_MSI%...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "try { Invoke-WebRequest -Uri '%NODE_URL%' -OutFile '%DOWNLOAD_DIR%\%NODE_MSI%' -UseBasicParsing; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo      [ERROR] Download failed. Check the internet connection, or download
  echo             %NODE_MSI% manually to: %DOWNLOAD_DIR%
  pause
  popd >nul 2>&1
  exit /b 1
)

echo      [INFO] Installing ^(a UAC prompt may appear^)...
start /wait "" msiexec /i "%DOWNLOAD_DIR%\%NODE_MSI%" /quiet /norestart
echo      [INFO] Installer finished. This window must be CLOSED and REOPENED for
echo             Node to appear on PATH. Then run setup-new-pc.bat again.
pause
popd >nul 2>&1
exit /b 0

rem ------------------------------------------------------------- 2. Deps
:StepDeps
echo.
echo [2/7] Installing project dependencies ^(this downloads native modules^)...
where npm >nul 2>&1
if errorlevel 1 (
  echo      [ERROR] npm is not on PATH. Reopen this window after installing Node.
  pause
  popd >nul 2>&1
  exit /b 1
)

if exist "package-lock.json" (
  call npm ci
) else (
  call npm install
)
if errorlevel 1 (
  echo      [ERROR] Dependency installation failed. Review the messages above.
  pause
  popd >nul 2>&1
  exit /b 1
)
echo      [OK] Dependencies installed.

rem ------------------------------------------------------------- 3. Build
echo.
echo [3/7] Building shared packages, protocol decoders, agent and web app...
call npm run build
if errorlevel 1 (
  echo      [ERROR] Build failed. Fix the errors above before using the app.
  pause
  popd >nul 2>&1
  exit /b 1
)
echo      [OK] Build complete.

rem -------------------------------------------------------------- 4. Test
echo.
echo [4/7] Running the test suite...
call npm run test
if errorlevel 1 (
  echo      [WARN] Some tests failed. The app may still run, but do NOT record a
  echo             scientific run until this is green.
) else (
  echo      [OK] All tests passed.
)

rem --------------------------------------------------- 5. Native serial check
echo.
echo [5/7] Verifying the native serial binding loads...
node -e "import('serialport').then(m=>{console.log('      [OK] serialport loaded');}).catch(e=>{console.error('      [ERROR] serialport failed to load:',e.message);process.exit(1);})"
if errorlevel 1 (
  echo      [ERROR] The serial binding did not load. Reinstall dependencies, and
  echo             make sure Node and npm are the SAME architecture ^(x64 with x64^)...
  pause
  popd >nul 2>&1
  exit /b 1
)

rem ---------------------------------------------------------- 6. Shortcut
echo.
echo [6/7] Creating a Desktop shortcut...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\LEM-INT-MOUVEMENT.lnk');" ^
  "$s.TargetPath='%APP_DIR%start-sbg-dashboard.bat';$s.WorkingDirectory='%APP_DIR%';$s.Save()" 2>nul
if errorlevel 1 echo      [WARN] Could not create the shortcut. Launch with the .bat file.
if not errorlevel 1 echo      [OK] Desktop shortcut created.

rem ----------------------------------------------------------- 7. Launch
echo.
echo [7/7] Launching the dashboard...
echo.
echo ===================================================
echo   Setup complete. Use start-sbg-dashboard.bat from
echo   now on to start the app.
echo   Dashboard: %DASHBOARD_URL%
echo ===================================================
echo.

popd >nul 2>&1
call "%APP_DIR%start-sbg-dashboard.bat"
exit /b %errorlevel%
