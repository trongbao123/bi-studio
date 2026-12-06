# Review Evidence — HISTORY-MULTIPASS

- review_version: 2
- review_round: 3 (định dạng evidence vẫn v2 — verify.sh chỉ nhận `review_version: 2`)
- branch: feat-HISTORY-MULTIPASS
- commit_reviewed: 0a55283d56319ae8bd860eff8e91902657feaff8
- created_at: 2026-12-06T14:05:25Z
- reviewer: dk-reviewer (Claude, vòng 3)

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
| Correctness | 2 major | renderAllScenes/readSceneResult/writeSceneResult/sceneFingerprint/pickSceneRenderer/artFor/pickArtwork/resumeOrStopAfterBudget/dispatchHistoryAuto/renderHistoryVideo catch + caller historyAuto, finishHistoryVideo. Vòng 1-2: C1,C2,I1,I2,I3,I4,C2-mới,C1-còn,I1-còn đều có trong code; 2 lỗi mới (xem Findings) |
| Security | sạch | scene.json parse phòng thủ (isStoredScene/isArtImage); JOB_ARG qua env; GH_TOKEN không log |
| Performance | sạch | 835 x (stat+ffprobe+readFile) mỗi lượt — không đáng kể so với 150s/cảnh; pool giữ thứ tự |
| Clean Code | 2 minor | tên mới qua test 3 câu hỏi (outOfBudget, readSceneResult, sceneFingerprint, resumeOrStopAfterBudget, HistoryScenesPendingError); doc sai vị trí ảnh history-scene-store.ts:155; comment mồ côi daily.ts:257 |
| Dependency | n/a — không thêm package | — |
| Pattern vetting | sạch | bám checkpointDirector + QuotaExhaustedError/track.pause có sẵn; subclass lỗi thay cơ chế dừng mới |
| Engineering judgment | 1 minor | phương án A (ngân sách + skip cảnh) hợp lý; EDL film-editor không chốt qua lượt nên style cảnh cũ/mới lệch |
| Distributed architecture | sạch | GitHub Actions concurrency group render-<video_id> (không cancel-in-progress) tuần tự hoá self-dispatch + daily dispatch: tối đa 1 pending, lượt kế chỉ chạy sau khi bước cache/save xong; exit 0 qua historyAuto return |
| Kiến trúc DI & control flow | sạch | không ternary lồng (history-script.ts:487 ternary đơn); history-scene-store.ts có I/O fs+ffprobe nhưng không phải file policy; repo không NestJS — n/a cho @Injectable |
| Tuân bảng quy tắc (rule id) | clean-scan 0 blocking · 0 cảnh báo; RV-* xem Ghi chú | RV-POLICY-IN-ADAPTER OK · RV-POLICY-SHAPE OK (outOfBudget object input) · RV-REUSE minor (dispatchHistoryAuto tự lặp lại automaticAiPaused của daily.ts:30) · RV-OVERENGINEER OK · RV-NAME-MEANING OK · RV-TEST-QUALITY history-render.test.ts khoá hành vi 'Commons lỗi → KHÔNG gọi drawArt' (khoá luôn regression) · RV-SECURITY OK · RV-PERF OK · RV-EDGE-CASES pipeline/history-render.ts:320 (pass chỉ có cảnh transient) |
| Tests | 136/136 pass (re-check 0a55283) | vitest history-scene-store, history-render, history-script, history-dispatch, daily, geocode, scene-art; thiếu ca 'hết ngân sách + mọi cảnh mới đều transient' |
| Live | hoãn sau merge (có điều kiện, xem finding Live) | chưa có run GitHub Actions thật nào (builder ghi rõ); cần canary gh workflow run render.yml --ref feat-HISTORY-MULTIPASS -f video_id=historyauto:<id> với HISTORY_SCENE_BUDGET_MINUTES=30 |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/HISTORY-MULTIPASS.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Concurrency/duplicate dispatch: concurrency group serialize — OK.
- Partial write (job kill giữa mp4): size + ffprobe duration — OK; scene.json ghi SAU mp4 — OK.
- Corrupt/foreign data: JSON hỏng, sai kiểu, vân tay lệch, file ảnh mất → null — OK, có test.
- Cross-tenant cache (2 video): key theo `historyauto:<seriesId>` (không phải video id), dir theo video id → không lẫn — OK.
- External dependency down (Commons/Grok): lỗi — xem finding major 1 và 2.
- Config rác (budget env): kẹp [30,300] — OK, nhưng trần 300 = timeout bước (finding minor).

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/HISTORY-MULTIPASS.md (người duyệt rồi mới add). -->
- [major] pipeline/history-render.ts:320 — `newlyBuilt++` đếm cả cảnh `transientFailure` dù cảnh đó KHÔNG được cất (dòng 313). Grok/Commons sập kiểu timeout chậm: lượt nào cũng tiêu hết 230 phút dựng thẻ chữ tạm thời, 0 cảnh được cất, nhưng builtThisPass >= 1 → resumeOrStopAfterBudget đẩy lượt kế → chuỗi job 300 phút lặp tới khi dịch vụ sống lại, đốt phút Actions mà không tiến. Đúng lớp lỗi guard I1 định chặn. Sửa: chỉ tăng khi đã writeSceneResult (đổi tên thành persistedThisPass) + test 'hết ngân sách, mọi cảnh mới đều transient → builtThisPass=0' [đã sửa 0a55283: persistedThisPass chỉ tăng sau writeSceneResult; test 'mọi cảnh mới đều transient → builtThisPass=0'] — status: fixed
- [major] pipeline/scene-art.ts:81 — pickArtwork (cùng pipeline/history-scene.ts:57 artFor) giờ NÉM khi Commons HTTP lỗi/429; artFor bắt chung một catch nên KHÔNG gọi drawArt nữa → cảnh thành thẻ chữ. Trên main, Commons lỗi → [] → AI vẽ tranh. Lượt cuối (hoặc video dựng xong 1 lượt) mà Commons rate-limit thì cảnh transient vẫn được đưa vào ghép và đăng dưới dạng thẻ chữ — hồi quy chất lượng, trái AC-4 'hành vi không đổi'. Test history-render.test.ts khoá luôn hành vi sai này. Sửa: trong artFor, findArt lỗi → vẫn thử drawArt, đánh transientFailure=true (không cất, lượt sau thử lại Commons) [đã sửa 0a55283: findArtOrTransient — Commons lỗi vẫn thử drawArt, transientFailure=true, không cất; test Commons lỗi + AI vẽ được / cả hai hỏng] — status: fixed
- [major] .github/workflows/render.yml:73 — Live: chưa có bằng chứng chạy thật của đường nhiều lượt (exit 0 → cache/save → lượt kế khôi phục đúng key `render-historyauto:<id>-` → bỏ qua cảnh đã dựng). Chỉ unit test với renderer giả. Cần 1 canary với HISTORY_SCENE_BUDGET_MINUTES=30 trên runner thật, dán log '⏱ Lượt này dựng X/Y' của 2 lượt liên tiếp — status: wontfix(hoãn theo coordinator: chưa chạy được trước merge vì self-dispatch trỏ ref main; ĐIỀU KIỆN: ngay sau merge chạy render.yml historyauto:<id> trên GitHub thật với HISTORY_SCENE_BUDGET_MINUTES=30, dán log '⏱ Lượt này dựng X/Y' của 2 lượt liên tiếp + lượt 2 dùng lại cảnh vào dòng Live; nếu lượt 2 không dùng lại cảnh nào thì mở lại finding này là blocker)
- [minor] pipeline/history-render.ts:441 — EDL film-editor gọi AI lại mỗi lượt (không checkpoint) nhưng cảnh dùng lại đã nướng camera/grade của EDL lượt trước; applyCrewMedia suy `originalStyles` từ EDL lượt hiện tại → look lệch giữa cảnh cũ/mới, có thể chồng grade 2 lần. Sửa: chốt edl.json qua lượt hoặc đưa style vào vân tay — status: wontfix(task sau — chốt EDL qua lượt)
- [minor] .github/workflows/render.yml:73 — thu hẹp restore-keys làm đổi hành vi kênh chuyện đời: Studio 'Render lại' (video_id = <id>) không còn khôi phục cache của daily (TTS đã đọc); lượt historyauto đầu tiên sau merge không lấy được cache key cũ. Ngược lại daily.yml:77 `restore-keys: render-` vẫn kéo cache lịch sử nhiều GB vào job daily rồi lưu lại bản sao → áp lực trần 10 GB. Ghi rõ trong brief hoặc cho daily prefix riêng — status: wontfix(task sau — prefix cache riêng cho daily/render)
- [minor] pipeline/history-script.ts:478 — builtThisPass<1 báo 'dừng để chủ kênh xem' nhưng video vẫn `queued`, daily.ts:254 (hasQueuedVideo) sẽ tự dispatch lại 2 lần/ngày → không thật sự dừng; sửa thông báo hoặc đặt cờ dừng [đã sửa 0a55283: thông báo nói rõ video vẫn queued, daily dựng lại] — status: fixed
- [minor] pipeline/history-scene-store.ts:34 — MAX_BUDGET_MINUTES=300 bằng timeout bước dựng (render.yml timeout-minutes: 300): đặt var 300 thì không còn thời gian ghép/QC, bước bị kill, video kẹt `rendering` 7 giờ. Trần nên ~260 [đã sửa 0a55283: MAX_BUDGET_MINUTES=260] — status: fixed
- [minor] pipeline/history-scene-store.ts:155 — comment nói ảnh nằm trong `dir` của VIDEO, thực tế findArt/drawArt ghi vào sceneDir; daily.ts:257 comment mồ côi kể việc dời hàm (COMMENT-HISTORY) [đã sửa 0a55283: comment sửa thành sceneDir; comment mồ côi daily.ts xoá] — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-06T14:19:22Z (6bcd4bd8da669fe78962e684bacc2b0f35aa3700..0a55283d56319ae8bd860eff8e91902657feaff8)

File đổi:
- pipeline/daily.ts
- pipeline/history-render.test.ts
- pipeline/history-render.ts
- pipeline/history-scene.ts
- pipeline/history-scene-store.test.ts
- pipeline/history-scene-store.ts
- pipeline/history-script.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/history-render.ts — persistedThisPass chỉ đếm cảnh đã writeSceneResult; truyền đúng vào HistoryScenesPendingError. Đúng.
- reviewed: pipeline/history-scene.ts — findArtOrTransient tách lỗi Commons; artFor vẫn thử drawArt; pickSceneRenderer trả transientFailure thật cho nhánh art. Hành vi Commons lỗi khớp lại main (AI vẽ thay), riêng cảnh đó không cất. Đúng, không thấy lỗi mới.
- reviewed: pipeline/history-scene-store.ts — MAX_BUDGET_MINUTES 260 < timeout 300; comment đúng vị trí ảnh. Đúng.
- reviewed: pipeline/history-script.ts — chỉ đổi chuỗi notify. Đúng.
- reviewed: pipeline/daily.ts — xoá comment mồ côi. Đúng.
- reviewed: pipeline/history-render.test.ts — 3 test mới phủ 2 Important (Commons lỗi + AI vẽ được, cả hai hỏng, lượt toàn transient → builtThisPass=0). Đủ.
- reviewed: pipeline/history-scene-store.test.ts — cập nhật biên kẹp 260. Đủ.
- Ghi chú (không phải finding): Commons sập kéo dài thì mỗi lượt vẽ AI lại các cảnh tranh đó (không cất) — tốn lượt AI nhưng có giới hạn; khi toàn cảnh transient, guard dừng tự đẩy, daily dựng lại.
- Lệnh: vitest 7 file (store, render, script, dispatch, daily, scene-art, geocode) → 136/136 pass; clean-scan.sh --branch → 0 blocking · 0 cảnh báo.

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
