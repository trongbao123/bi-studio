#!/usr/bin/env bash
# REACH-10 (SEO-RIVAL): mô tả chuyện đời chỉ giữ mục lục khi có >=3 mốc, mốc đầu 0:00 và mọi mốc có tên thật; đếm mô tả video chuyện đời thật trên DB prod (chỉ đọc) còn giữ mục lục theo luật đó.
# ĐIỀU KIỆN: src/lib/story/life-seo.ts:publishableChapterLines (LIFE_MIN_CHAPTERS mốc, mốc đầu 0:00, không nhãn "Phần N") + src/lib/story/life-publication-meta.ts:lifeTimestampLines (nhãn dấu vết sản xuất thành "Phần N")
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-10.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-10.mts
