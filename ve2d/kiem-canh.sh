#!/usr/bin/env bash
# kiem-canh.sh <tổng giây>: vẽ thử khung đầu, khung cuối và một khung ở mỗi cảnh bằng 4 tiến trình, chặn cảnh lỗi trước khi chia cho 16 máy.
set -euo pipefail
workers=4
node dung.js thu "0,$(jq -n "$1 - 0.05")"
pids=()
for ((worker = 0; worker < workers; worker++)); do
  node dung.js kiem 0 "$1" "$worker" "$workers" &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid"; done
