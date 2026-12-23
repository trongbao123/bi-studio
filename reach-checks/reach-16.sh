#!/usr/bin/env bash
# REACH-16 (META-GATE-HOLD): video chưa lên YouTube có meta.metadataIssues (held + cảnh báo trước khi đăng); đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: pipeline/life-meta-hold.ts:39
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-16.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-16.mts
