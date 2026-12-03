# Design Brief — TERRAIN-HANDOFF

## 1. Contract
AC-1 Preserve narration, timing, verified routes and actual 3D output. For unresolved routes an editorial overview may show individually sourced landmarks, without arrows or battle effects. Without a supported landmark, keep the hold.

## 2. Reuse
Reuse terrain mesh, texture, crew records, label rendering and immutable director checkpoint.

## 3. Algorithm & data structure
- Phương án A: Index evidence by qualified name and use only entries matching the current scene.
- Phương án B: Guess missing coordinates from the province, risking a misleading route.
Chọn: A — bounded linear scan of the waypoints.
Evidence: pipeline/terrain-research.ts:repairTerrainShots

## 4. Architecture & pattern
- Phương án A: Carry explicit terrain overview mode through the existing render contract.
- Phương án B: Maintain a separate renderer and duplicate terrain loading.
Chọn: A — both rendering engines can use their existing elevation sources.
Evidence: pipeline/scene-terrain.ts:renderTerrainScene
Symbol mới: reviseTerrainOverview returns an evidence-backed shot revision to the existing Director execution.

## 5. Performance & scale
Resolve each original name once per attempt. Revision uses in-memory evidence and incurs no model calls.

## 6. Scope
- pipeline/terrain-research*
- pipeline/scene-terrain*
- src/components/crew/metric-chart.test.ts
- src/lib/story/storyboard.ts
- src/lib/scene3d/terrain/*
- kaggle/terrain/scene.py

File mới:
- .devkit/red/TERRAIN-HANDOFF-F*.log — lưu bằng chứng kiểm tra; không gộp vào review vì Devkit đọc riêng.
- .devkit/rca/TERRAIN-HANDOFF-*.md — lưu bằng chứng kiểm tra; không gộp vào review vì Devkit đọc riêng.
- .devkit/failures/TERRAIN-HANDOFF.log — lưu bằng chứng kiểm tra; không gộp vào review vì Devkit đọc riêng.
- .devkit/design/TERRAIN-HANDOFF.md — contract; không gộp vào review vì khác vòng đời.
- .devkit/red/TERRAIN-HANDOFF.log — bằng chứng ca hồi quy; không gộp vào design vì verify kiểm tra riêng.
- .devkit/reviews/TERRAIN-HANDOFF.md — bằng chứng review; không gộp vào design vì cần đánh giá độc lập.

Non-goals: Publish before QC, redraw the full storyboard.

## 7. Risk & verification
Check single-marker camera placement, no zero-length spline and no inferred battle marker. Run focused and full regression suites. Retain Research failures when no evidence exists.
