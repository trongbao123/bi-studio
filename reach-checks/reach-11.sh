#!/usr/bin/env bash
# REACH-11 (CHAPTER-PAGE): trang chương có chương thật ở mỗi trạng thái cần kiểm: chuyện đời có chữ, không phải chuyện đời có chữ, Held, dàn ý, đã duyệt có video (prod chỉ đọc).
# ĐIỀU KIỆN: src/lib/story/held-chapter-edit.ts:10
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-11.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-11.mts
