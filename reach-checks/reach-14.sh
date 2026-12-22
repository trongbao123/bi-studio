#!/usr/bin/env bash
# REACH-14 (STUDIO-AGENTS): ít nhất một vai chính ở trạng thái Lỗi/cần xử lý (lượt hoàn tất gần nhất failed hoặc returned); đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/crew/team-model.ts:roleStatus + src/lib/crew/team-model.ts:buildTeamView
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-14.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-14.mts
