# RCA MUSIC-AI-2

- failure: fix:79b50de
- investigator: self
<!-- lần fail: fix-commit @ f40f017e30 — review vòng 1 (major GPU): mẻ nhạc quá lớn. Gốc ở file khác RCA-1 (src/app/studio/music/page.tsx) nên không phải lần vá thứ 2 cho cùng lỗi. -->

## Triệu chứng

Một lượt `daily` gom mọi mood thiếu của 2 kênh (thư viện trống = 8 mood × 3 = 24 bài × 40 giây) vào MỘT kernel; hạn 60 phút tính từ trước khi push (gồm xếp hàng GPU); quá hạn thì producer trả bảng rỗng và bỏ cả mẻ nên lượt sau đẩy lại đúng 24 bài, ăn GPU của giọng/ảnh và chặn `chainNextRun` ~60 phút mỗi lượt.
Tái hiện: `pnpm exec vitest run pipeline/music-generate.test.ts -t "MAJOR 3"` (đỏ ở `.devkit/red/MUSIC-AI-F5.log`: jobs.json có 24 bài, kernel quá hạn thì 0 bài được ghi).

## Root cause

Gốc: pipeline/music-generate.ts:117
- Vì sao: `planMusicJobs` không có trần số bài mỗi lượt và `runMusicKernel` (dòng 142/149) coi phase `timeout` là mất trắng thay vì lấy phần kernel đã sinh.
- Vì sao: kernel cũ chỉ ghi file khi chạy hết hạn mức và không biết ngân sách; không có cơ chế dừng sớm nên "quá hạn" đồng nghĩa "không có output dùng được".

## Giả thuyết bị loại

- Hạn 60 phút do `KERNEL_TIMEOUT_MINUTES` của SFX quá ngắn nói chung — phép thử: SFX gom 4 giây/mô tả, mẻ nhỏ; chỉ nhạc (mẻ 24 × ~1–2 phút GPU theo brief §5) vượt hạn → loại, sửa ở trần mẻ chứ không nâng hạn.
- Tăng hạn kernel lên cao hơn là đủ — phép thử: hạn dài chặn `chainNextRun` lâu hơn và ăn GPU ưu tiên cao hơn → loại.

## Impact

- pipeline/daily.ts: ok — chỉ gọi `warmMusicLibrary()` không đối số, chữ ký không đổi
- pipeline/history-revision.ts: ok — chỉ khớp tên chung (`music`), không import symbol đã sửa trong music-generate.ts
- pipeline/music-generate.ts: fixed — thêm trần `MAX_TRACKS_PER_RUN`, ngân sách kernel, gom output một phần
- pipeline/render.ts: ok — chỉ khớp chữ `music`, không import music-generate.ts
- pipeline/sfx-release.ts: fixed — dùng chung `GPU_WARNING_RATIO`/`releaseRepoFor` từ release-gate.ts, hành vi SFX giữ nguyên (sfx-release.test.ts xanh)

## Cùng lớp lỗi

Pattern: `grep -rn "KERNEL_TIMEOUT_MINUTES" pipeline --include=*.ts | grep -v test`
- pipeline/sfx-library.ts:181: ok — hàng đợi SFX mô tả 4 giây, kernel xong trong vài phút; không cùng quy mô mẻ, giữ nguyên
- pipeline/music-generate.ts:172: fixed — hạn riêng `MUSIC_KERNEL_TIMEOUT_MINUTES` + ngân sách tự dừng trong kernel

## Regression test

Test: pipeline/music-generate.test.ts
Red: .devkit/red/MUSIC-AI-F5.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F5 -- <lệnh chạy test> -->
