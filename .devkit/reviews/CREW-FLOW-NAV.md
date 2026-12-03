# Review Evidence — CREW-FLOW-NAV

- review_version: 2
- branch: feat-CREW-FLOW-NAV
- commit_reviewed: 04b485a89c49be6d3bde29711c371c20ab1a90a9
- created_at: 2026-12-03T10:33:53Z
- reviewer: reviewui (independent reviewer)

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
| Correctness | Reviewed | Verified attempt identity, active-channel selection and cursor boundaries. Integer overflow finding fixed before release. |
| Security | Reviewed | Role/run lookup checks recorded owner role. Existing studio auth is untouched. SQL values are bound. |
| Performance | Reviewed | One page plus lookahead per bounded history query. Detail path avoids loading the global board. |
| Clean Code | Reviewed | Compared historical attempt selection and pagination against the user’s invariant and procedural style. parseStudioTaskId is reused for explicit selections. |
| Dependency | Reviewed | No new package. Existing React Flow handles the embedded graph. |
| Pattern vetting | Reviewed | Shared inspectorHref and readWorkforceRun preserve the run identity; studioHref remains the common navigation builder. |
| Engineering judgment | Reviewed | Descending keyset paging supports append-only job creation without shifting earlier results. |
| Distributed architecture | Reviewed | Single web app and its database. No new cross-service mutation. |
| Kiến trúc DI & control flow | Reviewed | CrewWorkflow reads persisted data server-side. FlowStudio continues to receive serializable view data. |
| Tuân bảng quy tắc (rule id) | Reviewed | clean-scan 0 blocking. RV-POLICY-IN-ADAPTER, RV-POLICY-SHAPE, RV-REUSE, RV-OVERENGINEER, RV-NAME-MEANING, RV-SECURITY, RV-PERF and RV-EDGE-CASES reviewed. RV-TEST-QUALITY has no preimplementation RED commit. |
| Tests | Reviewed | At 04b485a, final medium verify passed lint, typecheck, production build and all 1,929 executed tests (2 skipped). Detached baseline replay reproduced six failures; original branch lacks a test-first ancestor. Retrospective replay was merged while preserving its actual commit date. Gate accepts its ancestry. Observed defects were separately reproduced and fixed. |
| Live | Reviewed | Release owner verified video #10000 history → exact run #62 → back. Both routes passed the 390px mobile recheck including the saved summary. |

## Edge cases đã đối chiếu

See .devkit/edge-cases/CREW-FLOW-NAV.md, including explicit invalid video ID, exact run, current channel, empty state, legacy workforce URLs and keyset pagination.

## Findings

- [major] src/app/studio/crew/page.tsx:27 — out-of-range explicit render IDs could reach the database — status: fixed

- [major] src/components/flow/flow-studio.tsx:283 — mobile graph exceeded a 390px viewport during live QA — status: fixed

## Lessons đã đối chiếu

- (không có lesson khớp diff)

## Verdict

verdict: approved
