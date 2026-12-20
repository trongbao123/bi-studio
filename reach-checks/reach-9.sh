#!/usr/bin/env bash
# REACH-9 (VIDEO-TIMELINE): trang /videos/[id] chỉ hiện khung hình thật khi video có meta.storyboard khớp asset long.mp4; đếm video như vậy trên DB prod (chỉ đọc).
# ĐIỀU KIỆN: src/app/videos/[id]/timeline/timeline-data.ts:97 (isIndexCurrent: index.sourceAssetId === longAssetId) + src/lib/storyboard/segments.ts:timelineCells
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-9.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-9.mts
