# Independent review — DIRECTOR-RESUME

- review_version: 2
- branch: feat-DIRECTOR-RESUME
- commit_reviewed: 1b9e6bc08bd77b607beb0d3a93ce6190fcddf0d3
- reviewer: reviewui (independent reviewer)

## Checklist

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | Reviewed | Retries use a per-video request identity. Geographical repair preserves 3D and reports all outstanding scenes. Invalid checkpoint handling rechecked below. |
| Security | Reviewed | Database values are parameterized; provider output is parsed against storyboard schema. No new public route. |
| Performance | Reviewed | One indexed key per video and prompt revision. Concurrent first requests may both spend model tokens but commit and subsequently reuse the same winner. Relevant settings readers are scoped to source keys. |
| Clean Code | Reviewed | Compare the actual resolved prompts and keep persistence in the render pipeline. Director prompt generation and lookup have separate responsibilities. |
| Dependency | Reviewed | Uses existing crypto, DB and validation dependencies. |
| Pattern vetting | Reviewed | app_settings supports key-based JSON reads and atomic uniqueness; channel enumeration filters DB keys before transporting potentially large values. |
| Engineering judgment | Reviewed | Stable revision digest and unique insert avoid inconsistent plans, though they do not implement cross-worker singleflight. |
| Distributed architecture | Reviewed | The persisted winner is re-read after a conflict. Research and Director record under the original video context. The aggregate error blocks rendering. |
| Kiến trúc DI & control flow | Reviewed | Director resolves prompt once, passes it to generation and checkpoint lookup, then records original reported model. Terrain repair collects all unusable routes before raising one error. |
| Tuân bảng quy tắc (rule id) | Reviewed | RV-POLICY-IN-ADAPTER, RV-POLICY-SHAPE, RV-REUSE, RV-OVERENGINEER, RV-NAME-MEANING, RV-SECURITY, RV-PERF, RV-TEST-QUALITY and RV-EDGE-CASES checked against changed runtime functions. |
| Tests | Reviewed | Seven focused suites pass 75 cases after correction of an earlier failing log-count assertion. |
| Live | Not run by reviewer | Independent review ran focused tests; no production video, DB or provider calls were started during review. |

## Edge cases

Consider a repeated request, two concurrent first writers, a changed system lesson or QC note, a malformed stored result, multiple unresolved scenes, missing coordinates inside a route and existing legacy YouTube/WebSub setting keys.

## Findings

- [major] pipeline/history-render.ts:185 — changed Director lessons not included in cache identity and QC changes not included in generation — status: fixed
- [major] src/lib/youtube.ts:101 — channel listing transports stored storyboard JSON for unrelated videos — status: fixed
- [major] pipeline/director-checkpoint.ts:23 — empty stored storyboard can poison subsequent attempts — status: fixed
- [minor] pipeline/terrain-research.test.ts:16 — changed progress logs broke an exact-count assertion — status: fixed

## Lessons

- No matching repository lessons.

## Verdict

verdict: approved
