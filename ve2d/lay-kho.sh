#!/usr/bin/env bash
# lay-kho.sh: tải kho nét vẽ, nền, phông và nhạc dùng chung từ release nháp trinh-tham-kho, kiểm đúng bản đã đo.
set -euo pipefail
gh release download trinh-tham-kho -p kho-2.tgz --clobber
sha256sum --check --quiet kho/kho.sha256
tar xzf kho-2.tgz
mkdir -p font thu
cp ../pipeline/fonts/BeVietnamPro-Bold.ttf font/
