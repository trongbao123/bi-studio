#!/usr/bin/env bash
# lay-kho.sh: tải kho nét vẽ, nền, phông và nhạc dùng chung từ release nháp trinh-tham-kho, kiểm đúng bản đã đo.
set -euo pipefail
gh release download trinh-tham-kho -p kho.tgz --clobber
sha256sum --check --quiet kho/kho.sha256
tar xzf kho.tgz
mkdir -p font thu
cp ../pipeline/fonts/BeVietnamPro-Bold.ttf font/
