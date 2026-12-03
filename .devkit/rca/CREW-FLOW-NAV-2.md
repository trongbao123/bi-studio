# RCA CREW-FLOW-NAV-2

- failure: fix:738abec
- investigator: self

## Triệu chứng

An explicit 2147483648 selection entered the graph data loader.
Tái hiện: pnpm exec vitest run src/app/studio/crew/selection.test.ts from replay revision 6c1298c.

## Root cause

Gốc: src/app/studio/crew/page.tsx:27
- Vì sao: Decimal digit syntax alone accepted an unbounded numeric string.
- Vì sao: The page duplicated validation instead of checking the database integer domain with parseStudioTaskId.

## Giả thuyết bị loại

- Valid fallback selection — phép thử: replaying the route with a defined invalid video rendered GRAPH_LOADED rather than a recovery message.

## Impact

Sweep: git diff 4f51006 and rca.py impact --base 4f51006 — reviewed affected route and the application build entrypoint. Other routes share compiler resolution; video selector validation is local to Crew.

- kaggle/render/run.py: ok — existing caller or symbol-name match, production interface unchanged.
- kaggle/vieneu/run.py: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/history-render.ts: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/history-script.ts: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/i2v-plan.ts: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/i2v-sweep.ts: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/scene-art.ts: ok — existing caller or symbol-name match, production interface unchanged.
- pipeline/tts.ts: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/about/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/layout.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/login/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/privacy/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/studio/approvals/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/studio/assets/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/studio/crew/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/studio/inbox/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/studio/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/trends/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/app/usage/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/components/crew/export-review-workspace.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/components/crew/timeline-editor.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/components/flow/panels.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/components/top-status.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/db/schema.ts: ok — existing caller or symbol-name match, production interface unchanged.
- src/lib/ai/anthropic.ts: ok — existing caller or symbol-name match, production interface unchanged.
- src/lib/ai/types.ts: ok — existing caller or symbol-name match, production interface unchanged.
- src/lib/seo-optimize.ts: ok — existing caller or symbol-name match, production interface unchanged.

## Cùng lớp lỗi

Pattern: rg parseStudioTaskId src/app/studio
- src/app/studio/crew/page.tsx:27: fixed — independently reproduced and checked the corrected behavior.

## Regression test

Test: src/app/studio/crew/selection.test.ts
Red: .devkit/red/CREW-FLOW-NAV-fix-738abec.log
