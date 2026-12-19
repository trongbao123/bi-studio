#!/usr/bin/env bash
# REACH-2 (UI-KENH): trang Kênh: 2 kênh đang chạy phải có số giờ xem hoặc người đăng ký từ snapshot kiếm tiền trên DB prod (chỉ đọc, qua loader thật của trang).
# ĐIỀU KIỆN: src/app/studio/analytics/channel-page-model.ts:231
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-2.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-2.mts
