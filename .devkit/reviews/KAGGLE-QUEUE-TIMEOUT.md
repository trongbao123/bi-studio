# Review Evidence — KAGGLE-QUEUE-TIMEOUT

- review_version: 2
- branch: fix-KAGGLE-QUEUE-TIMEOUT
- commit_reviewed: 6c56898a8d6e0cef1814185745f177b99bfee779
- review_round: 2
- created_at: 2026-12-06T17:08:00Z
- reviewer: dk-reviewer (Claude, adversarial)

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
| Correctness | 1 blocker, 2 major | waitKernel/finishI2v/expireQueuedKernel, 6 caller (tts, render, terrain, zimage, sfx, i2v). Đồng hồ hàng chờ không reset khi sang running + lỗi API bị coi là "queued" → xoá kernel đang chạy (repro chạy thật). TTS session còn `pending` sau khi kernel đã xoá. Render tính queue-timeout là 1 lần dựng lỗi (MAX_ATTEMPTS=2). |
| Security | 1 minor | finishI2v queue-timeout xoá kernel kể cả session KHÔNG owned (resumed từ file), vượt guard `ownedDisposableKernels` có sẵn. Không secret/input mới. |
| Performance | 1 minor | Cầu dao kiểm trong pushKernel SAU createDataset → vẫn upload dataset (render: images.tar + mix, i2v: ảnh) rồi mới bị chặn. Không thêm API poll. |
| Clean Code | sạch | queueTimeoutMinutes, queueExpired, queueTimeoutNotice, tripGpuQueueBreaker, expireQueuedKernel, waitKernel, finishI2v, terrainStopReason — tên đúng nghĩa; expireQueuedKernel vừa đo vừa trip+xoá, tên "expire" nói đúng side effect. |
| Dependency | n/a — không thêm package | |
| Pattern vetting | sạch | Mẫu stopAfterFailure (history-render.ts) đã vet; cầu dao module-level tương đương, có test. |
| Engineering judgment | 1 blocker (chung Correctness) | Thiết kế A đúng hướng, nhưng mô hình trạng thái hàng chờ sai: "since" phải là mốc queued LIÊN TỤC từ phản hồi thật, reset khi running, không tiến khi poll lỗi. |
| Distributed architecture | n/a — chỉ 1 service (Kaggle API là bên ngoài; retry/idempotency xét ở Correctness) | |
| Kiến trúc DI & control flow | sạch | Không ternary lồng mới; terrainStopReason thay ternary inline; expireQueuedKernel nhận param object; không phải repo NestJS. |
| Tuân bảng quy tắc (rule id) | clean-scan 0 blocking · 0 cảnh báo | RV-POLICY-IN-ADAPTER: OK (queueExpired thuần, tách khỏi I/O). RV-POLICY-SHAPE: OK. RV-REUSE: OK (dùng lại deleteTimedOutKernel, waitKernel). RV-OVERENGINEER: OK. RV-NAME-MEANING: OK. RV-TEST-QUALITY: pipeline/kaggle.test.ts AC-2 chỉ thử queued→running sạch, không thử poll lỗi sau running → không phát hiện blocker. RV-SECURITY: pipeline/kaggle.ts:472 (minor ownership). RV-PERF: pipeline/kaggle.ts:162 (minor upload trước khi chặn). RV-EDGE-CASES: pipeline/kaggle.ts:243, pipeline/tts-kaggle.ts:314, pipeline/render-kaggle.ts:252. |
| Tests | 82/82 pass (6 file) + repro đỏ | vitest kaggle/tts-kaggle/render-kaggle/scene-terrain/sfx-library/zimage xanh; repro tạm (đã xoá) QUEUED 1 poll → RUNNING → 1 lỗi fetch ở phút ~16 ⇒ `queue-timeout deleted=true`. Thiếu test cầu dao không chặn CPU (repro tay: OK). |
| Live | n/a — không gọi được Kaggle thật mà không đốt slot/quota GPU (quota còn ~3 credit tháng); thay bằng repro vitest với fetch giả | |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/KAGGLE-QUEUE-TIMEOUT.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Lỗi mạng/timeout/429 tạm thời: KHÔNG xử lý đúng — `.catch(() => queued)` đẩy đồng hồ hàng chờ (blocker).
- Trạng thái trung gian/chuyển trạng thái (queued → running → lỗi poll): tracker không reset (blocker).
- Resume/idempotency giữa các lượt (.render được cache): TTS session pending trỏ kernel đã xoá (major); render attempts (major).
- Kernel bị xoá/404: bị coi là queued → chờ thêm 15 phút (gộp vào major TTS).
- CPU kernel (gpu:false): OK — pushKernel:162 và waitKernel:247 đều loại trừ; repro tay xác nhận.
- Env sai (KAGGLE_QUEUE_TIMEOUT_MINUTES rỗng/âm/NaN): OK — rơi về 15.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/KAGGLE-QUEUE-TIMEOUT.md (người duyệt rồi mới add). -->
- [blocker] pipeline/kaggle.ts:226 — `tracker.since ??= now` đặt ở poll "queued" đầu tiên (mọi kernel vừa push đều queued) và KHÔNG BAO GIỜ reset khi sang running; cộng với `.catch(() => ({ phase: "queued" }))` ở pipeline/kaggle.ts:243 và :467, kernel đã RUNNING > 15 phút chỉ cần 1 lần kernels/status lỗi (5xx/429/timeout 60s, api() không retry) là queueExpired=true → deleteTimedOutKernel xoá kernel đang chạy (TTS/render/i2v/sfx/terrain/zimage) + trip cầu dao cả job. Repro: QUEUED 1 poll → RUNNING → fetch ném ở poll 50 (~16 phút) ⇒ phase=queue-timeout, DeleteKernel được gọi. Vi phạm invariant §7 brief + AC-2. Sửa gốc: chỉ đếm hàng chờ trên phản hồi thật; poll lỗi không bắt đầu/không tiến đồng hồ (không xoá trên poll lỗi); sang running/khác queued thì reset since=null (hoặc khoá hẳn hạn hàng chờ sau lần thấy running); thêm test "running + poll lỗi sau 15 phút không xoá" cho cả waitKernel và finishI2v — status: fixed
- [major] pipeline/tts-kaggle.ts:314 — queue-timeout trả về mà KHÔNG ghi session (vẫn `state: "pending"`) dù kernel đã bị xoá. `.render` được actions/cache giữ qua lượt (daily.yml:73-77) → lượt sau startKaggleTts (tts-kaggle.ts:173) dùng lại kernel đã xoá, bỏ qua pushKernel (nên cả cầu dao), waitKernel nhận 404 → catch → "queued" → chờ thêm 15 phút rồi lại queue-timeout; attempts không tăng nên lặp mãi mỗi lượt cho video đó. Sửa: ghi session state "failed"/"expired" (hoặc xoá session file) + deleteDataset như render-kaggle làm — status: fixed
- [major] pipeline/render-kaggle.ts:252 — queue-timeout ghi `state: "failed"` nên bị tính là 1 lần dựng lỗi; MAX_ATTEMPTS=2 (render-kaggle.ts:146). Hai lượt gặp hàng chờ GPU (tình trạng hạ tầng, không phải lỗi dựng) ⇒ render-kaggle.ts:244 ném "Kaggle đã dựng lỗi 2 lần" vĩnh viễn; trên runner GitHub (renderFallbackLocal()=false) render.ts:774 biến thành QuotaExhaustedError mỗi lượt → video kẹt hẳn. Trước diff: hàng chờ dài → nhánh timeout giữ session pending, không tốn attempt. Sửa: ghi trạng thái riêng (vd "queue-expired") không tăng attempts, hoặc ghi session với attempts giữ nguyên/giảm — status: fixed
- [minor] pipeline/kaggle.ts:472 — finishI2v xoá kernel khi queue-timeout kể cả session không có trong `ownedDisposableKernels` (session resumed từ i2v state file), trong khi nhánh timeout cũ (kaggle.ts:489) cố ý chỉ xoá khi `owned` ("Resumed sessions cannot authorize deleting a notebook"). Slug non-disposable là `mts-...-run-<id>-<stamp>` nên thực tế ít hại, nhưng phá guard có chủ đích; nên chỉ xoá khi owned hoặc ghi rõ lý do — status: fixed
- [minor] pipeline/kaggle.ts:162 — cầu dao kiểm SAU khi caller đã createDataset (render-kaggle pushSession upload images.tar+mix; startI2v upload ảnh; zimage.ts:59/scene-terrain.ts:171 không dọn dataset khi pushKernel ném → rò dataset). Nên export `gpuQueueBlocked()` để caller kiểm trước khi upload — status: wontfix(rò dataset đã sửa ở terrain/zimage + gpuQueueAvailable trước upload; render-kaggle pushSession và startI2v vẫn upload trước khi pushKernel chặn — chỉ tốn thời gian upload, không sai kết quả, chấp nhận cho task này)
- [minor] pipeline/sfx-library.ts:178 — recordGpuUsage chạy trước khi xét phase ⇒ queue-timeout ghi ~15 phút GPU dù kernel chưa từng chạy (làm quotaAllows ước sai). Đưa nhánh queue-timeout lên trước recordGpuUsage — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-06T17:39:41Z (6ee91b32bb928b46e1146b5853b913707fc69064..6c56898a8d6e0cef1814185745f177b99bfee779)

File đổi:
- pipeline/kaggle.test.ts
- pipeline/kaggle.ts
- pipeline/render-kaggle.test.ts
- pipeline/render-kaggle.ts
- pipeline/scene-terrain.ts
- pipeline/sfx-library.test.ts
- pipeline/sfx-library.ts
- pipeline/tts-kaggle.test.ts
- pipeline/tts-kaggle.ts
- pipeline/zimage.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/kaggle.ts — pollKernel trả {ok:false} khi lỗi, đồng hồ hàng chờ chỉ chạy trên phản hồi thật; sawRunning khoá hạn hàng chờ ở cả waitKernel và finishI2v; canDelete=Boolean(owned) giữ guard ownership. Blocker fixed. Ghi chú: kernel bị xoá/404 kéo dài giờ chờ tới hạn tổng (không xoá nhầm) — chấp nhận.
- reviewed: pipeline/kaggle.test.ts — test hồi quy đúng kịch bản repro vòng 1 (poll lỗi phút ~16) cho waitKernel + finishI2v, có test không xoá kernel resumed.
- reviewed: pipeline/tts-kaggle.ts — queue-timeout ghi state "expired" + dọn dataset; startKaggleTts chỉ reuse khi "pending" nên expired không bị dùng lại. Expired vẫn tính attempts (MAX=2) → tối đa lùi đọc local, không kẹt. Major fixed.
- reviewed: pipeline/tts-kaggle.test.ts — phủ ghi "expired" và không reuse phiên expired.
- reviewed: pipeline/render-kaggle.ts — "expired" không reuse, attempts giữ nguyên; nhánh failed≥MAX không bắt expired. Major fixed.
- reviewed: pipeline/render-kaggle.test.ts — 2 lượt queue-timeout liên tiếp attempts=1 + đối chứng failed thật vẫn kẹt sau 2 lần.
- reviewed: pipeline/scene-terrain.ts — gpuQueueAvailable trước upload, dọn dataset khi pushKernel ném; bị stopAfterFailure bắt như cũ.
- reviewed: pipeline/zimage.ts — như terrain; start() ném → begin() catch log, GPT vẽ hết.
- reviewed: pipeline/sfx-library.ts — queue-timeout trả trước recordGpuUsage. Minor fixed.
- reviewed: pipeline/sfx-library.test.ts — phủ không ghi giờ GPU khi queue-timeout.

Union mở rộng: KaggleTtsSession/KaggleRenderSession chỉ được đọc trong chính module (grep src/ pipeline/ scripts/ — UI/daily/DB không đọc kaggle-tts.json/kaggle-render.json); không có switch nào trên state/phase, mọi nơi so sánh bằng ===, không lọt nhánh.
Chạy: vitest kaggle/tts-kaggle/render-kaggle/sfx-library/scene-terrain 87/87 pass · clean-scan --branch 0 blocking 0 cảnh báo · tsc: chỉ lỗi PageProps sẵn có ở src/app/studio (ngoài diff).

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
