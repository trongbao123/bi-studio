# Review Evidence — LIFE-VOICE-CLEAN

- review_version: 2
- review_round: 4
- branch: fix-LIFE-VOICE-CLEAN
- commit_reviewed: fff580b09cc128ffb62c1867a8e8df75b6fba525
- created_at: 2026-12-06T15:37:46Z
- reviewer: dk-reviewer (claude-opus-5-5)

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | 2 major | ivoiSegments (voice-cast.ts:117-133), narrateScript (render.ts:156-201), directedVoiceGroups, prefetchNarration, chunksOf/fingerprintOf (tts-kaggle.ts), castChunkFile (tts-cache.ts:41), stillSegmentArgs; mô phỏng ivoiSegments trên kịch bản 32 lượt |
| Security | n/a — không đụng authz/input ngoài/secret | — |
| Performance | sạch | bớt 1 bước ffmpeg atempo/asetrate mỗi đoạn; số lượt TTS giảm do gộp đoạn |
| Clean Code | 1 minor (gộp) | turnPauseFilter, ivoiSegments, IvoiSegment, ZOOM_AMOUNT, DEFAULT_SHOT_ZOOM: tên đúng nghĩa; còn comment/log/field lỗi thời |
| Dependency | n/a — không thêm package | — |
| Pattern vetting | sạch | sửa tại chỗ theo khuôn hiện có (once/castChunkFile), không pattern mới |
| Engineering judgment | 1 major | gộp đoạn cùng giọng tới maxChars=4000 làm mất mốc phụ đề chính xác (xem findings) |
| Distributed architecture | n/a — chỉ 1 service (runner + Kaggle cùng hợp đồng chunksOf, đã kiểm khớp tên file) | — |
| Kiến trúc DI & control flow | sạch | 0 ternary lồng mới; turnPauseFilter thuần; ivoiSegments thuần, không await; repo không phải NestJS |
| Tuân bảng quy tắc (rule id) | clean-scan 0/0 + 9 RV-* | xem mục Rule id bên dưới |
| Tests | 1 major (thiếu test chặn hồi quy #88) | chạy 9 file liên quan: 151/151 xanh; render.test.ts chỉ test chuỗi 1 dòng, không test cue/offset |
| Live | n/a — không có video chuyện đời dựng thật trên máy (không .render/tts-cast-*.wav); thay bằng mô phỏng ivoiSegments thật qua vitest | output mô phỏng trong Findings |

### Rule id (clean-scan --branch)

```
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

- RV-POLICY-IN-ADAPTER: OK (logic gộp đoạn ở voice-cast.ts thuần; render.ts chỉ áp filter)
- RV-POLICY-SHAPE: OK
- RV-REUSE: OK (dùng lại stripTags, once, castChunkFile)
- RV-OVERENGINEER: OK (turnPauseFilter 1 dòng tách để test — chấp nhận)
- RV-NAME-MEANING: OK
- RV-TEST-QUALITY: pipeline/voice-cast.ts:122 — bỏ guard #88 mà không test lượt chỉ có dấu câu; pipeline/render.test.ts:5 test vô hại, không phủ cue
- RV-SECURITY: OK (n/a)
- RV-PERF: OK
- RV-EDGE-CASES: pipeline/voice-cast.ts:122 (lượt chỉ dấu câu) ; pipeline/voice-cast.ts:125 (đoạn dài 4000 ký tự → cue lệch)

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

- Rỗng/chỉ ký hiệu: lượt chỉ thẻ → bỏ (OK); lượt chỉ dấu câu → KHÔNG xử lý (major).
- Biên kích thước: đoạn gộp = maxChars → cue mất neo (major).
- Dữ liệu cũ/cache: script cache còn thẻ → stripTags (OK); file TTS cache → đọc lại toàn bộ (major).
- Đa kênh: lịch sử không đổi (OK, có test).

<!-- có .devkit/edge-cases/LIFE-VOICE-CLEAN.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/LIFE-VOICE-CLEAN.md (người duyệt rồi mới add). -->

- [major] pipeline/voice-cast.ts:122 — Hồi quy lỗi #88 (commit a81a5ae): bản cũ bỏ mẩu không có chữ/số (`/[\p{L}\p{N}]/u`); bản mới chỉ chặn chuỗi rỗng. Lượt `{speaker:"Lan", text:"<sob> …"}` (hoặc thoại im lặng "– …") → stripTags = "…" → khác giọng người kể nên thành đoạn riêng `l:1:"…"` (đã tái hiện bằng mô phỏng) → ivoi báo lỗi job rỗng, VieNeu đọc ra tiếng rác. faithful() so chữ cái nên lượt này lọt qua cache. Sửa: `if (!/[\p{L}\p{N}]/u.test(text)) continue;` + test. — status: fixed
- [major] pipeline/voice-cast.ts:125 — Phụ đề lệch thêm (đi ngược lời chê "chữ với giọng chạy tùm lum"): trước đây đoạn người kể bị cắt theo thẻ/nhịp (~2–6 câu, ~400 ký tự) nên mỗi ranh giới đoạn là mốc phụ đề CHÍNH XÁC (cộng dồn duration thật). Nay gộp cùng giọng tới maxChars=4000 (VieNeu MAX_TTS_CHARS) → mô phỏng 30 lượt người kể ra đoạn 3779 ký tự (~4 phút giọng) chỉ còn silencedetect ±1.5s quanh mốc ước theo ký tự (text.ts:59) làm neo. Lệch giữa đoạn dài không còn bị chặn ở ranh giới. pauseAfter KHÔNG làm cue lệch (render.ts:198 trừ đúng phần apad). Sửa: giữ ranh giới mỗi lượt (không gộp khác lượt, pauseAfter 0) hoặc trần gộp thấp (vd ≤ ~600 ký tự) cho đường phân vai; đo lại trên 1 video thật. — status: fixed
- [major] pipeline/tts-cache.ts:42 — Brief §1 hứa "cache TTS cũ không bị đọc lại vô cớ ngoài phần đổi nhịp" nhưng castChunkFile băm JSON cả nhóm: bỏ khoá `speed` (kể cả speed 1) + gộp lại text + pauseAfter đổi → MỌI tts-cast-*.wav của video chuyện đời đang dựng dở đổi tên → đọc lại toàn bộ (TTS_HOST=kaggle trên repo → đốt quota GPU Kaggle; engine ivoi → findOldJob theo text, text gộp mới không khớp → trả tiền lại). Fingerprint Kaggle (tts-kaggle.ts fingerprintOf gồm basename) nhất quán với runner nên không lệch, chỉ tốn. Không tránh được hoàn toàn vì text đoạn đổi; cần ghi rõ trong báo cáo + chủ kênh biết trước khi chạy lại video dở (wontfix có lý do là chấp nhận được). — status: wontfix(text đoạn đổi theo AC-1/AC-2 nên đọc lại là bắt buộc; đã ghi rõ chi phí trong báo cáo builder mục Review vòng 1)
- [minor] gộp: pipeline/render.ts:1015 comment còn tả "chớp trắng + đẩy ống kính + rung tắt dần" (đã xoá) → viết "Cảnh action: zoom chậm như cảnh zoom (still.ts)"; pipeline/render.ts:1677 log "phân vai, nhịp đọc và khoảng lặng" → "phân vai, ngừng khi đổi giọng"; pipeline/tts.ts:26-27 field `speed` không còn ai gán + comment lỗi thời → xoá `speed`; pipeline/voice-cast.ts:172 prompt style vẫn gợi "speaking slowly"/"very slow" — vô hại cho VieNeu/ivoi (style="" ở render.ts:290) nhưng Gemini dự phòng (render.ts:1714) vẫn đọc chậm theo style rồi ×1,1; pipeline/render.test.ts:5 test chuỗi hằng, không phủ narrateScript/cue; segment `once()` cũ (render.ts:1024) nên video dở giữ đoạn rung cũ — status: fixed

Kiểm theo yêu cầu điều phối:
- (1) cache TTS: xem finding tts-cache.ts:42.
- (2) pauseAfter: cuesForChunk nhận `d - pauseAfter` (render.ts:198) — đúng cho file đã apad, không lệch thêm; thẻ cũ trong script cache bị stripTags ở ivoiSegments, lifeGroups, nhánh Gemini (render.ts:1715), cue (render.ts:198), narratedStory — không lọt.
- (3) thời lượng: long.seconds = tổng duration file thật → video = giọng; ngắn đi do bỏ lặng thẻ, cảnh chia theo long.seconds sau TTS — ổn.
- (4) lịch sử: DEFAULT_SHOT_ZOOM chỉ qua render-timeline ZOOM → render.ts/render-kaggle.ts/life-revision.ts + defaultEdl chuyen-doi; history-render không import still.ts/render-timeline; test edl.test.ts khẳng định lich-su push 1.03→1.12 — không đổi. ZOOM_AMOUNT still.ts cũng áp cho kênh main (episode path) — đã nêu trong báo cáo builder.
- (5) code chết: xem finding minor.
- (6) Kaggle manifest: chunksOf gửi {index, narrator, text, file} — không có speed/pause từ trước; apad làm local sau khi tải; tên file runner = tên Kaggle (cùng castChunkFile trên cùng groups) — không lệch fingerprint.
- AC-3: lý do builder ĐÚNG — whisperAlignEnabled() mặc định tắt và repo không đặt biến WHISPER_ALIGN (gh variable list chỉ có TTS_HOST=kaggle); render.ts:303 `align: !o.groups && ...` ép tắt khi phân vai.

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-06T15:58:14Z (f7bb66d2dd3ed3ab9f293f3aff2f5019ecfc034c..73ed5e589b3cdb42908f4b01aa78f1f35a5e8159)

File đổi:
- pipeline/render.ts
- pipeline/tts.ts
- pipeline/voice-cast.test.ts
- pipeline/voice-cast.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/voice-cast.ts — Major1 fixed (lọc câu không chữ/số, tái hiện "<sob> …" không còn đoạn rỗng); Major2 fixed (không gộp qua lượt, trần 600 cắt theo câu); prompt style bỏ gợi tốc độ: OK. FINDING MỚI: ivoiSegments giờ đi qua sentences()+join(" ") cho MỌI lượt → số có dấu chấm bị tách.
- reviewed: pipeline/voice-cast.test.ts — phủ #88, không gộp qua lượt, cắt ở trần theo câu: OK; thiếu ca số có dấu chấm.
- reviewed: pipeline/render.ts — chỉ comment/log: OK; clean-scan-allow trên buildStillVideo có lý do thật (hàm 136 dòng có sẵn, chỉ sửa comment trong thân): chấp nhận.
- reviewed: pipeline/tts.ts — bỏ field speed + comment: OK, không còn chỗ gán speed.

Findings vòng 2:
- [major] pipeline/voice-cast.ts:134 — Hồi quy CHỮ ĐỌC do vòng sửa: `sentences()` (text.ts:4) tách ở mọi dấu chấm, kể cả giữa số kiểu Việt; rồi `join(" ")` chèn dấu cách. Tái hiện thật: lượt "Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về." → đoạn TTS "Ông vay 3. 500. 000 đồng. Lúc 9. 30 sáng ông về." → giọng đọc "ba. năm trăm. không không không đồng". Trên main lượt ≤ maxChars được đọc nguyên văn. (ttsChunks của đường một giọng có cùng lỗi từ trước — không phải lý do chấp nhận cho đường phân vai.) Sửa: lượt ≤ CAST_SEGMENT_MAX_CHARS giữ nguyên `stripTags(t.text)` (chỉ lọc theo có chữ/số), chỉ tách câu khi vượt trần; hoặc sửa regex sentences() không tách `\d\.\d` (dùng chung với cue/ttsChunks — cần test). Thêm test số có dấu chấm. — status: fixed
- clean-scan --branch: 0 blocking · 0 cảnh báo.

## Re-check 2026-12-06T16:08:39Z (73ed5e589b3cdb42908f4b01aa78f1f35a5e8159..6a17f51428abe7fe4053b1b9ff4e320d8bb566cb)

File đổi:
- pipeline/text.test.ts
- pipeline/text.ts
- pipeline/voice-cast.test.ts
- pipeline/voice-cast.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/voice-cast.ts — lượt ≤600 gửi nguyên văn stripTags, lọc lượt không chữ/số giữ nguyên: finding vòng 2 (số bị tách) fixed.
- reviewed: pipeline/voice-cast.test.ts — có ca số ngắn và dài: OK.
- reviewed: pipeline/text.ts — placeholder U+E000 (vùng dùng riêng) được trả lại "." trước khi trả về, chỉ lọt nếu chính văn bản chứa U+E000 → không thực tế. NHƯNG sentences() dùng chung với kênh lịch sử: đổi cách tách câu → xem finding vòng 3.
- reviewed: pipeline/text.test.ts — phủ 3.500.000 / 9.30 / 1.5 / câu kết bằng năm: OK; không có test cho tác động lên ttsChunks/numberSentences.

Findings vòng 3:
- [major] pipeline/text.ts:12 — Đổi hành vi kênh lịch sử, chưa test và chưa báo cáo (brief §1: lịch sử chỉ được đổi nếu buộc và phải test; Non-goals: kênh lịch sử). sentences() là nguồn của (a) ttsChunks → narrate() của history-render.ts:62 (dropStaleTts so dấu chữ) và (b) numberSentences/storyboard from/to (storyboard.ts:63, 173) → prompt đạo diễn (checkpointDirector khoá theo prompt, history-render.ts:200) → sceneFingerprint {from,to} (history-scene-store.ts:100). Kịch bản lịch sử có số kiểu "200.000 quân" (rất phổ biến) → số câu giảm, chỉ số câu sau đó lùi → video lịch sử đang dựng dở (dựng tay, nhiều lượt) mất checkpoint đạo diễn (gọi AI lại), mọi cảnh sau chỗ đó lệch vân tay → vẽ/dựng lại (lượt Grok/Commons/GPU), và đoạn TTS chứa số đọc lại. Không sai đầu ra (nhất quán) và còn sửa luôn lỗi có sẵn lịch sử đọc "200. 000", nhưng sửa này KHÔNG bắt buộc cho AC (lượt >600 có thể tách cục bộ trong voice-cast). Chọn một: (1) trả text.ts về như cũ, tách câu cục bộ trong ivoiSegments cho lượt >600; hoặc (2) giữ, ghi rõ trong báo cáo hệ quả trên video lịch sử dở + chủ kênh chấp nhận, thêm test ttsChunks/numberSentences với số có dấu chấm → khi đó wontfix có lý do. — status: wontfix(điều phối chọn phương án 2: giữ sửa gốc sentences() vì sửa luôn lỗi lịch sử đọc sai số; hệ quả video lịch sử dở ghi ở brief §1 ngoại lệ + báo cáo; có test ttsChunks/numberSentences)
- [minor] pipeline/text.ts:6 — NUMERIC_DOT_PLACEHOLDER là ký tự vô hình trong mã nguồn (U+E000 nằm trần) → đọc file thấy "" rỗng; viết "". — status: fixed
- clean-scan --branch: 0 blocking · 0 cảnh báo.

## Re-check 2026-12-06T16:21:31Z (6a17f51428abe7fe4053b1b9ff4e320d8bb566cb..fff580b09cc128ffb62c1867a8e8df75b6fba525)

File đổi:
- pipeline/crew/revision.test.ts
- pipeline/crew/revision.ts
- pipeline/history-art-cache.test.ts
- pipeline/history-art-cache.ts
- pipeline/history-art-sidecar.test.ts
- pipeline/history-art-sidecar.ts
- pipeline/history-render.test.ts
- pipeline/history-render.ts
- pipeline/history-revision.ts
- pipeline/history-scene-store.ts
- pipeline/text.ts
- pipeline/tts-cache.test.ts
- src/lib/crew/edl.ts
- src/lib/story/storyboard.test.ts
- src/lib/story/storyboard.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/crew/revision.test.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/crew/revision.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-art-cache.test.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-art-cache.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-art-sidecar.test.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-art-sidecar.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-render.test.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-render.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-revision.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: pipeline/history-scene-store.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: src/lib/story/storyboard.ts — đến từ merge main (8c55b5d, HISTORY-FEWER-IMAGES đã review riêng); `git diff main..fff580b` không còn khác biệt ở file này → merge không đổi nội dung
- reviewed: src/lib/crew/edl.ts — merge giữ thay đổi của main + DEFAULT_SHOT_ZOOM 0.05 của task; diff với main chỉ còn phần task: OK
- reviewed: pipeline/text.ts — placeholder viết "": fixed; logic không đổi
- reviewed: pipeline/tts-cache.test.ts — test ttsChunks giữ nguyên số có dấu chấm: OK
- reviewed: src/lib/story/storyboard.test.ts — test numberSentences "200.000"/"9.30": OK (phần AC-2/AC-3 khác là từ main)

Kiểm sau merge: vitest 10 file (text, tts-cache, storyboard, edl, voice-cast, history-render, history-scene-store, render-timeline, still, tts-engines) → 210/210 xanh; clean-scan --branch 0 blocking · 0 cảnh báo.
Ghi chú: "chủ kênh chấp nhận" hệ quả lịch sử là quyết định của điều phối, chưa có xác nhận trực tiếp của chủ kênh — nên báo chủ kênh trước khi chạy lại video lịch sử đang dở.

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
