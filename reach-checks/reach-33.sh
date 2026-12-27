#!/usr/bin/env bash
# REACH-33 (RENDER-PROGRESS): video Chuyện đời radio đang chờ vẽ, đang dựng hoặc dựng lỗi không còn bản cũ hiện màn tiến độ; đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/videos/[id]/workbench/render-progress-view.ts:154
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-33.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-33.mts
