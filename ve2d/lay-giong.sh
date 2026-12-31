#!/usr/bin/env bash
# lay-giong.sh: lấy bản giọng đã ghép; chưa có thì ghép từ các khúc của 8 máy rồi cất lên release của tập.
set -euo pipefail
archive="am-thanh-$EPISODE_KEY.tgz"
if bash co-file.sh "$archive"; then
  gh release download "$TAG" -p "$archive" --clobber
  tar xzf "$archive"
  exit 0
fi
python3 -m venv "$RUNNER_TEMP/am"
"$RUNNER_TEMP/am/bin/pip" install -q --disable-pip-version-check numpy==2.2.6 soundfile==0.13.1
gh release download "$TAG" -p "ke-hoach-$EPISODE_KEY.json" -p "giong-$EPISODE_KEY-*.tgz" --clobber
mkdir -p khuc
for part in giong-"$EPISODE_KEY"-*.tgz; do tar xzf "$part" -C khuc; done
"$RUNNER_TEMP/am/bin/python" ghep-giong.py "ke-hoach-$EPISODE_KEY.json" khuc
tar czf "$archive" giong.flac phu-de.ass env.json moc.json
gh release upload "$TAG" "$archive" --clobber
