#!/usr/bin/env bash
# tai-ffmpeg.sh: tải sẵn gói ffmpeg, cắt và thử lại khi kho gói treo (từng treo 939 giây ở một máy).
# Chỉ TẢI trong giới hạn thời gian, không cài: cắt ngang lúc cài sẽ hỏng dpkg. Bước setup-ffmpeg cài từ gói đã tải.
set -uo pipefail
limit_seconds=${LIMIT_SECONDS:-60}
for attempt in 1 2 3 4; do
  if sudo timeout -k 5 "$limit_seconds" apt-get update -qq \
    && sudo timeout -k 5 "$limit_seconds" apt-get install -y -qq --download-only --no-install-recommends ffmpeg; then
    echo "Tải xong ở lần $attempt"
    exit 0
  fi
  echo "Lần $attempt quá $limit_seconds giây hoặc lỗi, thử lại"
done
echo "Không tải được ffmpeg sau 4 lần"
exit 1
