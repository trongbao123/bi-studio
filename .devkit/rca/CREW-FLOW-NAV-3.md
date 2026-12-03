# RCA CREW-FLOW-NAV-3
- failure: fix:1e8c1ca
- investigator: self

## Triệu chứng

Attempt #62 showed an empty result even though a summary was recorded. A running video indicator also overflowed a 390px viewport.
Tái hiện: pnpm exec vitest run src/components/crew/workforce-result.test.ts at ecbe9ac; browser QA checked 390px.

## Root cause

Gốc: src/components/crew/workforce-inspector.tsx:235
- Vì sao: The output view only consumed structured output.
- Vì sao: Older attempts can persist their only result in the summary column. The mobile status chip separately positioned a decorative element outside the flex bounds.

## Giả thuyết bị loại

- Wrong job selected — phép thử: the rendered view targeted the correct historical run ID, which had a nonempty summary and null structured output.

## Impact

Sweep: git diff ab9923d and browser replay validated mobile layout and attempt display.

- src/app/studio/crew/page.tsx: ok — existing caller or symbol-name match, production interface unchanged.
- src/components/top-status.tsx: ok — existing caller or symbol-name match, production interface unchanged.

## Cùng lớp lỗi

Pattern: rg 'run.summary|run?.summary' src/components/crew/workforce-inspector.tsx
- src/components/crew/workforce-inspector.tsx:235: fixed — attempt summary appears alongside structured output when present.

## Regression test

Test: src/components/crew/workforce-result.test.ts
Red: .devkit/red/CREW-FLOW-NAV-fix-1e8c1ca.log
