#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

PYTHON_BIN="${PYTHON_BIN:-python3}"
if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
  echo "Python 3 chưa được cài đặt. Cài python3 rồi chạy lại script này." >&2
  exit 1
fi

echo "Đang cài đặt thư viện OpenCV + NumPy cho chấm phiếu OMR truyền thống (không dùng AI)..."
"$PYTHON_BIN" -m pip install --upgrade pip
"$PYTHON_BIN" -m pip install -r tools/requirements-omr.txt
"$PYTHON_BIN" -c "import cv2, numpy; print('OMR OK - OpenCV:', cv2.__version__, 'NumPy:', numpy.__version__)"
