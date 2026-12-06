# Báo cáo BUILD — LIFE-VOICE-CLEAN

- branch: fix-LIFE-VOICE-CLEAN
- brief: .devkit/design/LIFE-VOICE-CLEAN.md (brief_version 1, mục 6 Scope đã cập nhật thêm 2 file phát sinh khi build)

## Tóm tắt từng AC

**AC-1 (không nhấn nhá nhịp/cao độ theo cảm xúc)** — ĐÃ LÀM.
- `pipeline/voice-cast.ts`: xoá hẳn `PACE`, `paceOf`, regex `SLOW`/`FAST` — không còn tính "speed" theo style nữa.
- `pipeline/render.ts` `narrateScript`: xoá nhánh `asetrate`/`atempo` theo cảm xúc (pitch 0,97 + tempo riêng từng đoạn); chỉ còn `apad` khi có khoảng lặng (`pauseAfter`). Tách hàm thuần `turnPauseFilter(seconds)` để test không cần mock ffmpeg/IO.
- `LIFE_TEMPO` (1,1, atempo ĐỀU cho cả bài) giữ nguyên — đây không phải nhấn nhá theo cảm xúc, không nằm trong AC-1.

**AC-2 (bỏ khoảng lặng theo thẻ hơi thở, chỉ còn TURN_GAP khi đổi người nói)** — ĐÃ LÀM.
- `ivoiSegments` (voice-cast.ts) viết lại: bỏ bước tách lượt theo `<sigh>/<long pause>…` + bảng `TAG_PAUSE`; chỉ `stripTags` toàn bộ chữ của lượt rồi nối các lượt liền nhau CÙNG GIỌNG (không còn bị cắt vì thẻ); đổi giọng mới chèn `TURN_GAP` (0,3s).
- Prompt đạo diễn giọng đọc (`directPart`) bỏ chỉ đạo "CHÈN thẻ hơi thở" — AI từ nay không được yêu cầu chèn thẻ nữa. Kịch bản CŨ trong cache còn thẻ vẫn đọc được bình thường (thẻ bị `stripTags` bỏ khỏi chữ đọc, không gây lỗi, không sinh lặng).

**AC-3 (phụ đề căn theo giọng thật bằng WhisperX cho `narrateScript`/phân vai)** — KHÔNG LÀM, giữ cách cũ (silencedetect ước lượng). Lý do + đề xuất ở mục riêng dưới.

**AC-4 (cảnh action/tĩnh chuyện đời: bỏ rung/chớp, zoom ≤5%)** — ĐÃ LÀM.
- `pipeline/still.ts`: xoá hằng `ACTION_ZOOM_AMOUNT` (0,22), `ACTION_FLASH_SECONDS`, `ACTION_SHAKE_SECONDS`, `ACTION_SHAKE_PX` và toàn bộ nhánh rung (`crop` lệch tâm theo `sin`) + chớp trắng (`fade...color=white`) + khung mở rộng (`outW/outH + ACTION_SHAKE_PX*2`). `action` và `zoom` giờ dùng CHUNG một kiểu máy quay (zoompan nhẹ) với `ZOOM_AMOUNT` hạ từ 0,1 → 0,05 (≤5%).
- `src/lib/crew/edl.ts`: `DEFAULT_SHOT_ZOOM` 0,06 → 0,05. Đã kiểm: hằng này CHỈ ảnh hưởng chuyện đời — `chuyenDoiDefaultCamera` (chỉ gọi khi `channel === "chuyen-doi"` trong `defaultEdl`) và `render-timeline.ts` (`export const ZOOM = DEFAULT_SHOT_ZOOM`, chỉ `import` ở `render.ts`/`render-kaggle.ts`/`life-revision.ts` — toàn bộ nhánh `isLifeStory`/`channel: "chuyen-doi"`). Kênh lịch sử dùng `cameraFromDirector`/`CAMERA_ZOOM_HOLD|PUSH|PAN` (1,02 / 1,03→1,12 / 1,12 cố định), KHÔNG đụng `DEFAULT_SHOT_ZOOM` — có test `src/lib/crew/edl.test.ts` khẳng định `defaultEdl(HISTORY_SHOTS, "lich-su").shots[1].camera` vẫn `{ move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 }` sau khi đổi hằng.
- Side effect đã kiểm: `pipeline/still.ts` còn được `episode.ts` (chương nội bộ thể loại cũ, kênh "main" — theo ghi nhớ đã dừng 21/11/2026) gọi qua cùng `stillSegmentArgs`; file này không phân nhánh theo kênh nên cảnh `action` của kênh đó (nếu còn chạy) cũng hết rung/chớp và zoom nhẹ hơn — hệ quả hợp lý với lý do chủ kênh nêu ("nghiệp dư"), không phải hồi quy ẩn, nhưng xin ghi rõ để reviewer biết phạm vi thật của thay đổi rộng hơn chữ "chuyện đời" trong AC-4 một chút.

## AC-3 — vì sao không làm, đề xuất cụ thể

Hạ tầng tái dùng (`withAlignedCues`, `chunksOf` hỗ trợ `groups`, `alignedCues`, `matchesAlignFingerprint`) đã có sẵn và generic — về lý thuyết nối được cho `narrateScript`. Nhưng kiểm tra kỹ thấy 2 lớp CHẶN đã có từ trước, không phải do task này:

1. `pipeline/tts-kaggle.ts:23` `whisperAlignEnabled()`: `WHISPER_ALIGN` mặc định TẮT, comment ghi rõ "chưa đo xong lệch thật (spike 2/12/2026, 2/2 kernel lỗi môi trường) nên giữ tắt" — tức tính năng WhisperX align CHO CẢ KÊNH LỊCH SỬ (đã nối ở `history-render.ts`) hiện cũng đang tắt ở production vì kernel chưa ổn, không riêng gì chuyện đời.
2. `pipeline/render.ts:303` (`prefetchNarration`): `align: !o.groups && whisperAlignEnabled()` — cờ align bị ép `false` bất cứ khi nào có `groups` (tức đường phân vai nhiều giọng — chính là đường `narrateScript` của AC-3). Đây là giới hạn chủ đích có từ trước (kernel `run_align` + jobs nhiều giọng/nhiều đoạn phân vai chưa được đo/validate riêng), không phải cờ tôi vừa thêm.

Nối AC-3 đúng cách sẽ cần: (a) bật `WHISPER_ALIGN` production sau khi kernel ổn (ngoài phạm vi code — cần đo lại trên Kaggle, không sửa được trong 1 lượt build này), VÀ (b) bỏ điều kiện `!o.groups` ở `render.ts:303` sau khi xác nhận kernel `run_align` trả đúng mốc cho audio multi-voice/multi-group (khác với audio một giọng liền mạch của kênh lịch sử), rồi gọi `withAlignedCues` ngay sau `narrateScript` tại nhánh có `primaryGroups` (hiện `render.ts:1693-1698` chỉ gọi khi `!primaryGroups`). Làm cả hai trong task này là "sửa lớn, chưa đo" đúng như brief cảnh báo — nên giữ nguyên cách cũ (cue ước theo ký tự + silencedetect) và để lại đề xuất trên cho task riêng khi kernel align đã được đo ổn.

Không chỉnh gì trong `pipeline/tts-kaggle.ts` / `pipeline/tts-kaggle.test.ts` cho AC-3 (giữ nguyên như brief dự phòng).

## File đã sửa/tạo

- `pipeline/voice-cast.ts` — AC-1/AC-2: bỏ `PACE`/`paceOf`, viết lại `ivoiSegments`, bỏ chỉ đạo chèn thẻ trong prompt `directPart`.
- `pipeline/voice-cast.test.ts` — cập nhật test theo hành vi mới (gộp đoạn cùng giọng, không còn `speed`).
- `pipeline/render.ts` — AC-1/AC-2: `narrateScript` bỏ nhánh pitch/tempo theo cảm xúc, thêm `turnPauseFilter` thuần; `directedVoiceGroups` bỏ field `speed`.
- `pipeline/render.test.ts` (mới) — test `turnPauseFilter` không sinh `atempo`/`asetrate`.
- `pipeline/still.ts` — AC-4: bỏ rung/chớp/zoom mạnh cảnh action, `ZOOM_AMOUNT` 0,1→0,05.
- `pipeline/still.test.ts` — viết lại describe "cảnh action" theo hành vi mới (không rung/chớp, zoom ≤5%, bằng cảnh zoom thường).
- `src/lib/crew/edl.ts` — AC-4: `DEFAULT_SHOT_ZOOM` 0,06→0,05 + comment nói rõ phạm vi (chỉ chuyện đời).
- `src/lib/crew/edl.test.ts` — thêm test khẳng định zoom chuyện đời ≤5% VÀ lịch sử không đổi.
- `pipeline/tts-engines.test.ts` *(ngoài scope gốc, bổ sung vào brief mục 6 khi build)* — test cũ assert trực tiếp `speed`/`pauseAfter` theo cảm xúc/thẻ (hành vi AC-1/AC-2 vừa bỏ); sửa lại cho khớp hành vi mới, không đụng gì khác trong file.
- `pipeline/__snapshots__/render-timeline.test.ts.snap` *(ngoài scope gốc, bổ sung vào brief mục 6 khi build)* — snapshot `planLongShots` chụp `ZOOM` (= `DEFAULT_SHOT_ZOOM`), chụp lại theo giá trị 0,05 mới (`-u`).
- `.devkit/design/LIFE-VOICE-CLEAN.md` — cập nhật mục 6 Scope cho 2 file trên.

Không đổi: `pipeline/tts-kaggle.ts`, `pipeline/tts-kaggle.test.ts` (AC-3 giữ nguyên), `src/lib/story/life.ts` (đọc để xác nhận `LIFE_TEMPO`/giọng không thuộc phạm vi AC-1, không cần sửa).

## Test đã chạy

```
node node_modules/vitest/vitest.mjs run pipeline/voice-cast.test.ts pipeline/voice-cast-long.test.ts pipeline/tts-engines.test.ts
→ 3 passed (3 files), 23 tests passed

node node_modules/vitest/vitest.mjs run pipeline/still.test.ts
→ 1 passed, 33 tests passed

node node_modules/vitest/vitest.mjs run src/lib/crew/edl.test.ts pipeline/render-timeline.test.ts
→ 2 passed, 44 tests passed

node node_modules/vitest/vitest.mjs run pipeline/render.test.ts
→ 1 passed, 1 test passed

node node_modules/vitest/vitest.mjs run pipeline/tts-kaggle.test.ts pipeline/manual-life-render.test.ts pipeline/life-revision.test.ts pipeline/render-kaggle.test.ts pipeline/render-film-editor.test.ts
→ 5 passed, 69 tests passed

node node_modules/vitest/vitest.mjs run pipeline/ src/lib/
→ 196 passed | 2 skipped (199 files), 1878 passed | 2 skipped (1881 tests), 1 failed:
   src/lib/ai/gemini-video.test.ts > reviewVideoWindow > CLI chưa đăng nhập → lỗi không sẵn sàng
   (ENOENT thay vì RouteUnavailableError — xác nhận lỗi CÓ SẴN trên baseline (git stash rồi chạy lại cùng lỗi),
   không liên quan file đã sửa; máy này thiếu CLI gemini để test gọi thật.)
```

Ghi chú: chạy `pipeline/ src/lib/` cùng lúc (199 worker song song) có lúc timeout flaky ở vài file KHÔNG liên quan scope (vd `life-revision.test.ts`) do tranh tài nguyên máy — chạy riêng file đó (`pipeline/life-revision.test.ts`) luôn xanh (20/20). Mọi file trong scope + file phát sinh đều xanh ổn định khi chạy riêng và khi chạy cùng bộ lần kế tiếp.

```
npx tsc --noEmit -p .
→ 0 lỗi mới. Các lỗi còn lại (PageProps/RouteContext/LayoutProps ở src/app/**) có sẵn trên baseline
  (xác nhận bằng git stash + chạy lại) — do types Next.js sinh lúc `next dev` chưa chạy, không liên quan task.
```

```
npx eslint pipeline/voice-cast.ts pipeline/voice-cast.test.ts pipeline/render.ts pipeline/render.test.ts \
  pipeline/still.ts pipeline/still.test.ts pipeline/tts-engines.test.ts src/lib/crew/edl.ts src/lib/crew/edl.test.ts
→ 1 warning (pipeline/render.ts:45 'shortSceneCount' unused) — có sẵn trên baseline (git stash xác nhận), không do thay đổi của task.
```

## clean-scan.sh --branch

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
(Vòng chạy đầu ra 1 blocking `COMMENT-DEVKIT-REF` vì comment trỏ `.devkit/design/...` — đã sửa bỏ đường dẫn, giữ lại ý nghĩa bằng chữ thường, chạy lại xanh.)

## Bằng chứng clean code

- `pipeline/voice-cast.ts:ivoiSegments` — input: `turns: Turn[]`, `cast`, `maxChars`; output: `IvoiSegment[]` (`{voice,text,pauseAfter}`). 1 trách nhiệm: gom lượt theo giọng + tính khoảng lặng khi đổi giọng. Guard rõ: `if (!text) continue` (lượt chỉ có thẻ/rỗng), early return qua `continue`, không ternary lồng. So với bản cũ: bỏ hẳn nhánh phụ (tag-split + speed) — đúng hướng "xoá code chết" trong brief mục 4.
- `pipeline/render.ts:turnPauseFilter` — hàm thuần 1 dòng, input `pauseSeconds: number`, output chuỗi filter ffmpeg; không I/O, tên nói đúng việc (đổi từ tên nghĩ tới "pace/pitch" cũ sang đúng domain còn lại: pause khi đổi người nói).
- `pipeline/still.ts:stillSegmentArgs` — không thêm tham số/nhánh mới; bỏ 2 biến cục bộ (`outW/outH`, `decay`) và 2 mảng filter (`shake`, `flash`) không còn dùng, giữ đúng chữ ký hàm cũ (không phá contract caller).
- `src/lib/crew/edl.ts:DEFAULT_SHOT_ZOOM` — hằng số thuần (`*.ts` không phải `*.constant.ts` nhưng file này đã có nhiều hằng cùng kiểu từ trước, theo đúng convention hiện hữu của file).
- Không tạo interface/class/layer mới; không DI vi phạm (toàn bộ file sửa là pure helpers/policies — không `await`/không nhận `*Service`).
- `clean-scan.sh --branch`: 0 blocking, 0 cảnh báo (xem log trên). Lint file đã đổi: 0 lỗi, 1 warning có sẵn trước task (không do thay đổi).

## Việc còn nợ / giả định

- AC-3: giữ nguyên, đề xuất cụ thể đã ghi trên — việc kiểm kernel WhisperX multi-voice và bật `WHISPER_ALIGN` là việc riêng, cần đo trên Kaggle thật.
- Giả định: `pipeline/still.ts` không phân nhánh theo kênh nên thay đổi AC-4 áp cho MỌI caller còn dùng `action:true` (không chỉ chuyện đời) — đã kiểm `lich-su` không gọi `still.ts` (dùng `history-render.ts` riêng) nên không ảnh hưởng; caller còn lại ngoài chuyện đời là `episode.ts` (kênh "main", đã dừng theo ghi nhớ 21/11/2026) — rủi ro thấp, ghi rõ để reviewer biết.
- `pipeline/tts.ts` `SpeechTurn.speed?: number` (ngoài scope, không sửa): field giờ không còn ai gán giá trị (voice-cast.ts/render.ts đã bỏ `speed`), nhưng vẫn optional nên không lỗi type; comment tại đó ("speed / pauseAfter: chỉ dùng cho ivoi…") hơi lạc hậu — có thể dọn ở task khác nếu muốn.
