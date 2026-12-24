#!/usr/bin/env bash
# REACH-30 (UI-VIDEOS): video thuộc kênh đã dừng, được gập thành một dòng; đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/videos/hub-model.ts:106
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-30.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-30.mts
