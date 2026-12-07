# RCA MUSIC-AI-6

- failure: fix:268bcde
- investigator: self
<!-- lần fail: fix-commit — re-check vòng 2 (minor 3): bản ghi thư viện có url không phải chuỗi. Gốc ở src/lib/music-library.ts, khác file với RCA-1..4 (page.tsx, music-generate.ts, music-tracks.ts, manual-history-render.ts), nên không phải lần vá thứ 2 cho cùng lỗi. -->

## Triệu chứng

Bản ghi trong `music_library:<kênh>` có `url: null` (ghi tay hoặc dữ liệu hỏng) khiến `isPlayableMusicUrl(track.url)` ném `TypeError: Cannot read properties of null (reading 'startsWith')` và cả trang Studio › Nhạc AI lỗi, không duyệt được bài nào khác.
Tái hiện: `pnpm exec vitest run src/lib/music-library.test.ts src/app/studio/music` (đỏ ở `.devkit/red/MUSIC-AI-F6.log`).

## Root cause

Gốc: src/lib/music-library.ts:63
- Vì sao: `isPlayableMusicUrl` gọi `url.startsWith` ngay, giả định đầu vào luôn là chuỗi theo kiểu `MusicTrack.url`.
- Vì sao: dữ liệu đọc từ jsonb không được kiểm hình dạng lúc đọc (`readMusicLibrary` trả nguyên), nên kiểu TypeScript chỉ là lời hứa; hàm quyết định an toàn phải tự phòng thủ ở biên.

## Giả thuyết bị loại

- Lọc bản ghi hỏng ngay trong `readMusicLibrary` — phép thử: Studio vẫn cần thấy và bỏ được bài hỏng, `decideMusicTrack` tra theo id; lọc mất bài khỏi trang → loại, chỉ chặn ở nơi dùng url.
- Bắt lỗi ở trang bằng error boundary — phép thử: che lỗi thay vì hiện bài kèm "Không nghe thử được" → loại.

## Impact

Sweep: `git diff --name-only main` rồi `grep -rn` import/gọi symbol đã sửa — kernel Python mới thêm tên chung (`main`, `log`, `run`) kéo hơn 130 file vào danh sách tự động, nhưng chỉ các dòng liệt kê bên dưới thật sự import/gọi file đã sửa; phần còn lại chỉ khớp chữ.

- pipeline/music-generate.ts: ok — chỉ dùng `readMusicLibrary`, `moodsNeedingTracks`, `addPendingTracks`, không gọi `isPlayableMusicUrl`
- pipeline/music-tracks.ts: ok — tự kiểm `typeof track.url` ở `cachedTrackFile`, không dùng hàm đã sửa
- pipeline/daily.ts: ok — chỉ gọi `warmMusicLibrary()`, không dùng `isPlayableMusicUrl`
- src/app/studio/music/actions.ts: ok — chỉ gọi `decideMusicTrack`
- src/app/studio/music/page.tsx: ok — nơi gọi duy nhất `isPlayableMusicUrl`; chữ ký nhận `unknown` nên tương thích, nhánh "Không nghe thử được" có sẵn

## Cùng lớp lỗi

Pattern: `grep -rn "track\.\(url\|asset\)" src pipeline --include=*.ts --include=*.tsx | grep -v test`
- pipeline/music-tracks.ts:33: ok — đã kiểm `typeof track.asset/url === "string"` trước khi dùng (fix F3)
- src/app/studio/music/page.tsx:22: fixed — dùng `isPlayableMusicUrl` đã phòng thủ

## Regression test

Test: src/lib/music-library.test.ts
Red: .devkit/red/MUSIC-AI-F6.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F6 -- <lệnh chạy test> -->
