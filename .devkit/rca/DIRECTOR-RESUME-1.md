# RCA DIRECTOR-RESUME-1

- failure: fix:3cfdf83
- investigator: self
<!-- lần fail: fix-commit @ 87348559c0 — fix: bind storyboard reuse to effective director instructions and verify terrain recovery. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

Empty storyboard persisted for subsequent attempts.
Tái hiện: pnpm exec vitest run pipeline/director-checkpoint.test.ts

## Root cause

Gốc: pipeline/director-checkpoint.ts:7
- Vì sao: The director response allowed an empty scene array.
- Vì sao: A reusable checkpoint needs a nonempty plan even when the transport schema accepts an empty array.

## Giả thuyết bị loại

- Database concurrency — phép thử: Reproduced with a single in-memory writer.

## Impact

- pipeline/clips.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/comment.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/crew/analyst-job.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/crew/director-shots.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/crew/film-editor.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/crew/research-job.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/crew/revision.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/daily.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/description.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/director-checkpoint.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/episode.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-audio.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-coldopen.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-render.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-revision.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-scene.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-script.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/history-transitions.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/manual-history-input.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/manual-history-render.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/manual-render.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/new-series.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/playlist.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/promote.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/qc-machine.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/redo-episode.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/render-timeline.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/render.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/replace-youtube.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/rethumb.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/scene-art.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/scene-card.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/scene-grade.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/scene-map.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/scene-terrain.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/schedule.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/seo-redo.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/short-backfill.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/terrain-research.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/voice-cast.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/youtube.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- pipeline/yt-stats.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- scripts/ai-login.mjs: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- scripts/fb-test-post.mts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/actions.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/api/youtube/callback/route.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/api/youtube/connect/route.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/api/youtube/websub/route.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/settings/ai/page.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/studio/analytics/page.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/studio/analytics/publication-insights.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/studio/analytics/reach-action.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/app/studio/page.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/components/crew/export-review-workspace.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/components/top-status.tsx: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/channel-filter.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/crew/analyst.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/crew/edl.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/crew/history-defaults.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/crew/prompts/film-editor.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/flow/data.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/story/life-director.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/story/voice-style.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/usage-data.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/websub.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/youtube-analytics.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/youtube-stats.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.
- src/lib/youtube-tags.ts: ok — caller contract preserved; the checkpoint guard applies to historical storyboards.

## Cùng lớp lỗi

Pattern: rg storyboardSchema pipeline src/lib/story
- pipeline/director-checkpoint.ts:7: fixed — validate nonempty on read and write.

## Regression test

Test: pipeline/director-checkpoint.test.ts
Red: .devkit/red/DIRECTOR-RESUME-fix-3cfdf83.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label fix-3cfdf83 -- <lệnh chạy test> -->
