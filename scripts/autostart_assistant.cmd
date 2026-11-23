@echo off
rem WeFlow assistant autostart launcher.
rem Invoked by the per-user Startup shortcut/VBS after logon. Everything uses ABSOLUTE
rem paths because the logon environment does NOT inherit the WorkBuddy agent's PATH:
rem `node`, `tsx` and the project dir are all unavailable there otherwise.
rem
rem `assistant start` is idempotent: if a daemon is already alive it simply reports
rem "already running" and exits, so a stale/duplicate trigger is harmless. It also
rem spawns the daemon detached + windowsHide, so no console stays on screen.

setlocal
set "PROJ=E:\data\WorkBuddy\weflow-cli"
set "ENTRY=%PROJ%\dist\bin\weflow-cli.js"

rem Resolve node by probing candidates in priority order. The WorkBuddy-pinned path
rem embeds a version number (22.22.2-6) and breaks on upgrade, so glob the versions
rem dir for the newest node.exe first, then fall back to stable nvm / system installs.
set "NODE_EXE="
for /d %%D in ("C:\Users\leewi\.workbuddy\binaries\node\versions\*") do (
    if exist "%%D\node.exe" set "NODE_EXE=%%D\node.exe"
)
if not defined NODE_EXE if exist "C:\nvm4w\nodejs\node.exe" set "NODE_EXE=C:\nvm4w\nodejs\node.exe"
if not defined NODE_EXE if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"

if not defined NODE_EXE exit /b 1
if not exist "%ENTRY%" exit /b 2

cd /d "%PROJ%"
"%NODE_EXE%" "%ENTRY%" assistant start --yes >nul 2>&1
endlocal
exit /b 0
