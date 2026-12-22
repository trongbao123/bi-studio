#!/usr/bin/env bash
# REACH-14 (STUDIO-AGENTS): ít nhất một vai chính ở trạng thái Lỗi/cần xử lý (lượt xong gần nhất trong 7 ngày failed hoặc returned); đếm trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/lib/crew/workforce-query.ts:59 (outcomeByRole: finished_at 7 ngày, status done/returned/failed, mới nhất theo finished_at) → src/lib/crew/team-model.ts:roleStatus (failed/returned = Lỗi)
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-14.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-14.mts
