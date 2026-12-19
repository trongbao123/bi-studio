#!/usr/bin/env bash
# REACH-2 (UI-KENH): trang Kênh: 2 kênh đang chạy phải hiện đủ hai thanh (không mất kết nối, cả giờ xem lẫn đăng ký có số) từ snapshot kiếm tiền trên DB prod (chỉ đọc, qua loader thật của trang).
# ĐIỀU KIỆN: src/app/studio/analytics/channel-cards.tsx:179 (reconnectHref thay hai thanh) + channel-page-view.ts:401 (nhánh isDisconnected)
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-2.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-2.mts
