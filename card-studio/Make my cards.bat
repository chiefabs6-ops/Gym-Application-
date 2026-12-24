@echo off
rem Put pictures in the "art" folder and double-click this, or drop pictures onto it.
cd /d "%~dp0"
set "PY="
py -3 -c "import PIL" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import PIL" >nul 2>nul && set "PY=python"
if not defined PY goto missing
%PY% make_cards.py %*
goto end
:missing
echo This needs Python with Pillow. Install Python from python.org, then run:
echo   py -m pip install pillow
:end
echo.
pause
