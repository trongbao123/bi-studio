# Design Brief — promotion-rollout

- branch: feat-promotion-rollout
- brief_version: 3

## 1. Contract
AC-1. A life film opens on dialogue verified against the source chapter. Voice, pauses, cues and score share the delivered timeline.
AC-2. After a qualified long receives a YouTube ID, plan three or four independent excerpts from that immutable asset, below sixty seconds each. Review every vertical export before upload.
AC-3. The operator can locate its parent, set the native related video and export the reviewed portrait for TikTok. Replacing the parent invalidates promotion controls.

## 2. Reuse
Inspected publishReviewedShort, loadManualEditorVideo, assetUrl, toAss, existing TTS provider prefetch and revision logic. Reuse release storage, measured captions, FFmpeg and the studio's publish evidence.

## 3. Algorithm & data structure
- Phương án A: Plan a bounded set of excerpts together from timestamped narration and validate ranges and uniqueness.
- Phương án B: Generate every teaser independently with fresh narration and imagery.
Chọn: A to preserve the story and avoid synthesizing assets already approved.
Evidence: pipeline/short-publication.ts:publishReviewedShort · pipeline/text.ts:cuesForSegment

## 4. Architecture & pattern
- Phương án A: Store batch and per-clip upload progress with the immutable parent revision, then advance each slot separately.
- Phương án B: Schedule a second complete video job per excerpt with separate casting and publication.
Chọn: A to resume safe work and reconcile ambiguous YouTube uploads without duplicate posts.
Evidence: pipeline/companion-short.ts:publishCompanionShort · src/lib/crew/edl-draft.ts:manualSourceOf
Symbol mới: resolveHighlightSelections validates cue references. PublicationLinks exposes only matching parent actions.

## 5. Performance & scale
One selection call per successful plan. Up to four FFmpeg excerpts per parent, independent review. Existing same-source assets are reused on retry. No social platform traffic required for the local regression suite.

## 6. Scope
- pipeline/**
- kaggle/vieneu/run.py
- src/db/schema.ts
- src/lib/youtube.ts
- src/lib/companion-schedule*
- src/lib/crew/**
- src/lib/story/life.ts
- src/components/flow/**
- src/lib/flow/**
- .devkit/**
- src/lib/facebook*
File mới:
- src/lib/companion-schedule* — coordinate publication slots; không gộp vào editor vì publishing handles independent external state.
- pipeline/companion* — highlight selection, rendering, publication and tests; không gộp vào render.ts vì separate retry lifecycle.
- pipeline/life-* — narrative hook and score with regression coverage; không gộp vào render.ts vì reusable on GPU and manual revisions.
- src/components/flow/publication-links* — single and batch destinations with tests; không gộp vào panels.tsx vì existing oversized panel collection.
- src/lib/flow/companion-card.ts — per-clip progress; không gộp vào model.ts vì existing large flow model.
- .devkit/design/*.md — task evidence; không gộp vào source vì independent release verification.
- .devkit/reviews/*.md — task evidence; không gộp vào source vì independent release verification.
- .devkit/edge-cases/*.md — task evidence; không gộp vào source vì independent release verification.
- .devkit/red/*.log — task evidence; không gộp vào source vì independent release verification.
- .devkit/failures/*.md — task evidence; không gộp vào source vì independent release verification.
- .devkit/failures/*.log — lưu kết quả VERIFY theo task; không gộp vào source vì do Devkit sinh.

Non-goals: Automatically claim views or platform-side related-video attribution.

## 7. Risk & verification
New and historical exports use only matching caption evidence. A stale source invalidates the batch. A failed QC cannot advance an upload. Exercise ambiguous uploads, hooks with no evidence, foreign dialogue and overlapping clips in tests. Render a real 9-second portrait fixture and inspect its media streams.
