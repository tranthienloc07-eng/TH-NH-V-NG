#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "[Thinh Vuong 3D] Kiểm tra và cài đặt thư viện..."
if [ ! -d "node_modules" ]; then
  npm install
fi

if [ ! -d "node_modules/electron" ]; then
  npm run desktop:setup
fi

echo "[Thinh Vuong 3D] Đang build giao diện..."
npm run build

echo "[Thinh Vuong 3D] Đang khởi chạy Desktop App..."
npx electron .
