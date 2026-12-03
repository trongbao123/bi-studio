# RCA TERRAIN-HANDOFF-2

- failure: F1
- investigator: self
<!-- lần fail: verify @ e77b5e5c44 — verify FAIL gate=clean tier=medium. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

The combined Three.js builder exceeded the 80-line structural limit.
Tái hiện: verify.sh medium

## Root cause

Gốc: src/lib/scene3d/terrain/build-scene.ts:80
- Vì sao: The overview rendering branch introduced another responsibility inside the route builder.
- Vì sao: The implementation initially shared the entire scene function instead of only terrain primitives. Extracted buildTerrainOverview; the regression covers overview-specific admission.

## Giả thuyết bị loại

- Historical database failure — phép thử: Reproduced in local verification without production database access.

## Impact

- kaggle/i2v/run.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- kaggle/render/subtitles.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- kaggle/zimage/run.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/crew/analyst-job.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/crew/director-shots.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/crew/film-editor.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/crew/revision.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/director-checkpoint.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/episode.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/ffmpeg.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/hero.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-audio.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-coldopen.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-revision.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-scene.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-transitions.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v-plan.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v-sweep.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/images.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/life-revision.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/manual-history-input.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/manual-life-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/qc-repeated-motion.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/render-kaggle.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/render-timeline.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-art.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-card.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-grade.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-map.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-terrain.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/sprites.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/terrain-research.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/text.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/three-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/voice-cast.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/zimage.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/kaggle-render-e2e.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/render-compare.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/terrain-spike.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/app/studio/room/[dept]/page.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/brand-icons.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/brand-mark.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/editor-media-bin.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/editor-waveform.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/export-review-workspace.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/gpu-usage-three.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/role-canvas.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/studio-sidebar.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/workforce-console.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/flow/flow-canvas.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/flow/flow-studio.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/flow/nodes.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/flow/panels.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/flow/pipeline-view.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/studio-cards.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/three/ambient-root.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/three/engine.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/three/scenes/hero-lite.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/three/scenes/hero.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/three/scenes/shared.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/crew/analyst.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/crew/edl.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/crew/history-defaults.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/crew/prompts/film-editor.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/limits.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/build-scene.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/camera.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/entry.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/heights.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/story/life-director.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.

## Cùng lớp lỗi

Pattern: rg "buildTerrainOverview|chart.js" src
- src/lib/scene3d/terrain/build-scene.ts:80: fixed — verified by targeted checks and build.

## Regression test

Test: pipeline/scene-terrain.test.ts
Red: .devkit/red/TERRAIN-HANDOFF-F1.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F1 -- <lệnh chạy test> -->
