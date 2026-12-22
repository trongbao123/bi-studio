#!/usr/bin/env bash
# REACH-17 (UI-POLISH): xưởng video hiện khung 'Chưa có nguồn dựng' khi video Chuyện đời chưa có bản xuất (assets rỗng); đếm video thật trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/videos/[id]/page.tsx:80
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-17.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-17.mts
