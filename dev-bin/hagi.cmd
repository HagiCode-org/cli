@echo off
rem Development launcher for hagi: runs the CLI from this checkout source with tsx. Not part of any package.
set "HAGI_ROOT=%~dp0.."
if not exist "%HAGI_ROOT%\node_modules\.bin\tsx.cmd" (
  echo hagi (source launcher): dependencies are not installed in %HAGI_ROOT%. Run pnpm install there. 1>&2
  exit /b 127
)
call "%HAGI_ROOT%\node_modules\.bin\tsx.cmd" "%HAGI_ROOT%\src\cli.ts" %*
exit /b %ERRORLEVEL%
