# Báo cáo KAGGLE-QUEUE-TIMEOUT

Branch: `fix-KAGGLE-QUEUE-TIMEOUT` · worktree: `C:/Users/admin/ma-ton-studio-fix-KAGGLE-QUEUE-TIMEOUT`
Design brief: `.devkit/design/KAGGLE-QUEUE-TIMEOUT.md` (mục 6 Scope — không có sửa đổi ngoài scope).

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
