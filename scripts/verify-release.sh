#!/usr/bin/env bash
# The snapshot path and its Devkit artifacts are retained for inspection after verification.
set -euo pipefail

tier=${1:-large}
source_root=$(git rev-parse --show-toplevel)
candidate=$(git -C "$source_root" rev-parse HEAD)
branch=$(git -C "$source_root" symbolic-ref --quiet --short HEAD) || {
  printf 'Release verification requires a named branch for Devkit evidence.\n' >&2
  exit 1
}
base=$(git -C "$source_root" rev-parse --verify "${DEVKIT_BASE_REF:-origin/main}^{commit}")
scripts_dir=${DEVKIT_SCRIPTS_DIR:-"$HOME/.claude/devkit-global/plugins/devkit-core/scripts"}
verify_script=$(cd "$scripts_dir" && pwd)/verify.sh
test -f "$verify_script"

snapshot=$(mktemp -d "${TMPDIR:-/tmp}/maton-verify.XXXXXXXX")
printf 'Snapshot: %s\nCandidate: %s (%s)\nBase: %s\n' "$snapshot" "$candidate" "$branch" "$base"
git clone --quiet --local --no-checkout "$source_root" "$snapshot"
git -C "$snapshot" checkout --quiet -B "$branch" "$candidate"
if [[ -d "$source_root/.devkit" ]]; then
  cp -R "$source_root/.devkit" "$snapshot/"
fi

transcript="$snapshot.log"
printf 'Transcript: %s\n' "$transcript"
status=0
(
  cd "$snapshot"
  pnpm install --frozen-lockfile || exit $?
  DEVKIT_BASE_REF="$base" bash "$verify_script" "$tier"
) 2>&1 | tee "$transcript" || status=$?
source_head=$(git -C "$source_root" rev-parse HEAD 2>/dev/null || printf unknown)
if [[ "$source_head" != "$candidate" ]]; then
  printf 'Source checkout changed to %s during snapshot verification.\n' "$source_head" | tee -a "$transcript"
fi
exit "$status"
