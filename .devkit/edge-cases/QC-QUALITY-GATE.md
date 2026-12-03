# Edge Cases — QC-QUALITY-GATE

- branch: fix-QC-QUALITY-GATE
- created_at: 2026-12-03T10:15:02Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

Retrospective verification matrix for the expanded scope. Inputs include exact exported bytes, expected duration, media provenance, asset IDs, method-specific policy and per-window evidence. A returned job records the defect for production. The selected revision and its QC evidence advance together to the publish gate.

## Cases

| # | Concrete state | Expected result | Class | Priority | Evidence |
|---|---|---|---|---|---|
| 1 | Auto policy with null score or partial window coverage | Hold and block publication | missing input | P1 | src/lib/crew/qc-score.test.ts |
| 2 | High average with a major localized failure | Repair that shot and review the new export | aggregation | P1 | pipeline/crew/revision.test.ts |
| 3 | Failing editorial window with no located observation | Request review with window context | insufficient provenance | P1 | pipeline/crew/revision.test.ts |
| 4 | Machine-only freeze or loop with timestamps | Route the interval to production and block that cut | media validity | P1 | pipeline/qc-machine-export.test.ts, pipeline/qc-repeated-motion.test.ts |
| 5 | Export source changed while storing a rebuilt history film | Abort promotion and retain previous release | concurrency | P1 | pipeline/history-render.test.ts |
| 6 | A previous review belongs to a different long asset | Block upload and replacement | stale evidence | P1 | src/lib/crew/publish-evidence.test.ts |
| 7 | Long film passed but the Short has no QC | Check the separate Short asset before upload | derivative mismatch | P1 | pipeline/short-publication.test.ts |
| 8 | Director planned terrain and earlier scenes exhausted budget | Preserve directed terrain and report failures | resource availability | P2 | pipeline/scene-terrain.test.ts |
| 9 | A new export contains an intro or new encoding | Inspect the delivered bitstream | timebase | P1 | pipeline/crew/revision.test.ts plus render integration review |
| 10 | A public upload accepts a review with a partial or malformed score | Reject when the proof does not meet the predicate | legacy and invalid inputs | P1 | src/lib/crew/publish-evidence.test.ts |

## Verification plan

Run policy, editor, upload and actual media tests with the full FFmpeg binary, followed by the repository build, full suite and independent review. Confirm video 10000 and its release separately in the operational run. A passing test on a fixture does not establish the state of that production video.
