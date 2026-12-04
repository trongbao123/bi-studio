# Design Brief — YT-VIDEO-DETAIL

- branch: feat-YT-VIDEO-DETAIL
- created_at: 2026-12-04T06:32:22Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check



## 1. Contract


AC-1 Given a published video in the active channel, selecting its title opens its own report. AC-2 Given an unavailable report, its panel describes the missing measurement. AC-3 Given a legacy Analyst result, only insights tied to the actual upload are eligible.

## 2. Reuse


Searched retentionCurve, readHistoricalReach, runAnalyst and MetricChart. Reuse existing channel OAuth and recorder; metrics are independent reports.

## 3. Algorithm & data structure


- Phương án A: Read one day series then sum its measured rows in linear time.
- Phương án B: Read a separate aggregate report for each tile; more requests.
Chọn: A — one report per chosen period.
Evidence: src/lib/youtube-analytics.ts:retentionCurve

## 4. Architecture & pattern


- Phương án A: Generate explanations on each page request and pay for repeated visits.
- Phương án B: Persist scheduled Analyst output with original channel and upload identity.
Chọn: B — detail remains read-only and works across page reloads.
Evidence: pipeline/crew/analyst-job.ts:runAnalyst
Symbol mới: readPublicationDiagnosis selects recorded insight; publicationDailyMetrics reads the date series; DailyViews renders it.

## 5. Performance & scale


Only selected upload requests analytics. Parallel reads have independent error states. Existing Analyst scheduling controls generation.

## 6. Scope


- src/app/studio/**
- src/lib/youtube-analytics.ts
- pipeline/crew/analyst-job.ts


File mới:
- .devkit/design/YT-VIDEO-DETAIL.md — Thiết kế và contract; không gộp vào page.tsx vì phạm vi và vòng đời thực thi riêng.
- .devkit/red/YT-VIDEO-DETAIL.log — Lưu kết quả kiểm thử hồi quy trên bản gốc; không gộp vào page.tsx vì phạm vi và vòng đời thực thi riêng.
- .devkit/reviews/YT-VIDEO-DETAIL.md — Kết quả review độc lập; không gộp vào page.tsx vì phạm vi và vòng đời thực thi riêng.
- src/app/studio/analytics/daily-views.tsx — Vẽ biểu đồ trên client; không gộp vào page.tsx vì phạm vi và vòng đời thực thi riêng.
- src/app/studio/analytics/analyst-report.ts — Truy vấn nhận định đã lưu; không gộp vào page.tsx vì phạm vi và vòng đời thực thi riêng.

Non-goals: No external publication or pipeline render.

## 7. Risk & verification


URL resolves against channel-scoped uploads. Compare empty measurements and real zero. Exercise report windows, independent upstream errors, retry eligibility and rendering.
