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
  node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3952 >"$fixture_output/server.log" 2>&1 &
fixture_pid=$!
cleanup() {
  kill "$fixture_pid" 2>/dev/null || true
  wait "$fixture_pid" 2>/dev/null || true
  rm -rf "$fixture_output"
}
trap cleanup EXIT
for attempt in $(seq 1 40); do
  curl --silent --fail --max-time 15 --user replay:local-rca-fixture \
    http://127.0.0.1:3952/studio >"$fixture_output/studio.html" && break
  sleep 1
done
grep -F 'Điều phối sản xuất' "$fixture_output/studio.html" >/dev/null || { tail -25 "$fixture_output/server.log"; exit 2; }
node <<'JS'
const { chromium } = require("playwright-core");
(async () => {
  const chromiumPath = process.env.STUDIO_REPLAY_CHROME;
  if (!chromiumPath) throw new Error("Set STUDIO_REPLAY_CHROME to local Chromium");
  const browser = await chromium.launch({ executablePath: chromiumPath });
  try {
    const page = await browser.newPage({ extraHTTPHeaders: { Authorization: "Basic " + Buffer.from("replay:local-rca-fixture").toString("base64") } });
    await page.goto("http://127.0.0.1:3952/studio", { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Nút thắt 7 ngày" }).waitFor({ timeout: 15000 });
    await page.reload({ waitUntil: "networkidle" });
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 2; });
JS
if grep -Fq 'blocking-prerender-current-time' "$fixture_output/server.log"; then
  grep -A6 -B1 'blocking-prerender-current-time' "$fixture_output/server.log"
  exit 1
fi
echo "The runtime reports no pre-render wall-clock diagnostic."
