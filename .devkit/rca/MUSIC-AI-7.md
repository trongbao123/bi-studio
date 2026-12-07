# RCA MUSIC-AI-7

- failure: fix:69897f4
- investigator: dk-debugger
<!-- dk-debugger thẩm định 8/12 (strike 2/3 cùng file pipeline/music-generate.ts); sự kiện agent-dispatch do hook ghi vào `.devkit/metrics/events.jsonl` của REPO CHÍNH, nhãn task sai; dòng gốc chép nguyên văn sang worktree. lần fail: fix-commit — re-check vòng 2 (minor 2): hạn chờ TS ngắn hơn hạn kernel thật. Gốc nằm ở pipeline/music-generate.ts:173 (khác dòng và khác chức năng với RCA-2: trần mẻ/lấy phần đã sinh). -->

## Triệu chứng

`runMusicKernel` truyền `deadline = stamp + 40 phút` cho `waitKernel` trong khi `pushKernel` cấp 40 phút CHẠY cho kernel; thời gian xếp hàng GPU (tối đa `KAGGLE_QUEUE_TIMEOUT_MINUTES`, mặc định 15) ăn vào hạn chờ nên TS thôi chờ (phase `timeout`) trước khi kernel xong; bài đã sinh có thể bị bỏ qua lượt này. Mốc hạn còn tính từ `stamp` trước dataset/đẩy kernel nên thời gian chuẩn bị P cũng bị trừ (xem RCA-9).
Tái hiện: `pnpm exec vitest run pipeline/music-generate.test.ts` (đỏ ở `.devkit/red/MUSIC-AI-F7.log`).

## Root cause

Gốc: pipeline/music-generate.ts:173 (và mốc `stamp` ở :165 — thời gian chuẩn bị P = tạo dataset + dọn kernel mồ côi + thử lại bị trừ vào hạn)
- Vì sao: hạn chờ tính từ lúc đẩy kernel bằng đúng hạn chạy kernel, không cộng giới hạn hàng chờ.
- Vì sao: `waitKernel` đo một `deadline` tuyệt đối cho cả xếp hàng lẫn chạy, còn `timeoutMinutes` của kernel chỉ giới hạn lúc chạy; hai đồng hồ khác nhau bị coi là một khi viết hằng.

## Giả thuyết bị loại

- Nâng `MUSIC_KERNEL_TIMEOUT_MINUTES` — phép thử: làm kernel được chạy lâu hơn trong khi chỉ hàng chờ mới thiếu hạn → loại, cộng riêng `queueTimeoutMinutes()`.
- Sửa `waitKernel` trong kaggle.ts — phép thử: SFX/i2v dùng chung và đã có ngữ nghĩa deadline tuyệt đối; chỉ nơi gọi tính sai → loại.

- `recordGpuUsage` ném khi thiếu DB làm mất bài — phép thử: `pipeline/kaggle.ts:282-291` tự return khi không có `DATABASE_URL` và tự nuốt lỗi insert → không có thật; `.catch` thêm ở `69897f4` chỉ là phòng thủ.

## Impact

Sweep: `git diff --name-only main` rồi `grep -rn` import/gọi symbol đã sửa — kernel Python mới thêm tên chung (`main`, `log`, `run`) kéo hơn 130 file vào danh sách tự động, nhưng chỉ các dòng liệt kê bên dưới thật sự import/gọi file đã sửa; phần còn lại chỉ khớp chữ.

- pipeline/daily.ts: ok — chỉ gọi `warmMusicLibrary()` không đối số, chữ ký không đổi

## Cùng lớp lỗi

Pattern: `grep -rn "deadline:" pipeline --include=*.ts | grep -v test`
- pipeline/sfx-library.ts:181: ok — `deadline: stamp + KERNEL_TIMEOUT_MINUTES * MS_PER_MINUTE` cùng dạng, nhưng kernel SFX đẩy với hạn mặc định `KERNEL_TIMEOUT_MINUTES` và chấp nhận mất mẻ nhỏ; ngoài phạm vi MUSIC-AI, ghi nhận không sửa
- pipeline/music-generate.ts:173: fixed — hạn = hàng chờ + hạn kernel

## Regression test

Test: pipeline/music-generate.test.ts
Red: .devkit/red/MUSIC-AI-F7.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F7 -- <lệnh chạy test> -->
