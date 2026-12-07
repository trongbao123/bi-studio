# RCA MUSIC-AI-3

- failure: fix:acc377d
- investigator: self
<!-- lần fail: fix-commit @ 7563d94a9f — review vòng 1 (major AC-5): dựng tay mất nhạc AI. Gốc ở pipeline/manual-history-render.ts, khác file với RCA-1 và RCA-2, nên không phải lần vá thứ 2 cho cùng lỗi. -->

## Triệu chứng

Video đã dựng với bài AI đã duyệt; chủ kênh sửa tay một shot (hoặc trả lại có ghi chú) thì nhạc cả video âm thầm đổi sang kho Kevin MacLeod, khác bản đã qua QC, trái AC-5; ghi công ở `manual-render.ts` cũng tính theo kho cũ.
Tái hiện: `pnpm exec vitest run pipeline/manual-history-render.test.ts pipeline/manual-life-render.test.ts` (đỏ ở `.devkit/red/MUSIC-AI-F4.log`: `approvedTracksByMood` không được gọi, kết quả dựng tay không mang bảng bài AI).

## Root cause

Gốc: pipeline/manual-history-render.ts:75
- Vì sao: `makeHistoryRerender` được gọi không có `aiTracksByMood` nên `assembleHistoryFile` trộn lại nhạc từ EDL bằng `pickHistoryTrack` chỉ có kho cũ; `manual-life-render.ts:98` (`lifeMusicPlan`) và `manual-render.ts:123/126` (ghi công) cũng không truyền bảng.
- Vì sao: lúc thêm tham số tuỳ chọn `aiTracksByMood` ở lượt dựng đầu (render.ts/history-render.ts) các đường dựng tay không được liệt kê vào nơi gọi; tham số tuỳ chọn nên trình biên dịch không bắt thiếu.

## Giả thuyết bị loại

- Dựng tay luôn dùng lại file nhạc đã trộn nên không cần bảng — phép thử: `assembleHistoryFile` (history-revision.ts) trộn lại từ `musicPlanFromEdl` mỗi lượt dựng lại shot, không dùng file nhạc cũ → loại; với chuyện đời chỉ khi `manualMusic` thì mới tính lại nhạc theo EDL.
- Chủ kênh không dựng tay video nhạc AI nên không cần — phép thử: brief AC-5 không loại trừ đường dựng tay → loại.

## Impact

Sweep: `git diff --name-only main` rồi `grep -rn` import/gọi symbol đã sửa — kernel Python mới thêm tên chung (`main`, `log`, `run`) kéo hơn 130 file vào danh sách tự động, nhưng chỉ các dòng liệt kê bên dưới thật sự import/gọi file đã sửa; phần còn lại chỉ khớp chữ.

- pipeline/daily.ts: ok — không gọi các hàm dựng tay
- pipeline/history-revision.ts: ok — đã nhận `aiTracksByMood` tuỳ chọn từ lượt trước, chỉ cần nơi gọi truyền
- pipeline/history-script.ts: ok — chỉ đọc `musicFiles` đã lưu; nay nhận diện bài AI theo tên file nên khớp (fix F3)
- pipeline/manual-render.ts: fixed — ghi công dùng cùng bảng `rendered.aiTracksByMood` với trộn nhạc
- pipeline/music-generate.ts: ok — không liên quan đường dựng tay
- pipeline/render.ts: ok — đường dựng đầu đã truyền bảng ở lượt trước
- pipeline/sfx-release.ts: ok — không liên quan

- kaggle/render/run.py: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- kaggle/vieneu/run.py: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/companion-short.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/history-scene-store.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/i2v-plan.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/i2v-sweep.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/music-tracks.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/scene-art.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/tts.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/about/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/layout.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/login/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/privacy/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/studio/assets/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/studio/crew/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/studio/music/actions.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/studio/music/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/studio/pipeline/[videoId]/scene-player.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/trends/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/app/usage/page.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/components/crew/export-review-workspace.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/components/crew/timeline-editor.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/components/flow/panels.tsx: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/db/schema.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/lib/ai/anthropic.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/lib/ai/types.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- src/lib/seo-optimize.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này

- pipeline/history-render.ts: ok — gọi `approvedTracksByMood` một lần mỗi video như trước; lần sửa này chỉ thêm đường dựng tay truyền bảng bài AI, không đổi hành vi dựng tự động

## Cùng lớp lỗi

Pattern: `grep -rn "musicPlanFromEdl\|lifeMusicPlan\|pickHistoryTrack" pipeline --include=*.ts | grep -v test`
- pipeline/manual-history-render.ts:75: fixed — truyền `aiTracksByMood` vào `makeHistoryRerender` và trả lên cho manual-render
- pipeline/manual-life-render.ts:98: fixed — `applyLifeMix` nhận `aiTracksByMood` khi `manualMusic`
- pipeline/manual-render.ts:123: fixed — ghi công lịch sử cùng bảng
- pipeline/manual-render.ts:126: fixed — ghi công chuyện đời cùng bảng
- pipeline/history-render.ts:516: ok — đã truyền bảng ở lượt dựng đầu
- pipeline/history-revision.ts:127: ok — nhận bảng qua `AssembleFileInput`
- pipeline/render.ts:1928: ok — đã truyền bảng ở lượt dựng đầu

## Regression test

Test: pipeline/manual-history-render.test.ts
Red: .devkit/red/MUSIC-AI-F4.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F4 -- <lệnh chạy test> -->
