#!/usr/bin/env bash
# tai-ffmpeg.sh: tải sẵn gói ffmpeg, cắt và thử lại khi kho gói treo (từng treo 939 giây ở một máy).
# Chỉ TẢI trong giới hạn thời gian, không cài: cắt ngang lúc cài sẽ hỏng dpkg. Bước setup-ffmpeg cài từ gói đã tải.
set -uo pipefail
limit_seconds=${LIMIT_SECONDS:-60}
mirrors=${MIRROR_FILE:-/etc/apt/apt-mirrors.txt}
for attempt in 1 2 3 4; do
  # Kho gói gần máy GitHub có lúc treo cả 4 lần (01/01/2027): từ lần 3 đổi sang kho gốc và chờ lâu gấp đôi.
  if [ "$attempt" = 3 ]; then
    limit_seconds=$((limit_seconds * 2))
    if [ -f "$mirrors" ]; then echo "http://archive.ubuntu.com/ubuntu/" | sudo tee "$mirrors" >/dev/null; fi
  fi
  if sudo timeout -k 5 "$limit_seconds" apt-get update -qq \
    && sudo timeout -k 5 "$limit_seconds" apt-get install -y -qq --download-only --no-install-recommends ffmpeg; then
    echo "Tải xong ở lần $attempt"
    exit 0
  fi
  echo "Lần $attempt quá $limit_seconds giây hoặc lỗi, thử lại"
done
echo "Không tải được ffmpeg sau 4 lần"
exit 1
