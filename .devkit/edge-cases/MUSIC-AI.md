# Edge Cases — MUSIC-AI

- branch: feat-MUSIC-AI
- created_at: 2026-12-07T16:38:05Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

- Input: trạng thái thư viện `music_library:<kênh>`, `AI_MUSIC`, quota GPU, file WAV từ kernel, mood từ EDL, form duyệt từ Studio.
- External: Kaggle (kernel), GitHub Release (upload/tải), trình duyệt (phát mp3).

## Cases

| # | Case (input/state cụ thể) | Hành vi kỳ vọng | Class | Ưu tiên | Đã có test? |
|---|---------------------------|-----------------|-------|---------|-------------|
| 1 | Mood calm chuyện đời: 2 duyệt, 1 chờ, tổng 5 | Cần sinh 2 bài (trần 3 chờ, không vượt 3/lượt) | boundary | P1 | music-library.test |
| 2 | Mood elegy: tổng 12 (10 bỏ, 2 duyệt) | Không sinh thêm | boundary | P1 | music-library.test |
| 3 | Studio duyệt bài A trong lúc daily thêm bài B cùng kênh | Cả A=approved và B=pending còn nguyên | concurrency | P1 | music-library.test |
| 4 | decideMusicTrack với id không tồn tại | Trả false, không ghi gì | invalid input | P2 | music-library.test |
| 5 | Bài sinh ra 29,9 giây | Bị loại, không đưa ra duyệt | boundary | P1 | music-generate.test |
| 6 | Bài −16,9 LUFS hoặc đỉnh −0,9 dBTP | Bị loại | boundary | P1 | music-generate.test |
| 7 | AI_MUSIC trống / '0' / GPU tuần 70% | Producer không đẩy kernel | state | P2 | music-generate.test |
| 8 | Mood tension có 2 bài AI đã duyệt | Mọi đoạn tension chỉ dùng 2 bài AI, xoay vòng | state | P1 | life-score.test |
| 9 | Mood march chưa có bài AI duyệt | Dùng kho cũ y như hiện tại | state | P1 | history-audio.test |
| 10 | Mood lạ 'xyz' từ EDL | Lùi calm như cũ (dùng AI calm nếu có), không lấy mood khác | invalid input | P2 | life-score.test / history-audio.test |
| 11 | Tải asset bài AI lỗi 404 | Bài đó bị bỏ khỏi bảng; mood hết bài AI thì lùi kho cũ; render không ném | external/failure | P1 | music-tracks.test |
| 12 | Video dùng 1 bài AI + 1 bài CC BY | Ghi công chỉ có bài CC BY | output | P2 | music-tracks.test |
| 13 | Action duyệt khi chưa đăng nhập Studio | Từ chối, không ghi | authz | P1 | music.test |
| 14 | Action với status 'deleted' | Lỗi, không ghi | invalid input | P2 | music.test |

<!-- P1 = sai là hỏng data/security/tiền · P2 = bug thấy được · P3 = hiếm, ghi nhận không ép test.
     Mỗi case phải viết được thành test NGAY: "items=[] → 200 với total=0" đạt; "cần handle null" KHÔNG đạt. -->

## Verification plan

Mọi case P1/P2 có test ở file cột cuối. Livetest sau merge: kernel thật + `<audio>` phát asset thật.
