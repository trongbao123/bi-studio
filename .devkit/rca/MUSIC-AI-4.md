# RCA MUSIC-AI-4

- failure: fix:8eeccfe
- investigator: self
<!-- lần fail: fix-commit @ f40f017e30 — review vòng 1 (major AC-6): nhận diện bài AI theo cwd. Gốc ở pipeline/music-tracks.ts, khác file với RCA-1/2/3, nên không phải lần vá thứ 2 cho cùng lỗi. -->

## Triệu chứng

`historyCredits.musicFiles` lưu đường dẫn tuyệt đối từ máy dựng; mô tả dựng ở lượt hoàn tất sau, trên máy/workspace khác (runner Linux so với container local), gọi `lifeMusicCredit` và bài AI bị ghi công "Kevin MacLeod" CC BY, trái AC-6. Thêm: thư viện có phần tử thiếu `asset` làm `approvedTracksByMood` ném, kéo `renderVideo` chết trái AC-7.
Tái hiện: `pnpm exec vitest run pipeline/music-tracks.test.ts` (đỏ ở `.devkit/red/MUSIC-AI-F3.log`: đường dẫn `/home/runner/work/.../.cache/music/...` không nhận ra là bài AI).

## Root cause

Gốc: pipeline/music-tracks.ts:16
- Vì sao: `isAiMusicFile` so thư mục cha với `path.resolve(".cache","music")` của tiến trình HIỆN TẠI, nhưng đường dẫn đã lưu có thể sinh ra ở cwd/hệ điều hành khác.
- Vì sao: dấu hiệu "bài AI" chỉ nằm ở vị trí lưu cục bộ, không nằm trong chính tên file đi theo dữ liệu đã lưu; `path.basename(track.asset)` còn giả định mọi phần tử thư viện đúng hình dạng.

## Giả thuyết bị loại

- Lưu cờ `ai` riêng vào `historyCredits` — phép thử: đổi schema `VideoMeta` và mọi nơi ghi/đọc, trong khi tên asset do producer đặt sẵn một nguồn duy nhất → loại, dùng tiền tố tên file.
- Chuẩn hoá đường dẫn khi đọc (so đoạn cuối `.cache/music`) — phép thử: vẫn sai với đường dẫn Windows trên runner Linux và đổi thư mục cache → loại.

## Impact

Sweep: `git diff --name-only main` rồi `grep -rn` import/gọi symbol đã sửa — kernel Python mới thêm tên chung (`main`, `log`, `run`) kéo hơn 130 file vào danh sách tự động, nhưng chỉ các dòng liệt kê bên dưới thật sự import/gọi file đã sửa; phần còn lại chỉ khớp chữ.

- pipeline/daily.ts: ok — không dùng `isAiMusicFile`
- pipeline/history-audio.ts: ok — chỉ nhận bảng bài, không nhận diện bài AI
- pipeline/history-render.ts: ok — chỉ truyền bảng từ `approvedTracksByMood`, chữ ký không đổi
- pipeline/history-revision.ts: ok — lưu đường dẫn vào `historyCredits`, nay nhận diện theo tên nên khớp
- pipeline/history-script.ts: ok — `lifeMusicCredit` của nó nay nhận ra bài AI từ đường dẫn máy khác
- pipeline/history-transitions.ts: ok — chỉ truyền bảng
- pipeline/life-score.ts: ok — chỉ nhận bảng bài
- pipeline/manual-history-render.ts: ok — chỉ truyền bảng (fix RCA-3)
- pipeline/manual-life-render.ts: ok — chỉ truyền bảng (fix RCA-3)
- pipeline/manual-render.ts: ok — ghi công qua `lifeMusicCredit`, nay đúng với đường dẫn lưu
- pipeline/music-generate.ts: fixed — đặt tiền tố `AI_MUSIC_ASSET_PREFIX` cho asset mới
- pipeline/render.ts: ok — `musicCredit`/`lifeMusicCredit` dùng `isAiMusicFile` với chữ ký không đổi
- pipeline/sfx-release.ts: ok — không liên quan

- kaggle/render/run.py: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- kaggle/vieneu/run.py: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/companion-short.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/history-scene-store.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/i2v-plan.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
- pipeline/i2v-sweep.ts: ok — chỉ đổi/được tính do commit khác cùng nhánh (tính năng Studio, kernel ACE-Step, đường dựng tay), không gọi symbol đã sửa trong RCA này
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

- pipeline/music-tracks.ts: fixed — nơi định nghĩa `isAiMusicFile`, đổi sang nhận diện theo tiền tố tên file `ai-music-` và bỏ phần tử thư viện hỏng

## Cùng lớp lỗi

Pattern: `grep -rn "isAiMusicFile\|path.resolve(\".cache\"" pipeline --include=*.ts | grep -v test`
- pipeline/render.ts:1183: ok — `lifeMusicCredit` lọc bằng `isAiMusicFile` (nay theo tên)
- pipeline/render.ts:1277: ok — `musicCredit` bỏ qua bài AI theo tên
- pipeline/music-tracks.ts:45: fixed — phần tử thư viện thiếu `asset`/`url` bị bỏ thay vì ném

## Regression test

Test: pipeline/music-tracks.test.ts
Red: .devkit/red/MUSIC-AI-F3.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F3 -- <lệnh chạy test> -->
