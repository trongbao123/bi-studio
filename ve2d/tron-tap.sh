#!/usr/bin/env bash
# tron-tap.sh: trộn giọng cả tập với nhạc nền rồi cất lên release của tập.
set -euo pipefail
bash lay-giong.sh
bash lay-kho.sh
bash tron-tieng.sh "$(jq -r .het moc.json)"
mv tieng.m4a "tieng-$EPISODE_KEY.m4a"
gh release upload "$TAG" "tieng-$EPISODE_KEY.m4a" --clobber
