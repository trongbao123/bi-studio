# Render stability

- brief_version: 3

Recorded after the real export test expanded this repair to medium scope.

## 1. Contract
AC-1. A queued unpublished history video with no active legacy edit can progress when the series buffer is full.
AC-2. A heartbeat received after the recovery scan protects the live renderer from requeue.
AC-3. A selected Gemini project reaches its OAuth child process and a project setup error remains readable.
AC-4. Short exports produce a decodable H.264/AAC file. Long exports retain their size budget.

## 2. Reuse
Use the history worker's existing queue selector, the existing Studio secret loader and provider allowlist, and the shared release bitrate calculation.

## 3. Algorithm & data structure
- Phương án A: Check each stale candidate against its heartbeat cutoff in a single conditional update.
- Phương án B: Requeue IDs from an earlier read, exposing active workers to a race.
Chọn: A. One update handles the small number of active jobs and evaluates current row state.
Evidence: pipeline/daily.ts:requeueStuck

## 4. Architecture & pattern
- Phương án A: Route project configuration through existing provider settings, and bound bitrate in the common encoder budget.
- Phương án B: Override environment and FFmpeg arguments separately at each invocation.
Chọn: A. The runner, Studio and manual checks share the same behavior.
Evidence: src/lib/ai/cli.ts:buildCommand · pipeline/release.ts:shrinkBitrate
Symbol mới: MAX_RELEASE_VIDEO_BPS holds the release encoding ceiling.

## 5. Performance & scale
The dispatcher examines the series rows already fetched. Requeue adds one cutoff per stale candidate. Existing lease and publication guards still apply. Terrain checkpoints avoid rebuilding frames.

## 6. Scope
- .github/workflows/ai-check.yml
- .github/workflows/daily.yml
- .github/workflows/render.yml
- pipeline/daily.test.ts
- pipeline/daily.ts
- pipeline/history-finish.test.ts
- pipeline/manual-source.ts
- pipeline/release-tts.test.ts
- pipeline/release.ts
- pipeline/three-render.test.ts
- src/app/studio/route-types.test.ts
- src/lib/ai/cli.test.ts
- src/lib/ai/cli.ts
- src/lib/secret-keys.ts
- src/lib/secrets.test.ts
- src/lib/secrets.ts

File mới:
- .devkit/design/fix/render-stability.md — captures task decisions; không gộp vào README vì devkit resolves the task-specific brief by branch.
- .devkit/reviews/fix/render-stability.md — records independent findings; không gộp vào design brief vì the review gate consumes its own evidence.
- src/lib/secrets.test.ts — checks DB_URL-only worker credential lookup; không gộp vào src/lib/ai/cli.test.ts vì the database loader and command builder have different mocking boundaries.

## 7. Risk & verification
The application must retain held videos for owner review. Only the Gemini child receives its project ID. Independently inspect worker routing, run the complete unit suite, typecheck, and export the local terrain scene twice. Compare H.264 and AAC streams using ffprobe. The Windows test path assertion still checks the same Chrome priority using the platform path separator. Production credentials and a live full-length render require separate verification.
