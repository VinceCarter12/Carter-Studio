@echo off
rem Second copy for testing beside the main one (5190): http://127.0.0.1:5191/app/
set DQ_PORT=5191
set DQ_LIVE=5196
set DQ_OAUTH=5197
call "%~dp0dev-dynamiq.cmd"
