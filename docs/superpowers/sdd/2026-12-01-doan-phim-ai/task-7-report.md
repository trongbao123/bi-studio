# Task 7 report — Renderer chuyện đời thực thi EDL

## Status
Done — hoàn thành theo task-7-brief.md: `planLongShots` nhận EDL, manifest Kaggle mang theo
`shots[].transition`/`shots[].zoom` qua `Timeline`, `kaggle/render/run.py` thực thi `dip_black` +
`--selftest`, đường ffmpeg CPU (xfade `fadeblack`) khớp Kaggle, Film Editor được gọi trước khi
dựng video dài chuyện đời trong `renderVideo`.

## Commit
`9d90709` — `feat(render): chuyện đời thực thi EDL (CPU + Kaggle)` (branch `feat-CREW`).

## File đã sửa/tạo

- `pipeline/render-timeline.ts` — `planLongShots` nhận `edl?: Edl`; shot ĐẦU mỗi ảnh (k===0) lấy
  máy quay/zoom/fade/fx từ `edl.shots[shotIdOf(image)]` theo đúng bảng ánh xạ brief
  (`push_in→in, pull_out→out, pan_left→left, pan_right→right, tilt_up→up, hold→in zoom 0`;
  `fade`: `cut`=0, `crossfade`/`dip_black`=giây Editor chọn; `fx`: chỉ `dip_black` đổi kiểu hoà).
  Shot phụ (k>0) trong cùng ảnh giữ nguyên xoay vòng `MOTIONS`/`QUICK_CUT` hôm nay. `PlannedShot`
  thêm field `zoom`/đổi `fx` sang union `ShotFx`; `TimelineShot` mang thêm `zoom`/`transition` để
  manifest Kaggle đọc lại — không cần sửa `buildRenderManifest` riêng vì field đi theo `Timeline`.
- `pipeline/render-timeline.test.ts` — snapshot "không EDL y hệt hôm nay" (buộc không EDL không đổi
  hành vi) + 4 test EDL: bảng ánh xạ máy quay/zoom, fade/fx theo `transitionIn`, shot phụ không đổi,
  EDL thiếu shotId → giữ mặc định.
- `pipeline/render-kaggle.ts` — comment giải thích field zoom/transition đi theo `o.timeline.shots[]`.
- `pipeline/render-kaggle.test.ts` — test `buildRenderManifest` với EDL: `timeline.shots[0].transition`
  = `dip_black`, `zoom` ≈ 0.08.
- `pipeline/render.ts` — `motionExpr`/`shot()` nhận `zoom` theo từng shot (mặc định hằng `ZOOM`, giữ
  hành vi cũ khi không truyền); `xfadeNameOf` map `ShotFx` → tên `xfade` thật (`dip_black`→`fadeblack`,
  khớp `history-transitions.ts`); `buildVideo` nhận `opts.edl` và truyền vào `planLongShots`;
  `runLifeFilmEditor` (mới, export) — chạy `runFilmEditor` cho video dài chuyện đời (channel
  `chuyen-doi`, `lessons: ""`), lưu `<dir>/edl.json` + `crew_jobs` vai `film-editor`; `renderVideo`
  gọi hàm này trước `buildVideo` của video dài khi `life` (chuyện đời), truyền `edl: longEdl` vào
  `shotSeconds/frames` block hiện có.
- `kaggle/render/run.py` — `_theta` đọc `shot.get("zoom", ...)` thay hằng `manifest["zoom"]`;
  `_mix_transition(kind, old, rgb, p)` (mới): `fade` = crossfade cũ, `dip_black` = nửa đầu mờ cảnh cũ
  về đen (`old*(1-2p)`), nửa sau mờ đen vào cảnh mới (`rgb*(2p-1)`), khớp `xfade=transition=fadeblack`
  của đường CPU. `--selftest` (mới): dựng 2 ảnh sinh ra (đỏ/xanh) nối bằng 1 `dip_black` trên CPU/
  libx264 (không cần GPU/Kaggle), đo `YAVG` (signalstats + `metadata=print`) của khung giữa video —
  PASS thật trên máy (xem bằng chứng dưới), `luma=10.0 < 20`.

## Quyết định/giả định
- `still.ts`/`sfx.ts` (brief liệt trong "Files") KHÔNG sửa: không tìm thấy điểm chạm nào với EDL/zoom/
  transition của Task 7 trong 2 file này (chúng thuộc chế độ "tập" nội bộ — `buildStillVideo`, không
  liên quan `planLongShots`/video dài chuyện đời). Nếu brief ngụ ý việc khác ở 2 file này, cần làm rõ.
- EDL entry gán theo ẢNH (scene), không theo sub-shot — đúng ruling trong nhiệm vụ: chuyển cảnh ở
  ranh ảnh, camera move chỉ áp cho sub-shot đầu của ảnh, sub-shot sau giữ `MOTIONS` xoay vòng.
- `zoom` khi EDL có máy quay không phải `hold`: lấy `|zoomTo - zoomFrom|` (đã được `clampEdl` kẹp theo
  `maxZoom` của kênh ở Task 4/5) — brief chỉ chốt "hold→0", không chốt công thức cho các move khác.
- Chưa có test riêng cho `runLifeFilmEditor` (cần mock DB/`CrewRecorder`/`textProvider` — brief Step 1
  chỉ yêu cầu test ở `render-timeline.test.ts`/`render-kaggle.test.ts`); đường wiring trong
  `renderVideo` được review bằng đọc code + tsc/lint, chưa có test tích hợp.

## Test
```
node node_modules/vitest/vitest.mjs run pipeline/render-timeline.test.ts pipeline/render-kaggle.test.ts \
  pipeline/music-life.test.ts pipeline/crew/film-editor.test.ts pipeline/crew.test.ts pipeline/render-dir.test.ts
```
→ 6 test files, 50 tests PASS (trong đó 18 test mới/sửa cho Task 7: snapshot + 4 test EDL ở
render-timeline, 1 test EDL ở render-kaggle).

`python3 kaggle/render/run.py --selftest` → `MTS_SELFTEST middle_frame=20 luma=10.0` / `MTS_SELFTEST ok`
(chạy thật trên máy Windows: cài tạm `numpy`/`pillow`/`torch-cpu` qua pip vì máy chưa có — không sửa
gì khác). Regression check thủ công: đổi `transition` cả 2 shot sang `"fade"` (crossfade thường) →
`luma=91.0` (không đen), xác nhận `dip_black` không làm hỏng đường crossfade cũ.

tsc (file đã sửa, không lỗi):
```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "pipeline/render\.ts|pipeline/render-timeline\.ts|pipeline/render-kaggle\.ts|...test\.ts"
```
→ không có output (0 lỗi).

## Lint
```
node node_modules/eslint/bin/eslint.js pipeline/render.ts pipeline/render-timeline.ts pipeline/render-kaggle.ts pipeline/render-timeline.test.ts pipeline/render-kaggle.test.ts
```
→ không có output (0 lỗi/cảnh báo).

## clean-scan --branch (bằng chứng thật)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:481: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:120:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking cho phần việc Task 7. 2 cảnh báo còn lại nằm ở `history-render.ts`/`history-transitions.ts`
— KHÔNG phải file Task 7 sửa (agent khác đang review Task 6 đồng thời trong cùng worktree, các file
đó vẫn ở trạng thái uncommitted/chưa stage, tôi không commit chúng).

## Bằng chứng clean code (file:symbol)
- `pipeline/render-timeline.ts:edlShotOfImage/zoomOfCamera/fadeOfTransition/fxOfTransition` — mỗi
  hàm 1 trách nhiệm (tra EDL theo ảnh / suy zoom / suy fade / suy fx), input rõ kiểu
  (`EdlShot["camera"]`, `EdlShot["transitionIn"]`), guard sớm (`hold` → 0 trả ngay). Đối chiếu exemplar
  `pipeline/history-transitions.ts:cameraFilter`/`gradeFilter` (Task 6) — cùng cách tách "đọc 1 field
  EdlShot → giá trị renderer hiểu", không gộp logic vào `planLongShots`.
- `pipeline/render-timeline.ts:defaultFade` — tách khỏi `planLongShots` để xoá ternary lồng
  (`fromEdl ? A : hasFrames && k>0 ? B : C` → `fromEdl ? A : defaultFade(...)`), đúng
  `docs/quality/architecture-di-boundaries.md` (không ternary lồng, hàm có tên).
- `pipeline/render.ts:runLifeFilmEditor` — đối chiếu đúng exemplar user chỉ định (`history-transitions.ts:
  runHistoryFilmEditor`): cùng shape (start job → try runFilmEditor → ghi file + done → catch fail+throw),
  chỉ khác channel/summary. Input object (`RunLifeFilmEditorInput`) thay vì tham số rời (>2 input nghiệp vụ).
- `kaggle/render/run.py:_mix_transition` — tách khỏi `frames()` generator, input rõ (`kind, old, rgb, p`),
  nhánh `dip_black` tách riêng khỏi nhánh mặc định, không nested ternary (Python không có ternary lồng ở
  đây, dùng `if/return`).

## Việc còn nợ
- Không sửa `pipeline/still.ts`/`pipeline/sfx.ts` (brief liệt trong "Files" nhưng không tìm thấy
  interface nào của Task 7 chạm tới — xem "Quyết định/giả định"). Reviewer soi lại nếu brief có ý khác.
- Chưa có test tích hợp cho `runLifeFilmEditor`/wiring trong `renderVideo` (cần mock DB khá nặng, brief
  Step 1 không yêu cầu — chỉ yêu cầu test ở render-timeline/render-kaggle).
- `--selftest` chạy thành công trên máy sau khi cài tạm numpy/pillow/torch (máy vốn chưa có 3 package
  này) — môi trường CI/Kaggle đã có sẵn, không ảnh hưởng nhưng builder nên biết máy dev hiện tại đã có
  3 package đó (không gỡ sau khi test, vì không có hại và hữu ích cho lần test sau).

---

## Fix round 1 (review của commit `9d90709`)

Commit `7a49a8e` — `fix(render): EDL fallback = hành vi hôm nay, Film Editor không ném (review fix round 1)`.

### Critical

**1. Fallback EDL ≠ hành vi cũ (mọi video chuyện đời đứng hình nếu Film Editor không chạy).**
Nguyên nhân: `defaultEdl(shots, "chuyen-doi")` gán camera `hold` (1.0→1.02) cho MỌI shot (qua
`cameraFromDirector` dùng chung lịch sử/chuyện đời), còn `planLongShots` map `hold→"in" zoom 0` —
vì production LUÔN truyền `edl` (render.ts gọi `runLifeFilmEditor` trước `buildVideo`), và AI lỗi
toàn bộ thì `runFilmEditor` lùi về chính `defaultEdl` này, nên khi Film Editor không chạy (lỗi/chưa
bật), shot đầu mỗi ảnh ĐỨNG HÌNH (zoom 0, motion "in" nhưng biên độ 0) thay vì xoay vòng hôm nay.
Fix tại nguồn (`src/lib/crew/edl.ts`):
- Thêm `chuyenDoiDefaultCamera(imageIndex)` — chu kỳ 3 đường máy quay `push_in/pull_out/tilt_up`
  (zoom 0.06, khớp hằng `ZOOM`) tái tạo ĐÚNG `MOTIONS[(i*2)%6]` hôm nay (chỉ rơi vào in/out/up vì
  `gcd(2,6)=2`). Chỉ áp cho `channel === "chuyen-doi"`; `cameraFromDirector` (lịch sử) KHÔNG đổi.
  `src/lib/crew/edl.test.ts` chạy lại xanh (25/25) — xác nhận lịch sử không đổi.
- `pipeline/render-timeline.ts`: `zoomOfCamera` làm tròn sai số dấu phẩy động (`1.06-1.0 =
  0.06000000000000005` → cần `Math.round(...*1e4)/1e4`); shot ĐẦU TIÊN của toàn bộ kế hoạch
  (`image===0 && k===0`) giữ `fade = FADE` mặc định bất kể EDL ghi gì (`buildTimeline` không đọc
  `fade` của shot 0 — không có cảnh trước để hoà vào — nhưng giá trị đó vẫn phải khớp byte-for-byte
  để test deep-equal dưới đây pass).
- Test mới (đúng yêu cầu): `render-timeline.test.ts` — `planLongShots({..., edl: defaultEdl(shots,
  "chuyen-doi")})` `toEqual` `planLongShots({...})` không EDL, chạy trên 3 bộ input khác nhau.
  `render-kaggle.test.ts` — `buildRenderManifest` dựng từ 2 plan đó cũng `toEqual`.

**2. `runLifeFilmEditor` không được phép làm hỏng render.**
`pipeline/render.ts`: viết lại toàn bộ hàm — mở crew job TRƯỚC (để lỗi sau đó vẫn ghi `fail` được),
đọc cache `<dir>/edl.json` nếu có (không gọi AI lại), gọi `runFilmEditor`, ghi file — TẤT CẢ trong 1
`try`; `catch` duy nhất: `console.warn` + `filmEditorJob?.fail(e).catch(() => {})` (warn-only, lỗi ghi
`crew_jobs` không đè lỗi gốc) + trả `defaultEdl(shots, "chuyen-doi")`. Sửa TSDoc (bản cũ viết "lỗi ghi
file/crew_jobs mới ném" — SAI theo yêu cầu, đã xoá). `pipeline/crew/film-editor.ts`: `loadCrewOverrides()`
bọc `.catch(() => ({}))` — lỗi routing (mất kết nối DB…) rơi về `{}`, `crewRoutes` tự lấy route mặc định
sổ nhân sự, `runFilmEditor` không ném vì lý do hạ tầng không liên quan AI/quota.
Test mới: `pipeline/crew/film-editor.test.ts` — mock `loadCrewOverrides` ném 1 lần (`mockRejectedValueOnce`,
không ảnh hưởng các test patchEdl khác trong file) → `runFilmEditor` vẫn gọi AI đủ 3 cửa sổ, không ném.
`pipeline/render-film-editor.test.ts` (mới) — mock `textProvider()` ném lỗi hạ tầng ngay khi gọi (mô phỏng
lỗi sớm nhất có thể) + thư mục không tồn tại (cache đọc cũng lỗi) → `runLifeFilmEditor` vẫn trả
`defaultEdl(...)`, không ném, `recorder.start("film-editor", ...)` được gọi và `job.fail` được gọi đúng 1 lần.

### Important

**3. Log `⏱ film-editor: <phút>`.** Thêm trong `finally` của `runLifeFilmEditor` (cả đường thành công và
lỗi đều log, theo đúng convention `secondsSince`/`⏱ <bước>` có sẵn trong file).

**4. Cache CPU keyed theo EDL.**
- `runLifeFilmEditor` đọc lại `<dir>/edl.json` nếu đã có (hàm `cachedLifeEdl`, bắt lỗi đọc/parse trả
  `null`) — một lần render bị huỷ/chạy lại dùng ĐÚNG EDL cũ, không gọi AI lại.
- `pipeline/render-timeline.ts` thêm `edlCacheTag(edl)` (export, pure) — hash sha1 8 ký tự của nội
  dung EDL, `""` khi không có EDL. `render.ts`: `vtag` nối thêm `edlCacheTag(opts.edl)` — EDL đổi (vòng
  sửa, Film Editor chạy lại khác kết quả) đổi theo tên file `${name}-shot...${vtag}-...mp4`, nên
  `once()` không dùng lại clip CPU cũ (máy quay/chuyển cảnh của EDL TRƯỚC).
- Test: `render-timeline.test.ts` describe mới `edlCacheTag` — không EDL → `""`; 2 EDL cùng nội dung
  (object khác nhau) → tag giống; EDL đổi 1 field → tag khác; format `-e[0-9a-f]{8}`.

### Minor
- `lifeFilmEditorSummary` đếm riêng `dip_black` ("qua đen") và `crossfade`, không gộp "qua đen/mờ".
- `kaggle/render/run.py` — docstring `_mix_transition` ghi rõ công thức `dip_black` khớp CHÍNH XÁC
  `fadeblack` của ffmpeg `vf_xfade.c` (`z=2p`; `p<0.5→A·(1−z)`; `p≥0.5→B·(z−1)`) — đã kiểm tay công thức
  hiện có trùng khớp, chỉ cần ghi rõ căn cứ (không cần đổi số).

### Test (chạy lại sau fix)
```
node node_modules/vitest/vitest.mjs run pipeline/render-timeline.test.ts pipeline/render-kaggle.test.ts \
  pipeline/render-film-editor.test.ts pipeline/crew/film-editor.test.ts pipeline/crew.test.ts \
  src/lib/crew/edl.test.ts pipeline/music-life.test.ts pipeline/render-dir.test.ts
```
→ 8 test files, 81 tests PASS.

`python3 kaggle/render/run.py --selftest` → `MTS_SELFTEST middle_frame=20 luma=10.0` / `ok` (không đổi
hành vi, chỉ đổi docstring).

### tsc / lint (file đã sửa round 1, không lỗi)
```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "pipeline/render\.ts|pipeline/render-timeline\.ts|...|src/lib/crew/edl\.ts"
node node_modules/eslint/bin/eslint.js pipeline/render.ts pipeline/render-timeline.ts pipeline/render-timeline.test.ts \
  pipeline/render-kaggle.test.ts pipeline/render-film-editor.test.ts pipeline/crew/film-editor.ts pipeline/crew/film-editor.test.ts src/lib/crew/edl.ts
```
→ không có output cho cả hai (0 lỗi/cảnh báo).

### clean-scan --branch (bằng chứng thật, sau round 1)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:481: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:126:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking cho phần việc của tôi. 2 cảnh báo còn lại nằm ở `history-render.ts`/`history-transitions.ts`
— file của agent Task 6 đang review song song, vẫn uncommitted/chưa stage, tôi không chạm/không commit.

### Commit
`7a49a8e` trên `feat-CREW`, stage thủ công đúng 9 file của tôi (`git add <paths>`, không `git add -A`)
để không lẫn các file `history-*`/`scene-*` agent khác đang sửa.

### Việc còn nợ (không đổi so với trước, vẫn minh bạch)
- `pipeline/still.ts`/`pipeline/sfx.ts` vẫn không sửa (xem lý do ở "Quyết định/giả định" phần đầu báo cáo).

---

## Fix round 2 (re-review của commit `7a49a8e`)

Commit `1a0ad1d` — `fix(render): EDL cache theo nội dung + chỉ lưu khi AI thật chạy (review fix round 2)`.

### Important

**6. Cache `edl.json` không có content key — chương sửa lại/đạo diễn chia lại cảnh đọc nhầm EDL cũ.**
`pipeline/render.ts`:
- Đổi tên file `edl.json` → `edl<tag>.json` (`tag` = hash nội dung truyện, đúng khuôn các cache
  `voice-script<tag>.json`/`meta-v2<tag>.json` đã có trong hàm) — truyện sửa lại đổi `tag`, không đọc
  nhầm file của bản cũ nữa (và `edlCacheTag` ở Task 7 gốc tự đổi theo vì nội dung EDL khác, nên clip CPU
  cũ cũng không bị dùng lại — 2 lớp bảo vệ cho cùng một rủi ro).
- `RunLifeFilmEditorInput` thêm `tag: string`; call site (`renderVideo`) truyền `tag` đã có sẵn trong scope.
- File cache giờ lưu GÓI `{ shots: {id,start,end}[], edl }` (không còn lưu `Edl` trần) — `shotsMatchCache`
  so khớp `id` + mốc giây (lệch ≤ `EDL_CACHE_TOLERANCE_SECONDS = 0.05`) của shots lưu kèm với `shots` HIỆN
  TẠI; không khớp (đạo diễn AI chia lại số cảnh/mốc giây dù cùng `tag`) → bỏ cache, gọi AI lại.
- Test (`render-film-editor.test.ts`, 2 test mới): "AI thành công → chạy lại DÙNG LẠI cache, không gọi AI
  nữa"; "cache cùng tag nhưng mốc giây lệch >0,05s → bỏ cache, gọi AI lại".

**7. Fallback (toàn bộ cửa sổ dùng mặc định) bị lưu làm EDL cuối — lần sau không gọi AI lại dù lỗi đã qua.**
`pipeline/crew/film-editor.ts`: `RunFilmEditorResult` thêm `aiWindows: number` (đếm cửa sổ AI THỰC SỰ trả
được trong vòng lặp cửa sổ — không có `fixNote` nghĩa là không lỗi/không bị bỏ qua vì hết quota), giữ
nguyên các field cũ (`edl`/`fixes`/`model`). `pipeline/render.ts` (`runLifeFilmEditor`): chỉ `writeFile`
cache khi `edited.aiWindows > 0`; `aiWindows === 0` (lỗi tạm thời/hết quota toàn bộ) → trả EDL fallback
bình thường cho lần render NÀY nhưng KHÔNG ghi đĩa, lần chạy lại sau vẫn gọi AI (đúng ý "lỗi tạm thời
không được biến vĩnh viễn").
Test: `film-editor.test.ts` — thêm assertion `aiWindows` ở 3 kịch bản có sẵn (3 cửa sổ AI thành công → 3;
1 cửa sổ lỗi → 2; hết quota từ cửa sổ 1 → 0). `render-film-editor.test.ts` (mới) — "AI hết quota toàn bộ
(aiWindows=0) → KHÔNG lưu `edl<tag>.json`; chạy lại vẫn gọi AI" (đọc file thật bằng `readFile`, xác nhận
không tồn tại, rồi gọi lại và đếm `generateJson` được gọi đúng 1 lần nữa).

### Minor
- `cachedLifeEdl` validate EDL đọc được qua `clampEdl(parsed.edl, shots, "chuyen-doi", seconds)` (dùng
  chung `edlSchema` bên trong `clampEdl`) trước khi trả về — file hỏng/sai hình dạng (can thiệp tay, version
  cũ) rơi về `null` qua `catch`, không dùng dữ liệu rác; `clampEdl` vốn không ném với input hỏng (đã có từ
  Task 4), fit tự nhiên với nhu cầu "ignore cache nếu malformed".
- Đường dùng lại cache ghi `model: "cache"` vào `crew_jobs.model` (trước đây không set `model` ở nhánh
  reuse) — Studio phân biệt được "AI nào làm" khi xem lại.
- `src/lib/crew/edl.ts` export `DEFAULT_SHOT_ZOOM = 0.06` làm NGUỒN DUY NHẤT; `pipeline/render-timeline.ts`
  đổi `export const ZOOM = 0.06` → `export const ZOOM = DEFAULT_SHOT_ZOOM` (import từ `edl.ts`, đúng hướng
  layering đã có — pipeline import `@/lib/crew/edl`, không có chiều ngược). Không còn khai 2 số `0.06` lệch
  nhau nếu một bên sửa quên bên kia.

### Test (chạy lại sau fix round 2)
```
node node_modules/vitest/vitest.mjs run pipeline/render-timeline.test.ts pipeline/render-kaggle.test.ts \
  pipeline/render-film-editor.test.ts pipeline/crew/film-editor.test.ts pipeline/crew.test.ts \
  src/lib/crew/edl.test.ts pipeline/music-life.test.ts pipeline/render-dir.test.ts
```
→ 8 test files, 84 tests PASS.

`python3 kaggle/render/run.py --selftest` → `MTS_SELFTEST middle_frame=20 luma=10.0` / `ok` (không đổi,
round 2 không chạm `run.py`).

### tsc / lint (sau round 2, không lỗi)
```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "pipeline/render\.ts|pipeline/render-timeline\.ts|...|src/lib/crew/edl\.ts"
node node_modules/eslint/bin/eslint.js pipeline/render.ts pipeline/render-timeline.ts pipeline/render-timeline.test.ts \
  pipeline/render-kaggle.test.ts pipeline/render-film-editor.test.ts pipeline/crew/film-editor.ts pipeline/crew/film-editor.test.ts src/lib/crew/edl.ts
```
→ không có output cho cả hai.

### clean-scan --branch (bằng chứng thật, sau round 2)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:481: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:126:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking cho phần việc của tôi; 2 cảnh báo còn lại vẫn ở `history-render.ts`/`history-transitions.ts`
(agent Task 6 đang sửa song song — không chạm, không commit).

### Commit
`1a0ad1d` trên `feat-CREW`, stage thủ công đúng 6 file của tôi (`git add <paths>`, không `git add -A`).
