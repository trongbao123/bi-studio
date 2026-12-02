#!/usr/bin/env bash
# Run explicitly against an isolated PostgreSQL fixture with a visible running job and no completed samples.
set -euo pipefail
: "${STUDIO_REPLAY_DB_URL:?Set STUDIO_REPLAY_DB_URL to the isolated PostgreSQL fixture}"
case "$STUDIO_REPLAY_DB_URL" in
  postgresql://*@localhost:*/studio_command_replay) ;;
  *) echo "This replay requires the loopback studio_command_replay database" >&2; exit 2 ;;
esac
fixture_output=$(mktemp -d)
DB_URL="$STUDIO_REPLAY_DB_URL" ADMIN_USER=replay ADMIN_PASSWORD=local-rca-fixture NEXT_PUBLIC_AMBIENT=off \
  node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3951 >"$fixture_output/server.log" 2>&1 &
fixture_pid=$!
cleanup() {
  kill "$fixture_pid" 2>/dev/null || true
  wait "$fixture_pid" 2>/dev/null || true
  rm -rf "$fixture_output"
}
trap cleanup EXIT
for attempt in $(seq 1 40); do
  curl --silent --fail --max-time 15 --user replay:local-rca-fixture \
    http://127.0.0.1:3951/studio >"$fixture_output/studio.html" && break
  sleep 1
done
grep -F 'Điều phối sản xuất' "$fixture_output/studio.html" >/dev/null || { tail -25 "$fixture_output/server.log"; exit 2; }
if ! grep -Fq 'Chưa có số liệu thời gian.' "$fixture_output/studio.html"; then
  echo "An unfinished job was displayed as the measured bottleneck."
  grep -o 'Vai có tổng thời gian cao nhất[^<]*' "$fixture_output/studio.html" | head -1 || true
  exit 1
fi
echo "No measured bottleneck is shown for running-only work."
