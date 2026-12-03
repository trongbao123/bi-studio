# Design Brief — CREW-FLOW-NAV

- branch: feat-CREW-FLOW-NAV
- created_at: 2026-12-03T10:33:53Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Recorded during independent review after implementation began. AC-1 Given an operator opens Crew, show the selected or active video graph for the visible channel. AC-2 Given an earlier execution, opening its result preserves the recorded role and attempt identifier. AC-3 Given a legacy role or organization URL, preserve its workforce view.

## 2. Reuse

Inspected FlowStudio, studioHref, inspectorHref, flow queries and task history. Shared graph rendering and existing execution inspector keep node semantics and attempt evidence consistent.

## 3. Algorithm & data structure

- Phương án A: Retrieve all attempts per video and group them in React. Unbounded memory and payload.
- Phương án B: Fetch an ordered descending page using the last job ID as an exclusive cursor. Fetch one additional row to detect another page.
Chọn: B — bounded page size and stable pagination when newer attempts arrive.
Evidence: src/lib/studio/telemetry.ts:readCrewJobPage

## 4. Architecture & pattern

- Phương án A: Build a second graph renderer for the workforce page with independent node labels and execution state.
- Phương án B: Embed the existing video graph, keep workforce configuration in a linked view and use the original execution history and inspector.
Chọn: B — graph semantics and node controls have one owner.
Evidence: src/components/flow/flow-studio.tsx:FlowStudio
Symbol mới: CrewWorkflow loads channel-scoped choices and renders the selected production graph.

## 5. Performance & scale

Select up to 40 video choices. Sorting the filtered video set by activity priority can require a database sort. Detail queries select only the target video and a bounded history page.

## 6. Scope

- src/app/studio/crew/**
- src/app/studio/tasks/**
- src/app/studio/shell.css
- src/components/crew/**
- src/components/flow/**
- src/lib/studio/**
- .devkit/**
- scripts/turbopack-resolution.test.sh
- src/components/top-status-live.tsx

File mới:
- src/components/crew/workforce-result.test.ts — Checks summary-only historical attempts; không gộp vào review vì gate evidence is separately verifiable.
- .devkit/red/CREW-FLOW-NAV-fix-1e8c1ca.log — Captures before-fix historical summary output; không gộp vào review vì gate evidence is separately verifiable.
- .devkit/rca/CREW-FLOW-NAV-3.md — Diagnoses missing summaries and mobile overflow; không gộp vào review vì gate evidence is separately verifiable.
- scripts/turbopack-resolution.test.sh — Runs the actual compiler in the current worktree; không gộp vào review vì the verifier checks this evidence independently.
- src/app/studio/crew/selection.test.ts — Checks rendered behavior for an invalid explicit selection; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/red/CREW-FLOW-NAV.log — Stores baseline regression output under canonical gate name; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/red/CREW-FLOW-NAV-F1.log — Captures the specific failure before the corresponding correction; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/red/CREW-FLOW-NAV-fix-738abec.log — Captures the specific failure before the corresponding correction; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/rca/CREW-FLOW-NAV-1.md — Records diagnosis and regression evidence for a single failure; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/rca/CREW-FLOW-NAV-2.md — Records diagnosis and regression evidence for a single failure; không gộp vào review vì the verifier checks this evidence independently.
- .devkit/red/CREW-FLOW-NAV-baseline-replay.log — Replays updated behavioral tests on the original source; không gộp vào review vì the recorder stores the test-only commit and real failing process output.
- .devkit/failures/CREW-FLOW-NAV.log — Records the actual Devkit build failure; không gộp vào review vì verifier maintains an append-only failure history.
- src/app/studio/crew/crew-workflow.tsx — Loads choices and the embedded graph; không gộp vào src/components/flow/flow-studio.tsx vì database queries belong on the server.
- .devkit/design/CREW-FLOW-NAV.md — Records reviewed design decisions; không gộp vào HANDOFF.md vì Devkit keys evidence by task.
- .devkit/edge-cases/CREW-FLOW-NAV.md — Records pagination and deep-link contracts; không gộp vào design brief vì reviewers reconcile independent edge cases.
- .devkit/reviews/CREW-FLOW-NAV.md — Records independent review; không gộp vào design brief vì evidence anchors to a code commit.

Non-goals: Changing the renderer or dispatching production jobs from navigation.

## 7. Risk & verification

Verify selected channel boundaries, stable historical attempt IDs, deep-link regression, no data, no preview and navigation through the browser. Existing workers and provider routing are unaffected. Review explicit invalid video IDs and exact-attempt lookup.
