# Edge Cases — CREW-FLOW-NAV

- branch: feat-CREW-FLOW-NAV
- created_at: 2026-12-03T10:33:53Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

Inputs include a video selector, optional role, run, view, and exclusive history cursor. Output includes links scoped to the original attempt.

## Cases

| # | Case | Expected | Class | Priority | Evidence |
|---|---|---|---|---|---|
| 1 | Legacy role or organization deep link | Opens workforce panel | Compatibility | P2 | workforce-model.test.ts |
| 2 | No production video for current channel | Channel-specific empty state | Empty | P2 | CrewWorkflow |
| 3 | Older attempt for same role | Uses that run ID in inspector | Identity | P1 | AttemptResult and inspector validation |
| 4 | Another job starts while paging backward | Strictly lower cursor IDs preserve older results | Concurrency | P2 | readTaskDetails |
| 5 | Explicit video exceeds PostgreSQL integer range | Validate before DB query | Invalid input | P2 | Raised for implementation review |

## Verification plan

Run existing workforce and navigation suites, inspect SQL and URL construction, verify graph and historical result interaction in a browser. Historical test-first chronology is unavailable because implementation commits already existed.
