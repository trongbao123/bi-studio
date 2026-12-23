#!/usr/bin/env bash
# REACH-19 (WEB-TEXT): video chuyện đời xếp hàng sẽ làm tiêu đề/mô tả trên browser (công tắc web_text_jobs bật + đủ điều kiện); đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/web-text/candidate.ts:86
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-19.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-19.mts
