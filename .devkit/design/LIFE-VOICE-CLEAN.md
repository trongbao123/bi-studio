# Design Brief — LIFE-VOICE-CLEAN

- branch: fix-LIFE-VOICE-CLEAN
- created_at: 2026-12-06
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Chủ kênh 6/12/2026 chê kênh chuyện đời: "giọng đọc ngắt rồi rề rề cho kịp chạy chữ", "chữ với giọng chạy tùm lum", "zoom rồi rung rung như nghiệp dư". Gốc đo trong code:
(a) `pipeline/voice-cast.ts` `paceOf`: style khớp regex SLOW (sad/soft/gentle/quiet/heavy/tired…) → `PACE.slow` 0,9 + `render.ts narrateScript` hạ cao độ 0,97 với VieNeu — truyện buồn nên gần cả video đọc chậm, giọng trầm xuống;
(b) thẻ hơi thở (`<sigh>`, `<long pause>`… tối đa 1 thẻ/2–3 câu) → `TAG_PAUSE` chèn im lặng thật 0,3–1,2s bằng `apad` → giọng bị ngắt khúc;
(c) rồi cả bài lại `atempo` ×`LIFE_TEMPO` 1,1;
(d) mốc phụ đề `cuesForChunk` ước theo ký tự + silencedetect, không căn theo giọng thật;
(e) `pipeline/still.ts` cảnh `action`: đẩy ống kính mạnh (ACTION_ZOOM_AMOUNT 0,22) + rung + chớp trắng.

- Actor: `renderVideo` nhánh chuyện đời (`isLifeStory`) trong `pipeline/render.ts`.
- AC-1 Given lượt lời có cảm xúc buồn/nhẹ/gay gắt, When đọc, Then mọi lượt đọc CÙNG một nhịp (không atempo riêng theo cảm xúc, không hạ cao độ). Cảm xúc chỉ còn thể hiện qua giọng TTS/lời văn.
- AC-2 Given AI chèn thẻ hơi thở, When đọc, Then KHÔNG chèn khoảng lặng theo thẻ; chỉ giữ `TURN_GAP` khi đổi người nói. Prompt phân vai thôi yêu cầu chèn thẻ (thẻ cũ trong cache vẫn được bỏ khỏi chữ đọc/phụ đề như hiện nay).
- AC-3 Given giọng đã đọc xong, When tạo phụ đề, Then mốc phụ đề bám giọng thật: dùng căn chữ WhisperX (`withAlignedCues`/align Kaggle của kênh lịch sử) nếu nối được cho `narrateScript`; nếu không khả thi trong phạm vi này thì GIỮ cách cũ và ghi rõ lý do + đề xuất trong báo cáo (không làm dở dang).
- AC-4 Given cảnh `action` hoặc cảnh tĩnh chuyện đời, When dựng, Then không rung, không chớp trắng, chuyển động máy chậm và nhẹ (zoom tổng ≤ 5% trên cả cảnh).
- Behavior giữ nguyên: kênh lịch sử không đổi (trừ phần dùng chung nếu buộc, phải test); độ dài video ≈ độ dài giọng; cache TTS cũ không bị đọc lại vô cớ ngoài phần đổi nhịp.
  - NGOẠI LỆ đã chốt ở review vòng 3 (6/12/2026, điều phối chọn Phương án 2 — giữ sửa gốc): `pipeline/text.ts:sentences()`
    dùng CHUNG cho cue/`ttsChunks` (chuyện đời + lịch sử) VÀ `numberSentences` (storyboard.ts, đánh số câu cho đạo
    diễn AI lịch sử) — sửa lỗi tách dấu chấm giữa hai chữ số làm ĐỔI đánh số câu lịch sử có số kiểu Việt (vd
    "200.000 người" trước đây tính thành 2 câu "200." + "000 người", nay tính đúng 1 câu). Chấp nhận vì: (a) hành
    vi CŨ đang đọc/đánh số SAI số có dấu chấm — sửa là đúng, không phải thoái hoá; (b) nhánh HISTORY-FEWER-IMAGES
    (merge vào main 6/12/2026, đổi prompt đạo diễn cảnh) đã làm checkpoint/cache cảnh lịch sử đang dở phải dựng lại
    từ đầu — chi phí đổi `numberSentences` không cộng thêm gì mới; (c) chưa có video lịch sử nào đăng với đánh số
    câu kiểu cũ. Không coi là vi phạm "kênh lịch sử không đổi" — xem báo cáo mục Review vòng 3.

## 2. Reuse

Lệnh: grep `paceOf`, `TAG_PAUSE`, `narrateScript`, `withAlignedCues`, `ACTION_SHAKE`, `DEFAULT_SHOT_ZOOM`.
- Reuse: `withAlignedCues`/`alignedCues` (pipeline/tts-kaggle.ts) cho AC-3 nếu khớp; `effectiveCues`.
- Extend: `paceOf`/`PACE`, `TAG_PAUSE`, prompt phân vai (voice-cast.ts); `narrateScript` (render.ts); hằng zoom/rung (still.ts, `DEFAULT_SHOT_ZOOM` src/lib/crew/edl.ts).
- Tạo mới: không dự kiến.

## 3. Algorithm & data structure

- Phương án A (chọn): bỏ hẳn biến đổi nhịp/cao độ/khoảng lặng theo cảm xúc (hằng → 1 / 0), đơn giản hoá đường đọc; phụ đề ưu tiên căn chữ thật.
- Phương án B: giữ cơ chế nhưng giảm biên độ (0,95, lặng 0,3s). Vẫn ngắt khúc, chủ kênh đã chê thẳng cơ chế.
Chọn: A.
Evidence: pipeline/voice-cast.ts:paceOf · pipeline/render.ts:narrateScript

## 4. Architecture & pattern

- Phương án A (chọn): sửa tại chỗ hằng/nhánh hiện có, xoá code chết sinh ra (không để cờ tắt).
- Phương án B: thêm cờ env bật/tắt nhấn nhá. Thêm cấu hình không ai dùng.
Chọn: A.
Evidence: pipeline/voice-cast.ts · pipeline/still.ts

## 5. Performance & scale

- Bỏ bước ffmpeg đổi nhịp/chèn lặng mỗi nhóm → nhanh hơn. Căn chữ WhisperX (nếu bật) chạy trên Kaggle cùng kernel TTS như kênh lịch sử.

## 6. Scope

- pipeline/voice-cast.ts
- pipeline/voice-cast.test.ts
- pipeline/render.ts
- pipeline/render.test.ts
- pipeline/still.ts
- pipeline/still.test.ts
- pipeline/tts-kaggle.ts
- pipeline/tts-kaggle.test.ts
- src/lib/crew/edl.ts
- src/lib/crew/edl.test.ts
- src/lib/story/life.ts
- pipeline/tts-engines.test.ts — test cũ xác nhận hành vi `speed`/`pauseAfter` theo thẻ/cảm xúc (AC-1/AC-2 bỏ hẳn); phải sửa theo hành vi mới hoặc test đỏ oan, không phải lỗi code. Bổ sung lúc build khi phát hiện (6/12/2026).
- pipeline/render-timeline.test.ts — snapshot `planLongShots` chụp `ZOOM` (re-export `DEFAULT_SHOT_ZOOM`, chỉ dùng cho chuyện đời qua `render-timeline.ts`/`render.ts`); đổi 0,06→0,05 theo AC-4 làm snapshot lệch, phải chụp lại. Bổ sung lúc build (6/12/2026).
- pipeline/tts.ts — review vòng 1 (minor): field `speed` chết ở `SpeechTurn` (không còn ai gán sau AC-1) + comment lỗi thời nhắc thẻ hơi thở; xoá/sửa tại chỗ, không đổi field khác. Bổ sung lúc sửa review vòng 1 (6/12/2026).
- pipeline/text.ts, pipeline/text.test.ts — review vòng 2 (major): `sentences()` tách cả dấu chấm giữa hai chữ số (số tiền/giờ kiểu Việt "3.500.000"/"9.30") rồi `ivoiSegments` nối lại bằng dấu cách → TTS đọc sai số; sửa gốc ở `sentences()` (dùng chung cho cue/ttsChunks) + test. Bổ sung lúc sửa review vòng 2 (6/12/2026).
- pipeline/tts-cache.test.ts — review vòng 3: thêm test `ttsChunks` (đường một giọng, dùng chung `sentences()`) giữ nguyên số có dấu chấm. Bổ sung lúc sửa review vòng 3 (6/12/2026).
- src/lib/story/storyboard.test.ts — review vòng 3: thêm test `numberSentences` (kênh lịch sử, dùng chung `sentences()`) giữ nguyên số có dấu chấm — xem ngoại lệ "Behavior giữ nguyên" mục 1. Bổ sung lúc sửa review vòng 3 (6/12/2026).

File mới:
- .devkit/design/LIFE-VOICE-CLEAN.md — design brief của task này; không gộp vào file nào vì mỗi task một brief

Non-goals: đổi giọng TTS; viết lại nội dung/kịch bản; kênh lịch sử; tiêu đề/thumbnail.

## 7. Risk & verification

- Invariant: tổng thời lượng video = giọng đọc ± 2s; phụ đề không vượt quá cuối giọng; thứ tự lượt lời giữ nguyên.
- Failure mode: căn chữ lỗi/thiếu → lùi về cue ước lượng (như hôm nay), không chặn dựng.
- Test strategy: AC-1 `paceOf` mọi style → 1, narrateScript không sinh filter atempo/asetrate theo cảm xúc; AC-2 tách đoạn không còn `pauseAfter` theo thẻ, chỉ TURN_GAP khi đổi giọng; AC-3 test nối align (nếu làm) hoặc báo cáo; AC-4 test filter still không còn shake/flash, zoom ≤ 0,05.
- Vận hành: rollback = revert commit.
