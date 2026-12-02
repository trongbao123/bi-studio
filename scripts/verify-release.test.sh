#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
source_repo="$fixture/source"
git init -q -b main "$source_repo"
git -C "$source_repo" config user.email test@example.test
git -C "$source_repo" config user.name Fixture
printf '%s\n' 'base' > "$source_repo/source.ts"
git -C "$source_repo" add .
git -C "$source_repo" commit -qm base
base=$(git -C "$source_repo" rev-parse HEAD)
git -C "$source_repo" switch -qc feat/CREW-resume
printf '%s\n' 'candidate' > "$source_repo/source.ts"
git -C "$source_repo" commit -qam candidate
candidate=$(git -C "$source_repo" rev-parse HEAD)
git -C "$source_repo" switch -q main
git -C "$source_repo" worktree add --quiet "$fixture/linked-source" feat/CREW-resume
source_repo="$fixture/linked-source"

mkdir -p "$source_repo/.devkit/failures/feat" "$source_repo/.devkit/rca/feat" "$fixture/bin"
printf 'existing F2 record\n' > "$source_repo/.devkit/failures/feat/CREW-resume.log"
printf 'existing RCA\n' > "$source_repo/.devkit/rca/feat/CREW-resume-1.md"
cp "$repo_root/scripts/verify-release.sh" "$fixture/verify-release.sh"

cat > "$fixture/bin/pnpm" <<'INSTALL'
#!/usr/bin/env bash
test "$*" = 'install --frozen-lockfile'
INSTALL
chmod +x "$fixture/bin/pnpm"

cat > "$fixture/verify.sh" <<'VERIFY'
#!/usr/bin/env bash
set -euo pipefail
test "$1" = large
test "$(git rev-parse HEAD)" = "$EXPECTED_CANDIDATE"
test "$(git branch --show-current)" = feat/CREW-resume
test "$(git merge-base HEAD "$DEVKIT_BASE_REF")" = "$EXPECTED_BASE"
test "$(cat .devkit/failures/feat/CREW-resume.log)" = 'existing F2 record'
test "$(cat .devkit/rca/feat/CREW-resume-1.md)" = 'existing RCA'
printf '%s\n' '<<<<<<< concurrent merge' > "$SOURCE_REPO/source.ts"
git -C "$SOURCE_REPO" commit -qam 'concurrent source change'
test "$(cat source.ts)" = candidate
test "$(git rev-parse HEAD)" = "$EXPECTED_CANDIDATE"
printf 'snapshot evidence\n' >> .devkit/failures/feat/CREW-resume.log
printf 'verification output\n'
exit 42
VERIFY

set +e
output=$(cd "$source_repo" && PATH="$fixture/bin:$PATH" TMPDIR="$fixture" SOURCE_REPO="$source_repo" \
  EXPECTED_CANDIDATE="$candidate" EXPECTED_BASE="$base" DEVKIT_BASE_REF="$base" \
  DEVKIT_SCRIPTS_DIR="$fixture" bash "$fixture/verify-release.sh" large 2>&1)
status=$?
set -e
if [[ "$status" != 42 ]]; then
  printf '%s\n' "$output" >&2
  printf 'expected the canonical verification exit code, received %s\n' "$status" >&2
  exit 1
fi
snapshot=$(printf '%s\n' "$output" | sed -n 's/^Snapshot: //p')
test -n "$snapshot"
grep -qx 'verification output' "$snapshot.log"
grep -q 'Source checkout changed to' "$snapshot.log"
test "$(git -C "$snapshot" rev-parse HEAD)" = "$candidate"
grep -qx 'existing F2 record' "$snapshot/.devkit/failures/feat/CREW-resume.log"
grep -qx 'snapshot evidence' "$snapshot/.devkit/failures/feat/CREW-resume.log"
grep -qx 'existing F2 record' "$source_repo/.devkit/failures/feat/CREW-resume.log"
test "$(git -C "$source_repo" rev-parse HEAD)" != "$candidate"
printf 'Frozen checkout and gate evidence preserved across concurrent source change.\n'
