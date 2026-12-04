# Design Brief — TERRAIN-NO-CAP

## 1. Contract
AC-1 Valid terrain shots are admitted regardless of accumulated scene duration, count or total engine time. Missing locations and unavailable engines remain actionable failures.

## 2. Reuse
rg found the aggregate budget only in the terrain admission, history renderer and its tests. Use the existing engine selection and route validator.

## 3. Algorithm & data structure
- Phương án A: Validate each shot without accumulating runtime or requested seconds.
- Phương án B: Increase the arbitrary maximum, causing longer productions to fail later.
Chọn: A — actual storyboard size determines required work.
Evidence: pipeline/scene-terrain.ts:validateTerrainPlan

## 4. Architecture & pattern
- Phương án A: Remove the shared budget from engine setup and render inputs.
- Phương án B: Keep a counter which always grants admission, adding dead lifecycle state.
Chọn: A — no shared mutable budget across concurrent renders.
Evidence: pipeline/history-render.ts:realRenderers
Symbol mới: không có.

## 5. Performance & scale
Render cost scales with film length. Service-side session limits and failures remain visible.

## 6. Scope
- pipeline/history-render.ts
- pipeline/scene-terrain*
File mới:
- .devkit/design/TERRAIN-NO-CAP.md — thiết kế; không gộp vào review vì hai bước độc lập.
- .devkit/red/TERRAIN-NO-CAP.log — kết quả test đỏ; không gộp vào design vì verify đọc riêng.
- .devkit/reviews/TERRAIN-NO-CAP.md — kết quả review; không gộp vào design vì reviewer ghi riêng.

Non-goals: changing factual or publication QC.

## 7. Risk & verification
Replace obsolete assertions for intentionally removed cutoffs. Verify a 900-second terrain sequence on either engine and retain error coverage for disabled engines, missing coordinates and worker failures.
