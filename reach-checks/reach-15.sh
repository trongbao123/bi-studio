#!/usr/bin/env bash
# REACH-15 (STUDIO-AGENTS): vai chính có việc trong 7 ngày nên thẻ vai và hồ sơ có số liệu thật (editor vai optional/Video Artist luôn hiện theo roster); đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/crew/team-model.ts:roleStatus + src/lib/crew/team-model.ts:buildTeamView
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-15.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-15.mts
