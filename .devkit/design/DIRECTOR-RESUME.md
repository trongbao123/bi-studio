# Design Brief — DIRECTOR-RESUME
- branch: feat-DIRECTOR-RESUME
- brief_version: 3
- created_at: 2026-12-03T14:38:45Z

## 1. Contract
AC-1 Given a saved director request, when the same video retries, then reuse its original storyboard. AC-2 Given multiple unresolved routes, when Research completes, then record every affected scene. Changed QC instructions belong in the next Director request.

## 2. Reuse
rg located storyboardPrompt, scenesToShots and researchTerrainPlace. Reuse the existing schema, location store and crew recorder.

## 3. Algorithm & data structure
- Phương án A: Hash the effective request and index by video and revision. Verify contiguous waypoints in route order.
- Phương án B: Generate another full storyboard on every attempt. This repeats token costs and changes scene assignments.
Chọn: A — one indexed read per retry, while validation scales with the scene count.
Evidence: src/lib/story/storyboard.ts:storyboardPrompt

## 4. Architecture & pattern
- Phương án A: Keep checkpoint persistence in the pipeline and generation in the storyboard module.
- Phương án B: Cache provider responses globally, sharing unrelated video state.
Chọn: A — video-specific reuse preserves the renderer's normal retiming.
Evidence: pipeline/history-render.ts:buildHistoryVideo
Symbol mới: checkpointDirector persists the canonical generated storyboard for a video revision.

## 5. Performance & scale
Concurrent inserts converge on one stored plan. Channel listings filter by key before fetching JSON. Research deduplicates missing names within a run.

## 6. Scope
- pipeline/director-checkpoint.ts
- pipeline/director-checkpoint.test.ts
- pipeline/history-render*
- pipeline/terrain-research*
- src/lib/story/storyboard.ts
- src/lib/facebook.ts
- src/lib/youtube.ts
- src/lib/websub.ts

File mới:
- .devkit/rca/DIRECTOR-RESUME-1.md — ghi nguyên nhân; không gộp vào design vì tách bằng chứng lỗi.
- .devkit/red/DIRECTOR-RESUME-fix-3cfdf83.log — lưu test đỏ cho checkpoint; không gộp vào log trước vì khác lỗi.
- .devkit/red/DIRECTOR-RESUME.log — lưu bằng chứng hồi quy; không gộp vào review vì verify kiểm log độc lập.
- pipeline/director-checkpoint.test.ts — kiểm tra lưu và tái sử dụng storyboard; không gộp vào history-render.test.ts vì mock kho lưu trữ độc lập.
- pipeline/director-checkpoint.ts — stores per-video immutable storyboards; không gộp vào pipeline/history-render.ts vì truy cập dữ liệu tách khỏi dựng phim.
- .devkit/design/DIRECTOR-RESUME.md — ghi contract; không gộp vào review vì thiết kế có vòng đời riêng.
- .devkit/reviews/DIRECTOR-RESUME.md — lưu kết quả review; không gộp vào design vì cần đánh giá độc lập.

Non-goals: changing QC approval thresholds or publishing videos.

## 7. Risk & verification
Preserve scene boundaries and report all unresolved intervals. Keep existing route evidence assertions and check the specific repair message instead of relying on the number of logs. Test the checkpoint with conflicting inserts and changed inputs. Verify medium and independently review before deploying.
