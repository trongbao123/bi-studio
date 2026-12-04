# Review Evidence — YT-VIDEO-DETAIL

- review_version: 2
- branch: feat-YT-VIDEO-DETAIL
- commit_reviewed: 74c5bcb798d3d4ea7b602a93dfbacbab2a63cad8
- created_at: 2026-12-04T06:32:46Z
- reviewer: Codex independent soundtrack reviewer

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | reviewed | Per-publication source, periods, no-data handling and below-threshold result checked. |
| Security | reviewed | Selection limited to channel releases; token remains on server. |
| Performance | reviewed | Load Chart.js on demand, destroy chart on unmount, request independent reports concurrently. |
| Clean Code | reviewed | Inspected publicationDailyMetrics, publicationTraffic, readPublicationDiagnosis and Analyst eligibility. |
| Dependency | reviewed | Reuses installed Chart.js and Drizzle. |
| Pattern vetting | reviewed | Compared with existing scoped reporting and route patterns; private exemplar unavailable. |
| Engineering judgment | reviewed | Totals are derived from daily readings and stored diagnosis from exact published video. |
| Distributed architecture | reviewed | Analyst producer and reader agree on channel and source publication identity. |
| Kiến trúc DI & control flow | reviewed | Read model separate from provider and chart; independent failure states. |
| Tuân bảng quy tắc (rule id) | reviewed | Reviewed source provenance, legacy data, replacement, input, error and no-data paths. |
| Tests | reviewed | 43 focused tests passed on 2373132; git diff --exit-code 2373132 74c5bcb -- src pipeline confirmed identical implementation and tests. |
| Live | reviewed | SSR markup exercised by publication tests. No authenticated YouTube or live browser session exercised. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/YT-VIDEO-DETAIL.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/YT-VIDEO-DETAIL.md (người duyệt rồi mới add). -->

- [major] pipeline/crew/analyst-job.ts:259 — old completed jobs suppressed analysis of replaced YouTube publications — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
