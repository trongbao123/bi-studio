#!/usr/bin/env bash
# REACH-10 (SEO-RIVAL): mô tả chuyện đời chỉ giữ mục lục khi có >=3 mốc, mốc đầu 0:00, mọi mốc có tên thật và mô tả sau khi chèn không vượt trần byte; đếm mô tả video chuyện đời thật trên DB prod (chỉ đọc) còn giữ mục lục theo đúng luật đó.
# ĐIỀU KIỆN: src/lib/story/life-publication-meta.ts:279
# ĐIỀU KIỆN (phụ, cùng predicate): src/lib/story/life-seo.ts:publishableChapterLines (>=3 mốc, mốc đầu 0:00, không nhãn "Phần N")
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-10.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .env.local ]]; then
  echo "BLOCKED: thiếu .env.local (DB prod chỉ đọc)"
  exit 77
fi
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-10.mts
