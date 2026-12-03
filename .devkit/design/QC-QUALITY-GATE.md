# Design Brief — QC-QUALITY-GATE

- branch: fix-QC-QUALITY-GATE
- created_at: 2026-12-03T10:15:01Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

This is the retrospective design record for promotion of the task to large. It was written after implementation. The initial test-only commit is 415c8a8. The red log records the later replay time on that exact commit. Neither artifact attests to a large-tier PLAN gate before BUILD.

## 1. Contract

The owner requires editorial and technical QC of the delivered film, with failed work routed to production. Policies determine whether a passed film additionally needs human approval.
AC-1. Given missing coverage, an unknown score, a major defect, a failing editorial floor or a failed technical scan, publication must stop.
AC-2. Given a localized defect, Film Editor receives the affected shot IDs and timestamps. After each permitted repair, QC checks the entire new export. Exhausted or unlocatable repairs remain visible.
AC-3. Given a different asset ID, old evidence cannot authorize an upload, replacement, Short or Facebook publication.
AC-4. Given a history rebuild, retain previous outputs in the existing release. Promote only the owned run's immutable upload together with its matching evidence.
AC-5. Given a directed terrain shot, preserve its requested rendering path and surface a blocked render when the required terrain resource is unavailable.

## 2. Reuse

Searches for QC decisions, publishToYoutube, runQcAndRevise, manual-render, fitForRelease and canonicalLongAssetName found the existing scoring, revision, editor, release and publishing paths. The change extends those contracts, shares the same predicate across publication entrypoints and uses the existing FFmpeg runner and bounded pool for media work.

## 3. Algorithm & data structure

- Phương án A: Reuse prior window scores outside a repaired shot. Work scales with changed windows, but downstream cuts or audio may have shifted in the assembled file.
- Phương án B: Rebuild affected shots, decode the complete delivered export, and review every window of each revision. Track timestamps and observed issues per window.
Chọn: B. Window review is linear in film duration for fixed window size. Two concurrent windows bound the local decoder and provider pressure. The repair budget bounds repeated full-film scans.
Evidence: pipeline/crew/revision.ts:runQcAndRevise · pipeline/ffmpeg.ts:pool

## 4. Architecture & pattern

- Phương án A: Let individual UI actions and upload scripts interpret scores. Existing callers can disagree on unreviewed legacy records.
- Phương án B: Bind source asset ID and measured evidence to each immutable export and validate at the publication boundary, including manual decisions. Preserve per-channel render paths.
Chọn: B. New publication entrypoints share one evidence predicate. Integrations that generate a distinct derivative must review the derivative separately.
Evidence: src/lib/crew/qc-provenance.ts:bindExportQc · pipeline/release.ts:canonicalLongAssetName
Symbol mới: passesPublicationReview validates the bound evidence. reviewFinalExport audits packaged files. publishReviewedShort owns QC of the selected vertical asset.

## 5. Performance & scale

The main costs are decoding and audiovisual review of long films. The machine sweep covers the final export and the review pool permits two concurrent windows. At ten times the film duration, runtime and findings can grow linearly. The cap on production repair rounds prevents infinite generation. Rebuilds preserve earlier release assets, so storage requirements grow with retained revisions.

## 6. Scope

- .github/workflows/fb-test.yml
- pipeline/clips.ts
- pipeline/compile.ts
- pipeline/crew.ts
- pipeline/crew/revision.test.ts
- pipeline/crew/revision.ts
- pipeline/ffmpeg.ts
- pipeline/history-finish.test.ts
- pipeline/history-render.test.ts
- pipeline/history-render.ts
- pipeline/history-revision.ts
- pipeline/history-scene.ts
- pipeline/history-script.ts
- pipeline/life-revision.ts
- pipeline/manual-history-render.ts
- pipeline/manual-life-render.test.ts
- pipeline/manual-life-render.ts
- pipeline/manual-render.ts
- pipeline/publish.ts
- pipeline/qc-machine-export.test.ts
- pipeline/qc-machine.test.ts
- pipeline/qc-machine.ts
- pipeline/qc-proxy.test.ts
- pipeline/qc-proxy.ts
- pipeline/qc-repeated-motion.test.ts
- pipeline/qc-repeated-motion.ts
- pipeline/render.ts
- pipeline/replace-youtube.ts
- pipeline/scene-card.test.ts
- pipeline/scene-card.ts
- pipeline/scene-terrain.test.ts
- pipeline/scene-terrain.ts
- pipeline/short-backfill.ts
- pipeline/short-publication.test.ts
- pipeline/short-publication.ts
- pipeline/youtube.ts
- scripts/fb-test-post.mts
- src/app/studio/actions.test.ts
- src/app/studio/actions.ts
- src/app/studio/edit/publish.test.ts
- src/db/schema.ts
- src/lib/ai/gemini-video.test.ts
- src/lib/ai/gemini-video.ts
- src/lib/crew/publish-evidence.test.ts
- src/lib/crew/publish-evidence.ts
- src/lib/crew/qc-score.test.ts
- src/lib/crew/qc-score.ts
- src/lib/crew/qc-types.ts
- src/lib/scene3d/terrain/entry.ts
- src/lib/story/storyboard.ts
- src/lib/studio-publish.ts

- src/lib/scene3d/terrain/build-scene.ts
- .devkit/design/QC-QUALITY-GATE.md
- .devkit/edge-cases/QC-QUALITY-GATE.md
- .devkit/red/QC-QUALITY-GATE.log
- .devkit/reviews/QC-QUALITY-GATE.md

File mới:
- .devkit/design/QC-QUALITY-GATE.md — Records the large-tier design and affected surfaces; không gộp vào HANDOFF.md vì Devkit kiểm tra hồ sơ theo mã task.
- .devkit/edge-cases/QC-QUALITY-GATE.md — Enumerates testable failure and race cases; không gộp vào design brief vì người review cần đối chiếu bằng chứng từng trường hợp.
- .devkit/red/QC-QUALITY-GATE.log — Records the replay of the original failing policy tests on their test-only commit; không gộp vào design brief vì script kiểm tra mã commit và kết quả thoát từ log.
- .devkit/reviews/QC-QUALITY-GATE.md — Records independent review findings against the identified code revision; không gộp vào design brief vì đánh giá độc lập cần dấu vết riêng.
- pipeline/qc-machine-export.test.ts — Exercises the real decoder on independently generated smooth, frozen and broken exports; không gộp vào pipeline/qc-machine.test.ts vì cần giải mã và kiểm tra file video bằng FFmpeg thật.
- pipeline/qc-repeated-motion.test.ts — Verifies temporal signatures and repeat-loop interval boundaries on controlled sequences; không gộp vào pipeline/qc-machine-export.test.ts vì cần kiểm tra trực tiếp các biên của thuật toán bằng dãy frame xác định.
- pipeline/qc-repeated-motion.ts — Detects repeated motion sequences in decoded frames and returns bounded repair intervals; không gộp vào pipeline/qc-machine.ts vì bộ so khớp quản lý bộ nhớ và khoảng lặp của dãy frame riêng.
- pipeline/short-publication.test.ts — Checks held, failed and successful publication of the distinct vertical export; không gộp vào pipeline/short-backfill.test.ts vì cùng quy tắc cấp phép được dùng cho cả backfill và đăng bình thường.
- pipeline/short-publication.ts — Checks and uploads the same identified Short artifact; không gộp vào pipeline/youtube.ts vì lượt đăng Short từ clip và tác vụ bù cũng phải kiểm tra đúng artifact.
- src/lib/crew/publish-evidence.test.ts — Exercises fail-closed evidence validation for old, partial and mismatched QC; không gộp vào src/app/studio/actions.test.ts vì đầu vào JSON cũ và quyết định công bố được dùng chung với pipeline.
- src/lib/crew/publish-evidence.ts — Owns the cross-entrypoint publication invariant; không gộp vào src/lib/crew/qc-score.ts vì lớp publish xác minh ID asset thực tế còn lớp chấm điểm xử lý một lượt QC.

Non-goals: Predicting audience size, automating editorial taste without any review evidence, or claiming a monitored production run has passed before its own QC finishes.

## 7. Risk & verification

Trust boundaries include provider responses, external media, legacy database JSON and the artifact held in the release. Test malformed verdicts, missing editorial data, stale IDs, held repair results, owner/worker races, post-QC joins, canonical promotion and independent Short QC. Exercise motion detectors against generated media and honor release ownership at write time. Production status for video 10000 is a separate observation from local verification. See the edge case record for links to test paths.
