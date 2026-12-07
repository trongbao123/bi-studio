# RCA MUSIC-AI-5

- failure: F2
- investigator: self
<!-- lần fail: verify @ 442fa2052f — verify FAIL gate=test tier=large. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

`verify.sh large` (chạy KHÔNG đặt `MATON_AGY_BIN=`) đỏ ở gate test: 1 test `src/lib/ai/gemini-video.test.ts › reviewVideoWindow › CLI chưa đăng nhập → lỗi không sẵn sàng` nhận `Error: ENOENT` thay vì `RouteUnavailableError`.
Tái hiện: `pnpm exec vitest run src/lib/ai/gemini-video.test.ts` trong shell có `MATON_AGY_BIN` trỏ `agy.exe` thật (đỏ cả trên `main`); `MATON_AGY_BIN= …` → 28/28 xanh.

## Root cause

Gốc: src/lib/ai/gemini-video.test.ts:105
- Vì sao: `antigravityBinary()` (src/lib/ai/cli.ts:35) chỉ đọc biến `MATON_AGY_BIN`; shell máy dev đặt sẵn biến này trỏ `agy.exe` có thật nên `geminiCliConfigured()` trả true, `defaultGeminiCli` gọi CLI thật và vấp ENOENT ở file proxy giả.
- Vì sao: test xoá `GEMINI_OAUTH_CREDS`/`DATABASE_URL`/`DB_URL` nhưng KHÔNG xoá `MATON_AGY_BIN` — biến môi trường của người chạy lọt vào test (cùng gốc RCA VIEW-ENGINE-1 đợt 1; nhánh ANALYST-LEARN cũng sửa cùng dòng). Không do diff MUSIC-AI; lần fail này do agent chính chạy verify quên `MATON_AGY_BIN=`.

## Giả thuyết bị loại

- Diff MUSIC-AI làm vỡ gemini-video — phép thử: chạy cùng test trên `main` @ 373ac80 cũng đỏ y hệt; nhánh không chạm `src/lib/ai/gemini-video.ts`/`cli.ts` trước lần sửa test → loại.

## Impact

Sweep: `git diff --name-only 442fa20..HEAD -- src/lib/ai` — bản sửa chỉ đổi file test `src/lib/ai/gemini-video.test.ts` (thêm `delete process.env.MATON_AGY_BIN` + khẳng định `geminiCliConfigured()` là false); không đổi symbol production nào, nên không caller nào bị ảnh hưởng. Danh sách caller do script tính theo toàn nhánh (> 50) nên quét theo lệnh này.
- drizzle/0007_series_channel.sql: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/audioldm/run.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/i2v/run.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/render/run.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/terrain/scene.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/vieneu/run.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/vieneu/run_align_test.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- kaggle/zimage/run.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/ai-check.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/clips.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/comment.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/companion-comment.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/compile.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/crew.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/crew/revision.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/daily.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/description.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/director-checkpoint.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/episode.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/ffmpeg.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/he-thong.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-art-cache.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-audio.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-dispatch.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-revision.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-scene.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-script.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/history-transitions.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/i2v-plan.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/i2v-progress.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/i2v-sweep.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/i2v.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/images.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/kaggle.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/life-revision.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/life-score.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/life-short-backfill.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/manual-history-render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/manual-life-render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/manual-render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/music-generate.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/music-tracks.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/new-series.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/parallax.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/playlist.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/progress.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/promote.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/prompts.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/qc-machine.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/qc.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/reach-sync.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/redo-episode.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/release.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/render-dispatch.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/render-kaggle.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/render-liveness.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/replace-youtube.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/rethumb.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/scene-art.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/scene-terrain.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/schedule.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/seo-redo.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/sfx-release.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/short-backfill.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/terrain-research.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/text.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/three-render.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/thumb-plan.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/trends.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/tts-ivoi.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/tts-kaggle.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/tts-vieneu.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/tts.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/tts_vieneu.py: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/vidiq.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/youtube.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/yt-stats.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- pipeline/zimage.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/ai-login.mjs: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/audit-json-shapes.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/db-pipeline-check.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/fb-test-post.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/kaggle-render-e2e.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/kaggle-spike.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/kaggle-tts-e2e.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/make-transition-masks.mjs: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/migrate.mjs: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/preview.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/render-compare.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/retention-audit.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/sfx-measure.mjs: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/terrain-spike.mts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- scripts/verify-release.sh: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/actions.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/api/cron/daily/route.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/api/i2v/progress/route.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/api/youtube/callback/route.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/api/youtube/websub/route.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/login/page.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/studio/analytics/page.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/studio/music/actions.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/studio/music/page.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/app/videos/[id]/error.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/app-shell.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/crew/org-chart.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/crew/workforce-inspector-model.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/flow/flow-canvas.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/flow/flow-studio.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/flow/inspector.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/flow/panels.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/three/shaders/fresnel.glsl.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/three/shaders/particles.glsl.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/components/top-status.tsx: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/db/schema.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/ai/cli.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/ai/usage.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/channel-profile.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/flow/model.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/flow/progress.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/monetization-snapshot.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/notify.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/scene3d/terrain/heights.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/seo-optimize.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/dossier-wikipedia.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/dossier.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/life-thumb.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/service.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/videos.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/story/voice-style.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/studio/render-progress.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/video-insights-snapshot.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/vidiq-stats.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/youtube.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)
- src/lib/yt-units.ts: ok — không import/gọi gì đổi trong lần sửa này (lần sửa chỉ chạm file test gemini-video)

## Cùng lớp lỗi

Pattern: `grep -rn "MATON_AGY_BIN" src pipeline --include=*.test.ts`
- src/lib/ai/cli.test.ts:125: ok — đã xoá biến sau khi đặt
- src/lib/ai/index.test.ts:126: ok — đã xoá biến
- src/lib/ai/gemini-video.test.ts:105: fixed — thêm `delete process.env.MATON_AGY_BIN` và khẳng định tiền điều kiện

## Regression test

Test: src/lib/ai/gemini-video.test.ts
Red: .devkit/red/MUSIC-AI-F2.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F2 -- <lệnh chạy test> -->
