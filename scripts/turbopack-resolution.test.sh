#!/usr/bin/env bash
# Smoke test the actual production compiler's dependency resolution in the current checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm exec next build
