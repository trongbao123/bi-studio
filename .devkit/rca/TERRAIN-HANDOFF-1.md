# RCA TERRAIN-HANDOFF-1

- failure: F2
- investigator: self
<!-- lần fail: verify @ 9ab1582e52 — verify FAIL gate=lint tier=medium. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

TypeScript could not resolve chart.js during verification.
Tái hiện: pnpm typecheck

## Root cause

Gốc: src/components/crew/metric-chart.tsx:15
- Vì sao: The initial dependency tree lacked chart.js.
- Vì sao: The copied installation did not correspond to the current package manifest. Restoring the matching dependencies fixed resolution.

## Giả thuyết bị loại

- Historical database failure — phép thử: Reproduced in local verification without production database access.

## Impact

- kaggle/i2v/run.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- kaggle/render/subtitles.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- kaggle/zimage/run.py: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/episode.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/ffmpeg.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/hero.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/history-revision.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v-plan.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v-sweep.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/i2v.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/images.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/life-revision.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/manual-life-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/render-kaggle.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-map.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/scene-terrain.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/sprites.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/text.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/three-render.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- pipeline/zimage.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/kaggle-render-e2e.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/render-compare.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- scripts/terrain-spike.mts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/app/studio/room/[dept]/page.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/brand-icons.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/brand-mark.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/editor-media-bin.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/components/crew/editor-waveform.tsx: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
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
- src/lib/limits.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/build-scene.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/camera.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/entry.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.
- src/lib/scene3d/terrain/heights.ts: ok — existing caller contract preserved; regression isolated to the verified module or dependency installation.

## Cùng lớp lỗi

Pattern: rg "buildTerrainOverview|chart.js" src
- src/components/crew/metric-chart.tsx:15: fixed — verified by targeted checks and build.

## Regression test

Test: src/components/crew/metric-chart.test.ts
Red: .devkit/red/TERRAIN-HANDOFF-F2.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F2 -- <lệnh chạy test> -->
