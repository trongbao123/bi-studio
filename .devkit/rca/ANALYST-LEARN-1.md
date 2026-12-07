# RCA ANALYST-LEARN-1

- failure: fix:7af1a09
- investigator: self
<!-- lần fail: fix-commit @ 6b2d96395f — fix(render-liveness): so updated_at ở độ chính xác mili giây để nhánh run đã kết thúc khớp cột có micro giây. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

Nhánh "run GitHub đã kết thúc" của `requeueStuck` không bao giờ requeue được video nếu cột `videos.updated_at` có micro giây (ghi bằng `now()` của SQL): `UPDATE ... WHERE updated_at <= <mốc quét>` trả 0 hàng, video kẹt `rendering` tới khi ngưỡng im lặng (30 phút / 4,5 giờ) chạy. Phát hiện ở review đợt 1 (minor); cột có `defaultNow()` (micro giây) nên video chưa từng được cập nhật bằng `new Date()` sẽ dính.
Tái hiện: `pnpm exec vitest run pipeline/render-liveness.test.ts` — điều kiện ghi sinh `"videos"."updated_at" <= $n` so trực tiếp micro giây của cột với `Date` JS đã cắt xuống mili giây.

## Root cause

Gốc: pipeline/render-liveness.ts:67 (`stillDeadAtWrite`, nhánh `runTerminated`)
- Vì sao: mốc quét `video.updatedAt` đọc về qua `Date` JS (độ chính xác mili giây), còn cột `timestamp` Postgres giữ micro giây; `.123456 <= .123000` sai.
- Vì sao: điều kiện được viết như so sánh "không mới hơn bản đã đọc" (đúng khi khứ hồi chính xác tuyệt đối) mà không tính độ chính xác hai bên khác nhau.

## Giả thuyết bị loại

- Đổi `lte` thành `lt`/cộng 1 ms vào mốc — vá triệu chứng, vẫn sai với micro giây ≥ 1 ms phía sau và cho qua bản ghi vừa được nhận lại trong cùng mili giây; loại, so ở cùng độ chính xác mới đúng gốc.
- Nhánh im lặng (`lte(updatedAt, now - ngưỡng)`) cũng bị — phép thử: mốc là thời gian tính toán chứ không phải giá trị khứ hồi, cắt mili giây chỉ lệch tối đa 1 ms so với ngưỡng 30 phút; không ảnh hưởng, giữ nguyên.

## Impact

- pipeline/daily.ts: ok — chỉ gọi `requeueStuck()` (:160), chữ ký không đổi.
- pipeline/history-script.ts: ok — chỉ nhắc `requeueStuck` trong comment (:196), không phụ thuộc điều kiện SQL.
- pipeline/crew/analyst-job.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- pipeline/crew/director-shots.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- pipeline/hero.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- pipeline/render.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- pipeline/scene-art.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/app/studio/analytics/publication-insights.tsx: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/app/studio/room/[dept]/page.tsx: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/components/crew/role-profile.tsx: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/components/flow/inspector.tsx: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/components/flow/panels.tsx: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/ai/gemini-video.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/ai/routing.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/crew/analyst.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/crew/prompts/film-editor.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/flow/progress.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/flow/subnodes.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/editor.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/fact-check.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/history.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/life-anti-template.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/life-thumb.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/life-title.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/life.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/service.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.
- src/lib/story/storyboard.ts: ok — caller của symbol đổi ở RCA-2 (tách đoạn chương), không thuộc phạm vi sửa liveness; xem ANALYST-LEARN-2.

## Cùng lớp lỗi

Pattern: grep -rnE "(lte|gte|eq|lt|gt)\([a-zA-Z]+\.(updatedAt|createdAt|finishedAt|startedAt), [a-zA-Z]" pipeline src --include=*.ts
- pipeline/clips.ts:91: ok — so với `cutoff` tính toán, không phải giá trị khứ hồi của cột.
- pipeline/render.ts:1544: ok — so với `Date.now() - NORMAL_RENDER_STALE_MS`, ngưỡng tính toán.
- pipeline/crew/daily-brief.ts:140: ok — mốc cutoff tính toán.
- src/lib/crew/stale-jobs.ts:22: ok — mốc `staleRunningCutoff(now)` tính toán.

## Regression test

Test: pipeline/render-liveness.test.ts
Red: .devkit/red/ANALYST-LEARN-F1.log
