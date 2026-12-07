# RCA ANALYST-LEARN-4

- failure: fix:87476a7
- investigator: self
<!-- lần fail: fix-commit @ e968cd75c9 — fix(analytics): báo cáo giữ nhận định AI của lượt done cũ khi lượt mới nhất không có insight. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

Sau fix AC-3 (RCA-3), video 10073/10089/10090 có thêm lượt `done` "Không có nội dung gốc" không kèm `insight`; Studio (`readPublicationDiagnosis`) lấy lượt `done` MỚI NHẤT nên đổi từ nhận định AI cũ sang "Chưa có nhận định AI được lưu cho bản đăng này."
Tái hiện: `pnpm exec vitest run src/app/studio/analytics/analyst-report.test.ts` (hai lượt done, lượt mới không insight → mong lượt cũ).

## Root cause

Gốc: src/app/studio/analytics/analyst-report.ts:14 (`.orderBy(desc(crewJobs.id)).limit(1)` chọn lượt done mới nhất bất kể có insight)
- Vì sao: truy vấn giả định lượt `done` mới nhất luôn mang nhận định; lượt kết thúc vì thiếu nội dung gốc (và lượt dưới ngưỡng) không có `insight`.
- Vì sao: việc chọn bản ghi hiển thị nằm cả trong SQL `limit(1)` nên không kiểm thử được và không phân biệt "có nhận định" với "mới nhất"; nay chọn bằng hàm thuần `pickPublicationDiagnosis` trên danh sách mới nhất trước.

## Giả thuyết bị loại

- Đổi nhánh ghi ở analyst-job để kèm `insight` — phép thử: đọc nhánh đó, không có lời gọi AI nên không có `insight` thật để ghi, bịa là sai; loại.
- Thêm điều kiện SQL `insight is not null` kèm `limit(1)` — phép thử: lượt dưới ngưỡng chỉ có `belowThreshold`, lọc cứng làm mất lượt này và cần truy vấn thứ hai; loại, hàm thuần gọn hơn và test được.

## Impact

- src/app/studio/analytics/publication-insights.tsx: ok — chỉ gọi `readPublicationDiagnosis(channel, id)`, chữ ký và kiểu trả không đổi.

## Cùng lớp lỗi

Pattern: grep -rn "status, \"done\"" src --include=*.ts --include=*.tsx | grep -i analyst
- src/app/studio/analytics/analyst-report.ts:28: fixed — truy vấn duy nhất đọc lượt analyst done cho báo cáo, đã sửa.

## Regression test

Test: src/app/studio/analytics/analyst-report.test.ts
Red: .devkit/red/ANALYST-LEARN-F4.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label fix-87476a7 -- <lệnh chạy test> -->
