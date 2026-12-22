#!/usr/bin/env bash
# REACH-1: "Giờ đẹp" có số thật trên dữ liệu prod (chỉ đọc, transaction READ ONLY, không in secret).
# ĐIỀU KIỆN: src/lib/home/best-hour.ts:60 — khung giờ VN có >= 2 video trong yt_views_first2d của hai kênh chủ lực; TOTAL = video dài đã đăng >= 3 ngày.
# NGUỒN: prod-ro
# TRUY VẤN: node reach-checks/reach-1.mjs
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  source <(grep -E '^(DB_URL|DATABASE_URL)=' .env.local)
  set +a
fi
node reach-checks/reach-1.mjs
