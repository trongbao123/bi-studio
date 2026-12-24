#!/usr/bin/env bash
# REACH-32 (UI-MONITOR): video đang làm hiện dòng dải chặng trên trang Tình trạng; đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/studio/monitor/build-monitor-board.ts:95
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-32.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-32.mts
