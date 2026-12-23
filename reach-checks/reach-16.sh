#!/usr/bin/env bash
# REACH-16 (UI-POLISH): trình sửa kịch bản notebook chỉ hiện khi chương duyệt + có hồ sơ người kể + video held chưa dựng (editableHeldChapter); đếm chương thật trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/chapters/[id]/page.tsx:172
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-16.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-16.mts
