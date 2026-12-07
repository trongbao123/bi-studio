# RCA ANALYST-LEARN-3

- failure: fix:6e18b3f
- investigator: self
<!-- lần fail: fix-commit @ e62466f10e — fix(analyst): video đã đăng không có nguồn lời đọc kết thúc một lần thay vì skip lặp mỗi lượt. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

Live test DB thật: `chapters.content` của 5 video cũ (10073/10089/10090/10091/10093) chỉ là chuỗi giữ chỗ 30 ký tự "(Đã làm ở DB cũ — xem YouTube)" nên `narrationAround` trả `null`; `analyzeVideo` ghi `skip`, video đã đăng không bao giờ có thêm nguồn, bị chọn lại MỖI lượt daily (1 lần `retentionCurve` + 1 dòng `crew_jobs` mỗi lượt).
Tái hiện: `pnpm exec vitest run pipeline/crew/analyst-job.test.ts` (chương giữ chỗ, không EDL/director → test đỏ vì lượt ghi `skip`, không phải `done` đánh dấu xong).

## Root cause

Gốc: pipeline/crew/analyst-job.ts:219 (nhánh `!biggest.shot && !narration` gọi `job.skip` cho trạng thái vĩnh viễn)
- Vì sao: `skip` nghĩa là "thử lại lượt sau", đúng cho lỗi tạm (AI/quota/quyền) nhưng sai cho video đã đăng thiếu nguồn dữ liệu — không có gì thay đổi giữa các lượt.
- Vì sao: AC-3 ban đầu giả định thiếu nguồn là tạm thời; chưa kiểm dữ liệu thật (content giữ chỗ do truyện làm ở DB cũ) trước khi chốt trạng thái. `defaultAnalyzedVideoIds` chỉ đếm `done` nên chỉ `done` + `narrationSource` (`isAnalysisSettled`) chốt được video.

## Giả thuyết bị loại

- Giữ `skip` nhưng thêm bộ đếm lượt thử — thêm trạng thái/migration không cần thiết; loại, `done` kèm khoá `narrationSource` đã đủ ngữ nghĩa "kết thúc".
- `chapters.content` giữ chỗ do lỗi ước lượng ở `narrationAround` — phép thử: nội dung 30 ký tự < ngưỡng 100 nên trả `null` đúng thiết kế; lỗi nằm ở cách xử lý `null`.

## Impact

- pipeline/daily.ts: ok — chỉ gọi `runAnalyst`; chữ ký không đổi, chỉ khác trạng thái ghi cho video thiếu nguồn.
- src/app/studio/analytics/publication-insights.tsx: ok — đọc nhận định qua `readPublicationDiagnosis`; ảnh hưởng của lượt done mới xử lý ở ANALYST-LEARN-4.

## Cùng lớp lỗi

Pattern: grep -n "job.skip" pipeline/crew/analyst-job.ts
- pipeline/crew/analyst-job.ts:188: ok — AI lỗi/hết quota là lỗi tạm, thử lại lượt sau đúng nghĩa.
- pipeline/crew/analyst-job.ts:199: ok — thiếu quyền Analytics có thể được cấp lại, thử lại lượt sau.
- pipeline/crew/analyst-job.ts:203: ok — báo cáo giữ chân chưa sẵn sẽ có sau, thử lại lượt sau.

## Regression test

Test: pipeline/crew/analyst-job.test.ts
Red: .devkit/red/ANALYST-LEARN-F3.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label fix-6e18b3f -- <lệnh chạy test> -->
