#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
export HOME="$work" PATH="$work:$PATH" GITHUB_ACTIONS=false

# Stop setup at the archive download and record the URL it would fetch.
cat > "$work/curl" <<'MOCK'
#!/usr/bin/env bash
if [[ $4 == https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b12793 ]]; then
  cat "$HOME/release.json"
  exit 0
fi
echo "$4" >> "$HOME/downloads"
exit 22
MOCK
chmod +x "$work/curl"

cpu=llama-b12793-bin-ubuntu-x64.tar.gz
variants=(ubuntu-vulkan-x64 ubuntu-openvino-2026.5-x64 ubuntu-cuda-12.8-x64 ubuntu-arm64)
names=()
for variant in "${variants[@]}"; do
  names+=("llama-b12793-bin-$variant.tar.gz")
done

check_setup() {
  jq -n --args '{assets: [$ARGS.positional[] | {name: ., browser_download_url: ("https://fixture.invalid/" + .)}]}' "$@" > "$work/release.json"
  if bash "$script_dir/qc-cpu.sh" manifest "$work/checkpoint" 2>"$work/error"; then
    exit 1
  fi
}

check_setup "${names[@]}"
test ! -e "$work/downloads"
grep -q 'b12793' "$work/error"
check_setup "${names[@]}" "$cpu"
test "$(cat "$work/downloads")" = "https://fixture.invalid/$cpu"
