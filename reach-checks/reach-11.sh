#!/usr/bin/env bash
# REACH-11 (PAGES-STORIES): thẻ Kệ và KPI trang bộ chỉ hiện lượt xem/CTR/giữ chân khi snapshot insights có số; đếm số bộ truyện thật trên DB prod (chỉ đọc) có ít nhất một video đã có lượt xem trong snapshot.
# ĐIỀU KIỆN: src/app/stories/shelf-card.tsx:108
# ĐIỀU KIỆN (phụ, cùng predicate): src/app/stories/shelf-view.ts:insightsBySeries (bộ có >=1 video có `views`)
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-11.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-11.mts
