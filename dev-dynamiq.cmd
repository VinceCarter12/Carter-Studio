@echo off
rem Carter Studio, by Carter. Internal build on Carter Studio 3.3.7 (AGPL, internal use only).
rem Dev server on 5190 (the installed Carter Studio keeps 5180). Telemetry off.
set DO_NOT_TRACK=1
set COZYCLAY_TELEMETRY=off
rem A second copy (for testing) can run beside it: set DQ_PORT=5191, DQ_LIVE=5196, DQ_OAUTH=5197 first.
if "%DQ_PORT%"=="" set DQ_PORT=5190
if "%DQ_LIVE%"=="" set DQ_LIVE=5194
if "%DQ_OAUTH%"=="" set DQ_OAUTH=5195
set COZYCLAY_LIVE_PORT=%DQ_LIVE%
set COZYCLAY_OAUTH_PORT=%DQ_OAUTH%
rem Reference page videos, frames and notes live with the other references.
set "DYNAMIQ_REFERENCE_DIR=%~dp0..\Ai generated image (storage)\Reference Board"
cd /d "%~dp0"
node tools\dev-full.mjs --host 127.0.0.1 --port %DQ_PORT%
