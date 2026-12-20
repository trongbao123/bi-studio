#!/usr/bin/env bash
# REACH-8 (WEB-ARTIST): video #10100 phải có hàng vẽ `web_artist:10100:*` trên DB prod (chỉ đọc), và tiến độ "Chờ vẽ ảnh x/N" của UI khớp số hàng đó.
# ĐIỀU KIỆN: src/lib/story-flow/flow.ts:244 (flowForRendering: UI "Chờ vẽ ảnh x/N" chỉ hiện khi video.webArt có done < total) + src/lib/web-artist/queue.ts:230 (webArtProgressForDisplay: chỉ có tiến độ khi web đứng đầu image_routing)
# NGUỒN: prod-ro
# TRUY VẤN: pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-8.mts
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -f .env.local ]] || { echo "thiếu .env.local (DB prod chỉ đọc)" >&2; exit 77; }
pnpm exec tsx --env-file=.env.local --tsconfig tsconfig.json reach-checks/reach-8.mts
