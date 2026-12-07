# RCA MUSIC-AI-9

- failure: fix:e2e5398
- investigator: dk-debugger
<!-- lần fail: fix-commit — dk-debugger thẩm định 8/12 (strike 2/3 cùng file pipeline/music-generate.ts, sau RCA-2 và RCA-7); sự kiện agent-dispatch do hook ghi vào `.devkit/metrics/events.jsonl` của REPO CHÍNH, nhãn task sai ('neon-auto-merge'); dòng gốc chép nguyên văn sang worktree này để rca gate đọc được. -->

## Triệu chứng

Vá RCA-7 (`69897f4`) chưa đóng hẳn: `stamp` lấy trước `writeFile`/`createDataset` (tới 5 phút) và `pushKernel` (dọn kernel mồ côi, `waitForStudioAi`, thử lại 2×2 phút) nên thời gian chuẩn bị P bị trừ vào hạn chờ; mô phỏng P=2 phút, xếp hàng 14,9 phút, chạy 40 phút vẫn ra `timeout` oan. Thiếu dư ≥ 1 chu kỳ poll (20 giây) cộng độ trễ Kaggle đổi trạng thái. Khi `timeout` thật, kernel không bị xoá nên ăn GPU tới hết 40 phút rồi output bị bỏ.
Tái hiện: `pnpm exec vitest run pipeline/music-generate.test.ts` (đỏ ở `.devkit/red/MUSIC-AI-F9.log`, đồng hồ giả: dataset 5 phút + đẩy 2 phút + xếp hàng 14,9 + chạy 40).

## Root cause

Gốc: pipeline/music-generate.ts:165
- Vì sao: hạn chờ là mốc tuyệt đối tính từ `stamp` lấy ở đầu hàm, trong khi `waitKernel` (pipeline/kaggle.ts:254-279) đếm xếp hàng và chạy trên cùng một mốc và `timeoutMinutes` của kernel chỉ giới hạn lúc chạy; mọi bước trước `waitKernel` (P) bị trừ vào hạn.
- Vì sao: không có khoảng dư có tên và nhánh `timeout` không dọn kernel, nên lỗi cận biên (poll 20 giây, độ trễ trạng thái) thành mất cả mẻ và GPU bị giữ.

## Giả thuyết bị loại

- Chỉ cần cộng `queueTimeoutMinutes()` (vá RCA-7) — phép thử: mô phỏng P=2, xếp hàng 14,9, chạy 40 vẫn `timeout` → loại, cần mốc sau `pushKernel` + dư.
- `recordGpuUsage` ném khi thiếu DB làm mất bài — phép thử: `pipeline/kaggle.ts:282-291` tự return khi không có `DATABASE_URL` và tự nuốt lỗi insert → không xảy ra; `.catch` thêm ở `69897f4` chỉ là phòng thủ.

## Impact

- pipeline/crew/video-artist.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/daily.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/episode.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/i2v.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/music-tracks.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/render-kaggle.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/scene-terrain.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/sfx-library.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/sfx-release.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/tts-kaggle.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/zimage.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- scripts/kaggle-render-e2e.mts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- scripts/kaggle-spike.mts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- src/lib/crew/gpu-center.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- src/lib/crew/roster-back.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- src/lib/kaggle-quota.ts: ok — chỉ import/dùng symbol khác của kaggle.ts; `deleteTimedOutKernel` chỉ được thêm `export`, chữ ký và hành vi không đổi
- pipeline/music-generate.ts: fixed — mốc hạn sau `pushKernel`, thêm dư, xoá kernel khi `timeout`

- pipeline/crew/analyst-job.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- pipeline/crew/director-shots.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- pipeline/hero.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- pipeline/history-script.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- pipeline/render.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- pipeline/scene-art.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/app/studio/analytics/publication-insights.tsx: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/app/studio/room/[dept]/page.tsx: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/components/crew/role-profile.tsx: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/components/flow/inspector.tsx: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/components/flow/panels.tsx: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/ai/gemini-video.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/ai/routing.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/crew/analyst.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/crew/prompts/film-editor.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/flow/progress.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/flow/subnodes.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/music-library.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/editor.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/fact-check.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/history.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/life-anti-template.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/life-thumb.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/life-title.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/life.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/service.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này
- src/lib/story/storyboard.ts: ok — được kéo vào do merge main (nhánh ANALYST-LEARN đã review riêng), không gọi symbol đã sửa trong RCA này

## Cùng lớp lỗi

Pattern: `grep -rn "deadline:" pipeline --include=*.ts | grep -v test`
- pipeline/sfx-library.ts:177: ok — cùng dạng `stamp + KERNEL_TIMEOUT_MINUTES` nhưng ngoài phạm vi MUSIC-AI (kernel SFX nhỏ), chỉ ghi nhận không sửa
- pipeline/kaggle.ts:262: ok — 404 liên tục khi poll bị chờ tới hết hạn; ngoài phạm vi, chỉ ghi nhận
- pipeline/kaggle.ts:284: ok — kiểm `DATABASE_URL` trong khi `db()` dùng `DB_URL ?? DATABASE_URL`; ngoài phạm vi, chỉ ghi nhận
- pipeline/music-generate.ts:165: fixed — mốc hạn sau `pushKernel` + dư `WAIT_SLACK_MINUTES` + xoá kernel khi timeout

## Regression test

Test: pipeline/music-generate.test.ts
Red: .devkit/red/MUSIC-AI-F9.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F9 -- <lệnh chạy test> -->
