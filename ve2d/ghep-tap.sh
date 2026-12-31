#!/usr/bin/env bash
# ghep-tap.sh <số đoạn hình>: nối hình của 16 máy với tiếng thành long.mp4, kèm dữ liệu để viết chữ và vẽ bìa.
set -euo pipefail
gh release download "$TAG" -p "hinh-$EPISODE_KEY-*.tar" -p "tieng-$EPISODE_KEY.m4a" -p "du-lieu-$EPISODE_KEY.tgz" --clobber
bash lay-kho.sh
tar xzf "du-lieu-$EPISODE_KEY.tgz"
for part in hinh-"$EPISODE_KEY"-*.tar; do tar xf "$part"; done
mv "tieng-$EPISODE_KEY.m4a" tieng.m4a
bash ghep.sh "$1" "$(jq -r .het moc.json)"
mv video.mp4 long.mp4
