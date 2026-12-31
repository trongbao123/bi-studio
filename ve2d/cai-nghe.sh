#!/usr/bin/env bash
# cai-nghe.sh: cài máy nghe lại vào môi trường VieNeu. PyAV 19 bỏ tham số faster-whisper 1.2.1 đang gọi nên phải ghim 18.
set -euo pipefail
[ -x "${VIENEU_PYTHON:-}" ] || { echo "Không cài được máy đọc giọng VieNeu." >&2; exit 1; }
"$VIENEU_PYTHON" -m pip install -q --disable-pip-version-check 'faster-whisper==1.2.1' 'av==18.0.0'
