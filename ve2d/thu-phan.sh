#!/usr/bin/env bash
# thu-phan.sh <máy> <tổng máy>: thu và nghe lại phần khúc của một máy rồi cất lên release của tập.
set -euo pipefail
bash cai-nghe.sh
gh release download "$TAG" -p "ke-hoach-$EPISODE_KEY.json" --clobber
"$VIENEU_PYTHON" thu-giong.py "ke-hoach-$EPISODE_KEY.json" "$1" "$2" khuc
tar czf "giong-$EPISODE_KEY-$1.tgz" -C khuc .
gh release upload "$TAG" "giong-$EPISODE_KEY-$1.tgz" --clobber
