#!/usr/bin/env bash
# REACH-13 (PAGES-SYSTEM): cột CTR và giữ chân của bảng video trang Kênh chỉ hiện số khi snapshot insights có số; đếm video thật trên DB prod (chỉ đọc) có đủ CTR và giữ chân phút 2.
# ĐIỀU KIỆN: src/app/studio/analytics/video-table.tsx:CtrCell
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-13.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-13.mts
