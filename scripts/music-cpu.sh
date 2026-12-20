#!/usr/bin/env bash
set -euo pipefail
script_dir=$(cd "$(dirname "$0")" && pwd)
assets="$HOME/.cache/mts-music-cpu"
# numpy>=2 do py3langid==0.3.0 của ACE-Step yêu cầu; 2.2.6 vẫn nằm trong dải hỗ trợ của torch 2.7.1, librosa 0.11, numba, spacy 3.8.4/thinc 8.3.4.
# Không dùng Actions cache: venv + model ~11 GB vượt trần cache repo 10 GB và đẩy cache qc-cpu/vieneu ra. Runner nhà giữ nguyên thư mục này giữa các lượt.
mkdir -p "$assets"
venv="$assets/venv"
setup_version=$(sha256sum "$0" | cut -d' ' -f1)
if [[ ! -f "$assets/deps-$setup_version" ]]; then
  python3 -m venv "$venv"
  "$venv/bin/python" -m pip install --no-cache-dir --disable-pip-version-check torch==2.7.1 torchaudio==2.7.1 torchvision==0.22.1 --index-url https://download.pytorch.org/whl/cpu
  "$venv/bin/python" -m pip install --no-cache-dir --disable-pip-version-check diffusers==0.33.1 peft==0.15.2 gradio==5.25.2 huggingface-hub==0.30.2 numpy==2.2.6 safetensors==0.5.3 'git+https://github.com/ace-step/ACE-Step.git@1bee4c9f5b43e30995f8d4d33b3919197ce1bd68'
  touch "$assets/deps-$setup_version"
fi
export HF_HOME="$assets/huggingface"
export HF_HUB_DISABLE_PROGRESS_BARS=1
export CUDA_VISIBLE_DEVICES=""
export OMP_NUM_THREADS=4
export MKL_NUM_THREADS=4
"$venv/bin/python" "$script_dir/../kaggle/acestep/cpu.py" "$1" "$2"
