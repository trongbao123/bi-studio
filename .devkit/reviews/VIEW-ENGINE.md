# Review Evidence — VIEW-ENGINE

- review_version: 2
- branch: feat-VIEW-ENGINE
- commit_reviewed: 3902c175cb5a25042ec83a3d5cf2c3315cb5db79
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
| Live | một phần — chấp nhận | LIVE (agent chính, Postgres production THẬT, script ngoài repo C:/Users/admin/view-engine-livetest/): lease-live.mts gọi acquireCodexRefreshLease/releaseCodexRefreshLease/readCodexLease thật trên khoá codex_refresh_lease, 11/11 kiểm tra × 5 lượt (giành khoá trống, từ chối holder khác còn hạn, cùng holder gia hạn expiresAt = mốc + CODEX_LEASE_MS, quá hạn bị giành, 2 acquire đồng thời qua Promise.all → đúng 1 true, holder thua nhả không xoá khoá của holder thắng; dọn sạch). inflight-live.mts countRenderJobsInFlight(new Date()) chỉ đọc = 5, khớp đếm độc lập (video 7, 8, 9, 17, 10003; loại 10095 lịch sử). NOT RUN: dispatch render.yml (GitHub chỉ chạy workflow từ main, chỉ chạy thật được sau merge → phải theo dõi lượt daily đầu tiên sau merge); UI Studio (Phân tích/Tình trạng) chưa mở trên trình duyệt, chỉ có test renderToStaticMarkup. Cổng root-cause verify.sh: NOT RUN (Python subprocess bash trên Windows chọn bash WSL hỏng — lỗi công cụ), không ghi là đạt |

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
- [blocker] src/lib/ai/codex-lease.ts:8 — CODEX_LEASE_MS=120s nhưng fn giữ quyền là codexImage (3–6 phút/ảnh) và token mới chỉ được lưu ở finally sau khi vẽ xong (src/lib/ai/cli.ts persistCodexAuth). Job A giành lease t=0, codex CLI xoay refresh token ngay đầu lệnh, vẽ tới t=5p mới lưu. Job B chờ 120s (waitForOtherCodexRefresh) thấy token vẫn cũ → vòng 2 tryAcquire thành công vì lease A đã hết hạn → gọi fn bằng refresh token đã bị đốt → OpenAI "refresh token was already used" = tái hiện đúng sự cố. Sửa ở gốc: lease phải phủ tới lúc token mới đã vào DB — tách bước refresh khỏi bước vẽ (refresh rồi saveSecret ngay, trong lease), hoặc gia hạn lease định kỳ khi fn còn chạy + lưu token ngay khi auth.json đổi; TTL ≥ trần thời gian codexImage — re-check: startCodexLeaseRenewal gia hạn 60s suốt fn, nhả trong finally sau khi persist; waiter chờ tới token mới/khoá trống, trần 25 phút rồi ném — status: fixed
- [blocker] src/lib/ai/codex-lease.ts:121 — nhánh "held" gọi fn(currentAuth()) = process.env, KHÔNG đọc lại DB sau khi giành lease. Job A làm mới xong lúc 10:05 và nhả lease; job B nạp env lúc 09:30, tới 10:10 codexNeedsRefresh(env cũ) = true → giành lease trống → gọi fn bằng token A đã xoay → khoá phiên. Lease hiện chỉ chặn hai job đua CÙNG LÚC, không chặn đua TUẦN TỰ (kịch bản phổ biến với 3 job render.yml song song). Sửa: sau khi held, `const fresh = await readAuth(); if (!needsRefresh(fresh)) return fn(fresh);` rồi mới refresh bằng fresh — và sửa codex-lease-retry.test.ts:39-49 (đang khẳng định gọi fn bằng STALE) — re-check: runHoldingLease đọc lại DB sau khi giành khoá, token mới thì nhả + dùng luôn; test case 22 — status: fixed
- [major] pipeline/daily.ts:175 — trần MAX_RENDER_JOBS áp cho MỖI lần gọi renderQueue, mà daily gọi renderQueue 3 lần/lượt (daily.ts:452, 466, 476); lần 2/3 loại video vừa dispatch (notDispatchedRecently) rồi đẩy 3 video KẾ → tới 9 job/lượt, cộng thêm job render.yml đang chạy từ lượt trước/afterLifePass không được tính. Vi phạm AC-5 "tối đa 3 job/lượt" và case 10. Sửa: đếm job đang bay (video rendering có run_url render.yml + queued có renderDispatchedAt gần đây) và trừ vào trần, hoặc giữ ngân sách dispatch ở cấp lượt daily (biến run) — re-check: renderJobsToStart trừ countRenderJobsInFlight — status: fixed
- [major] pipeline/render.ts:1553 — attemptStartedAt lấy lúc renderVideo claim, không phải lúc job bắt đầu. Đường fallback (dispatch 403/lỗi) dựng tại chỗ trong job daily: daily đã tiêu thời gian viết chương; pool RENDER_PARALLEL=2 trên kế hoạch 3 video → video thứ 3 bắt đầu khi video 1 xong (~phút 230+), được thêm 230 phút → vượt trần 355 → bị cắt giữa chừng, đúng sự cố (2) mà nhánh muốn sửa. Sửa ở gốc: hạn chót tính từ mốc khởi động tiến trình/job (vd process start hoặc env do workflow ghi) và min với ngân sách còn lại của job — re-check: mốc = RENDER_PROCESS_STARTED_AT — hệ quả mới xem finding render.ts:1517 bên dưới — status: fixed
- [major] pipeline/render.ts:1495 — meta.renderAttempt/renderDoneScenes không bao giờ được reset (grep: chỉ có chỗ ghi ở đây). Video đã bỏ cuộc (renderAttempt=4) được chủ kênh bấm render lại, hoặc video xong rồi bị trả QC/render lại, hoặc cache .render mất: lượt hết ngân sách đầu tiên có doneNow ≤ renderDoneScenes cũ → attempt 5 > 3 → failed ngay sau 1 lượt = failed oan. Sửa: reset hai trường khi claim một lượt "mới" (status trước đó failed/ready/published, hoặc video vừa hoàn tất) và khi render thành công; thêm test tích hợp render.ts cho giveUp — re-check: bộ đếm chỉ có nghĩa khi meta.renderPauseKind='budget'; claim xoá dấu; catch đọc v.meta chụp ở render.ts:1516 TRƯỚC claim ở 1531 — đã kiểm thứ tự độc lập — status: fixed
- [major] src/lib/studio/render-progress.ts:19 — idleMinutes tính từ videos.updatedAt, nhưng Tracker ghi nhịp tim updatedAt mỗi phút (pipeline/progress.ts:26-32) kể cả khi bước không tiến. Bước "images" treo 2 giờ (vd Grok gọi lại 307 lần) vẫn hiện "chưa nhích 0–1 phút", cảnh báo 30 phút chỉ bật khi tiến trình đã chết (lúc requeueStuck đã lo). AC-9 không đạt. Sửa: lấy mốc từ log cuối của bước đang chạy (step.log.at, đã có trong progress) hoặc trường lastProgressAt riêng; test hiện tại dùng updatedAt == log.at nên không bắt được — re-check: mốc = log cuối của bước — hệ quả mới xem finding render-progress.ts:17 bên dưới — status: fixed
- [major] src/lib/ai/codex-lease.test.ts:13 — DB giả tự cài lại ngữ nghĩa ON CONFLICT ... WHERE bằng JS (suy now từ expiresAt) nên test chỉ kiểm chính bản giả; câu setWhere thật (cast ::bigint, cột tham chiếu bảng đích) chưa chạy lần nào trên Postgres. Cùng nhóm: render.ts (pauseWhen/afterLifePass/lifePassVerdict), daily.ts renderQueue, render-liveness.ts requeueStuck/stillDeadAtWrite, render-dispatch.ts markRenderDispatched/notDispatchedRecently đều không có test tích hợp. Live: NOT RUN. Sửa: chạy câu upsert trên Postgres thật/pglite (2 holder, hết hạn, cùng holder, value thiếu expiresAt) và một lượt dry-run dispatch — re-check: test hàm thuần mới đã thêm; câu upsert setWhere và countRenderJobsInFlight vẫn chưa chạy trên Postgres thật, Live NOT RUN — re-check vòng 3: live trên Postgres production (script ngoài repo C:/Users/admin/view-engine-livetest/lease-live.mts): 11/11 kiểm tra × 5 lượt, gồm 2 acquire đồng thời trên khoá hết hạn → đúng 1 true; inflight-live.mts countRenderJobsInFlight = 5 khớp đếm độc lập, loại đúng video lịch sử — status: fixed
- [minor] Gộp: (a) src/lib/video-insights-snapshot.ts:102 saveRetentionCurve không .catch — lỗi DB một khoá làm cả lượt đồng bộ rơi vào catch ngoài, mất snapshot video hiện tại và mọi video sau; (b) pipeline/render-dispatch.ts:33 fetch dispatch không AbortSignal.timeout — GitHub treo làm treo daily; (c) pipeline/render-dispatch.ts:9 brief §7 hứa rollback "MAX_RENDER_JOBS=0" và biến LIFE_RENDER_BUDGET_MINUTES nhưng MAX_RENDER_JOBS là const cứng và render.yml không truyền LIFE_RENDER_BUDGET_MINUTES; (d) pipeline/render-dispatch.ts:52 metaPatchSql là helper meta chung, render.ts dùng cho ngân sách — chuyển sang module meta/videos; (e) src/app/studio/analytics/publication-insights.tsx:124 `record?.curve.length` ném TypeError nếu bản ghi thiếu curve (readRetentionCurve chỉ cast, không kiểm dạng); (f) lượt dựng tại chỗ trong daily lưu cache khoá render-<run_id> còn render.yml chỉ restore render-<video_id>- → lượt kế do afterLifePass đẩy bắt đầu lại không cache, bị tính "không tiến bộ"; (g) pipeline/history-script.ts:236 claimHistoryVideo đặt rendering mà giữ run_url cũ (đã completed) tới khi history-render.ts:258 ghi run_url mới — cửa sổ ngắn requeueStuck mới có thể trả video lịch sử đang được nhận về queued; (h) render.ts CLI thoát mã 0 cả khi giveUp=failed — re-check: sửa hết trừ (f) giữ nguyên theo quyết định agent chính, (g) chuyển sang minor re-check — status: fixed
- [major] src/lib/studio/render-progress.ts:17 — (mới, do phần sửa) Tracker.tick không kèm text KHÔNG ghi log (pipeline/progress.ts:64-68). Bước "images" của video lịch sử chỉ tick không text (pipeline/history-render.ts:339,356; `log` ở :450 là console) và bước "video" của chuyện đời cũng tick không text (render.ts:1829) → log cuối mãi là "Bắt đầu" của track.start → đang dựng đều đặn vẫn hiện "Nghi kẹt · chưa nhích 31+ phút" sau 30 phút, mọi video lịch sử 4,5 giờ đều bị tô cảnh báo. AC-9 đổi từ âm tính giả sang dương tính giả. Sửa ở gốc: Tracker ghi mốc tiến độ mỗi lần tick (vd step.lastTickAt hoặc log khi tick không text) và renderStage lấy max(log cuối, lastTickAt); thêm test tick-không-text — re-check vòng 3: Tracker.tick ghi step.tickAt mỗi lần tick (pipeline/progress.ts:68); lastMovementAt lấy max(log cuối, tickAt). Đã grep: tick là đường DUY NHẤT tăng part.done (progress.ts:67); i2v/kaggle tick kèm text; normalizeProgress giữ tickAt — status: fixed
- [major] pipeline/render.ts:1517 — (mới, do phần sửa) ngân sách giờ tính từ đầu tiến trình nhưng renderVideo vẫn claim + chạy bước trước khi dựng cảnh khi ngân sách tiến trình ĐÃ cạn. Đường dựng tại chỗ (dispatch 403, hoặc rollback RENDER_MAX_JOBS=0 mà brief quảng cáo): daily lần gọi renderQueue thứ 1 dựng video V tới phút 230 → dừng ngân sách (attempt 1, done 300); lần gọi 2 và 3 cùng lượt (daily.ts:466, 476) lại claim V, cảnh cache được đếm, dừng ngay ở cảnh chưa dựng đầu tiên → done 300 = before 300 → attempt 2, rồi 3; lượt daily sau có tiến bộ thì attempt GIỮ 3 (nextRenderAttempt không reset khi tiến bộ, trái doc "liên tiếp"), lượt dừng kế → 4 → failed oan + đốt lại TTS/đạo diễn mỗi lần claim. Sửa ở gốc: không claim/không bắt đầu video chuyện đời khi lifeBudgetExceeded(RENDER_PROCESS_STARTED_AT) đã đúng (để queued, không đụng bộ đếm), và lượt dừng mà chưa dựng cảnh mới nào do hết giờ từ trước không tính là không tiến bộ; đồng thời reset attempt về 1 khi có tiến bộ cho đúng nghĩa "liên tiếp" — re-check vòng 3: shouldDeferLifeClaim chặn TRƯỚC claim (render.ts:1529), video giữ queued, không đụng bộ đếm; nextRenderAttempt có tiến bộ → attempt 1 (đếm liên tiếp) — status: fixed
- [minor] Gộp re-check: (a) pipeline/render-liveness.ts stillDeadAtWrite nhánh run-kết-thúc chỉ so run_url, không so updatedAt đã quét → claim lịch sử (history-script.ts:236 giữ run_url cũ, đổi updatedAt) xảy ra giữa lúc quét và lúc ghi (≤5s tra GitHub) vẫn bị requeue; thêm `lte(updatedAt, scanned.updatedAt)`; (b) src/lib/ai/codex-lease.ts runHoldingLease: readCodexAuthFromDb dùng loadSecrets vốn NUỐT lỗi DB và giữ env → DB chập chờn ngay sau khi giành khoá thì "đọc lại" trả token env có thể đã xoay; nên đọc thẳng DB và ném khi lỗi; (c) lượt gia hạn đang bay có thể ghi lại khoá sau khi nhả (builder tự khai, tồn ≤120s, waiter vẫn thấy token mới trước) — chấp nhận — re-check vòng 3: (a) stillDeadAtWrite thêm updated_at <= mốc quét (render-liveness.ts:67); (b) readCodexAuthFromDb đọc thẳng api_keys + decrypt, lỗi thì ném, runHoldingLease nhả khoá rồi ném; (c) chấp nhận như vòng 2 — status: fixed
- [minor] Gộp vòng 3: (a) pipeline/render.ts:1529 hoãn claim vẫn trả về bình thường nên pipeline/daily.ts:182 đếm run.rendered++ → chainNextRun (daily.ts:297) gọi thêm một lượt daily và log "N video render" sai số. Kịch bản: dựng tại chỗ (403 hoặc RENDER_MAX_JOBS=0), lần gọi renderQueue thứ 2 hoãn video V → lượt daily mới được đẩy. Đã soi: KHÔNG lặp vô hạn (lượt mới có ngân sách mới nên dựng thật; video không tiến bộ vẫn tới giveUp sau 3 lượt liên tiếp; hết video thì rendered=0 và chuỗi dừng) nhưng tốn phút Actions và báo cáo sai. Nên trả outcome "deferred" và không tính vào rendered; (b) src/lib/studio/render-progress.ts:18 một thao tác ffmpeg đơn dài không tick (ghép/đốt phụ đề lịch sử, comment ở progress.ts nói ~30 phút) vẫn có thể hiện "Nghi kẹt" đúng ở ngưỡng 30 phút — nhãn mềm, chấp nhận; (c) .devkit/edge-cases/VIEW-ENGINE.md:30 case 13 còn ghi "attempt giữ 2", trái với hành vi mới (attempt về 1, case 29) — sửa chữ; (d) pipeline/render-liveness.ts:67 so updated_at bằng giá trị Date đọc từ DB (độ chính xác ms); hiện mọi lần ghi updated_at của video rendering đều từ new Date() nên khớp, nhưng nếu sau này có chỗ ghi bằng now() của SQL (µs) thì nhánh run-kết-thúc sẽ không bao giờ khớp → video kẹt; giữ ghi chú — status: open

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-07T15:46:37Z (a74a780080fd6f33a592be6dbe0c826f15a994b0..62ef3982655da3d9f5bb15f03001195a42e87ef9)

File đổi:
- pipeline/daily.ts
- pipeline/images.ts
- pipeline/life-budget.test.ts
- pipeline/life-budget.ts
- pipeline/render.ts
- pipeline/render-dispatch.test.ts
- pipeline/render-dispatch.ts
- pipeline/render-liveness.test.ts
- pipeline/render-liveness.ts
- pipeline/video-meta.ts
- src/lib/ai/codex-lease.test.ts
- src/lib/ai/codex-lease.ts
- src/lib/ai/codex-lease-retry.test.ts
- src/lib/retention-store.test.ts
- src/lib/retention-store.ts
- src/lib/studio/render-progress.test.ts
- src/lib/studio/render-progress.ts
- src/lib/video-insights-snapshot.test.ts
- src/lib/video-insights-snapshot.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/daily.ts — renderJobsToStart + countRenderJobsInFlight đúng trần toàn cục; còn major render.ts:1517 ở đường dựng tại chỗ
- reviewed: pipeline/images.ts — truyền readLease, không đổi gì khác — OK
- reviewed: pipeline/life-budget.ts — RENDER_PROCESS_STARTED_AT + renderPauseKind đúng; attempt không reset khi tiến bộ (major render.ts:1517)
- reviewed: pipeline/life-budget.test.ts — phủ lifePassVerdict/lifeRenderStateOf; thiếu ca "ngân sách tiến trình đã cạn trước khi claim"
- reviewed: pipeline/render.ts — v.meta chụp ở 1516 trước claim 1531, claim xoá renderPauseKind, giveUp ném Error thường (CLI mã 1) — OK; thiếu chặn claim khi ngân sách đã cạn (major)
- reviewed: pipeline/render-dispatch.ts — trần env RENDER_MAX_JOBS, timeout 15s, đếm in-flight loại history theo genre khớp isHistoryStory — OK
- reviewed: pipeline/render-dispatch.test.ts — phủ renderJobsToStart (inFlight, maxJobs 0) — OK
- reviewed: pipeline/render-liveness.ts — ân hạn 5 phút đúng; minor (a) điều kiện ghi
- reviewed: pipeline/render-liveness.test.ts — phủ runEndCountsAsDead quanh mốc 5 phút — OK
- reviewed: pipeline/video-meta.ts — helper meta tách đúng chỗ, key truyền tham số ::text — OK
- reviewed: src/lib/ai/codex-lease.ts — blocker 1/2 đã sửa ở gốc; minor (b)(c)
- reviewed: src/lib/ai/codex-lease.test.ts — gỡ test của hàm đã xoá — OK; SQL thật vẫn chưa kiểm (major test còn mở)
- reviewed: src/lib/ai/codex-lease-retry.test.ts — test cũ khoá bug đã viết lại; case 21/22/free/timeout đúng thiết kế mới — OK
- reviewed: src/lib/retention-store.ts — isRetentionRecord chặn bản ghi sai hình — OK
- reviewed: src/lib/retention-store.test.ts — OK
- reviewed: src/lib/studio/render-progress.ts — log cuối thay updatedAt, nhưng tick không text không ghi log → major mới
- reviewed: src/lib/studio/render-progress.test.ts — không có ca tick không text/bước chỉ có "Bắt đầu" kéo dài
- reviewed: src/lib/video-insights-snapshot.ts — saveRetentionCurve .catch — OK
- reviewed: src/lib/video-insights-snapshot.test.ts — OK
- Cổng root-cause verify.sh: NOT RUN (lỗi công cụ bash WSL) — không ghi là đạt. Live: NOT RUN.

## Re-check 2026-12-07T15:57:11Z (62ef3982655da3d9f5bb15f03001195a42e87ef9..3902c175cb5a25042ec83a3d5cf2c3315cb5db79)

File đổi:
- pipeline/life-budget.test.ts
- pipeline/life-budget.ts
- pipeline/progress.test.ts
- pipeline/progress.ts
- pipeline/render.ts
- pipeline/render-liveness.test.ts
- pipeline/render-liveness.ts
- src/lib/ai/codex-lease.ts
- src/lib/ai/codex-lease-retry.test.ts
- src/lib/flow/progress.ts
- src/lib/studio/render-progress.test.ts
- src/lib/studio/render-progress.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/life-budget.ts — shouldDeferLifeClaim + đếm liên tiếp đúng — OK
- reviewed: pipeline/life-budget.test.ts — case 28/29 + đổi kỳ vọng case 13 khớp thiết kế mới (không phải sửa test cho khớp bug) — OK
- reviewed: pipeline/progress.ts — tick ghi tickAt, không đẩy log — OK; tick là đường duy nhất tăng part.done (đã grep)
- reviewed: pipeline/progress.test.ts — OK
- reviewed: pipeline/render.ts — hoãn claim đặt sau qcReturn, trước claim; chỉ chuyện đời — OK; minor vòng 3 (a) đếm rendered
- reviewed: pipeline/render-liveness.ts — điều kiện ghi thêm updated_at <= mốc quét, requeueStuck truyền updatedAt của lượt quét — OK
- reviewed: pipeline/render-liveness.test.ts — dựng SQL qua PgDialect, kiểm run_url + updated_at — OK
- reviewed: src/lib/ai/codex-lease.ts — đọc thẳng api_keys (SECRETS_KEY), decrypt, lỗi thì ném; không có bản web thì dùng env như applyToEnv — OK
- reviewed: src/lib/ai/codex-lease-retry.test.ts — case 30 (DB lỗi sau khi giành khoá → nhả + ném, fn không gọi) — OK
- reviewed: src/lib/flow/progress.ts — thêm tickAt tùy chọn, normalizeProgress giữ trường — OK
- reviewed: src/lib/studio/render-progress.ts — max(log cuối, tickAt), mốc hỏng bỏ qua — OK; minor (b)
- reviewed: src/lib/studio/render-progress.test.ts — case 27 — OK

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
