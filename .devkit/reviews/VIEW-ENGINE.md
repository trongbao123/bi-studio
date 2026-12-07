# Review Evidence — VIEW-ENGINE

- review_version: 2
- branch: feat-VIEW-ENGINE
- commit_reviewed: a74a780080fd6f33a592be6dbe0c826f15a994b0
- created_at: 2026-12-07T15:31:37Z
- reviewer: dk-reviewer (Claude, agent review đối kháng — không phải author)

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
| Correctness | 2 blocker, 3 major | Soi: codex-lease.ts (8 hàm), images.ts runCodexRefresh/withCodexAuth + cli.ts codexImage/persistCodexAuth, daily.ts renderQueue/renderQueueOrder/byDoneSteps + 3 call site, render-dispatch.ts (6 symbol), render-liveness.ts (5 symbol), render.ts claim/catch/afterLifePass/lifePassVerdict/buildVideo pauseIfOverBudget, life-budget.ts (5 symbol), history-script/history-render claim path, video-insights-snapshot.ts, retention-store.ts |
| Security | sạch | run_url chỉ đi qua confirmedTerminalManualRun (regex github.com + khớp GITHUB_REPOSITORY, host cố định api.github.com, redirect:error); dispatch dùng repo từ env, không từ DB; holder lease chỉ là nhãn; không log secret |
| Performance | minor | requeueStuck gọi GitHub song song ≤ số video rendering (timeout 5s); dispatchRenderJob fetch KHÔNG timeout; readKnownDurations 1 query inArray — ổn |
| Clean Code | minor | 0 blocking clean-scan; metaPatchSql (helper meta chung) đặt trong render-dispatch.ts nhưng render.ts dùng cho ngân sách — sai chỗ ở; tên khác qua test 3 câu hỏi |
| Dependency | n/a — không thêm package (chart.js đã có, dùng như daily-views.tsx) | — |
| Pattern vetting | sạch | bám history-dispatch.ts:dispatchHistoryAuto và manual-edit-lease.ts:confirmedTerminalManualRun — cả hai đã có test/review trước; reuse đúng, không tự dựng URL |
| Engineering judgment | 1 blocker | Phương án B (upsert có điều kiện) đúng hướng nhưng TTL 120s chọn sai so với thời gian giữ quyền thật (codexImage 3–6 phút, token chỉ được lưu ở finally) |
| Distributed architecture | 2 blocker, 2 major | Nhiều job GitHub (daily, render.yml ×N) dùng chung DB + refresh token: lease/TTL, đọc lại secret sau khi giành lease, trần dispatch toàn cục, ngân sách theo mốc job |
| Kiến trúc DI & control flow | sạch | 0 ternary lồng (soi daily.ts, render.ts:2034-2036, publication-insights.tsx, retention-curve.tsx, monitor/page.tsx); runCodexRefreshUnderLease/waitForOtherCodexRefresh nhận I/O qua input object (readAuth/sleep) — đúng; repo không phải NestJS, I/O module-level là convention repo |
| Tuân bảng quy tắc (rule id) | xem ghi chú | clean-scan --branch: "Kết quả: 0 blocking · 0 cảnh báo". RV-POLICY-IN-ADAPTER: OK (quyết định thuần tách: leaseIsFree, isRenderDead, nextRenderAttempt, renderStage, durationForYoutubeId). RV-POLICY-SHAPE: OK (input object: RenderLiveness, RenderProgress, RenderStageInput). RV-REUSE: OK (find-reuse metaPatch không có sẵn; reuse confirmedTerminalManualRun, normalizeProgress) — minor metaPatchSql sai chỗ ở pipeline/render-dispatch.ts:52. RV-OVERENGINEER: OK. RV-NAME-MEANING: pipeline/render-dispatch.ts:9 MAX_RENDER_JOBS nói "mỗi lượt daily" nhưng thực tế là mỗi lần gọi renderQueue (xem major). RV-TEST-QUALITY: src/lib/ai/codex-lease-retry.test.ts:44, src/lib/ai/codex-lease.test.ts:13 (major). RV-SECURITY: OK. RV-PERF: pipeline/render-dispatch.ts:33 fetch không timeout (minor). RV-EDGE-CASES: case 3, 10, 13/14/20 tích hợp chưa phủ (xem mục Edge cases) |
| Tests | 1 major | 2291 test xanh theo agent chính; nhưng fake DB của lease tự cài lại ngữ nghĩa setWhere (tautology), retry test khẳng định gọi fn bằng token cũ sau khi giành lease lần 2, render.ts/daily.ts tích hợp không test. Đổi assertion "lưu dần" ở video-insights-snapshot.test.ts:86-89: GIỮ ĐÚNG ý cũ (đếm lần save snapshot theo video thành công; chỉ loại khoá yt_retention:*) — OK |
| Live | major — NOT RUN | Không có bằng chứng chạy thật: câu upsert setWhere chưa chạy trên Postgres thật, dispatch render.yml chưa thử với GITHUB_TOKEN, UI chưa mở. Cổng root-cause của verify.sh large: NOT RUN (rca.py gọi bash qua Python, Windows chọn bash WSL hỏng — lỗi công cụ, KHÔNG ghi là đạt) |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/VIEW-ENGINE.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Case 1/2 (P1): chỉ kiểm bằng DB giả tự cài lại logic — câu SQL thật chưa từng chạy → chưa phủ thật.
- Case 3 (P1): bảng nói "đọc lại secrets rồi gọi bằng bản mới nhất, không tự refresh song song"; code + codex-lease-retry.test.ts:39-49 làm NGƯỢC LẠI (giành lease lần 2 rồi gọi fn bằng token cũ = refresh song song với job A còn đang vẽ) → test đang khoá bug.
- Case 10 (P2): chỉ test hàm thuần renderDispatchPlan; luồng daily thật gọi renderQueue 3 lần/lượt nên video thứ 4 vẫn bị đẩy ở lần gọi thứ 2 → kỳ vọng "video thứ 4 giữ queued" SAI trong thực tế.
- Case 13/14/20 (P1/P2): chỉ test nextRenderAttempt thuần; đường render.ts (meta patch, giveUp→failed, Telegram, dispatch lượt kế) không có test; bộ đếm không bao giờ reset (major).
- Case 19 (P2) đạt; AC-9 "bao lâu chưa nhích" sai nguồn thời gian (major).
- Case 4/5/6/7/8 đạt (daily.test gọi qua confirmedTerminalManualRun). Case 16/17/18 đạt. Case 11/12 đạt. Case 15 đạt.
- Class thiếu trong bảng: time/budget anchoring (ngân sách tính từ claim, không từ đầu job); idempotency của bộ đếm meta qua nhiều lần render lại; lease TTL ngắn hơn thời gian giữ quyền.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/VIEW-ENGINE.md (người duyệt rồi mới add). -->
- [blocker] src/lib/ai/codex-lease.ts:8 — CODEX_LEASE_MS=120s nhưng fn giữ quyền là codexImage (3–6 phút/ảnh) và token mới chỉ được lưu ở finally sau khi vẽ xong (src/lib/ai/cli.ts persistCodexAuth). Job A giành lease t=0, codex CLI xoay refresh token ngay đầu lệnh, vẽ tới t=5p mới lưu. Job B chờ 120s (waitForOtherCodexRefresh) thấy token vẫn cũ → vòng 2 tryAcquire thành công vì lease A đã hết hạn → gọi fn bằng refresh token đã bị đốt → OpenAI "refresh token was already used" = tái hiện đúng sự cố. Sửa ở gốc: lease phải phủ tới lúc token mới đã vào DB — tách bước refresh khỏi bước vẽ (refresh rồi saveSecret ngay, trong lease), hoặc gia hạn lease định kỳ khi fn còn chạy + lưu token ngay khi auth.json đổi; TTL ≥ trần thời gian codexImage — status: open
- [blocker] src/lib/ai/codex-lease.ts:121 — nhánh "held" gọi fn(currentAuth()) = process.env, KHÔNG đọc lại DB sau khi giành lease. Job A làm mới xong lúc 10:05 và nhả lease; job B nạp env lúc 09:30, tới 10:10 codexNeedsRefresh(env cũ) = true → giành lease trống → gọi fn bằng token A đã xoay → khoá phiên. Lease hiện chỉ chặn hai job đua CÙNG LÚC, không chặn đua TUẦN TỰ (kịch bản phổ biến với 3 job render.yml song song). Sửa: sau khi held, `const fresh = await readAuth(); if (!needsRefresh(fresh)) return fn(fresh);` rồi mới refresh bằng fresh — và sửa codex-lease-retry.test.ts:39-49 (đang khẳng định gọi fn bằng STALE) — status: open
- [major] pipeline/daily.ts:175 — trần MAX_RENDER_JOBS áp cho MỖI lần gọi renderQueue, mà daily gọi renderQueue 3 lần/lượt (daily.ts:452, 466, 476); lần 2/3 loại video vừa dispatch (notDispatchedRecently) rồi đẩy 3 video KẾ → tới 9 job/lượt, cộng thêm job render.yml đang chạy từ lượt trước/afterLifePass không được tính. Vi phạm AC-5 "tối đa 3 job/lượt" và case 10. Sửa: đếm job đang bay (video rendering có run_url render.yml + queued có renderDispatchedAt gần đây) và trừ vào trần, hoặc giữ ngân sách dispatch ở cấp lượt daily (biến run) — status: open
- [major] pipeline/render.ts:1553 — attemptStartedAt lấy lúc renderVideo claim, không phải lúc job bắt đầu. Đường fallback (dispatch 403/lỗi) dựng tại chỗ trong job daily: daily đã tiêu thời gian viết chương; pool RENDER_PARALLEL=2 trên kế hoạch 3 video → video thứ 3 bắt đầu khi video 1 xong (~phút 230+), được thêm 230 phút → vượt trần 355 → bị cắt giữa chừng, đúng sự cố (2) mà nhánh muốn sửa. Sửa ở gốc: hạn chót tính từ mốc khởi động tiến trình/job (vd process start hoặc env do workflow ghi) và min với ngân sách còn lại của job — status: open
- [major] pipeline/render.ts:1495 — meta.renderAttempt/renderDoneScenes không bao giờ được reset (grep: chỉ có chỗ ghi ở đây). Video đã bỏ cuộc (renderAttempt=4) được chủ kênh bấm render lại, hoặc video xong rồi bị trả QC/render lại, hoặc cache .render mất: lượt hết ngân sách đầu tiên có doneNow ≤ renderDoneScenes cũ → attempt 5 > 3 → failed ngay sau 1 lượt = failed oan. Sửa: reset hai trường khi claim một lượt "mới" (status trước đó failed/ready/published, hoặc video vừa hoàn tất) và khi render thành công; thêm test tích hợp render.ts cho giveUp — status: open
- [major] src/lib/studio/render-progress.ts:19 — idleMinutes tính từ videos.updatedAt, nhưng Tracker ghi nhịp tim updatedAt mỗi phút (pipeline/progress.ts:26-32) kể cả khi bước không tiến. Bước "images" treo 2 giờ (vd Grok gọi lại 307 lần) vẫn hiện "chưa nhích 0–1 phút", cảnh báo 30 phút chỉ bật khi tiến trình đã chết (lúc requeueStuck đã lo). AC-9 không đạt. Sửa: lấy mốc từ log cuối của bước đang chạy (step.log.at, đã có trong progress) hoặc trường lastProgressAt riêng; test hiện tại dùng updatedAt == log.at nên không bắt được — status: open
- [major] src/lib/ai/codex-lease.test.ts:13 — DB giả tự cài lại ngữ nghĩa ON CONFLICT ... WHERE bằng JS (suy now từ expiresAt) nên test chỉ kiểm chính bản giả; câu setWhere thật (cast ::bigint, cột tham chiếu bảng đích) chưa chạy lần nào trên Postgres. Cùng nhóm: render.ts (pauseWhen/afterLifePass/lifePassVerdict), daily.ts renderQueue, render-liveness.ts requeueStuck/stillDeadAtWrite, render-dispatch.ts markRenderDispatched/notDispatchedRecently đều không có test tích hợp. Live: NOT RUN. Sửa: chạy câu upsert trên Postgres thật/pglite (2 holder, hết hạn, cùng holder, value thiếu expiresAt) và một lượt dry-run dispatch — status: open
- [minor] Gộp: (a) src/lib/video-insights-snapshot.ts:102 saveRetentionCurve không .catch — lỗi DB một khoá làm cả lượt đồng bộ rơi vào catch ngoài, mất snapshot video hiện tại và mọi video sau; (b) pipeline/render-dispatch.ts:33 fetch dispatch không AbortSignal.timeout — GitHub treo làm treo daily; (c) pipeline/render-dispatch.ts:9 brief §7 hứa rollback "MAX_RENDER_JOBS=0" và biến LIFE_RENDER_BUDGET_MINUTES nhưng MAX_RENDER_JOBS là const cứng và render.yml không truyền LIFE_RENDER_BUDGET_MINUTES; (d) pipeline/render-dispatch.ts:52 metaPatchSql là helper meta chung, render.ts dùng cho ngân sách — chuyển sang module meta/videos; (e) src/app/studio/analytics/publication-insights.tsx:124 `record?.curve.length` ném TypeError nếu bản ghi thiếu curve (readRetentionCurve chỉ cast, không kiểm dạng); (f) lượt dựng tại chỗ trong daily lưu cache khoá render-<run_id> còn render.yml chỉ restore render-<video_id>- → lượt kế do afterLifePass đẩy bắt đầu lại không cache, bị tính "không tiến bộ"; (g) pipeline/history-script.ts:236 claimHistoryVideo đặt rendering mà giữ run_url cũ (đã completed) tới khi history-render.ts:258 ghi run_url mới — cửa sổ ngắn requeueStuck mới có thể trả video lịch sử đang được nhận về queued; (h) render.ts CLI thoát mã 0 cả khi giveUp=failed — status: open

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: blocked
