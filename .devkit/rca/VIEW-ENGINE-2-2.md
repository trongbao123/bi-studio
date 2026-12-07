# RCA VIEW-ENGINE-2-2

- failure: fix:6d82370
- investigator: self

## Triệu chứng

Video đã lên YouTube được render lại sau khi sửa truyện (`ensureRelease(fresh=false)` giữ release cũ có `long-img-0..N`): nhãn kế hoạch mới đẩy lên release trước khi vẽ ảnh nào; job chết giữa chừng, mất cache → lượt sau khôi phục nhãn mới + ảnh mới 0..k + ảnh CŨ k+1..N, nhãn khớp nên giữ hết → video lên với ảnh sai cảnh. Kèm: khôi phục giữ (`-k`) nhãn local cũ, giải cả symlink/hardlink, gói thiếu `long-scenes-*.json`.
Tái hiện: `pnpm exec vitest run pipeline/release.test.ts pipeline/life-image-plan.test.ts` (7 test đỏ trước fix, log `.devkit/red/VIEW-ENGINE-2-F2.log`).

## Root cause

Gốc: pipeline/release.ts:246
- Vì sao: `savePlanCache` chỉ đóng và upload tar; không biết lượt này vừa đổi kế hoạch nên không dọn ảnh/đoạn của kế hoạch cũ còn nằm trên release.
- Vì sao: `matchImagesToPlan` (render.ts:380) xoá ảnh LOCAL khi đổi nhãn nhưng không báo lại cho người gọi, nên bước lưu lên release không có cơ sở để xoá ảnh cũ cùng lúc.

## Giả thuyết bị loại

- Gói danh sách ảnh hợp lệ vào tar thay vì xoá asset — phép thử: so sánh phạm vi sửa, loại vì đổi format cache, rộng hơn lỗi; xoá asset đúng nguồn (release là nơi khôi phục lấy ảnh).
- Chỉ sửa thứ tự (lưu nhãn sau khi vẽ xong) — phép thử: suy ra kịch bản job chết ở ảnh k, loại vì job chết giữa chừng chính là ca cần bảo vệ, và nhãn phải có trên release để AC-1 giữ ảnh đã vẽ.

## Impact

- pipeline/render.ts: fixed — `matchImagesToPlan` trả `planChanged`, `savePlanCache` nhận tuỳ chọn.
- pipeline/release.ts: fixed — thêm `purgeStalePlanAssets`, `unpackPlanCache` ghi đè + chỉ file thường, gói thêm `long-scenes-*.json`.
Sweep: grep -rnE "\b(savePlanCache|unpackPlanCache|restorePlanCache|matchImagesToPlan|packPlanCache)\b" pipeline src scripts (loại test) — chỉ release.ts (`restoreImages` gọi `restorePlanCache` → `unpackPlanCache`) và render.ts:1818-1819 (nơi gọi duy nhất của `matchImagesToPlan`/`savePlanCache`), không có caller nào khác; `restoreImages` chỉ chạy khi máy không có ảnh nên ghi đè nhãn local là đúng.

## Cùng lớp lỗi

Pattern: grep -rn "uploadAsset(" pipeline --include=*.ts
- pipeline/release.ts:129: ok — `saveTts` đẩy giọng (giọng không gắn với kế hoạch cảnh, không bị ảnh cũ làm sai).
- pipeline/render.ts:1819: fixed — `savePlanCache` giờ xoá ảnh kế hoạch cũ trước khi upload.

## Regression test

Test: pipeline/release.test.ts
Red: .devkit/red/VIEW-ENGINE-2-F2.log
