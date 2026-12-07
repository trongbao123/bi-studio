# RCA VIEW-ENGINE-2-4

- failure: fix:9e2cb48
- investigator: self

## Triệu chứng

Lượt 1 đổi nhãn kế hoạch, xoá ảnh cũ trên release lỗi (HTTP 500) → cảnh báo, vẽ tiếp. Lượt 2 còn cache: nhãn local đã mới nên `planChanged=false` → không dọn nhưng vẫn đẩy nhãn mới lên release còn ảnh cũ k+1..N. Lượt 3 mất cache → khôi phục thấy nhãn khớp, giữ ảnh cũ → video lên với ảnh truyện cũ.
Tái hiện: `pnpm exec vitest run pipeline/release.test.ts` (5 test đỏ trước fix, log `.devkit/red/VIEW-ENGINE-2-F4.log`).

## Root cause

Gốc: pipeline/release.ts:260
- Vì sao: quyết định "có dọn ảnh cũ trên release không" phụ thuộc cờ `planChanged` của RIÊNG lượt này (trạng thái trong bộ nhớ), không phụ thuộc trạng thái thật của release.
- Vì sao: sau lượt 1 lỗi, trạng thái cần dọn chỉ còn ở release (nhãn cũ + ảnh cũ) mà lượt sau không đọc nó nên không biết còn nợ việc dọn.

## Giả thuyết bị loại

- Lưu cờ "nợ dọn" vào DB/meta — phép thử: thêm trạng thái ngoài release → hai nguồn sự thật có thể lệch; so nhãn release với nhãn local không cần trạng thái.
- Tách nhãn thành asset riêng — phép thử: đo chi phí: thêm 1 asset + 1 lượt upload mỗi lần; tải gói vài KB sẵn có rẻ hơn và không đổi định dạng khôi phục.

## Impact

- pipeline/release.ts: fixed — `savePlanCache` đọc nhãn release (`readReleasePlanTag`) mỗi lượt; `purgeStalePlanAssets` gỡ khoá nguyên tử.
- pipeline/render.ts: fixed — bỏ truyền cờ `planChanged`.
Sweep: grep -rnE "\b(savePlanCache|purgeStalePlanAssets)\b" pipeline src scripts (loại test) — `savePlanCache` chỉ có một nơi gọi (pipeline/render.ts, sau `matchImagesToPlan`), `purgeStalePlanAssets` chỉ gọi từ `savePlanCache`; không caller khác.

## Cùng lớp lỗi

Pattern: grep -rn "videos.assets" pipeline --include=*.ts
- pipeline/release.ts:73: ok — `uploadAsset` đã dùng `assets || jsonb` nguyên tử.
- pipeline/release.ts:251: fixed — gỡ khoá bằng SQL `assets - text[]`, không ghi đè cả bản đã đọc.
- pipeline/release.ts:264: ok — chỉ đọc để xác định asset cần dọn.

## Regression test

Test: pipeline/release.test.ts
Red: .devkit/red/VIEW-ENGINE-2-F4.log
