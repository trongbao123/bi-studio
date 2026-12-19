#!/usr/bin/env bash
# REACH-1 (UI-FLOW): bảng Truyện / Hôm nay chỉ hiện chương của 2 kênh đang chạy (chuyen-doi, lich-su) và phải có chương thật trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/story-flow/board.ts:82
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-1.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-1.mts
