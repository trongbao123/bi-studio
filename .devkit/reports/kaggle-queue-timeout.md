# Báo cáo KAGGLE-QUEUE-TIMEOUT

Branch: `fix-KAGGLE-QUEUE-TIMEOUT` · worktree: `C:/Users/admin/ma-ton-studio-fix-KAGGLE-QUEUE-TIMEOUT`
Design brief: `.devkit/design/KAGGLE-QUEUE-TIMEOUT.md` (mục 6 Scope cập nhật ở vòng sửa review 1 — thêm 2 file test).

## Vòng sửa review 1 (blocked → sửa, xem review evidence `.devkit/reviews/KAGGLE-QUEUE-TIMEOUT.md`)

Diff: `.devkit/reports/review-kaggle-queue-fix1.diff`. Commit: xem cuối báo cáo.

**Blocker — `pipeline/kaggle.ts:226` (cũ) đồng hồ hàng chờ không reset khi sang "running" + lỗi poll bị coi là "queued" → xoá kernel đang chạy thật.**
Reviewer tái hiện: kernel push → 1 poll "queued" → sang "running" → tới phút ~16, ĐÚNG MỘT LẦN `kernels/status` lỗi (5xx/timeout/mạng chập chờn) → `.catch(() => ({ phase: "queued" }))` biến lỗi thành "queued" → `tracker.since` (đặt từ lần đầu, không bao giờ reset) đã quá 15 phút → `queueExpired` = true → `deleteTimedOutKernel` xoá kernel ĐANG CHẠY THẬT. Vi phạm AC-2 + invariant §7.
Sửa gốc: thêm `pollKernel` (kaggle.ts) — lỗi poll trả `{ ok: false }`, KHÔNG đoán phase; `waitKernel`/`finishI2v` chỉ xử lý nhánh `polled.ok` (phase/tracker/`onPhase` chỉ cập nhật trên phản hồi THẬT, lỗi poll giữ nguyên trạng thái cũ, không đẩy đồng hồ). Thêm cờ `sawRunning`: một khi đã thấy "running" thì khoá hẳn việc kiểm hạn hàng chờ cho kernel đó cho tới hết hàm — poll lỗi/trạng thái lạ sau đó không bao giờ đưa nó về nhánh queue-timeout.
Test (đúng kịch bản reviewer): `pipeline/kaggle.test.ts` — "vòng 1 review: queued → running → 1 lần poll lỗi ở phút ~16 → KHÔNG xoá kernel đang chạy" (mức `waitKernel`) + test tương đương ở mức `finishI2v` (describe "finishI2v — hạn hàng chờ GPU"). Cả hai: `result.phase` không phải `"queue-timeout"`, không có lệnh `DeleteKernel` nào.

**Major 1 — `pipeline/tts-kaggle.ts:314` (cũ) queue-timeout không ghi lại session → lượt sau dùng lại kernel đã xoá, 404 hiểu lầm "queued", lặp vô hạn.**
Sửa: thêm trạng thái `KaggleTtsSession.state: "expired"` (khác "pending"/"done") — `finishKaggleTts` ghi `state: "expired"` + `deleteDataset` khi queue-timeout; `startKaggleTts` không còn nhánh nào reuse phiên "expired" (chỉ reuse "pending"), nhưng `attempts` cũ vẫn giữ để không đẩy kernel vô hạn (gạn ở `MAX_ATTEMPTS`).
Test: `pipeline/tts-kaggle.test.ts` — "phiên 'expired' ... KHÔNG được dùng lại — đẩy kernel mới" (startKaggleTts) + "queue-timeout ghi session state 'expired'" (finishKaggleTts).

**Major 2 — `pipeline/render-kaggle.ts:252` (cũ) queue-timeout ghi `state: "failed"` → tính vào `MAX_ATTEMPTS=2` → kẹt vĩnh viễn (render.ts:774 → QuotaExhaustedError mỗi lượt).**
Sửa: thêm trạng thái `KaggleRenderSession.state: "expired"` (khác "failed") — queue-timeout ghi "expired", không reuse (như "failed") nhưng `attempts` GIỮ NGUYÊN (không +1) khi đẩy kernel mới cho phiên "expired" — hàng chờ GPU không tính là một lượt dựng lỗi.
Test: `pipeline/render-kaggle.test.ts` (file mới thêm mock network cho `renderOnKaggle`, trước đó chỉ test hàm thuần) — "queue-timeout KHÔNG tính vào attempts — lượt sau vẫn còn quyền thử" (2 lượt queue-timeout liên tiếp, `attempts` luôn =1, `pushKernel` gọi 2 lần) + test đối chứng "'queue-timeout' khác 'failed' thật" (lỗi kernel thật vẫn tăng attempts và kẹt sau 2 lần, hành vi KHÔNG đổi).

**Minor 1 — `pipeline/kaggle.ts:472` (cũ) `finishI2v` xoá kernel cả khi session KHÔNG `owned` (resumed), phá guard có chủ đích ("Resumed sessions cannot authorize deleting a notebook").**
Sửa: `expireQueuedKernel` nhận thêm `canDelete` (mặc định true); `finishI2v` truyền `canDelete: Boolean(owned)` — chỉ xoá kernel khi session được push trong CHÍNH process này (`ownedDisposableKernels`), khớp đúng ranh giới nhánh hết hạn tổng đã có từ trước.
Test: `pipeline/kaggle.test.ts` — "queued quá 15 phút trên phiên RESUMED ... → trả lý do hàng chờ, KHÔNG tự xoá kernel" (đối chứng với test "phiên disposable của process này" → CÓ xoá).

**Minor 2 — `pipeline/kaggle.ts:162` (cũ) cầu dao kiểm SAU khi caller đã `createDataset`; `zimage.ts:59`/`scene-terrain.ts:171` không dọn dataset khi `pushKernel` ném (rò dataset).**
Sửa: export `gpuQueueAvailable()` (kaggle.ts) — `kaggleTerrainJob` (scene-terrain.ts) và `ZImageRun.start` (zimage.ts) kiểm TRƯỚC khi `createDataset` (tránh tốn upload khi cầu dao đã bật), VÀ bọc `pushKernel(...).catch(async (e) => { await deleteDataset(auth, dataset); throw e; })` để dọn dataset khi push ném vì BẤT KỲ lý do nào (cầu dao hoặc lỗi khác) — 4 bên gọi còn lại (tts-kaggle/render-kaggle/sfx-library/i2v) đã có try/catch/finally dọn dataset từ vòng build đầu, không cần sửa thêm.
Chưa có test mạng riêng cho 2 file này ở vòng này (xem "Việc còn nợ").

**Minor 3 — `pipeline/sfx-library.ts:178` (cũ) `recordGpuUsage` chạy TRƯỚC khi xét phase ⇒ ghi ~15 phút GPU dù kernel chưa từng chạy.**
Sửa: chuyển nhánh `queue-timeout` lên TRƯỚC `recordGpuUsage` (return sớm, không ghi); nhánh "timeout"/"failed" (kernel có chạy thật) vẫn ghi như cũ.
Test: `pipeline/sfx-library.test.ts` — "hàng chờ GPU quá hạn → giữ hàng đợi, KHÔNG ghi giờ GPU".

### Test/kiểm lại sau vòng sửa 1

```
node node_modules/vitest/vitest.mjs run pipeline/
  → 96 file, 1021 test — TẤT CẢ PASS.

npx tsc --noEmit -p .
  → 0 lỗi mới (lỗi còn lại chỉ ở src/app/**/*.tsx, PRE-EXISTING, không chạm pipeline/).

npx eslint pipeline/kaggle.ts pipeline/kaggle.test.ts pipeline/tts-kaggle.ts pipeline/tts-kaggle.test.ts \
  pipeline/render-kaggle.ts pipeline/render-kaggle.test.ts pipeline/scene-terrain.ts pipeline/zimage.ts \
  pipeline/sfx-library.ts pipeline/sfx-library.test.ts pipeline/i2v.ts
  → 1 warning PRE-EXISTING (kaggle.test.ts:76 '_init' unused, dòng cũ không thuộc diff) — 0 lỗi mới.
```

clean-scan.sh --branch:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ ffa8b55 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
(đã đổi tên `queuedForeverFetchWithUpload` → `queuedForeverI2vFetch` trong lúc viết test vì clean-scan cảnh báo NAME-WITH ở lượt quét đầu của vòng sửa này.)

### Bằng chứng clean code — vòng sửa 1

- `pipeline/kaggle.ts:pollKernel` — contract rõ (`{ ok: true, ...KernelState } | { ok: false }`), không đoán dữ liệu khi lỗi, một trách nhiệm (đọc trạng thái, không quyết định).
- `pipeline/kaggle.ts:expireQueuedKernel` — thêm field `canDelete` vào đối tượng tham số có sẵn (vẫn 1 tham số), guard rõ (`o.canDelete ?? true`).
- `pipeline/render-kaggle.ts`/`pipeline/tts-kaggle.ts` — thêm trạng thái `"expired"` riêng biệt với `"failed"`/`"pending"` (không tái dùng "failed" rồi chắp thêm cờ bool — tên trạng thái tự nói rõ nghĩa, đúng domain).

### Việc còn nợ sau vòng sửa 1

- Chưa có test mạng riêng xác nhận `gpuQueueAvailable()`/dọn dataset ở `scene-terrain.ts`/`zimage.ts` khi cầu dao
  chặn (minor 2) — logic giống idiom đã test kỹ ở `tts-kaggle.ts`/`render-kaggle.ts`/`kaggle.ts` (catch → xoá
  dataset → ném lại), rủi ro thấp; để reviewer soi lại nếu cần test riêng.
- `render-kaggle.test.ts` giờ mock `node:fs/promises` (symlink → copyFile) và `node:child_process` (execFile) để
  vượt qua giới hạn quyền symlink của Windows sandbox khi test `renderOnKaggle` — ghi rõ lý do trong comment đầu
  file; môi trường CI Linux/macOS có quyền symlink thật không cần mock này nhưng mock không ảnh hưởng tính đúng
  của test (chỉ bỏ qua bước đóng gói ảnh thật, không phải logic đang kiểm).

## Tóm tắt

Kaggle đứng hàng chờ GPU ("queued") không được cấp slot thì trước đây pipeline chỉ có hạn chờ TỔNG (45–75 phút tuỳ việc)
nên job treo hàng giờ dù quota còn nguyên. Giờ tách riêng hạn hàng chờ (`KAGGLE_QUEUE_TIMEOUT_MINUTES`, mặc định 15
phút): quá hạn này ở phase "queued" → xoá kernel ngay (giải slot), lùi về dự phòng hiện có, và bật cầu dao theo
process để các lượt sau trong CÙNG job không đẩy kernel GPU mới nữa (tránh lặp lại 15 phút chờ nhiều lần).

Toàn bộ logic tập trung ở `pipeline/kaggle.ts` (đúng kiến trúc đã chốt ở design brief §4) — các bên gọi chỉ cần xử lý
kết quả mới (`phase: "queue-timeout"`), không tự đếm giờ hàng chờ riêng.

## AC-1..AC-4

- **AC-1 (xoá kernel + lùi dự phòng khi hàng chờ quá hạn):** `waitKernel` và `finishI2v` (pipeline/kaggle.ts) theo dõi
  mốc bắt đầu "queued" bằng `queueExpired(queuedSince, now, limitMs)` (hàm thuần). Quá hạn → `expireQueuedKernel`
  gọi `deleteTimedOutKernel` (đã có, nội bộ) để giải slot, rồi trả `phase: "queue-timeout"` (waitKernel) hoặc
  `I2vOutcome` rỗng với `reason` (finishI2v) — bên gọi lùi về dự phòng NGAY, không chờ hạn tổng.
- **AC-2 (kernel "running" không bị cắt bởi hạn hàng chờ):** điều kiện queue-timeout chỉ kiểm khi `phase === "queued"`;
  một khi kernel sang "running" thì không bao giờ quay lại nhánh đó — vẫn chạy tới `deadline` tổng như cũ.
  Test: `kaggle.test.ts` "AC-2: kernel sang running thì hạn hàng chờ không cắt".
- **AC-3 (cầu dao theo process):** module-level `gpuQueueTripped` (kaggle.ts) được `tripGpuQueueBreaker` bật đúng một
  lần + log cảnh báo một lần; `pushKernel` kiểm cờ này ở đầu hàm và từ chối đẩy kernel GPU mới (`(o.gpu ?? true)`)
  nếu đã bật — ném lỗi ngay, KHÔNG gọi API Kaggle nào. Mọi bên gọi `pushKernel` (startI2v, startKaggleTts,
  pushSession render, kaggleTerrainJob, ZImageRun.start, runSfxQueue) đã có try/catch/outcome rỗng sẵn nên tự lùi
  dự phòng mà không cần sửa thêm. Test: `kaggle.test.ts` "AC-3: ... pushKernel GPU kế tiếp ... bị chặn ngay".
- **AC-4 (log/Telegram nêu rõ số phút + dự phòng):** `queueTimeoutNotice(minutes, fallback)` →
  `"Kaggle chưa cấp GPU sau {N} phút — lùi về {fallback}"`, dùng lại ở tts-kaggle/render-kaggle/sfx-library/zimage
  (mỗi bên điền đúng tên dự phòng của mình: "đọc local", "dựng tại chỗ (ffmpeg) hoặc xếp hàng", "giữ hàng đợi, dùng
  tiếng gần nhất", "GPT vẽ bù"); `kaggleTerrainJob`/`finishI2v` tự ghép câu tương tự trong message riêng.

## Từng bên gọi

- **pipeline/tts-kaggle.ts (`finishKaggleTts`):** truyền `gpu: session.gpu` cho `waitKernel` (session.gpu đã sẵn có
  từ `startKaggleTts`) — kernel CPU (`TTS_HOST=kaggle-cpu`) KHÔNG áp hạn hàng chờ (đúng non-goal). Nhánh
  `phase === "queue-timeout"` trả `outcome(0, 0, queueTimeoutNotice(...))`: không tải file nào (`downloadTo` không
  được gọi, test xác nhận) → `narrate()` thấy cache miss, tự đọc local đoạn đó (cơ chế cache-miss có sẵn, không cần
  đổi gì ở `narrate()`).
- **pipeline/render-kaggle.ts (`renderOnKaggle`):** nhánh queue-timeout ghi `state: "failed"` + xoá dataset (kernel
  đã bị `waitKernel` xoá), ném `RenderKaggleError(queueTimeoutNotice(...))` — `buildVideo` (không trong scope) đã có
  catch `RenderKaggleError` để lùi ffmpeg CPU tại chỗ hoặc xếp video về `queued`, hành vi không đổi.
- **pipeline/sfx-library.ts (`runSfxQueue`):** nhánh queue-timeout trả `{ generated: 0, queued, reason }`, hàng đợi
  mô tả GIỮ NGUYÊN (không xoá) để lượt sau thử lại; `sfxFor` vẫn trả tiếng cache gần nhất ngay (đường dự phòng đã
  chạy từ trước, không phụ thuộc kết quả này).
- **pipeline/scene-terrain.ts (`kaggleTerrainJob`):** refactor vòng `while` tự viết thành gọi `waitKernel` dùng
  chung (đúng gợi ý "đưa về cơ chế chung nếu gọn" ở design brief §2) — thêm `terrainStopReason(waited)` (hàm có tên,
  không ternary lồng) để ghép lý do ném lỗi theo đúng 3 nhánh (failed/queue-timeout/timeout). `renderTerrainScene`
  (không đổi) đã bắt mọi lỗi và trả `false` → lùi cảnh về engine kế/bản đồ 2D như cũ; `stopAfterFailure` (không đổi)
  vẫn bật cầu dao RIÊNG của engine 3D cho video đó như trước — hai cầu dao độc lập (process-wide GPU breaker ở
  kaggle.ts, per-video engine breaker ở scene-terrain.ts), không xung đột.
- **pipeline/zimage.ts (`ZImageRun.collect`):** refactor tương tự, dùng `waitKernel` thay vòng `while` tự viết;
  nhánh queue-timeout xoá dataset + trả `failure: queueTimeoutNotice(..., "GPT vẽ bù")` — cảnh thiếu ảnh được GPT vẽ
  bù ở bước sau (đường dự phòng có sẵn, không đổi).
- **pipeline/i2v.ts:** KHÔNG sửa — `I2vRun.collect()` gọi `finishI2v` (đã xử lý queue-timeout ở kaggle.ts) và dùng
  `out.reason` để log/hiển thị; fallback ảnh tĩnh đã có sẵn từ `clips.size ? null : reason` (không cần biết lý do cụ
  thể là gì). Đã đọc kỹ, không có logic nào phụ thuộc chuỗi `reason` cụ thể.

## File đã sửa (đúng mục 6 Scope)

- `pipeline/kaggle.ts` — thêm `queueTimeoutMinutes`, `queueExpired` (hàm thuần), `queueTimeoutNotice`, cầu dao
  process (`gpuQueueTripped`/`tripGpuQueueBreaker`), `expireQueuedKernel` (dùng chung), mở rộng `waitKernel`
  (option `gpu`/`queueTimeoutMinutes`/`now`/`sleep`, kiểu `QueueGuardClock`), `finishI2v` (kiểu `FinishI2vRequest`,
  cùng cơ chế), `pushKernel` chặn khi cầu dao đã bật.
- `pipeline/kaggle.test.ts` — test AC-1..AC-3 cho `waitKernel`/`finishI2v`/`pushKernel` (đồng hồ giả tiêm qua
  `now`/`sleep`, không chờ thật), test `queueExpired`/`queueTimeoutNotice` thuần.
- `pipeline/tts-kaggle.ts` — `finishKaggleTts` truyền `gpu`, xử lý nhánh `queue-timeout`.
- `pipeline/tts-kaggle.test.ts` — test queue-timeout trả đúng lý do + không tải file; test `gpu:false` truyền đúng
  xuống `waitKernel`.
- `pipeline/render-kaggle.ts` — `renderOnKaggle` xử lý nhánh `queue-timeout`.
- `pipeline/sfx-library.ts` — `runSfxQueue` xử lý nhánh `queue-timeout`.
- `pipeline/scene-terrain.ts` — `kaggleTerrainJob` chuyển sang `waitKernel` dùng chung + `terrainStopReason`.
- `pipeline/zimage.ts` — `ZImageRun.collect` chuyển sang `waitKernel` dùng chung.
- `pipeline/i2v.ts` — đã đọc, không cần sửa (xem mục "Từng bên gọi").

## Test đã chạy

```
node node_modules/vitest/vitest.mjs run pipeline/
  → 96 file, 1013 test — TẤT CẢ PASS (gemini-video.test.ts không lỗi lần chạy này, không liên quan task).

npx tsc --noEmit -p .
  → lỗi còn lại chỉ ở src/app/**/*.tsx (PageProps/RouteContext/LayoutProps — thiếu .next/types sinh sẵn trong
    worktree, PRE-EXISTING, không chạm pipeline/). grep "pipeline/" trong output: 0 dòng liên quan file đã sửa.

npx eslint pipeline/kaggle.ts pipeline/kaggle.test.ts pipeline/tts-kaggle.ts pipeline/tts-kaggle.test.ts \
  pipeline/render-kaggle.ts pipeline/scene-terrain.ts pipeline/zimage.ts pipeline/sfx-library.ts pipeline/i2v.ts
  → 1 warning PRE-EXISTING (kaggle.test.ts:76 '_init' unused, dòng cũ không thuộc diff) — 0 lỗi mới.
```

clean-scan.sh --branch (sau khi sửa: gộp 5 tham số `expireQueuedKernel` thành 1 object, đặt tên kiểu cho
`finishI2v` (`FinishI2vRequest`), đặt hằng `MS_PER_SECOND` thay 2 số literal `1000`, và `clean-scan-allow:
file-length` ở đầu `kaggle.ts` với lý do trỏ đúng quyết định kiến trúc §4 của design brief — không tách file vì
brief chọn tập trung MỘT chỗ):
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ ffa8b55 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

## Bằng chứng clean code

- `pipeline/kaggle.ts:queueExpired` — hàm thuần, input/output rõ (`(queuedSince, now, limitMs) → boolean`), không
  I/O, test độc lập không cần mock.
- `pipeline/kaggle.ts:expireQueuedKernel` — 1 tham số đối tượng (`QueuedKernelCheck`), early return (`if (!queueExpired(...)) return null`), một trách nhiệm (đánh giá + xử lý side-effect xoá kernel/bật cầu dao), không ternary lồng.
- `pipeline/scene-terrain.ts:terrainStopReason` — guard tuần tự (if/if/return), không ternary lồng, thay cho một
  biểu thức 3 nhánh lẽ ra phải lồng ternary.
- `pipeline/kaggle.ts:FinishI2vRequest`, `QueueGuardClock` — typed parameter object thay inline type ẩn danh (sau
  khi clean-scan cảnh báo PARAM-INLINE-TYPE ở lần quét đầu, đã sửa).
- Không áp dụng "Chuẩn trình bày policy nghiệp vụ" (naming-cleancode.md) — các hàm mới là hạ tầng chờ/log Kaggle
  (I/O + điều phối), không phải policy nghiệp vụ thuần theo nghĩa của mục đó.

## Việc còn nợ / giả định

- Không có test riêng cho `render-kaggle.ts`/`sfx-library.ts`/`scene-terrain.ts`/`zimage.ts` theo đúng phạm vi test
  đã chốt ở design brief §7 (chỉ liệt `pipeline/kaggle.test.ts` + `pipeline/tts-kaggle.test.ts`) — các file đó dùng
  LẠI `waitKernel` đã test kỹ ở kaggle.test.ts; test hiện có của chúng (mock `waitKernel` hoặc không chạm nhánh
  mạng) vẫn xanh, xác nhận không có regression.
- Giả định: kernel i2v/terrain/zimage luôn là GPU (không có cờ `gpu:false` ở các đường này) nên không cần truyền
  `gpu` tường minh cho `waitKernel` ở đó — khớp thực tế `pushKernel` không set `gpu:false` ở 3 chỗ này.
