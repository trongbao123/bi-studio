# Báo cáo BUILD — LIFE-VOICE-CLEAN

- branch: fix-LIFE-VOICE-CLEAN
- brief: .devkit/design/LIFE-VOICE-CLEAN.md (brief_version 1, mục 1 + mục 6 đã cập nhật qua 3 vòng review — xem ngoại lệ "Behavior giữ nguyên" trong brief)
- commit vòng 1 (build): f7bb66d
- commit vòng 2 (sửa review vòng 1): 73ed5e5 — diff riêng ở `.devkit/reports/review-life-voice-fix1.diff`
- commit vòng 3 (sửa review vòng 2): 6a17f51 — diff riêng ở `.devkit/reports/review-life-voice-fix2.diff`
- merge: 8c55b5d — hợp nhất `main` (HISTORY-FEWER-IMAGES) vào nhánh trước khi sửa review vòng 3 (điều phối yêu cầu, vì fix vòng 3 chạm hành vi kênh lịch sử)
- commit vòng 4 (sửa review vòng 3): xem cuối file — diff riêng ở `.devkit/reports/review-life-voice-fix3.diff`

## Review vòng 1 — đã sửa gì (evidence: .devkit/reviews/LIFE-VOICE-CLEAN.md, verdict ban đầu: blocked)

**[major] pipeline/voice-cast.ts:122 — hồi quy lỗi #88** — ĐÃ SỬA.
Bản build vòng 1 chỉ chặn chuỗi rỗng (`!text`), không chặn lượt chỉ còn dấu câu sau khi bỏ thẻ (vd `"<sob> …"` →
`"…"`). Nay lọc theo CÂU (không theo cả lượt): `sentences(stripTags(t.text)).filter(s => /[\p{L}\p{N}]/u.test(s))` —
câu nào không có chữ/số bị bỏ, dù turn gốc có xen câu rỗng ở giữa. Turn bị bỏ HOÀN TOÀN (không còn câu nào) không
tính vào tính khoảng lặng (`TURN_GAP`) giữa 2 lượt có tiếng kế tiếp — tránh chèn lặng sai chỗ cho một lượt không hề
phát ra tiếng. Test mới: "lượt chỉ còn dấu câu sau khi bỏ thẻ bị bỏ qua — không thành job rỗng, không tính lặng cho
lượt bị bỏ (hồi quy #88)".

**[major] pipeline/voice-cast.ts:125 — gộp đoạn tới maxChars làm mất mốc phụ đề** — ĐÃ SỬA.
Bỏ hẳn việc gộp NHIỀU LƯỢT LỜI khác nhau (dù cùng giọng) vào một đoạn TTS — mỗi lượt AI đạo diễn chia vẫn là một
đoạn/mốc riêng. Thêm trần `CAST_SEGMENT_MAX_CHARS = 600`: lượt nào tự nó dài hơn 600 ký tự mới bị cắt tiếp, và cắt
ở RANH GIỚI CÂU (`sentences()` + `packChunks()` từ `pipeline/text.ts` — reuse, không viết lại thuật toán cắt câu).
Test mới: "KHÔNG gộp qua ranh giới lượt lời dù cùng giọng và còn dư trần ký tự" (2 lượt ngắn cùng giọng, maxChars
4000, vẫn ra 2 đoạn riêng) + "lượt dài hơn trần cắt thêm ở ranh giới câu" (20 câu ~740 ký tự → ≥2 đoạn, mỗi đoạn
≤600 ký tự, kết thúc đúng dấu câu, nối lại ra đúng văn bản gốc).

**[major] pipeline/tts-cache.ts:42 — mọi video dở phải đọc lại giọng** — WONTFIX (chấp nhận), không sửa code.
`castChunkFile` băm `JSON.stringify(group)` của CẢ NHÓM (text + pauseAfter, trước đây còn `speed`); AC-1/AC-2/sửa
review vòng 1 đổi cách chia đoạn (bỏ `speed`, đổi ranh giới gộp) nên hầu hết nhóm cũ sẽ băm ra tên file KHÁC → video
chuyện đời đang dựng dở (đã có `tts-cast-*.wav` theo cách chia đoạn cũ) sẽ đọc lại giọng từ đầu khi render tiếp.
Không tránh được vì bản chất đang ĐỔI cách chia đoạn (đúng mục tiêu của task); fingerprint Kaggle (`tts-kaggle.ts`
`fingerprintOf`) nhất quán với runner nên không bị lệch, chỉ tốn thêm 1 lượt đọc. Cần báo chủ kênh: video chuyện
đời đang dở (nếu có) khi render lại sau khi merge nhánh này sẽ đọc giọng lại từ đầu (tốn quota TTS, không tốn tiền
nếu dùng VieNeu free; ivoi trả tiền thì tốn 1 lượt).

**[minor] gộp** — ĐÃ SỬA hết, trừ 1 mục đánh giá không cần (ghi rõ bên dưới).
- `pipeline/render.ts` (trong `buildStillVideo`): 2 comment lỗi thời tả "chớp trắng + rung khung" (đã xoá ở AC-4) →
  sửa lại đúng hành vi hiện tại (zoom chậm/nhẹ, không nhắc rung/chớp). Hàm `buildStillVideo` đã 136 dòng logic TỪ
  TRƯỚC (vượt ngưỡng clean-scan 80) — sửa 2 dòng comment bên trong làm clean-scan chặn cả hàm; thêm
  `clean-scan-allow` trên dòng khai báo, nêu rõ lý do (hàm có từ trước, tách hàm là việc khác, ngoài phạm vi).
- `pipeline/render.ts:1677` log `"nhịp đọc và khoảng lặng"` → `"ngừng khi đổi giọng"` (đúng hành vi còn lại sau AC-2).
- `pipeline/tts.ts:26-27` field `speed` chết ở `SpeechTurn` (không ai gán từ AC-1) → xoá field + sửa comment lỗi
  thời (không còn nhắc "thẻ hơi thở" vì AI không được yêu cầu chèn thẻ nữa).
- `pipeline/voice-cast.ts:172` prompt style: bỏ gợi ý tốc độ ("speaking slowly", "very slow") khỏi ví dụ style,
  ghi rõ "KHÔNG gợi ý tốc độ" — vì nhánh Gemini dự phòng (hiếm dùng, VieNeu/ivoi mới là chính) đọc theo tốc độ mô
  tả trong style, ngược AC-1 nếu AI vẫn chọn style kiểu "very slow".
- `pipeline/render.test.ts` thêm test phủ cue/offset: KHÔNG làm thêm — review ghi "nếu gọn"; phần cốt lõi (mỗi
  lượt = một mốc phụ đề chính xác, không gộp, cắt ở ranh giới câu) đã có test trực tiếp và đầy đủ ở mức đúng của
  nó (`pipeline/voice-cast.test.ts`, `ivoiSegments`) — viết thêm test ở `render.test.ts` cần mock ffmpeg/fs cho
  `narrateScript` để phủ cue thật, không còn "gọn"; để lại nếu reviewer thấy cần ở vòng sau.

File sửa thêm ở vòng 2: `pipeline/voice-cast.ts`, `pipeline/voice-cast.test.ts`, `pipeline/render.ts`,
`pipeline/tts.ts`, `.devkit/design/LIFE-VOICE-CLEAN.md` (mục 6 thêm `pipeline/tts.ts`). Diff riêng vòng này:
`.devkit/reports/review-life-voice-fix1.diff`.

## Kiểm lại sau khi sửa review vòng 1

```
node node_modules/vitest/vitest.mjs run pipeline/voice-cast.test.ts pipeline/voice-cast-long.test.ts pipeline/tts-engines.test.ts
→ 3 passed (3 files), 25 tests passed

node node_modules/vitest/vitest.mjs run pipeline/ src/lib/
→ 196 passed | 2 skipped (199 files), 1880 passed | 2 skipped (1883 tests), 1 failed:
   src/lib/ai/gemini-video.test.ts > reviewVideoWindow > CLI chưa đăng nhập → lỗi không sẵn sàng (ENOENT — có sẵn
   trên baseline, không liên quan thay đổi, máy này thiếu CLI gemini).

npx tsc --noEmit -p .
→ 0 lỗi mới (đã lọc lỗi PageProps/RouteContext/LayoutProps có sẵn trên baseline).

npx eslint pipeline/voice-cast.ts pipeline/voice-cast.test.ts pipeline/render.ts pipeline/tts.ts pipeline/still.ts \
  pipeline/still.test.ts pipeline/tts-engines.test.ts src/lib/crew/edl.ts src/lib/crew/edl.test.ts pipeline/render.test.ts
→ 1 warning có sẵn trên baseline (pipeline/render.ts:45 'shortSceneCount'), không lỗi mới.
```

### clean-scan.sh --branch (sau khi thêm clean-scan-allow cho buildStillVideo)

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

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

## Review vòng 2 — đã sửa gì (evidence: .devkit/reviews/LIFE-VOICE-CLEAN.md, re-check 2026-12-06T15:58:14Z, verdict: blocked)

**[major] pipeline/voice-cast.ts:134 — hồi quy CHỮ ĐỌC: số kiểu Việt bị tách giữa dấu chấm** — ĐÃ SỬA, sửa ở GỐC.

- Repro trước khi sửa: `ivoiSegments([{speaker: NARRATOR, text: "Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về."}], ...)`
  với bản review-vòng-1 (mọi lượt đều qua `sentences()` rồi `packChunks(...).join(" ")`) ra `"Ông vay 3. 500. 000
  đồng. Lúc 9. 30 sáng ông về."` — TTS đọc "ba. năm trăm. không không không đồng" vì `sentences()` (`pipeline/text.ts`)
  coi MỌI dấu chấm là ranh giới câu, kể cả dấu chấm phân nhóm nghìn/giờ kiểu Việt.
- Gốc: `pipeline/text.ts:sentences()` — regex tách câu dùng lớp ký tự loại trừ `[^.!?…]` cho MỌI dấu chấm, không phân
  biệt "." kết câu với "." giữa hai chữ số. `sentences()` dùng CHUNG cho cue (`cuesForChunk`), đường một giọng
  (`ttsChunks`, `tts-cache.ts`) và giờ cả `ivoiSegments` — sửa ở đây sửa được cả 3 đường, không chỉ đường phân vai.
- Fix: `sentences()` giờ bảo vệ dấu chấm giữa hai chữ số bằng lookaround zero-width (`(?<=\d)\.(?=\d)`) — thay tạm
  bằng ký tự giữ chỗ (``, không khớp lớp loại trừ `[.!?…]` nên không bị coi là delimiter) TRƯỚC khi tách câu,
  rồi phục hồi lại thành `.` sau khi tách — không đổi contract hàm (vẫn `string → string[]`), không cần tham số mới.
  Câu thật kết bằng số (dấu chấm theo sau là khoảng trắng, không phải chữ số — vd "năm 1789. Sau đó") vẫn tách đúng
  vì lookahead chỉ chặn khi ký tự NGAY SAU dấu chấm là chữ số.
- `pipeline/voice-cast.ts:ivoiSegments` sửa thêm theo đúng yêu cầu điều phối: lượt ≤ `CAST_SEGMENT_MAX_CHARS` (600)
  giờ gửi NGUYÊN VĂN `stripTags(t.text)`, không đi qua `sentences()`/`packChunks()`/`join(" ")` nữa — tránh hẳn rủi
  ro của việc tách-rồi-nối-lại cho đường ngắn (đa số lượt thực tế). Chỉ lượt DÀI HƠN trần mới tách ở ranh giới câu
  (giờ đã an toàn với số) rồi gộp lại theo trần.
- Test mới:
  - `pipeline/text.test.ts` — "KHÔNG tách dấu chấm giữa hai chữ số…": `sentences()` giữ nguyên "3.500.000", "9.30",
    "1.5"; vẫn tách đúng ở câu thật kết bằng số ("năm 1789. Sau đó…").
  - `pipeline/voice-cast.test.ts` — "số kiểu Việt giữ nguyên, không bị tách giữa chữ số": phủ CẢ hai đường (lượt
    ngắn gửi nguyên văn; lượt dài hơn trần phải tách qua `sentences()` nhưng số vẫn không bị tách giữa chữ số).

File sửa thêm ở vòng 3: `pipeline/text.ts`, `pipeline/text.test.ts`, `pipeline/voice-cast.ts`,
`pipeline/voice-cast.test.ts`, `.devkit/design/LIFE-VOICE-CLEAN.md` (mục 6 thêm `pipeline/text.ts`/`text.test.ts`).
Diff riêng vòng này: `.devkit/reports/review-life-voice-fix2.diff`.

## Kiểm lại sau khi sửa review vòng 2 (chú ý test phụ đề/cue dùng `sentences()`)

```
node node_modules/vitest/vitest.mjs run pipeline/text.test.ts pipeline/voice-cast.test.ts pipeline/voice-cast-long.test.ts pipeline/tts-engines.test.ts
→ 4 passed (4 files), 49 tests passed — gồm cue test "chia thời lượng cue phủ đúng cả khối" (cuesForChunk, dùng chung sentences()) vẫn xanh: fix không đổi hành vi câu thường, chỉ thêm điều kiện loại trừ dấu chấm giữa số.

node node_modules/vitest/vitest.mjs run pipeline/ src/lib/
→ 196 passed | 2 skipped (199 files), 1882 passed | 2 skipped (1885 tests), 1 failed:
   src/lib/ai/gemini-video.test.ts (ENOENT — có sẵn trên baseline, không liên quan).

npx tsc --noEmit -p .
→ 0 lỗi mới.

npx eslint pipeline/voice-cast.ts pipeline/voice-cast.test.ts pipeline/text.ts pipeline/text.test.ts
→ 0 lỗi, 0 warning.
```

### clean-scan.sh --branch

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ acbd8e4 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

## Review vòng 3 — đã sửa gì (evidence: .devkit/reviews/LIFE-VOICE-CLEAN.md, re-check vòng 3, verdict: blocked)

**[major] pipeline/text.ts:12 — fix vòng 2 đổi hành vi kênh lịch sử** — Điều phối chọn PHƯƠNG ÁN 2 (giữ sửa gốc ở
`sentences()`), KHÔNG revert. Lý do (theo đúng chỉ đạo điều phối, không phải quyết định tự ý của builder):

1. `sentences()` dùng CHUNG cho: cue (`cuesForChunk`), đường một giọng (`ttsChunks`/`tts-cache.ts`), `ivoiSegments`
   (chuyện đời) VÀ `numberSentences` (`src/lib/story/storyboard.ts` — đạo diễn AI kênh LỊCH SỬ đánh số câu theo
   kịch bản để gán cảnh). Trước fix vòng 2, "200.000 người" bị đánh SỐ THÀNH 2 CÂU ("200." + "000 người…") — kênh
   lịch sử đang hoạt động SAI với số có dấu chấm kiểu Việt, không phải hành vi đúng cần giữ.
2. Nhánh `HISTORY-FEWER-IMAGES` (merge vào `main` ngày 6/12/2026, đã `git merge main` vào nhánh này trước khi sửa
   vòng 3 — merge sạch, không xung đột, `DEFAULT_SHOT_ZOOM=0.05` của AC-4 giữ nguyên) đổi prompt đạo diễn cảnh lịch
   sử → checkpoint/cache cảnh lịch sử đang dở (nếu có) ĐẰNG NÀO cũng phải dựng lại từ đầu vì prompt đổi. Đổi cách
   đánh số câu (`numberSentences`) không cộng thêm chi phí nào mới so với việc checkpoint đã mất hiệu lực sẵn.
3. Chưa có video lịch sử nào đăng với đánh số câu kiểu cũ (sai) — không có hồi quy trên sản phẩm đã công bố.
4. Ghi vào brief mục 1 "Behavior giữ nguyên" đúng dạng ngoại lệ đã chốt (xem `.devkit/design/LIFE-VOICE-CLEAN.md`).

**Việc đã làm (theo đúng 4 mục điều phối giao):**

1. Test mới cho `ttsChunks` (đường một giọng, `pipeline/tts-cache.test.ts`) và `numberSentences` (storyboard kênh
   lịch sử, `src/lib/story/storyboard.test.ts`) với số có dấu chấm ("3.500.000 đồng", "200.000 người", "9.30 sáng")
   — cả hai giữ nguyên số, không tách giữa chữ số.
2. Hệ quả + lý do chấp nhận với kênh lịch sử: ghi ở trên (mục này) và trong brief mục 1.
3. Minor `pipeline/text.ts:6`: `NUMERIC_DOT_PLACEHOLDER` đổi từ ký tự Unicode trần dán trực tiếp vào source (byte
   UTF-8 `EE 80 80`, không hiện chữ khi mở file bằng editor/terminal thường — khó đọc, khó biết đang giữ chỗ cho
   gì) sang escape sequence JS tường minh `""` (6 ký tự ASCII, cùng giá trị runtime — JS tự giải mã `\uXXXX`
   thành đúng 1 code point U+E000 khi parse, hành vi hệt như trước, đã chạy lại `pipeline/text.test.ts` xanh).
4. Brief mục 1 "Behavior giữ nguyên" đã thêm đoạn "NGOẠI LỆ đã chốt ở review vòng 3" với đầy đủ 3 lý do trên; mục 6
   thêm `pipeline/tts-cache.test.ts` + `src/lib/story/storyboard.test.ts`.

`git merge main` đã chạy TRƯỚC khi sửa (commit `8c55b5d`), không xung đột thật (`src/lib/crew/edl.ts` tự gộp sạch),
đã chạy lại `pipeline/ src/lib/` ngay sau merge để xác nhận lành trước khi tiếp tục sửa vòng 3.

File sửa thêm ở vòng 4: `pipeline/text.ts` (minor placeholder), `pipeline/tts-cache.test.ts` (mới),
`src/lib/story/storyboard.test.ts`, `.devkit/design/LIFE-VOICE-CLEAN.md` (mục 1 ngoại lệ + mục 6 thêm 2 file).
Diff riêng vòng này: `.devkit/reports/review-life-voice-fix3.diff`.

## Kiểm lại sau khi sửa review vòng 3

```
node node_modules/vitest/vitest.mjs run pipeline/tts-cache.test.ts src/lib/story/storyboard.test.ts pipeline/text.test.ts
→ 3 passed (3 files), 42 tests passed.

node node_modules/vitest/vitest.mjs run pipeline/ src/lib/
→ 198 passed | 2 skipped (201 files), 1914 passed | 2 skipped (1917 tests), 1 failed:
   src/lib/ai/gemini-video.test.ts (ENOENT — có sẵn trên baseline, không liên quan; đã xác nhận lại sau merge main).

npx tsc --noEmit -p .
→ 0 lỗi mới.

npx eslint pipeline/text.ts pipeline/text.test.ts pipeline/tts-cache.test.ts src/lib/story/storyboard.test.ts
→ 0 lỗi, 0 warning.
```

### clean-scan.sh --branch

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 5da8dc7 (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
(Mốc so sánh đổi từ `acbd8e4` sang `5da8dc7` sau `git merge main` — đúng, vì `5da8dc7` giờ là tổ tiên chung mới trên nhánh.)
