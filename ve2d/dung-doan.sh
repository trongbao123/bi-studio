#!/usr/bin/env bash
# dung-doan.sh <máy> <tổng máy> <tổng giây>: dựng phần hình của một máy bằng 4 tiến trình song song.
set -euo pipefail
machine_index=$1 machine_count=$2 total_seconds=$3 workers=4
pids=()
for ((worker = 0; worker < workers; worker++)); do
  node dung.js dung $((machine_index * workers + worker)) $((machine_count * workers)) 0 "$total_seconds" &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid"; done
