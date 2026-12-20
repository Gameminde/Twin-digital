@echo off
setlocal EnableExtensions EnableDelayedExpansion
title LEM - Lanceur Jumeau Numerique
color 0B

rem ===========================================================================
rem  LEM - Lanceur Unifie du Jumeau Numerique
rem
rem  Modes :
rem    lancer-jumeau-numerique.bat               -> Jumeau Numerique principal (/)
rem                                                 lem-engine:48733 + agent:48732 + web:5173
rem    lancer-jumeau-numerique.bat --ekinox      -> Fenetre isolee Tenue de Maquette (/?view=ekinox)
rem    lancer-jumeau-numerique.bat --calculateur -> Annexe calculateur statique (lem-app.exe)
rem    lancer-jumeau-numerique.bat --heritage-2d -> Ancien simulateur 2D egui (lem-scene.exe)
rem    lancer-jumeau-numerique.bat --demo        -> Active LEM_DEMO=1 (Bou-Ismail)
rem    lancer-jumeau-numerique.bat --no-build    -> Lance sans recompiler Rust ni JS
rem    lancer-jumeau-numerique.bat --dev         -> Lance Vite HMR au lieu de vite preview
rem    lancer-jumeau-numerique.bat --debug       -> Profil Cargo debug
rem    lancer-jumeau-numerique.bat --check       -> Verifie ports, outils et affiche le plan (dry-run)
rem    lancer-jumeau-numerique.bat --dry-run     -> Alias de --check
rem    lancer-jumeau-numerique.bat --help        -> Affiche cette aide et quitte (code 0)
rem ===========================================================================

set "APP_DIR=%~dp0"
set "MODE_TWIN=1"
set "LANCER_ENGINE=1"
set "LANCER_AGENT=1"
set "LANCER_WEB=1"
set "LANCER_APP=0"
set "LANCER_SCENE=0"
set "OPEN_EKINOX=0"
set "PROFIL=release"
set "REBUILDER=1"
set "UTILISER_DEMO=0"
set "WEB_DEV=0"
set "DRY_RUN=0"

set "ENGINE_PORT=48733"
set "AGENT_PORT=48732"
set "WEB_PORT=5173"

:ParseArgs
if "%~1"=="" goto :AfterArgs
if /I "%~1"=="--help" goto :ShowHelp
if /I "%~1"=="-h" goto :ShowHelp
if /I "%~1"=="/?" goto :ShowHelp
if /I "%~1"=="--ekinox" (
  set "MODE_TWIN=0"
  set "OPEN_EKINOX=1"
  set "LANCER_ENGINE=0"
  set "LANCER_AGENT=1"
  set "LANCER_WEB=1"
  set "LANCER_APP=0"
  set "LANCER_SCENE=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--calculateur" (
  set "MODE_TWIN=0"
  set "LANCER_APP=1"
  set "LANCER_ENGINE=0"
  set "LANCER_AGENT=0"
  set "LANCER_WEB=0"
  set "LANCER_SCENE=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--app" (
  set "MODE_TWIN=0"
  set "LANCER_APP=1"
  set "LANCER_ENGINE=0"
  set "LANCER_AGENT=0"
  set "LANCER_WEB=0"
  set "LANCER_SCENE=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--heritage-2d" (
  set "MODE_TWIN=0"
  set "LANCER_SCENE=1"
  set "LANCER_APP=0"
  set "LANCER_ENGINE=0"
  set "LANCER_AGENT=0"
  set "LANCER_WEB=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--scene" (
  set "MODE_TWIN=0"
  set "LANCER_SCENE=1"
  set "LANCER_APP=0"
  set "LANCER_ENGINE=0"
  set "LANCER_AGENT=0"
  set "LANCER_WEB=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--demo" (
  set "UTILISER_DEMO=1"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--debug" (
  set "PROFIL=debug"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--release" (
  set "PROFIL=release"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--no-build" (
  set "REBUILDER=0"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--dev" (
  set "WEB_DEV=1"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--check" (
  set "DRY_RUN=1"
  shift
  goto :ParseArgs
)
if /I "%~1"=="--dry-run" (
  set "DRY_RUN=1"
  shift
  goto :ParseArgs
)
echo [AVERTISSEMENT] Option inconnue ignoree : %~1
shift
goto :ParseArgs

:ShowHelp
echo ===========================================================================
echo  LEM - Lanceur Unifie du Jumeau Numerique
echo ===========================================================================
echo.
echo  Usage :
echo    lancer-jumeau-numerique.bat               Jumeau Numerique principal (/)
echo                                              lem-engine:48733 + agent:48732 + web:5173
echo    lancer-jumeau-numerique.bat --ekinox      Fenetre isolee Tenue de Maquette (/?view=ekinox)
echo    lancer-jumeau-numerique.bat --calculateur Annexe calculateur statique (lem-app.exe)
echo    lancer-jumeau-numerique.bat --heritage-2d Ancien simulateur 2D egui (lem-scene.exe)
echo    lancer-jumeau-numerique.bat --demo        Active LEM_DEMO=1 (Bou-Ismail)
echo    lancer-jumeau-numerique.bat --no-build    Lance sans recompiler
echo    lancer-jumeau-numerique.bat --dev         Serveur Vite dev (HMR) au lieu de preview
echo    lancer-jumeau-numerique.bat --debug       Profil Cargo debug
echo    lancer-jumeau-numerique.bat --check       Controle ports, binaires et configuration (dry-run)
echo    lancer-jumeau-numerique.bat --dry-run     Alias de --check
echo    lancer-jumeau-numerique.bat --help        Affiche cette aide
echo.
exit /b 0

:AfterArgs
pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 (
  echo [ERREUR] Impossible d'acceder au dossier du projet : %APP_DIR%
  exit /b 1
)

if not exist "data\houle\extremes_results.json" (
  echo [AVERTISSEMENT] data\houle\extremes_results.json introuvable depuis %CD%.
)

if not defined CARGO_TARGET_DIR (
  findstr /C:"cargo-target-lem" ".cargo\config.toml" >nul 2>&1
  if not errorlevel 1 (
    set "CARGO_TARGET_DIR=D:\cargo-target-lem"
  ) else if exist "D:\cargo-target-lem\" (
    set "CARGO_TARGET_DIR=D:\cargo-target-lem"
  ) else (
    set "CARGO_TARGET_DIR=%APP_DIR%target"
  )
)

rem Securite GPU poste labo : evite le crash OpenGL nvoglv64.dll sous wgpu
if not defined WGPU_BACKEND set "WGPU_BACKEND=dx12"
if "%UTILISER_DEMO%"=="1" set "LEM_DEMO=1"

set "BIN_DIR=%CARGO_TARGET_DIR%\%PROFIL%"
if "%OPEN_EKINOX%"=="1" (
  set "TARGET_URL=http://localhost:%WEB_PORT%/?view=ekinox"
) else (
  set "TARGET_URL=http://localhost:%WEB_PORT%/"
)

if "%DRY_RUN%"=="1" (
  echo [CHECK] Repertoire         : %CD%
  echo [CHECK] CARGO_TARGET_DIR   : %CARGO_TARGET_DIR%
  echo [CHECK] WGPU_BACKEND       : %WGPU_BACKEND%
  echo [CHECK] Profil / Rebuild   : %PROFIL% / REBUILDER=%REBUILDER%
  echo [CHECK] Services           : engine=%LANCER_ENGINE% ^(%ENGINE_PORT%^), agent=%LANCER_AGENT% ^(%AGENT_PORT%^), web=%LANCER_WEB% ^(%WEB_PORT%^), app=%LANCER_APP%, scene=%LANCER_SCENE%
  echo [CHECK] URL cible          : %TARGET_URL%
  if "%LANCER_ENGINE%"=="1" call :CheckPort %ENGINE_PORT% ENG_PID
  if defined ENG_PID echo [CHECK] Port %ENGINE_PORT% occupe par PID !ENG_PID!
  if "%LANCER_AGENT%"=="1" call :CheckPort %AGENT_PORT% AGT_PID
  if defined AGT_PID echo [CHECK] Port %AGENT_PORT% occupe par PID !AGT_PID!
  if "%LANCER_WEB%"=="1" call :CheckPort %WEB_PORT% WEB_PID
  if defined WEB_PID echo [CHECK] Port %WEB_PORT% occupe par PID !WEB_PID!
  popd >nul 2>&1
  exit /b 0
)

if "%LANCER_ENGINE%"=="1" (
  call :CheckPort %ENGINE_PORT% ENG_PID
  if defined ENG_PID (
    echo [ERREUR] Le port %ENGINE_PORT% ^(lem-engine^) est deja occupe par le PID !ENG_PID!.
    popd >nul 2>&1
    exit /b 1
  )
)
if "%LANCER_AGENT%"=="1" (
  call :CheckPort %AGENT_PORT% AGT_PID
  if defined AGT_PID (
    echo [ERREUR] Le port %AGENT_PORT% ^(apps/agent^) est deja occupe par le PID !AGT_PID!.
    popd >nul 2>&1
    exit /b 1
  )
)
if "%LANCER_WEB%"=="1" (
  call :CheckPort %WEB_PORT% WEB_PID
  if defined WEB_PID (
    echo [ERREUR] Le port %WEB_PORT% ^(apps/web^) est deja occupe par le PID !WEB_PID!.
    popd >nul 2>&1
    exit /b 1
  )
)

set "PROFIL_FLAG="
if /I "%PROFIL%"=="release" set "PROFIL_FLAG=--release"

if "%REBUILDER%"=="1" (
  if "%LANCER_ENGINE%"=="1" (
    where cargo >nul 2>&1
    if errorlevel 1 (
      echo [ERREUR] Cargo introuvable sur le PATH. Relancez avec --no-build.
      popd >nul 2>&1
      exit /b 1
    )
    echo [INFO] Compilation lem-engine [%PROFIL%]...
    call cargo build !PROFIL_FLAG! -p lem-engine
    if errorlevel 1 (
      echo [ERREUR] Echec compilation lem-engine.
      popd >nul 2>&1
      exit /b 1
    )
  )

  if "%LANCER_APP%"=="1" (
    echo [INFO] Compilation lem-app [%PROFIL%]...
    call cargo build !PROFIL_FLAG! -p lem-app
    if errorlevel 1 (
      echo [ERREUR] Echec compilation lem-app.
      popd >nul 2>&1
      exit /b 1
    )
  )

  if "%LANCER_SCENE%"=="1" (
    echo [INFO] Compilation lem-scene [%PROFIL%] avec --features gui...
    call cargo build !PROFIL_FLAG! -p lem-scene --features gui
    if errorlevel 1 (
      echo [ERREUR] Echec compilation lem-scene --features gui.
      popd >nul 2>&1
      exit /b 1
    )
  )

  if "%LANCER_AGENT%"=="1" (
    where npm >nul 2>&1
    if errorlevel 1 (
      echo [ERREUR] npm / Node.js introuvable sur le PATH.
      popd >nul 2>&1
      exit /b 1
    )
    echo [INFO] Compilation workspaces Node ^(agent + web^)...
    call npm run build
    if errorlevel 1 (
      echo [ERREUR] Echec build Node.
      popd >nul 2>&1
      exit /b 1
    )
  )
)

if "%LANCER_ENGINE%"=="1" (
  if not exist "%BIN_DIR%\lem-engine.exe" (
    echo [ERREUR] Binaire introuvable : "%BIN_DIR%\lem-engine.exe"
    popd >nul 2>&1
    exit /b 1
  )
  echo [OK] Demarrage de lem-engine ^(http://127.0.0.1:%ENGINE_PORT%^)...
  start "LEM - Moteur Scientifique" /D "%CD%" "%BIN_DIR%\lem-engine.exe"
)

if "%LANCER_APP%"=="1" (
  if not exist "%BIN_DIR%\lem-app.exe" (
    echo [ERREUR] Binaire introuvable : "%BIN_DIR%\lem-app.exe"
    popd >nul 2>&1
    exit /b 1
  )
  echo [OK] Lancement de lem-app ^(Calculateur statique EurOtop, WGPU_BACKEND=%WGPU_BACKEND%^)...
  start "LEM - Calculateur Statique" /D "%CD%" "%BIN_DIR%\lem-app.exe"
)

if "%LANCER_SCENE%"=="1" (
  if not exist "%BIN_DIR%\lem-scene.exe" (
    echo [ERREUR] Binaire introuvable : "%BIN_DIR%\lem-scene.exe"
    popd >nul 2>&1
    exit /b 1
  )
  echo [OK] Lancement de lem-scene ^(Heritage 2D, WGPU_BACKEND=%WGPU_BACKEND%^)...
  start "LEM - Heritage 2D" /D "%CD%" "%BIN_DIR%\lem-scene.exe"
)

if "%LANCER_WEB%"=="1" (
  if "%LANCER_AGENT%"=="1" (
    echo [OK] Demarrage de apps/agent ^(port %AGENT_PORT%^)...
    start "LEM - Agent SBG Ekinox" /D "%CD%" cmd /c "npm run start:agent"
  )
  start "LEM - Navigateur" cmd /c "ping -n 4 127.0.0.1 >nul & start "" "%TARGET_URL%""
  if "%WEB_DEV%"=="1" (
    echo [OK] Demarrage serveur dev Vite ^(%TARGET_URL%^)...
    call npm run start:web
  ) else (
    echo [OK] Demarrage Vite preview ^(%TARGET_URL%^)...
    call npm --workspace=apps/web run preview
  )
)

popd >nul 2>&1
exit /b 0

:CheckPort
set "%~2="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%~1 .*LISTENING" 2^>nul') do (
  set "%~2=%%P"
  goto :eof
)
goto :eof
