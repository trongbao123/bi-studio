#!/usr/bin/env bash
# REACH-3 (UI-KENH): trang Kênh: bảng video phải có ≥1 bản đăng có lượt xem trên DB prod (chỉ đọc, qua loader thật của trang).
# ĐIỀU KIỆN: src/app/studio/analytics/channel-page-view.ts:635 (filterVideoGroups, Short ẩn mặc định) + video-table.tsx:281
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-3.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-3.mts
