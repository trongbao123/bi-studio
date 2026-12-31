#!/usr/bin/env bash
# ve-phan.sh <máy> <tổng máy>: vẽ phần hình của một máy rồi cất lên release của tập.
set -euo pipefail
gh release download "$TAG" -p "du-lieu-$EPISODE_KEY.tgz" --clobber
bash lay-kho.sh
tar xzf "du-lieu-$EPISODE_KEY.tgz"
bash dung-doan.sh "$1" "$2" "$(jq -r .het moc.json)"
tar cf "hinh-$EPISODE_KEY-$1.tar" seg
gh release upload "$TAG" "hinh-$EPISODE_KEY-$1.tar" --clobber
