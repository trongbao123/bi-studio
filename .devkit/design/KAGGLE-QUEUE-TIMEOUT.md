# Design Brief — KAGGLE-QUEUE-TIMEOUT

- branch: fix-KAGGLE-QUEUE-TIMEOUT
- created_at: 2026-12-06
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

6/12/2026: Kaggle không cấp GPU T4 (kernel đứng "Queued…" hơn 1 giờ, quota còn 29h46m/30h; kernel CPU chạy ngay). Pipeline chỉ có hạn chờ TỔNG cho kernel (vd TTS GPU ~75 phút: `tts-kaggle.ts:311`), không phân biệt "đứng hàng chờ" với "đang chạy" → mỗi lượt chờ hết hạn rồi mới lùi về đường dự phòng; job daily 6/12 treo nhiều giờ. Kernel đứng hàng chờ còn giữ 1 trong 2 slot GPU.

- Actor: mọi chỗ chờ kernel GPU Kaggle: `pipeline/tts-kaggle.ts` (finishKaggleTts), `pipeline/kaggle.ts` (finishI2v, waitKernel), `pipeline/render-kaggle.ts`, `pipeline/scene-terrain.ts`, `pipeline/zimage.ts`, `pipeline/sfx-library.ts`.
- AC-1 Given kernel GPU vẫn ở phase "queued" sau `KAGGLE_QUEUE_TIMEOUT_MINUTES` (mặc định 15, đọc env), When đang chờ, Then dừng chờ ngay, XOÁ kernel (giải phóng slot — dùng đường DeleteKernel đã có `deleteTimedOutKernel`), trả kết quả "hàng chờ GPU quá lâu" để bên gọi lùi về đường dự phòng hiện có (TTS đọc trên máy, i2v ảnh tĩnh, terrain 2D…).
  - (review vòng 1, blocker) Đồng hồ hàng chờ CHỈ tính trên phản hồi THẬT của `kernels/status`: lỗi poll (mạng/5xx/429/timeout) không bắt đầu/không đẩy đồng hồ, không reset — xem `pollKernel` (kaggle.ts). Một khi đã thấy "running" thì KHOÁ HẲN hạn hàng chờ cho kernel đó (`sawRunning`), không nhánh nào đưa nó trở lại dù poll sau đó báo lạ.
  - (review vòng 1, major — TTS) Session queue-timeout phải đổi `state: "expired"` (KHÔNG để "pending") + xoá dataset — session "pending" trỏ tới kernel đã bị xoá sẽ bị dùng lại ở lượt sau, nhận 404 hiểu lầm thành "queued", lặp vô hạn.
  - (review vòng 1, major — render) Queue-timeout KHÔNG tính vào `attempts`/MAX_ATTEMPTS (trạng thái riêng `"expired"`, khác `"failed"`) — hàng chờ GPU là tình trạng hạ tầng, không phải một lượt dựng lỗi; tính vào attempts sẽ kẹt video vĩnh viễn sau 2 lượt gặp hàng chờ.
  - (review vòng 1, minor) `finishI2v` chỉ XOÁ kernel khi session `owned` (disposable, pushed trong cùng process) — khớp ranh giới đã có ở nhánh hết hạn tổng ("Resumed sessions cannot authorize deleting a notebook"); session resumed vẫn trả quá hạn hàng chờ nhưng không tự xoá kernel.
- AC-2 Given kernel đã sang "running", When chạy lâu, Then hạn chờ tổng như cũ (không bị cắt bởi hạn hàng chờ) — kể cả khi có đúng 1 lần poll lỗi sau khi đã running (review vòng 1).
- AC-3 Given hàng chờ quá hạn một lần trong một job, When cùng job lại định đẩy kernel GPU khác, Then bỏ qua Kaggle GPU cho phần còn lại của job (cầu dao theo process) — không mỗi chương lại chờ 15 phút. Log rõ một lần.
  - (review vòng 1, minor — performance) `gpuQueueAvailable()` export để caller kiểm TRƯỚC khi upload dataset (tránh tốn upload rồi mới bị `pushKernel` chặn); push bị chặn/lỗi ở zimage.ts/scene-terrain.ts phải dọn dataset đã upload (2 nơi trước đó thiếu, các nơi khác đã có try/catch dọn từ vòng build đầu).
- AC-4 Given log/Telegram, When quá hạn hàng chờ, Then ghi rõ "Kaggle chưa cấp GPU sau N phút — lùi về <dự phòng>".
- Behavior giữ nguyên: kernel chạy bình thường không đổi; kernel CPU (gpu:false) không áp hạn hàng chờ.
- (review vòng 1, minor — sfx) `recordGpuUsage` KHÔNG chạy khi queue-timeout — kernel chưa từng thật sự chạy nên không có giờ GPU để ghi (ghi nhầm làm `quotaAllows` ước sai ở lượt sau).

## 2. Reuse

Lệnh: grep `waitKernel`, `kernelState(`, `deleteTimedOutKernel`, `stopAfterFailure`.
- Reuse: `waitKernel` (kaggle.ts) — thêm tuỳ chọn hạn hàng chờ; `deleteTimedOutKernel`; mẫu cầu dao `stopAfterFailure` (history-render.ts).
- Extend: `waitKernel` + các vòng chờ tự viết ở scene-terrain.ts/zimage.ts (đưa về dùng chung nếu gọn).
- Tạo mới: không dự kiến (có thể thêm hàm thuần `queueExpired(queuedSince, now, limitMs)`).

## 3. Algorithm & data structure

- Phương án A (chọn): ghi thời điểm kernel bắt đầu ở "queued"; mỗi lần poll kiểm hạn hàng chờ; quá hạn → xoá kernel + trả phase "queue-timeout". Cầu dao module-level `gpuQueueBlocked` đặt true sau lần đầu.
- Phương án B: không xoá, để kernel tự chạy khi có GPU và lượt sau dùng lại kết quả. Phức tạp (đồng bộ kết quả muộn), vẫn giữ slot.
Chọn: A.
Evidence: pipeline/kaggle.ts:waitKernel · pipeline/history-render.ts:stopAfterFailure

## 4. Architecture & pattern

- Phương án A (chọn): logic hạn hàng chờ + cầu dao tập trung ở `pipeline/kaggle.ts` (một chỗ), các bên gọi chỉ xử lý kết quả mới.
- Phương án B: mỗi bên gọi tự đếm. Lặp code 6 chỗ.
Chọn: A.
Evidence: pipeline/kaggle.ts

## 5. Performance & scale

- Tối đa 15 phút chờ GPU cho cả job (thay vì 75 phút × số lượt). Không thêm gọi API (poll sẵn có).

## 6. Scope

- pipeline/kaggle.ts
- pipeline/kaggle.test.ts
- pipeline/tts-kaggle.ts
- pipeline/tts-kaggle.test.ts
- pipeline/render-kaggle.ts
- pipeline/render-kaggle.test.ts (thêm ở review vòng 1 — trước đó file chỉ test hàm thuần, không test `renderOnKaggle`; vòng 1 cần repro bug "queue-timeout tính vào attempts")
- pipeline/scene-terrain.ts
- pipeline/zimage.ts
- pipeline/sfx-library.ts
- pipeline/sfx-library.test.ts (thêm ở review vòng 1 — test recordGpuUsage không chạy khi queue-timeout)
- pipeline/i2v.ts

File mới:
- .devkit/design/KAGGLE-QUEUE-TIMEOUT.md — design brief của task này; không gộp vào file nào vì mỗi task một brief

Non-goals: tự dừng kernel khi job GitHub bị huỷ (API không có lệnh dừng phiên); đổi engine TTS/terrain.

## 7. Risk & verification

- Invariant: kernel đang "running" không bao giờ bị xoá bởi hạn hàng chờ.
- Failure mode: xoá kernel lỗi → vẫn trả quá hạn, log cảnh báo (không ném).
- Test strategy: AC-1 waitKernel với kernelState giả queued mãi + đồng hồ giả → trả queue-timeout và gọi xoá; AC-2 queued→running rồi chạy quá 15 phút → không cắt; AC-3 cầu dao: lần 2 không push; AC-4 chuỗi log.
- Vận hành: KAGGLE_QUEUE_TIMEOUT_MINUTES rất lớn = hành vi cũ.
