#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
assets="${QC_CPU_ASSET_DIR:-$HOME/.cache/mts-qc-cpu}"
release=b12793
repo=unsloth/Qwen3-VL-2B-Instruct-GGUF
model=Qwen3-VL-2B-Instruct-Q4_K_M.gguf
projector=mmproj-F16.gguf

if [[ ${3:-} == thumbnails && $(uname -s) == Darwin ]]; then
  exec python3 "$script_dir/../kaggle/qcvlm/cpu.py" "$1" "$2" \
    "$(command -v llama-server)" "$assets/$model" "$assets/$projector" "$assets"
fi

if [[ ${GITHUB_ACTIONS:-} == true && ! -f "$assets/.ready" ]]; then
  node "$script_dir/qc-cpu-cache.mjs" || echo "QC CPU cache restore failed; using local setup" >&2
fi
mkdir -p "$assets"
work=$(mktemp -d "$(dirname "$2")/setup-XXXXXX")
trap 'rm -r -- "$work"' EXIT
binary_dir="$assets/llama-$release"
if [[ ! -d "$binary_dir" ]]; then
  asset_url=$(curl -fsSL --retry 3 "https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/$release" |
    jq -r --arg release "$release" 'first(.assets[] | select(.name | test("^llama-" + $release + "-bin-ubuntu-x64\\.tar\\.gz$")) | .browser_download_url) // empty')
  if [[ -z "$asset_url" || "$asset_url" == null ]]; then
    echo "Missing Ubuntu x64 CPU archive URL for llama.cpp tag $release" >&2
    exit 1
  fi
  curl -fLsS --retry 3 "$asset_url" -o "$work/archive"
  mkdir "$work/binary"
  tar -xzf "$work/archive" -C "$work/binary"
  rm -- "$work/archive"
  server=$(find "$work/binary" -type f -name llama-server -print -quit)
  test -x "$server"
  mv "$work/binary" "$binary_dir"
fi

for file in "$model" "$projector"; do
  if [[ ! -s "$assets/$file" ]]; then
    curl -fLsS --retry 3 "https://huggingface.co/$repo/resolve/main/$file" -o "$work/$file"
    mv "$work/$file" "$assets/$file"
  fi
done

venv="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/mts-qc-python"
if [[ ! -f "$venv/qc-deps-v2" ]]; then
  python3 -m venv "$venv"
  "$venv/bin/python" -m pip install --disable-pip-version-check 'faster-whisper==1.2.1' 'av==18.0.0' 'pillow==11.3.0'
  touch "$venv/qc-deps-v2"
fi
server=$(find "$binary_dir" -type f -name llama-server -print -quit)
lib_dirs=$(find "$binary_dir" -name '*.so*' -printf '%h\n' | sort -u | paste -sd: -)
export LD_LIBRARY_PATH="$lib_dirs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$venv/bin/python" "$script_dir/../kaggle/qcvlm/cpu.py" "$1" "$2" \
  "$server" "$assets/$model" "$assets/$projector" "$assets"
