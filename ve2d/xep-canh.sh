#!/usr/bin/env bash
# xep-canh.sh: xếp cảnh AI chọn thành lệnh vẽ, vẽ thử mọi cảnh rồi cất dữ liệu cho 16 máy.
set -euo pipefail
bash lay-kho.sh
node xep.js
bash kiem-canh.sh "$(jq -r .het moc.json)"
tar czf "du-lieu-$EPISODE_KEY.tgz" env.json phu-de.ass moc.json canh6.js canh9.js
gh release upload "$TAG" "du-lieu-$EPISODE_KEY.tgz" --clobber
