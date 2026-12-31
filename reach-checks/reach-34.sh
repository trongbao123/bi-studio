#!/usr/bin/env bash
# REACH-34 (DETECTIVE-AUTO): chương trinh thám đã duyệt trên DB thật khớp điều kiện kênh và trạng thái mà máy dựng đòi khi nhận việc; đếm chỉ đọc.
# ĐIỀU KIỆN: pipeline/detective/video-state.ts:119
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-34.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-34.mts
