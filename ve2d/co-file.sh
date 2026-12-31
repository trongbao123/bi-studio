#!/usr/bin/env bash
# co-file.sh <tên file>…: thoát 0 khi release của tập đã có ít nhất một file trong danh sách.
set -euo pipefail
names=$(gh release view "$TAG" --json assets --jq '.assets[].name')
for name in "$@"; do
  if grep -qxF -- "$name" <<<"$names"; then exit 0; fi
done
exit 1
