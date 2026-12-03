# RCA CREW-FLOW-NAV-1

- failure: F1
- investigator: self

## Triệu chứng

Production compilation stopped because Turbopack could not resolve Next.js from the workspace root.
Tái hiện: bash scripts/turbopack-resolution.test.sh from replay revision 6c1298c.

## Root cause

Gốc: next.config.ts:7
- Vì sao: Worktree node_modules linked to a sibling checkout.
- Vì sao: Turbopack confines package resolution to its compilation root. Replacing the outer symlink with a worktree-local APFS clone restored normal dependency resolution.

## Giả thuyết bị loại

- Missing package from the lockfile — phép thử: exact same installed dependency files passed the production build when cloned locally.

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

Pattern: ls -ld node_modules
- next.config.ts:7: fixed — independently reproduced and checked the corrected behavior.

## Regression test

Test: scripts/turbopack-resolution.test.sh
Red: .devkit/red/CREW-FLOW-NAV-F1.log
