#!/usr/bin/env bash
# Gom video đối thủ view cao, đo phụ đề và nạp mẫu cho AI (chạy tay trên máy local).
# Dùng: scripts/rival-refresh.sh [--dry-run]   |   hoàn tác: pnpm lifereference:rivals-undo
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

exec pnpm -C "$ROOT" lifereference:rivals -- "$@"
