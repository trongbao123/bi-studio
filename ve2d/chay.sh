#!/usr/bin/env bash
# chay.sh <tên máy> <tên bước> <lệnh…>: chạy lệnh, hỏng thì cất lý do lên release của tập cho job cuối đọc.
# Lỗi chi tiết chỉ vào release nháp: log Actions của repo công khai nên không in stderr ra.
set -uo pipefail
machine=$1 step=$2
shift 2
errors=$(mktemp)
if "$@" 2>"$errors"; then
  exit 0
fi
report="loi-$GITHUB_RUN_ID-$machine.txt"
{ echo "$step"; tail -c 600 "$errors"; } >"$report"
gh release upload "$TAG" "$report" --clobber || echo "Chưa cất được lý do lên release"
echo "Bước $step hỏng, lý do ghi ở trang video"
exit 1
