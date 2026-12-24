#!/usr/bin/env bash
# REACH-31 (UI-VIDEOS): video đang chờ trình duyệt vẽ ảnh hoặc viết chữ, khung chi tiết hiện lời chỉ việc; đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/videos/video-panel.tsx:113
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-31.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-31.mts
