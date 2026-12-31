#!/usr/bin/env bash
# Test khâu ghép: đủ đoạn thì ra video; thiếu đoạn hoặc thiếu khung thì báo lỗi và dữ liệu gốc giữ nguyên.
set -uo pipefail
command -v python3 >/dev/null || { python3() { python "$@"; }; export -f python3; }
script_dir=$(cd "$(dirname "$0")/.." && pwd)
work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT
cd "$work_dir" && mkdir seg
for part in 0 1; do ffmpeg -v error -f lavfi -i "color=c=red:s=64x36:r=24:d=1" -c:v libx264 "seg/0-0$part.mp4"; done
ffmpeg -v error -f lavfi -i "sine=d=2" -c:a aac tieng.m4a
failed=0
expect_exit() { # <mã mong đợi> <tên ca> <số đoạn> <tổng giây>
  bash "$script_dir/ghep.sh" "$3" "$4" >/dev/null 2>&1; local actual=$?
  if [ "$actual" = "$1" ]; then echo "ok   $2"; else echo "SAI  $2 (mã $actual)"; failed=1; fi
}
before=$(sha256sum seg/* tieng.m4a)
expect_exit 0 "đủ đoạn, đủ khung" 2 2
video_before=$(sha256sum video.mp4)
expect_exit 1 "thiếu đoạn" 3 2
if [ "$video_before" = "$(sha256sum video.mp4)" ]; then echo "ok   video cũ giữ nguyên khi thiếu đoạn"; else echo "SAI  video cũ bị đổi"; failed=1; fi
expect_exit 1 "thiếu khung" 2 5
if [ "$before" = "$(sha256sum seg/* tieng.m4a)" ]; then echo "ok   dữ liệu gốc giữ nguyên"; else echo "SAI  dữ liệu gốc bị đổi"; failed=1; fi
exit $failed
