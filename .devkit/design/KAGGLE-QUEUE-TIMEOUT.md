# Design Brief — KAGGLE-QUEUE-TIMEOUT

- branch: fix-KAGGLE-QUEUE-TIMEOUT
- created_at: 2026-12-06
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

6/12/2026: Kaggle không cấp GPU T4 (kernel đứng "Queued…" hơn 1 giờ, quota còn 29h46m/30h; kernel CPU chạy ngay). Pipeline chỉ có hạn chờ TỔNG cho kernel (vd TTS GPU ~75 phút: `tts-kaggle.ts:311`), không phân biệt "đứng hàng chờ" với "đang chạy" → mỗi lượt chờ hết hạn rồi mới lùi về đường dự phòng; job daily 6/12 treo nhiều giờ. Kernel đứng hàng chờ còn giữ 1 trong 2 slot GPU.

- Actor: mọi chỗ chờ kernel GPU Kaggle: `pipeline/tts-kaggle.ts` (finishKaggleTts), `pipeline/kaggle.ts` (finishI2v, waitKernel), `pipeline/render-kaggle.ts`, `pipeline/scene-terrain.ts`, `pipeline/zimage.ts`, `pipeline/sfx-library.ts`.
- AC-1 Given kernel GPU vẫn ở phase "queued" sau `KAGGLE_QUEUE_TIMEOUT_MINUTES` (mặc định 15, đọc env), When đang chờ, Then dừng chờ ngay, XOÁ kernel (giải phóng slot — dùng đường DeleteKernel đã có `deleteTimedOutKernel`), trả kết quả "hàng chờ GPU quá lâu" để bên gọi lùi về đường dự phòng hiện có (TTS đọc trên máy, i2v ảnh tĩnh, terrain 2D…).
- AC-2 Given kernel đã sang "running", When chạy lâu, Then hạn chờ tổng như cũ (không bị cắt bởi hạn hàng chờ).
- AC-3 Given hàng chờ quá hạn một lần trong một job, When cùng job lại định đẩy kernel GPU khác, Then bỏ qua Kaggle GPU cho phần còn lại của job (cầu dao theo process) — không mỗi chương lại chờ 15 phút. Log rõ một lần.
- AC-4 Given log/Telegram, When quá hạn hàng chờ, Then ghi rõ "Kaggle chưa cấp GPU sau N phút — lùi về <dự phòng>".
- Behavior giữ nguyên: kernel chạy bình thường không đổi; kernel CPU (gpu:false) không áp hạn hàng chờ.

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
- pipeline/scene-terrain.ts
- pipeline/zimage.ts
- pipeline/sfx-library.ts
- pipeline/i2v.ts

File mới:
- .devkit/design/KAGGLE-QUEUE-TIMEOUT.md — design brief của task này; không gộp vào file nào vì mỗi task một brief

Non-goals: tự dừng kernel khi job GitHub bị huỷ (API không có lệnh dừng phiên); đổi engine TTS/terrain.

## 7. Risk & verification

- Invariant: kernel đang "running" không bao giờ bị xoá bởi hạn hàng chờ.
- Failure mode: xoá kernel lỗi → vẫn trả quá hạn, log cảnh báo (không ném).
- Test strategy: AC-1 waitKernel với kernelState giả queued mãi + đồng hồ giả → trả queue-timeout và gọi xoá; AC-2 queued→running rồi chạy quá 15 phút → không cắt; AC-3 cầu dao: lần 2 không push; AC-4 chuỗi log.
- Vận hành: KAGGLE_QUEUE_TIMEOUT_MINUTES rất lớn = hành vi cũ.
