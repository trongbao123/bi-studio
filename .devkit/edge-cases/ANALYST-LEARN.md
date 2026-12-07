# Edge Cases — ANALYST-LEARN

- branch: feat-ANALYST-LEARN
- created_at: 2026-12-07T16:53:17Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

- Input: `chapters.content` (đoạn ngăn bằng dòng trống HOẶC xuống dòng đơn — `src/lib/story/editor.ts:43`), EDL film-editor, shot director, đường cong giữ chân, `videos.duration_sec`, `videos.updated_at`.
- State: lượt analyst done/skipped/failed; video đã phân tích hay chưa.
- External: YouTube Analytics, AI.

## Cases

| # | Case (input/state cụ thể) | Hành vi kỳ vọng | Class | Ưu tiên | Đã có test? |
|---|---------------------------|-----------------|-------|---------|-------------|
| 1 | Chương chỉ xuống dòng đơn (không dòng trống), điểm rơi ở giây 4000/5400 | Đoạn trích là đoạn quanh vị trí 74% truyện, KHÔNG phải đoạn mở đầu | input format | P1 | analyst.test |
| 2 | Chương có dòng trống, điểm rơi ở giây 0 / giữa / cuối / vượt thời lượng | Đoạn đầu / đoạn giữa / đoạn cuối / đoạn cuối | boundary | P2 | analyst.test |
| 3 | Có EDL đủ shot | Nguồn `edl`, giữ hành vi cũ | state | P1 | analyst.test |
| 4 | Không EDL, có shot director | Nguồn `director`, prompt có lời kể | state | P1 | analyst-job.test |
| 5 | Không EDL, không director, có content | Nguồn `estimated`, prompt ghi 'ước lượng theo tỉ lệ', evidence ghi nguồn | state | P1 | analyst-job.test |
| 6 | Không nguồn nào (content < 100 ký tự hoặc thời lượng 0) | `done` một lần, summary "Không có nội dung gốc", `narrationSource: null` | null | P1 | analyst-job.test |
| 7 | Video done cũ 'chưa đủ bằng chứng', điểm rơi 0,19 | Được xét lại đúng MỘT lần (lượt mới ghi narrationSource) | state | P1 | analyst.test / analyst-job.test |
| 8 | Điểm rơi 0,10 (dưới ngưỡng) | Summary 'dưới ngưỡng', khác 'AI không đề xuất' | output | P2 | analyst-job.test |
| 9 | updated_at có micro giây, mốc quét cùng mili giây | Nhánh run-đã-kết-thúc vẫn khớp | precision | P1 | render-liveness.test |
| 10 | Máy có MATON_AGY_BIN đặt sẵn | gemini-video.test xanh | environment | P2 | gemini-video.test |
| 11 | Content giữ chỗ 30 ký tự ("(Đã làm ở DB cũ — xem YouTube)"), video đã đăng | Kết thúc một lần (`done`), lượt sau không gọi lại `retentionCurve` | state | P1 | analyst-job.test / analyst.test |

<!-- P1 = sai là hỏng data/security/tiền · P2 = bug thấy được · P3 = hiếm, ghi nhận không ép test.
     Mỗi case phải viết được thành test NGAY: "items=[] → 200 với total=0" đạt; "cần handle null" KHÔNG đạt. -->

## Verification plan

Mọi case P1/P2 có test ở file cột cuối. Case 1 là phản chứng review vòng 1 (đoạn văn xuống dòng đơn).
