# Design Brief — VIEW-ENGINE

- branch: feat-VIEW-ENGINE
- created_at: 2026-12-07T14:44:11Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

<!-- Ngắn, quyết định rõ — không phải bài văn. Mỗi mục vài dòng.
     Mục không liên quan: 'n/a — <lý do>' (TRỪ mục 3 và 4: luôn phải có ≥2 phương án + Chọn + Evidence).
     Bỏ trống hoặc còn placeholder 'điền:' = gate chặn ghi code. -->

## 1. Contract

<!-- Tư duy BA: actor/quyền, business rule, trạng thái + chuyển trạng thái cấm, pre/postcondition, luồng lỗi.
     Tách rõ: ĐÃ XÁC NHẬN · behavior HIỆN CÓ · GIẢ ĐỊNH · CÒN THIẾU. Không tự bịa rule về tiền/quyền/trạng thái —
     thiếu thì giữ contract hiện có và ghi giả định. Acceptance dạng Given/When/Then, đánh số AC-1, AC-2… để test trỏ về. -->
actor: hệ thống tự động (`daily` trên GitHub Actions) + chủ kênh xem Studio.

ĐÃ XÁC NHẬN (số đo 7/12/2026, YouTube Analytics): 4 video chuyện đời đủ mẫu có CTR 2,33–3,56% và xem trung bình 5p45–9p50 trên video 60–90 phút; `yt_video_insights` có `sec30`/`sec60` **null trên mọi video**; `chapters.opening_gate` null trên 12/12 chương; 6 video treo `rendering`, video cuối hoàn thành 2/12.

behavior HIỆN CÓ giữ nguyên: `renderVideo` dựng một video; `retentionCurve` trả 100 điểm/video; `saveSecret("CODEX_AUTH_JSON", …)` ghi token mới; `confirmedTerminalManualRun` tra run GitHub; `dispatchHistoryAuto` đẩy job lịch sử; ngưỡng kẹt 7 giờ của video lịch sử.

- AC-1: Given hai job cùng thấy token Codex sắp hết hạn, When cả hai xin lease, Then đúng một job refresh; job kia chờ rồi đọc `CODEX_AUTH_JSON` mới từ DB.
- AC-2: Given video `rendering` mà `run_url` trỏ run GitHub đã `completed`, When `daily` quét, Then video về `queued` ngay, không chờ 30 phút.
- AC-3: Given `run_url` rỗng/không thuộc repo cấu hình, When `daily` quét, Then giữ ngưỡng im lặng cũ (30 phút thường, 7 giờ lịch sử).
- AC-4: Given hàng đợi có video dở (nhiều bước `done`) và video mới, When xếp hàng, Then video dở đứng trước, nhưng sau video có `meta.renderRank`.
- AC-5: Given hàng đợi có video `queued`, When `daily` chạy, Then mỗi video tới lượt được dispatch một job `render.yml` riêng (tối đa 3 job/lượt); dispatch lỗi/thiếu `actions: write` thì dựng ngay trong job `daily`.
- AC-6: Given video chuyện đời đang dựng quá `LIFE_RENDER_BUDGET_MINUTES`, When hết ngân sách, Then lưu tiến độ, ghi `videos.error` dạng `⏱ …`, về `queued` và đẩy lượt kế cho chính video đó; quá 3 lượt KHÔNG tiến bộ thì `failed` + nhắc Telegram.
- AC-7: Given video YouTube có nhiều bản ghi `videos`, bản cũ `duration_sec` null, When đồng bộ insights, Then thời lượng lấy từ bản ghi có số và đường cong được lưu vào `app_settings` khoá `yt_retention:<channel>:<youtubeId>`.
- AC-8: Given đã có đường cong, When chủ kênh mở trang Phân tích của bản đăng, Then thấy biểu đồ giữ chân theo phút kèm vạch mốc 0,5/1/5/10 phút và bảng số; chưa có thì thấy câu "Chưa có số giữ chân cho bản đăng này."
- AC-9: Given có video `rendering`, When chủ kênh mở trang Tình trạng, Then thấy video nào đang ở bước nào và bao lâu chưa nhích; quá 30 phút không nhích thì tô giọng cảnh báo.

GIẢ ĐỊNH: `GH_TOKEN` trong job `daily` có `actions: write` (workflow đã khai) — thiếu thì rơi về đường dựng tại chỗ.
CÒN THIẾU: phiên Codex hiện tại đã bị OpenAI khoá; chủ kênh phải dán `auth.json` mới (ngoài phạm vi code).

## 2. Reuse

<!-- Tìm TRƯỚC khi tạo mới: service/policy/builder/mapper/repository/adapter/util/interface. -->
grep đã chạy: `grep -rn "CODEX_AUTH_JSON|CODEX_HOME" pipeline src/lib`, `grep -rn "legacyManualRunUrl|actions/runs/"`, `grep -rn "retentionCurve"`, `grep -nE "recharts|chart" package.json`, `grep -rn "Lease"`.

Thấy và REUSE (không viết lại): `src/lib/crew/manual-edit-lease.ts:confirmedTerminalManualRun` (tra run GitHub đã kết thúc, khớp repo + timeout 5s) · `pipeline/history-dispatch.ts:dispatchHistoryAuto` (khuôn dispatch `render.yml`) · `src/lib/secrets.ts:saveSecret`/`loadSecrets` (ghi + nạp lại token) · `src/lib/video-insights-snapshot.ts:watchPercentAt` (quy đường cong về mốc giây) · `src/app/studio/analytics/daily-views.tsx:DailyViews` (khuôn biểu đồ chart.js + bảng số a11y) · `src/lib/studio/ops-status-tone.ts` (giọng màu trạng thái) · `pipeline/images.ts:codexGate` (giữ làm hàng rào trong-tiến-trình).

EXTEND: `renderQueueOrder` thêm tiêu chí `doneSteps`; `syncVideoInsightsSnapshot` thôi bỏ đường cong.
TẠO MỚI (có lý do ở mục 6): lease dùng chung giữa các job — chưa có; `renderDispatchPlan`/`dispatchRenderJob` cho video thường — chỉ có bản cho lịch sử và bản gộp; ngân sách phút cho chuyện đời — chỉ có bản cho lịch sử.

## 3. Algorithm & data structure

<!-- N hiện tại và N khi tăng 10×; access pattern; complexity; worst-case. N nhỏ → code rõ thắng code nhanh.
     So ÍT NHẤT 2 cách thật (kể cả "giữ cách hiện có"); Evidence = nguồn chính thống kèm version/ngày
     (research khi chạm thuật toán/thư viện mới — dk-researcher) hoặc exemplar đã vet trong repo (file:symbol).
     Evidence v3 kiểm máy, MỖI ref phải: URL https://… kèm ngày YYYY-MM-DD hoặc version vX.Y/x.y.z; hoặc path:symbol|path:line
     tồn tại trong repo. Nhiều ref cách nhau bằng ' · '. 'docs chính thức' trơn = FAIL. -->
- Phương án A: lease đọc-rồi-ghi hai bước (select, kiểm hạn, update). Dễ đọc; nhưng hai job vào cùng khoảnh khắc đều thấy lease trống → cả hai refresh → đúng lỗi đang phải sửa. O(1) hai vòng I/O.
- Phương án B: lease ghi bằng MỘT câu `insert … on conflict do update … where (lease hết hạn or cùng holder)` kèm `returning` — ai có dòng trả về thì thắng. Một vòng I/O, nguyên tử ở mức DB, không cần transaction tường minh.
Chọn: B — N rất nhỏ (≤5 job đồng thời) nên chi phí không đáng kể; điều quyết định là tính nguyên tử: A có cửa sổ đua mà 10× số job sẽ mở rộng tuyến tính, B không có cửa sổ nào.
Evidence: https://www.postgresql.org/docs/18/sql-insert.html 2026-12-07 (ON CONFLICT DO UPDATE … WHERE, RETURNING chỉ trả dòng thật sự ghi) · src/lib/video-insights-snapshot.ts:save exemplar onConflictDoUpdate đã vet trong repo

## 4. Architecture & pattern

<!-- Symbol mới: tên + 1 câu trách nhiệm + file/layer; chiều phụ thuộc. Pattern chỉ khi gọi tên được vấn đề cụ thể.
     Maintainability: thêm 1 biến thể yêu cầu thì sửa bao nhiêu file? So ≥2 cách đặt trách nhiệm/pattern. -->
- Phương án A: nhồi lease + dispatch + ngân sách vào `pipeline/daily.ts` (đã 600+ dòng, đã có `// clean-scan-allow` cho hàm điều phối dài). Thêm một biến thể (vd ngân sách cho kênh thứ ba) phải sửa đúng file khổng lồ đó; test phải mock cả DB lẫn fetch.
- Phương án B: tách mỗi quyết định thành một module nhỏ có hàm THUẦN kiểm được, `daily.ts`/`render.ts` chỉ gọi: `codex-lease.ts` (leaseIsFree + acquire/release), `render-dispatch.ts` (renderDispatchPlan thuần + dispatchRenderJob I/O), `life-budget.ts` (lifeBudgetExceeded + nextRenderAttempt thuần), `retention-store.ts` (khoá + đọc/ghi), `render-progress.ts` (renderStage thuần). Thêm một biến thể = sửa 1 file + 1 test.
Chọn: B — cùng lối các file đã có trong repo (một việc một file, hàm thuần tách khỏi I/O), và là điều kiện để 3 dk-builder chạy song song mà không chạm cùng file.
Evidence: pipeline/history-dispatch.ts:dispatchHistoryAuto exemplar đã vet (tách dispatch khỏi daily.ts vì cả hai nơi cần gọi) · src/lib/crew/manual-edit-lease.ts:canReclaimManualEdit exemplar hàm thuần tách khỏi I/O
Symbol mới: `leaseIsFree` (lease có trống không — src/lib/ai/codex-lease.ts) · `acquireCodexRefreshLease`/`releaseCodexRefreshLease` (giành/nhả quyền refresh — cùng file) · `isRenderDead` (video rendering đã chết chưa — pipeline/daily.ts) · `renderDispatchPlan` (lượt này đẩy video nào — pipeline/render-dispatch.ts) · `dispatchRenderJob` (đẩy một job render.yml — cùng file) · `lifeBudgetExceeded` + `nextRenderAttempt` (hết ngân sách chưa, còn lượt không — pipeline/life-budget.ts) · `retentionKey`/`saveRetentionCurve`/`readRetentionCurve`/`durationForYoutubeId` (lưu đọc đường cong — src/lib/retention-store.ts) · `curveMinutes` + `RetentionCurve` (vẽ đường cong — src/app/studio/analytics/retention-curve.tsx) · `renderStage` (video đang ở bước nào — src/lib/studio/render-progress.ts). Chiều phụ thuộc: pipeline → src/lib, không ngược; src/app → src/lib.

## 5. Performance & scale

<!-- query + index, I/O, batching, cache, concurrency có giới hạn, timeout; 10×/100× nghẽn đâu. -->
Đường cong 100 điểm × ≤30 video = ~3.000 số/lần đồng bộ, lưu JSON trong `app_settings` (đã dùng lối này cho `yt_video_insights`) — không cần bảng mới. `confirmedTerminalManualRun` gọi GitHub 1 lần/video `rendering` (≤10 video), đã có timeout 5 giây sẵn và bỏ qua khi thiếu `GH_TOKEN`. Dispatch chặn ở `MAX_RENDER_JOBS = 3` để một lượt `daily` không đẻ hàng chục job. Lease có hạn `CODEX_LEASE_MS = 120_000` nên job chết không giữ khoá vĩnh viễn. 10×: số video `rendering` tăng thì số lần gọi GitHub tăng tuyến tính — vẫn ≤100 lần/lượt, chấp nhận; nghẽn thật sẽ ở quota ảnh, không ở các đường này.'>

## 6. Scope

<!-- Bullet dạng path/glob = file DỰ KIẾN chạm; verify.sh cảnh báo file đổi ngoài danh sách này. -->
- src/lib/ai/codex-lease.ts
- src/lib/ai/codex-lease.test.ts
- pipeline/images.ts
- pipeline/daily.ts
- pipeline/daily.test.ts
- pipeline/render-dispatch.ts
- pipeline/render-dispatch.test.ts
- pipeline/life-budget.ts
- pipeline/life-budget.test.ts
- pipeline/render.ts
- pipeline/render-liveness.ts
- pipeline/render-liveness.test.ts
- pipeline/video-meta.ts
- pipeline/progress.ts
- pipeline/progress.test.ts
- src/lib/flow/progress.ts
- .github/workflows/daily.yml
- .github/workflows/render.yml
- src/lib/ai/codex-lease-retry.test.ts
- src/lib/retention-store.ts
- src/lib/retention-store.test.ts
- src/lib/video-insights-snapshot.ts
- src/lib/video-insights-snapshot.test.ts
- src/lib/studio/render-progress.ts
- src/lib/studio/render-progress.test.ts
- src/lib/studio/telemetry.ts
- src/app/studio/analytics/retention-curve.tsx
- src/app/studio/analytics/retention-curve.test.ts
- src/app/studio/analytics/publication-insights.tsx
- src/app/studio/analytics/publication-analytics.tsx
- src/app/studio/monitor/page.tsx
- docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md
- docs/superpowers/plans/2026-12-07-view-engine-dot-1.md
- .devkit/design/VIEW-ENGINE.md
- .devkit/edge-cases/VIEW-ENGINE.md
- .devkit/reviews/VIEW-ENGINE.md
- .devkit/red/VIEW-ENGINE.log
- .devkit/failures/VIEW-ENGINE.log
- .devkit/rca/VIEW-ENGINE-1.md
- .devkit/rca/VIEW-ENGINE-2.md
- .devkit/handoff.md

<!-- File THÊM MỚI trong branch phải khai ở đây (verify.sh đối chiếu git): 1 dòng/file hoặc glob, đủ 2 phần sau dấu —. -->
File mới:
- pipeline/progress.test.ts — kiểm Tracker ghi mốc tickAt cả khi tick không kèm chữ (edge case 27); không gộp vào src/lib/studio/render-progress.test.ts vì Tracker nằm ở pipeline/progress.ts
- .devkit/rca/VIEW-ENGINE-2.md — RCA lần verify đỏ F4 (shell.test chập chờn theo tải, có từ trước); không gộp vào .devkit/rca/VIEW-ENGINE-1.md vì new-rca.sh/rca.py đánh số một file cho mỗi lần fail
- pipeline/video-meta.ts — dựng SQL vá/xoá khoá trong cột jsonb `videos.meta` mà không đọc-rồi-ghi-đè; không gộp vào pipeline/render-dispatch.ts vì cả render.ts lẫn render-dispatch.ts đều dùng, không thuộc riêng việc dispatch
- pipeline/render-liveness.test.ts — kiểm ân hạn 5 phút khi run cũ kết thúc nhưng nhịp tim còn mới (cửa sổ claim lại video); không gộp vào pipeline/daily.test.ts vì code tương ứng đã tách sang render-liveness.ts
- .devkit/failures/VIEW-ENGINE.log — nhật ký lần verify đỏ, nguồn của gate root-cause; không gộp vào .devkit/rca/VIEW-ENGINE-1.md vì verify.sh tự ghi đúng đường dẫn này
- .devkit/rca/VIEW-ENGINE-1.md — RCA lần verify đỏ F1 (2 test đỏ có sẵn trên main / chậm do tải); không gộp vào .devkit/design/VIEW-ENGINE.md vì rca.py kiểm đúng đường dẫn này
- .devkit/red/VIEW-ENGINE.log — bằng chứng test đỏ trước code (neo commit test-only 9c1b9f4) cho cổng test-first; không gộp vào .devkit/design/VIEW-ENGINE.md vì test-first.sh ghi và đọc đúng đường dẫn này
- pipeline/render-liveness.ts — nhận video `rendering` đã chết (run GitHub kết thúc hoặc im lặng quá ngưỡng) và trả về hàng đợi; không gộp vào pipeline/daily.ts vì thêm logic mới làm daily.ts vượt 400 dòng logic (clean-scan chặn), tách đúng một trách nhiệm ra
- src/lib/ai/codex-lease-retry.test.ts — kiểm job chờ xong mà token vẫn cũ thì xin lại khoá chứ không gọi bằng token cũ; không gộp vào src/lib/ai/codex-lease.test.ts vì file đó đã commit trong commit test-only làm mốc red log
- src/lib/ai/codex-lease.ts — giành/nhả quyền làm mới token Codex giữa nhiều job; không gộp vào pipeline/images.ts vì mọi nơi gọi Codex (ảnh, text, ai-check) đều cần, images.ts không nên thành nơi chứa hạ tầng khoá
- src/lib/ai/codex-lease.test.ts — kiểm AC-1 (một job giành lease, lease hết hạn thì trống); không gộp vào src/lib/ai/codex-lease.ts vì repo đặt test cạnh code
- pipeline/render-dispatch.ts — đẩy job render.yml cho một video thường; không gộp vào pipeline/daily.ts vì render.ts cũng gọi khi tự đẩy lượt kế, đúng lý do history-dispatch.ts đã tách
- pipeline/render-dispatch.test.ts — kiểm AC-5 (tối đa 3 job, dispatch lỗi thì dựng tại chỗ); không gộp vào pipeline/render-dispatch.ts vì repo đặt test cạnh code
- pipeline/life-budget.ts — ngân sách phút và số lượt của video chuyện đời; không gộp vào pipeline/render.ts vì render.ts đã 1.900+ dòng và hai hàm này phải test thuần
- pipeline/life-budget.test.ts — kiểm AC-6 (hạn 3 lượt không tiến bộ, quá ngân sách phút); không gộp vào pipeline/life-budget.ts vì repo đặt test cạnh code
- src/lib/retention-store.ts — đọc/ghi đường cong giữ chân theo id YouTube; không gộp vào src/lib/video-insights-snapshot.ts vì trang Studio phải đọc được mà không kéo theo đường gọi YouTube
- src/lib/retention-store.test.ts — kiểm AC-7 (thời lượng từ bản ghi có số, khoá theo id YouTube); không gộp vào src/lib/retention-store.ts vì repo đặt test cạnh code
- src/lib/studio/render-progress.ts — rút bước đang chạy và số phút chưa nhích từ progress; không gộp vào src/lib/studio/telemetry.ts vì telemetry.ts chỉ truy vấn, phần suy luận này cần hàm thuần có test
- src/lib/studio/render-progress.test.ts — kiểm AC-9 (bước đang chạy, không có bước nào thì không hiện); không gộp vào src/lib/studio/render-progress.ts vì repo đặt test cạnh code
- src/app/studio/analytics/retention-curve.tsx — client component vẽ đường cong giữ chân kèm bảng số; không gộp vào src/app/studio/analytics/publication-insights.tsx vì file đó là server component
- src/app/studio/analytics/retention-curve.test.ts — kiểm AC-8 (đổi tỉ lệ thời lượng thành mốc phút); không gộp vào src/app/studio/analytics/retention-curve.tsx vì repo đặt test cạnh code
- docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md — design doc 3 đợt đã được chủ kênh duyệt 7/12; không gộp vào docs/superpowers/plans/2026-12-07-view-engine-dot-1.md vì spec phủ cả 3 đợt, plan chỉ đợt 1
- docs/superpowers/plans/2026-12-07-view-engine-dot-1.md — plan thực thi 8 task của đợt 1; không gộp vào docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md vì plan tách theo từng đợt để chạy và kiểm riêng
- .devkit/design/VIEW-ENGINE.md — design brief devkit, nguồn cho gate design-first; không gộp vào docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md vì gate máy chỉ đọc đúng đường dẫn này
- .devkit/edge-cases/VIEW-ENGINE.md — edge case P1/P2 theo taxonomy devkit cho đợt 1; không gộp vào .devkit/design/VIEW-ENGINE.md vì verify.sh đọc file edge-cases riêng
- .devkit/reviews/VIEW-ENGINE.md — review evidence của dk-reviewer để mở gate VERIFY; không gộp vào .devkit/design/VIEW-ENGINE.md vì verify.sh đọc file review riêng

Non-goals:

## 7. Risk & verification

<!-- docs/quality/correctness-security.md. Mỗi dòng không liên quan: 'n/a — <lý do>'.
     Invariant phải giữ · trust boundary (input không tin cậy, authn/authz, tenant scope) ·
     failure mode (timeout, retry, partial failure, race/concurrency, idempotency) ·
     test strategy (kỹ thuật theo docs/quality/test-design.md, map về AC-n) ·
     FE: UX states loading/empty/error/disabled + a11y (docs/quality/ui-ux.md) · vận hành: log/metric/rollback. -->
invariant: một lúc chỉ MỘT tiến trình được làm mới token Codex (AC-1); video đang có worker sống không bao giờ bị requeue (AC-3); không video `queued` nào bị bỏ rơi khi dispatch lỗi (AC-5); video còn tiến bộ không bị `failed` (AC-6).

trust boundary: `videos.run_url` là dữ liệu trong DB, KHÔNG dùng làm đích gửi token — `confirmedTerminalManualRun` đã kiểm khớp repo cấu hình trước khi gọi, giữ nguyên hành vi đó. `holder` của lease chỉ là nhãn, không phải thẩm quyền. Không ghi secret ra log.

failure mode: lease còn mà job giữ nó đã chết → hết hạn 120 giây rồi job khác giành (không khoá vĩnh viễn); GitHub API lỗi/timeout → coi như không biết trạng thái run, rơi về ngưỡng im lặng (AC-3), không requeue bừa; dispatch 403 → dựng tại chỗ (AC-5); đồng bộ insights quá `deadlineAt` → dừng êm, giữ phần đã lưu (hành vi sẵn có, giữ nguyên); `retentionCurve` trả rỗng → không ghi đè bản ghi cũ bằng rỗng.

test strategy: hàm thuần kiểm bằng bảng giá trị biên (`leaseIsFree` quanh mốc hết hạn, `isRenderDead` quanh 30 phút/7 giờ, `nextRenderAttempt` quanh hạn 3 lượt, `durationForYoutubeId` với bản ghi null); hai đường I/O kiểm bằng mock (hai lần `acquire` → đúng một `true`; `dispatchRenderJob` trả false → `renderVideo` được gọi). Map: AC-1→codex-lease.test, AC-2/AC-3→daily.test, AC-4→daily.test, AC-5→render-dispatch.test, AC-6→life-budget.test, AC-7→retention-store.test + video-insights-snapshot.test, AC-8→retention-curve.test, AC-9→render-progress.test.

UX states (AC-8, AC-9): chưa có đường cong → câu "Chưa có số giữ chân cho bản đăng này."; đang tải → `role="status"` như `Suspense` fallback đang dùng ở trang Phân tích; biểu đồ luôn kèm BẢNG SỐ để đọc được bằng bàn phím và trình đọc màn hình (đúng khuôn `DailyViews`); dải "đang dựng" rỗng → không hiện mục.

vận hành: mỗi quyết định tự động log một dòng tiếng Việt (`↻ Video #id kẹt…`, `  Video #id: dispatch lỗi …`, `⏱ Lượt này dựng n/tổng cảnh…`); `failed` sau 3 lượt nhắc qua Telegram. Rollback: `MAX_RENDER_JOBS=0` tắt đường dispatch (quay về dựng trong job daily), biến `LIFE_RENDER_BUDGET_MINUTES` hạ/nâng ngân sách, xoá khoá `codex_refresh_lease` là bỏ khoá.
