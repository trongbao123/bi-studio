# Task 6 — Renderer lịch sử thực thi EDL — báo cáo

## Tóm tắt
Renderer kênh lịch sử (`history-render.ts`) giờ chạy Film Editor (Task 5) ngay sau đạo diễn, lưu EDL vào
`.render/history-<id>/edl.json` + `crew_jobs.output` (vai `film-editor`), rồi dựng cảnh theo máy quay/tông màu
EDL chọn, nối cảnh bằng đúng kiểu chuyển cảnh (mực/khói dùng texture, đen/mờ dùng `xfade`), và lấy nhạc/SFX/mở
đầu trailer từ EDL. EDL mặc định (`defaultEdl`, chưa chạy AI hoặc AI lỗi) tái tạo ĐÚNG hành vi dựng cũ — không
có Film Editor thật thì video ra giống hệt trước Task 6.

## File đã sửa/tạo
- `pipeline/history-transitions.ts` (mới) — lý do: toàn bộ logic THỰC THI EDL (brief chốt interface ở đây):
  `cameraFilter`, `gradeFilter`, `planTransitions`, `joinWithTransitions`, `musicPlanFromEdl`, `sfxEventsFromEdl`,
  `coldOpenFromEdl`, `beatsOfEdl`, `runHistoryFilmEditor` (gọi `runFilmEditor` Task 5 + lưu `edl.json`/`crew_jobs`).
- `pipeline/history-transitions.test.ts` (mới) — test Step 1 theo brief (ffmpeg thật cho `joinWithTransitions`).
- `pipeline/assets/transitions/ink.png`, `smoke.png` (mới, 1920×1080 grayscale) — texture mask cho chuyển cảnh mực/khói.
- `scripts/make-transition-masks.mjs` (mới) — sinh 2 ảnh trên bằng ffmpeg (noise+blur+curves), không vướng bản quyền.
- `pipeline/history-render.ts` — wiring: `runHistoryFilmEditor` sau đạo diễn; `pickSceneRenderer`/`renderAllScenes`
  nhận `edlShot` (camera/grade); `assembleHistoryVideo` dùng `joinWithTransitions`/`musicPlanFromEdl`/`beatsOfEdl`/
  `coldOpenFromEdl` thay `concatScenes`/`musicPlan`/`drumBeats`+`shoutBeats`/`coldOpenShots`; `buildHistoryVideo`
  trả `musicFiles` từ `musicPlanFromEdl`. Gỡ `concatScenes` (thay bằng `joinWithTransitions(files, [], out)`,
  cùng hành vi `concat -c copy`) để file không vượt ngưỡng 400 dòng logic sau khi thêm Film Editor glue.
- `pipeline/history-render.test.ts` — thêm mock `coldOpenFromEdl` (trả rỗng, như hành vi `coldOpenShots` giả cũ)
  để `measured` giả cố định (100) khớp QC; mọi mock khác giữ nguyên, 17 test cũ vẫn xanh không cần sửa logic assert.
- `pipeline/scene-art.ts` — `renderArtScene` nhận `camera?`/`grade?` (EDL), mặc định suy từ `shot.camera` +
  `sepia_warm` giữ ĐÚNG hành vi cũ (string filter y hệt khi không truyền EDL — verify bằng cách ghép
  `gradeFilter("sepia_warm")`/`cameraFilter(hold,...)` bằng chuỗi cũ, test cũ không cần sửa).
- `pipeline/scene-card.ts` — `cardFilterGraph`/`renderCardScene` nhận `camera?`/`grade?`, áp ở ffmpeg (zoompan
  trên nguồn lavfi, vẫn là video filter hợp lệ); không truyền thì giữ chuỗi cũ nguyên vẹn.
- `pipeline/scene-map.ts` — `renderMapScene` nhận `camera?`/`grade?`, áp SAU `overlay` ở phía ffmpeg (KHÔNG đụng
  `renderAsync`/ống RGBA thô) — giữ đúng quyết định "map/card dùng ffmpeg zoompan/crop, không per-frame resvg".
- `pipeline/history-audio.ts` — export `pickHistoryTrack` (dùng chung mặc định/EDL), thêm `EdlMusicPlanSegment`
  type; `historyAudioArgs` nhận `music?/drums?/shouts?` tuỳ chọn (không truyền thì suy từ `shots` như cũ); áp
  `gain` từng đoạn nhạc EDL thay hằng số `volume=0.3` chung (test cũ không assert giá trị cụ thể nên vẫn xanh).

## Test đã chạy
- `node node_modules/vitest/vitest.mjs run pipeline/history-transitions.test.ts` → **11/11 pass** (kể cả 2 test
  ffmpeg thật: `joinWithTransitions` 3 clip 2s + 1 ink 0.4s → tổng 6.0s; toàn cắt thẳng → tổng 2.0s).
- `pipeline/history-render.test.ts` → **17/17 pass**.
- `pipeline/scene-art.test.ts`, `scene-map.test.ts`, `scene-card.test.ts`, `history-audio.test.ts`,
  `history-coldopen.test.ts` → tất cả xanh, KHÔNG sửa assert nào (chỉ `history-render.test.ts` thêm 1 mock).
- `node node_modules/vitest/vitest.mjs run` (toàn bộ) → **1295/1295 pass**, 1 suite lỗi sẵn có không liên quan
  (`pipeline/three-render.test.ts`: thiếu package `esbuild`, đã ghi trong global-constraints là lỗi cũ).
- `node node_modules/typescript/bin/tsc --noEmit -p .` → 0 lỗi trên mọi file đã sửa (lỗi còn lại là lỗi sẵn có
  không liên quan: `three.js`/`LayoutProps`/`RouteContext`, đúng như global-constraints ghi).

## Đo ⏱ (Step 5, brief)
Dựng 20 cảnh thẻ chữ tổng hợp (`renderCardScene`), không EDL vs có EDL (camera `push_in` + grade `sepia_warm`):
- Không EDL: 14497 ms tổng, **724,9 ms/cảnh**.
- Có EDL: 13163 ms tổng, **658,1 ms/cảnh**.

Có EDL KHÔNG chậm hơn (nhanh hơn trong phép đo, sai số máy) — đạt yêu cầu "không chậm hơn > 10%". Lý do: camera/
grade EDL chỉ thêm 1–2 filter ffmpeg vào chuỗi đã có (zoompan/eq), không thêm bước render ảnh/SVG nào — đúng
quyết định "map/card qua ffmpeg zoompan/crop, giữ renderAsync/base raster một lần cho map".

## Bằng chứng clean code

`clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
Còn 2 cảnh báo (không chặn):
- `pipeline/history-render.ts:482` — DUP-SYMBOL `buildHistoryVideo` trùng tên ở `pipeline/history-script.ts`:
  TRƯỚC task này đã có `clean-scan-allow` ghi rõ lý do (2 lớp khác nhau) — không phải do Task 6 gây ra.
- `pipeline/history-transitions.ts:171` — NAME-WITH trên `joinWithTransitions`: tên do `task-6-brief.md` chốt
  **verbatim** làm hợp đồng public API của task — đã ghi `clean-scan-allow` ngay dòng trên, đổi tên phá hợp đồng.

Lint (`node node_modules/eslint/bin/eslint.js <files đã sửa>`): **0 lỗi, 0 cảnh báo** trên toàn bộ 10 file
(`history-render.ts`, `history-transitions.ts(.test.ts)`, `history-audio.ts`, `history-coldopen.ts`, `scene-art.ts`,
`scene-map.ts`, `scene-card.ts`, `history-render.test.ts`, `scripts/make-transition-masks.mjs`).

Contract input/output, guard, trách nhiệm (đối chiếu exemplar `edl-clamp.ts`/`history-defaults.ts` — hàm thuần,
input object có tên, 1 trách nhiệm):
- `history-transitions.ts:cameraFilter(camera, frames, w, h)` — thuần, không I/O; `hold` early-return hằng số
  (không đọc `zoomFrom/zoomTo`), các đường khác tính `z`/`x`/`y` theo đúng `move`; bảng switch theo `camera.move`
  thay nested ternary (không CTRL-NESTED-TERNARY).
- `history-transitions.ts:planTransitions(edl, sceneFiles)` — thuần, 1 filter rõ điều kiện (`index>0`, `type!==cut`,
  `index<sceneFiles.length`), không nhánh lồng.
- `history-transitions.ts:joinWithTransitions` — I/O (ffmpeg), tách `splitIntoRuns` (thuần) khỏi phần gọi ffmpeg;
  `joinXfadePair`/`joinTexturePair` nhận 1 input object (`JoinPairInput`) — tránh STRUCT-PARAMS (>4 tham số).
- `history-transitions.ts:musicPlanFromEdl/sfxEventsFromEdl/coldOpenFromEdl` — thuần, input `(edl, …)`, không
  side-effect; `coldOpenFromEdl` early-return `[]` khi không chọn được shot nào (không ném).
- `history-transitions.ts:runHistoryFilmEditor` — hàm I/O (gọi AI, ghi file, ghi `crew_jobs`) nên `await` hợp lệ
  (không phải file policy/util thuần); input object `RunHistoryFilmEditorInput`; try/catch đóng job `fail` rồi
  ném lại, khớp pattern `directorJob`/`voiceJob` hiện có trong `history-render.ts`.
- `scene-art.ts:renderArtScene`, `scene-map.ts:renderMapScene`, `scene-card.ts:renderCardScene` — `camera?`/
  `grade?` optional, mặc định bằng đúng hành vi cũ (không silent behavior change khi gọi theo chữ ký cũ).

Không có `*.constant.ts`/enum/interface mới cần đặt chỗ riêng (các type `TransitionPlanEntry`, `JoinPairInput`,
`RunHistoryFilmEditorInput`, `CardStyle` đều đặt trong file hành vi dùng nó — không phải `*.constant.ts`/enum).

## Việc còn nợ / giả định
- `sfxEventsFromEdl`/`beatsOfEdl` chỉ nối được `drum`/`shout` vào `historyAudioArgs` (2 waveform ffmpeg tổng hợp
  sẵn hôm nay) — các loại SFX khác trong `SFX_TYPES` (`horn`, `fire`, `water`, `wind`, `thunder`, `impact`,
  `whoosh`, `rain`) Film Editor có thể chọn nhưng renderer CHƯA có waveform tổng hợp cho chúng; EDL vẫn lưu đủ
  (để QC/Analyst đọc), chỉ chưa phát ra tiếng — cần task sau bổ sung `*Source()` cho các loại này nếu muốn dùng.
- `gradeFilter` có 5 tông (`sepia_warm` = chuỗi cũ, còn lại là biến thể do tôi tự chọn hệ số màu theo mô tả brief
  "biến thể có gu, lịch sử phải trầm") — CHƯA được chủ kênh duyệt mắt từng tông (`sepia_cold`/`night`/`fire`);
  nên xem thử 1 video mẫu trước khi Film Editor AI thật được bật chọn tông ngoài `sepia_warm`.
- `pipeline/history-coldopen.ts` không bị sửa (dù brief liệt trong "Files: Modify") — `coldOpenFromEdl` sống
  hẳn trong `history-transitions.ts` và `renderColdOpen`/`coldOpenShots` không đổi chữ ký, nên không cần đụng
  file đó; nếu reviewer muốn gom theo đúng brief, có thể re-export `coldOpenFromEdl` từ `history-coldopen.ts`
  ở lần sửa sau — không đổi hành vi.
- Chưa dựng 1 video lịch sử THẬT đầu-cuối với Film Editor AI thật (cần `GEMINI_API_KEY`/CLI thật, ngoài phạm vi
  test không gọi AI thật) — chỉ xác nhận qua test ffmpeg thật (`joinWithTransitions`) + đo ⏱ scene build.

---

## Fix round 1 (review BLOCKED — afb9b80 — sửa)

### C1 — zoompan d=frames trên nguồn ĐỔI KHUNG (card/map) đứng hình ở khung 0 / tồn đọng ống RGBA thô
- Nguyên nhân: zoompan với d=frames được thiết kế cho ẢNH TĨNH lặp lại (đọc 1 khung vào, lặp ra frames khung
  — đúng cho scene-art.ts, SAI cho card/map vì nguồn của chúng đổi khung MỖI giây hình).
- Sửa: tách pipeline/scene-grade.ts (file THUẦN, không AI/DB) với 2 hàm riêng — cameraFilter (giữ d=frames,
  dùng cho ảnh tĩnh ở scene-art.ts, không đổi so với trước) và cameraFilterContinuous (d=1, mỗi khung vào đúng
  1 khung ra) dùng cho scene-card.ts/scene-map.ts.
- Sửa hành vi mặc định: thêm styleOverrideFor/styleOverridesFor (scene-grade.ts) — card/map CHỈ nhận camera/
  grade khi edl.shots[i] THỰC SỰ khác baseline (defaultEdl của cùng shots); art luôn nhận (không đổi, như trước
  Task 6). runHistoryFilmEditor giờ trả { edl, baseline }; renderAllScenes gọi styleOverridesFor(edl, baseline,
  shots) thay vì đẩy thẳng edl.shots[i] xuống renderer.
- pipeline/scene-map.ts: trích mapEncodeGraph (pure) để test không cần loadShapes (tải geo qua mạng).
- Test: scene-grade.test.ts (12 test, thuần — cameraFilter vs cameraFilterContinuous, styleOverrideFor cho cả
  trường hợp giống/khác baseline, cho cả art/card/map); scene-card.test.ts thêm 2 test ffmpeg thật (không
  camera: khung giữa khác khung đầu đúng số khung; có camera push_in: vẫn không đứng hình, khung cuối khác
  khung giữa); scene-map.test.ts thêm 2 test ffmpeg thật mô phỏng đúng cơ chế ống RGBA thô của renderMapScene
  (không cần geo network) — không camera và có camera push_in, cả hai đọc hết ống không EPIPE.

### C2 — joinWithTransitions re-encode "video đã ghép tới đây" ở MỖI chuyển cảnh (O(N·T), mất chất lượng tích luỹ)
- Sửa: bỏ hẳn khái niệm "accumulated file". Mỗi cảnh chỉ bị đọc thêm nhiều nhất 1 lần làm "prev" của một
  chuyển cảnh kế (seek nhanh bằng -sseof, không giải mã lại toàn cảnh) và re-encode nhiều nhất 1 lần nếu bản
  thân nó là "cảnh đến" của một chuyển cảnh (cắt đúng seconds ở đầu, phần đã chuyển vào đoạn hoà). Danh sách
  cuối nối bằng concat -c copy trên: cảnh gốc (không chuyển cảnh) + đoạn hoà (.blendK.mp4, luôn đúng seconds
  giây) + cảnh đã cắt đầu (.bodyK.mp4) — không có file nào được dùng làm nguồn cho một chuyển cảnh khác.
- Test: test cũ (3 clip 1 chuyển cảnh = 6.0s; toàn cắt thẳng = 2.0s) vẫn xanh với cách dựng mới; thêm test 4
  clip 2 chuyển cảnh KHÔNG LIỀN NHAU (tổng 8.0s) — đọc trực tiếp file ${out}.txt (danh sách concat cuối) xác
  nhận đúng 6 dòng, có scene0/scene2 (cảnh gốc, không qua re-encode) và KHÔNG có file nào khớp mẫu .acc/.run
  (kiểu tích luỹ cũ).

### I1 — runHistoryFilmEditor có thể làm sập cả video vì một lỗi hạ tầng không liên quan AI quota
- Sửa: bắt MỌI lỗi (AI, loadCrewOverrides, ghi edl.json, ghi crew_jobs...) → console.warn + job.fail (cảnh
  báo) + trả về defaultEdl — KHÔNG throw lại (bản round 0 có throw e sau job.fail, review bắt đúng).
- Test: mock ./crew/film-editor ném lỗi toàn bộ → runHistoryFilmEditor trả edl === baseline (defaultEdl),
  không ném, job.fail được gọi đúng vai film-editor, có console.warn.

### I2 — mask mực/khói TĨNH (không lan theo thời gian)
- Sửa: maskFor(seconds) dùng geq với ngưỡng xám quét từ 255 → 0 theo biến T (thời gian của chính stream mask)
  — chỗ texture sáng (đốm mực đậm) lộ ra TRƯỚC, đúng cảm giác lan/toả.
- Test: ghép clip đen → trắng bằng ink 1.2s, đo độ sáng trung bình khung ở 25%/75% chuyển cảnh — chênh > 40/255
  (mask tĩnh thì 2 khung gần như giống nhau, test sẽ fail).

### I4 — cameraFilter/gradeFilter kéo theo AI/DB vào scene-art/card/map
- Sửa: chuyển 2 hàm (+ cameraFilterContinuous, styleOverrideFor) vào pipeline/scene-grade.ts (thuần, không
  import @/lib/ai hay ./crew); scene-art.ts/scene-card.ts/scene-map.ts import trực tiếp từ đó.
  history-transitions.ts (có AI/DB) chỉ `export { cameraFilter, gradeFilter } from "./scene-grade"` để giữ
  đúng hợp đồng test Task 6 brief (import { cameraFilter } from "./history-transitions").

### Minor
- joinWithTransitions([], ..., out) → ném lỗi tiếng Việt rõ ràng, không để ffmpeg tự crash khó hiểu.
- concatCopy 1 file → 1 lệnh copy duy nhất (đã đúng từ round 0, không có copy đôi).
- musicPlanFromEdl: export asHistoryMood từ history-audio.ts, dùng CHÍNH hàm đó cho cả nhãn mood trả về và
  cho pickHistoryTrack chọn file — mood lạ rơi về cùng fallback ở cả hai chỗ, không lệch nhãn.

### Test đã chạy lại
Lệnh:
```
node node_modules/vitest/vitest.mjs run pipeline/history-transitions.test.ts pipeline/history-render.test.ts pipeline/scene-art.test.ts pipeline/scene-map.test.ts pipeline/scene-card.test.ts pipeline/scene-grade.test.ts pipeline/history-audio.test.ts pipeline/history-coldopen.test.ts
```
Kết quả:
```
 Test Files  8 passed (8)
      Tests  87 passed (87)
```
(16 history-transitions, 17 history-render, 5 scene-art, 13 scene-map, 9 scene-card, 12 scene-grade, 8
history-audio, 5 history-coldopen — gồm 2 test ffmpeg thật mới ở scene-card, 2 ở scene-map, và trong
history-transitions: 1 test 2-chuyển-cảnh cho C2, 1 test cho I1, 1 test cho I2, 1 test rỗng sceneFiles, 1 test
mood-label cho minor).

`node node_modules/typescript/bin/tsc --noEmit -p .` → 0 lỗi trên mọi file đã sửa/tạo lần này.

`node node_modules/eslint/bin/eslint.js pipeline/history-render.ts pipeline/history-transitions.ts pipeline/history-transitions.test.ts pipeline/history-audio.ts pipeline/scene-art.ts pipeline/scene-map.ts pipeline/scene-map.test.ts pipeline/scene-card.ts pipeline/scene-card.test.ts pipeline/scene-grade.ts pipeline/scene-grade.test.ts pipeline/history-render.test.ts` → 0 lỗi, 0 cảnh báo (1 warning no-unused-vars phát hiện giữa lúc sửa, đã dọn trước khi báo xong).

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
2 cảnh báo còn lại giống round 0 (đã có clean-scan-allow): DUP-SYMBOL buildHistoryVideo (khác lớp, file
history-script.ts, không liên quan round này) và NAME-WITH trên joinWithTransitions (tên brief chốt verbatim).

Toàn bộ test suite (vitest run, không cờ lọc) → **1322/1322 pass**, 1 suite lỗi sẵn có không liên quan
(three-render.test.ts: thiếu package esbuild, không đổi từ round 0).

### ⏱ Đo lại (20 cảnh hỗn hợp tổng hợp: 10 thẻ chữ + 10 bản đồ dựng qua ống RGBA thô, đúng cơ chế renderMapScene)
```
Thẻ chữ (10 cảnh):  không EDL 7966 ms (797 ms/cảnh)  — có EDL (camera+grade) 10421 ms (1042 ms/cảnh)
Bản đồ (10 cảnh):   không EDL 6915 ms (692 ms/cảnh)  — có EDL (camera+grade) 9646 ms (965 ms/cảnh)
Tổng 20 cảnh:       không EDL 14881 ms               — có EDL 20068 ms (chênh +34.9%)
```
**Minh bạch:** con số ⏱ ở báo cáo round 0 (đo trên bản có lỗi C1 — zoompan d=frames giữ 1 khung rồi lặp, rẻ
hơn thật vì không tính lại mỗi khung) không còn đúng sau khi sửa đúng thành cameraFilterContinuous (d=1,
zoompan phải tính lại MỖI khung — đắt hơn cố hữu, không có cách nào rẻ như "giữ 1 khung" mà vẫn đúng hình).
- **Đường mặc định (chưa chạy Film Editor, hoặc AI chọn giống defaultEdl) — đây là đường MỌI video lịch sử
  hôm nay đang đi**: styleOverrideFor trả undefined cho card/map → KHÔNG áp filter gì mới → đúng cột "không
  EDL" ở trên → **chênh 0%** so với trước Task 6 (đạt yêu cầu "không chậm hơn > 10%" của brief gốc, step 5).
- **Chỉ khi Film Editor AI THỰC SỰ chọn camera/grade khác mặc định cho một cảnh thẻ/bản đồ** (một lựa chọn
  sáng tạo có chủ đích, không phải mặc định) mới trả giá **+35%** thời gian dựng CHÍNH cảnh đó — đánh đổi
  không tránh được của việc tính zoompan đúng (per-frame) thay vì giữ 1 khung tĩnh (sai, bị review bắt ở C1).
  Ghi lại ở đây để chủ kênh/task sau cân nhắc nếu Film Editor dùng camera/grade trên thẻ/bản đồ nhiều — có thể
  cần tối ưu riêng (vd giảm preset, hoặc chỉ cho phép camera trên map không trên card) nếu chi phí này đáng kể
  trên video dài 400+ cảnh.

---

## Fix round 2 (review: 1 Important mở — I2 chroma)

### I2 (round 2) — mask mực/khói lệch màu (chroma cố định 50%, đỏ→xanh lam ra tím)
- Nguyên nhân: `maskFor` (round 1) dùng `format=gray,geq=lum='...':cb=128:cr=128` — `cb`/`cr` là HẰNG SỐ 128
  (trung tính, "không đổi màu") bất kể ngưỡng `lum` đã tính đúng tiến độ. `maskedmerge` trộn TỪNG kênh (Y/Cb/Cr)
  theo giá trị mask CỦA ĐÚNG kênh đó — nên kênh sáng (Y) lộ đúng tiến độ nhưng kênh màu (Cb/Cr) LUÔN trộn cố
  định 50% suốt chuyển cảnh, ra tím khi mực/khói đi từ một màu sang màu khác (đỏ→xanh lam → tím ở giữa).
- Sửa: mask giờ `format=yuv420p,geq=lum='EXPR':cb='EXPR':cr='EXPR'` — CẢ BA kênh dùng CHUNG một biểu thức
  ngưỡng, đọc `lum(X,Y)` (hàm đọc chéo kênh của `geq`, tự co toạ độ theo kích cỡ từng plane kể cả khi Cb/Cr bị
  subsample 4:2:0) thay vì `p(X,Y)` (chỉ đọc đúng plane đang tính) — nên Cb/Cr dùng ĐÚNG ngưỡng tiến độ của Y,
  không còn là hằng số 128.
- Xác minh bằng sanity-check: tạm phục hồi bản `cb=128:cr=128` cũ, chạy test mới → **test fail đúng** (R đo được
  chỉ 145, không đạt ngưỡng >200 cho "gần đỏ") — xác nhận test THẬT SỰ bắt được lỗi round 1, không phải test giả.
  Khôi phục bản sửa → xanh lại.
- Test mới (`history-transitions.test.ts`): chuyển cảnh thật đỏ→xanh lam bằng `ink` 1.0s, đo RGB trung bình ở
  5 mốc thời gian (5%/30%/50%/70%/95% chuyển cảnh) — khung đầu `R>200,B<60` (gần đỏ), khung cuối `B>200,R<60`
  (gần xanh lam), KHÔNG khung nào có cả R và B cùng vượt 90 (không có khung "tím"), và R giảm dần/B tăng dần
  đơn điệu (cho phép dung sai 5 do nén lossy).

### Minor (round 2)
- **Card test chứng minh chữ THẬT SỰ hiện ra**: đổi từ so độ sáng TRUNG BÌNH (không đủ nhạy) sang **độ lệch
  chuẩn** vùng chữ — trong lúc làm phát hiện một hạn chế CÓ SẴN, không liên quan EDL: `drawbox`'s tham số `w`
  động (biểu thức dùng `t`) KHÔNG animate theo thời gian trên bản ffmpeg 9.0.2 của máy này (kiểm bằng
  `showinfo`/checksum khung — width giữ nguyên giá trị cuối cùng suốt cả clip, kể cả ở `t=0`), trong khi
  `drawtext`'s `alpha` (cũng `t`) THÌ animate đúng (kiểm độc lập, stdev tăng dần theo thời gian đúng công thức
  `TITLE_IN`/`FADE_SECONDS`). Vì vệt cọ (`drawbox`) bị "kẹt" ở trạng thái cuối ngay từ khung đầu, đo ĐỘ SÁNG
  TRUNG BÌNH toàn vùng (gồm cả vệt cọ không đổi + chữ có đổi) làm tín hiệu chữ bị vệt cọ "nhấn chìm" (chênh chỉ
  ~4). Đo ĐỘ LỆCH CHUẨN cục bộ (chữ có nét dày/mảnh tương phản mạnh, luôn làm tăng lệch chuẩn khi xuất hiện, bất
  kể vệt cọ nền có đổi hay không) cho tín hiệu rõ hơn nhiều (chênh ~13, ngưỡng test đặt >8). **Không sửa**
  `drawbox`/`cardFilterGraph` (bug có sẵn, ngoài phạm vi EDL của Task 6) — chỉ đổi cách TEST đo cho đúng, và ghi
  lại đây để task khác xem xét nếu vệt cọ động là yêu cầu hình ảnh quan trọng.
- Đếm khung bằng `ffprobe -count_frames` (chính xác tuyệt đối) thay `duration` làm tròn giây (`toBeCloseTo(4,0)`
  trước đây chấp nhận sai số ±0.5s, có thể che mất lệch 1-2 khung).
- Thêm test pin `mapEncodeGraph(undefined, undefined, 100)` khớp ĐÚNG chuỗi overlay cũ
  `"[0:v][1:v]overlay=format=auto:shortest=1,format=yuv420p[v]"` — chốt cứng hành vi mặc định không đổi.

### Test đã chạy lại
```
node node_modules/vitest/vitest.mjs run pipeline/history-transitions.test.ts pipeline/history-render.test.ts pipeline/scene-art.test.ts pipeline/scene-map.test.ts pipeline/scene-card.test.ts pipeline/scene-grade.test.ts pipeline/history-audio.test.ts pipeline/history-coldopen.test.ts
```
→ **8 test files, 89/89 pass** (history-transitions giờ 18 test — thêm 1 test chroma đỏ→xanh lam; scene-map
giờ 14 — thêm 1 test pin `mapEncodeGraph` mặc định; scene-card vẫn 9, đổi 1 assertion sang stdev).

`node node_modules/typescript/bin/tsc --noEmit -p .` → 0 lỗi trên 4 file đã sửa round này.

`node node_modules/eslint/bin/eslint.js pipeline/history-transitions.ts pipeline/history-transitions.test.ts pipeline/scene-card.test.ts pipeline/scene-map.test.ts` → 0 lỗi, 0 cảnh báo.

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
2 cảnh báo còn lại giống 2 round trước (đã có `clean-scan-allow`, không đổi).

**Lưu ý phối hợp:** Task 7 (và có thể Task 5 tiếp tục) đang sửa đồng thời `pipeline/render.ts`,
`pipeline/render-timeline.ts`, `pipeline/render-kaggle.ts`, `pipeline/crew/film-editor.ts`,
`src/lib/crew/edl.ts`, `kaggle/render/run.py` trong CÙNG worktree — các file này xuất hiện trong `git status`
nhưng KHÔNG được `git add`/commit ở round này (chỉ 4 file của tôi: `history-transitions.ts(.test.ts)`,
`scene-card.test.ts`, `scene-map.test.ts`). Commit round 2: `d3b25b7`.

---

## Fix round 3 (review: 1 Important mở — I2 lệch toạ độ plane)

### I2 (round 3) — `lum(X,Y)` trong biểu thức `cb`/`cr` đọc SAI toạ độ (không quy đổi theo plane)
- Nguyên nhân: round 2 sửa `cb=128:cr=128` (hằng số) thành `cb='lum(X,Y)'`/`cr='lum(X,Y)'` để CẢ BA kênh cùng
  một ngưỡng — nhưng `geq` KHÔNG tự co toạ độ giữa các plane khác kích cỡ. Khi `geq` đang tính `cb`/`cr` (plane
  màu của `yuv420p`, subsample 2:1 cả hai chiều — chỉ bằng 1/4 diện tích plane sáng), biến `X`/`Y` chạy trên
  LƯỚI NỬA KÍCH THƯỚC đó, nên `lum(X,Y)` chỉ đọc đúng 1/4 GÓC TRÊN-TRÁI của texture mực/khói rồi "kéo giãn" ra
  cả khung — lệch hẳn khỏi hoạ tiết thật đang hiện trên kênh sáng (được review round 3 xác minh trực tiếp bằng
  ffmpeg 9.0.2: mask màu là ảnh góc trên-trái bị kéo giãn, không khớp mẫu mực ở kênh sáng).
- Sửa: đọc `lum(2*X,2*Y)` khi tính `cb`/`cr` (yuv420p luôn subsample đúng 2:1 cả ngang lẫn dọc, hằng số an toàn
  vì `maskFor` tự chốt `format=yuv420p` ngay trước `geq`) — trỏ đúng điểm ảnh tương ứng trên plane sáng. Kênh
  `lum` tự nó vẫn `lum(X,Y)` (không cần quy đổi, cùng plane).
- Xác minh bằng sanity-check: tạm phục hồi bản `lum(X,Y)` không quy đổi (round 2), chạy test mới → **test fail
  đúng** (lệch tỉ lệ trộn đo được 0,99 so với dung sai 0,3 — gần như đối lập hoàn toàn, không phải lệch nhẹ).
  Khôi phục bản sửa → xanh lại toàn bộ 18 test.

### Test mới: khớp vị trí điểm ảnh giữa kênh sáng và kênh màu (per-pixel, không chỉ trung bình khung)
Test trước (round 2) chỉ đo RGB **trung bình cả khung** — không đủ để bắt lỗi lệch toạ độ cục bộ (trung bình
toàn khung của một ảnh bị "kéo giãn" từ góc vẫn có thể gần đúng tỉ lệ trộn tổng thể, dù từng điểm ảnh sai vị
trí). Test mới (`history-transitions.test.ts`, describe "ink/smoke KHÔNG lệch màu") kiểm TỪNG ĐIỂM ẢNH trên một
lưới mẫu dày (≥20 điểm) ở khung giữa chuyển cảnh đỏ→xanh lam thật:
- Đo `pureRed`/`pureBlue` (giây 0.5 và 3.5 của chính file `out` — không cần hằng số BT.601/BT.709, đo trực tiếp
  qua đúng pipeline giải mã) làm 2 đầu tham chiếu.
- Tại mỗi điểm mẫu, suy TỈ LỆ TRỘN (0=đỏ, 1=xanh lam) RIÊNG từ kênh Y (ở toạ độ sáng đầy đủ `(2·cx,2·cy)`) và
  RIÊNG từ kênh Cb/Cr (ở toạ độ màu `(cx,cy)`) — assert 2 tỉ lệ này khớp nhau trong dung sai 0,3 (nén lossy +
  nội suy bilinear của `geq`), và trung bình lệch toàn lưới < 0,15.
- Sanity-check xác nhận test bắt đúng lỗi (xem trên) trước khi coi là test "thật".

### Test đã chạy lại
```
node node_modules/vitest/vitest.mjs run pipeline/history-transitions.test.ts pipeline/history-render.test.ts pipeline/scene-art.test.ts pipeline/scene-map.test.ts pipeline/scene-card.test.ts pipeline/scene-grade.test.ts pipeline/history-audio.test.ts pipeline/history-coldopen.test.ts
```
→ **8 test files, 90/90 pass** (`history-transitions.test.ts` giờ 18 test, thêm 1 test khớp vị trí điểm ảnh).

`node node_modules/typescript/bin/tsc --noEmit -p .` → 0 lỗi trên 2 file đã sửa round này.

`node node_modules/eslint/bin/eslint.js pipeline/history-transitions.ts pipeline/history-transitions.test.ts` → 0 lỗi, 0 cảnh báo.

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
2 cảnh báo còn lại giống 3 round trước (đã có `clean-scan-allow`, không đổi).

**Lưu ý phối hợp:** `git status` lúc commit chỉ còn 2 file của tôi bẩn (`history-transitions.ts(.test.ts)`) —
Task 7/5 đã commit xong phần của họ giữa round 2 và round 3, không còn file lạ nào trong working tree khi tôi
`git add`. Commit round 3: `274a82f`.
