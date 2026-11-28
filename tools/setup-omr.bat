@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0\.."

where python >nul 2>nul
if errorlevel 1 (
  echo Chua cai Python 3. Tai tai https://www.python.org/downloads/ roi chay lai.
  pause
  exit /b 1
)

echo Dang cai dat thu vien OpenCV + NumPy cho cham phieu OMR (khong dung AI)...
python -m pip install --upgrade pip
python -m pip install -r tools\requirements-omr.txt
if errorlevel 1 (
  echo Cai dat that bai. Kiem tra ket noi mang hoac quyen truy cap.
  pause
  exit /b 1
)

python -c "import cv2, numpy; print('OMR OK - OpenCV:', cv2.__version__, 'NumPy:', numpy.__version__)"
pause
