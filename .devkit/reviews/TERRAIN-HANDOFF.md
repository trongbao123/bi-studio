# Review Evidence — TERRAIN-HANDOFF

- review_version: 2
- branch: feat-TERRAIN-HANDOFF
- commit_reviewed: a3bdaca5b40886b25725b6ab9dd9f92e43851ce2
- created_at: 2026-12-03T18:06:21Z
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
| Correctness | Reviewed | Verified directed timing, scene kind and narration survive revision. Only blocked scenes are recast as landmark overviews; without evidence they remain on hold. |
| Security | Reviewed | External coordinates require exact qualified title match. Existing rendering and publication permissions are unchanged. |
| Performance | Reviewed | Blocked route names are deduplicated before revalidation; ordinary cached itinerary points require no extra lookups. |
| Clean Code | Reviewed | Route versus overview has a typed field shared by the generator and renderer. The separate Three.js overview builder does not construct a marching spline. |
| Dependency | Reviewed | Existing Three.js, Blender and relief tile providers. |
| Pattern vetting | Reviewed | Reuses the existing texture, height field, projection and camera model. |
| Engineering judgment | Reviewed | Individual landmarks can support a location overview where an itinerary cannot be substantiated. Labels identify a general area. |
| Distributed architecture | Reviewed | Both renderers receive overview mode in config.json. Research records source evidence, labels and original scene interval in its output. HTTP failure while revalidating a dynamic source may still hold an affected scene. |
| Kiến trúc DI & control flow | Reviewed | Original route validation runs first, a contiguous verified stretch second, and scoped overview revision last. Missing evidence keeps the hold. |
| Tuân bảng quy tắc (rule id) | Reviewed | Checked RV-POLICY-IN-ADAPTER, RV-POLICY-SHAPE, RV-REUSE, RV-OVERENGINEER, RV-NAME-MEANING, RV-SECURITY, RV-PERF, RV-TEST-QUALITY and RV-EDGE-CASES. |
| Tests | Reviewed | Three focused suites passed 35 tests at 24819d1. Python AST syntax passed on the Kaggle script. |
| Live | Reviewed | Reviewed the historical Nhật Tảo to Nhật Tựu identification against chapter VIII, PDF page 53. No independent live GPU export undertaken in this review. |

## Edge cases đã đối chiếu

Check one landmark, coincident point labels, separated known waypoints, unavailable sources, retries with cached coordinates and accidental battle metadata. The source identifies the locality and cannot corroborate exact historic troop movements. [Chapter VIII, page 53](https://thuvientinh.quangngai.gov.vn/wp-content/uploads/2020/12/330-489.pdf#page=53)

## Findings

- [major] pipeline/terrain-research.ts:92 — retrying with cached coordinates lost dynamically sourced overview evidence — status: fixed
- [major] kaggle/terrain/scene.py:116 — coincident overview labels could divide by zero — status: fixed

## Lessons đã đối chiếu

- No matching repository lessons.

## Re-check 2026-12-03T18:09:30Z (24819d1a8fac93fa70615ff609f7cf7345e6303a..be544c4b7d4a2f31ff2d1916ed2dca1caa8a19e2)

File đổi:
- pipeline/scene-terrain.test.ts
- src/components/crew/metric-chart.test.ts

Đã soát:

- reviewed: pipeline/scene-terrain.test.ts — Covers the distinction between a one-waypoint overview and a normal route requiring multiple locations.
- reviewed: src/components/crew/metric-chart.test.ts — Confirms the chart.js entry point resolves and exposes Chart.register. Both targeted suites passed (21 tests).

## Re-check 2026-12-03T18:10:22Z (be544c4b7d4a2f31ff2d1916ed2dca1caa8a19e2..a3bdaca5b40886b25725b6ab9dd9f92e43851ce2)

File đổi:
- src/lib/scene3d/terrain/build-scene.ts

Đã soát:

- reviewed: src/lib/scene3d/terrain/build-scene.ts — Overview camera bounds account for singleton landmarks. Label scaling preserves aspect ratio and the pin is anchored to the sampled surface with owned disposable resources. Camera and scene terrain tests passed. Export framing requires visual QA.

## Verdict

verdict: approved
