# Task 4 Report — EDL schema + kẹp theo phong cách kênh

## Files

- `src/lib/crew/channel-style.ts` (mới) — `ChannelId`, `ChannelStyle`, `CHANNEL_STYLE["lich-su"|"chuyen-doi"]`, các union literal (`TransitionType`, `Grade`, `SfxType`, `Pace`) dùng chung với `edl.ts`.
- `src/lib/crew/edl.ts` (mới) — `edlSchema` (zod, `version: 1`, đúng JSON §7.1), `type Edl`/`EdlShot`/`EdlMusicSegment`/`EdlSfxEvent`/`EdlColdOpen` (suy từ `z.infer<typeof edlSchema>` để không định nghĩa type trùng schema), `DirectorShot`, `shotIdOf`, `defaultEdl`, `clampEdl`.
- `src/lib/crew/edl.test.ts` (mới) — 11 test case theo đúng danh sách brief.

## Quyết định kỹ thuật

- `DirectorShot` tối giản như brief chốt; `shotIdOf(index)` trả `"s" + 3 chữ số` (`s000`, `s012`, `s345`).
- `defaultEdl` tái dùng trực tiếp `moodOfShot`, `musicPlan`, `drumBeats`, `shoutBeats` (`pipeline/history-audio.ts`) và `coldOpenShots` (`pipeline/history-coldopen.ts`) qua import alias `@/../pipeline/...` (tiền lệ `src/lib/story/life-director.ts`). `DirectorShot` được khoác thành `Shot` tối giản (`toHistoryShot`) chỉ để các hàm thuần trên đọc field — không gọi hàm ffmpeg/I/O nào của 2 module đó.
- Camera mặc định: hold→hold 1.0→1.02, push→push_in 1.03→1.12, pan→pan_right 1.12→1.12 (khớp `cameraMove` trong `pipeline/scene-art.ts`).
- Grade mặc định: `sepia_warm` (lịch sử), `neutral` (chuyện đời) — hằng, không đổi theo shot (đúng hành vi hiện tại).
- Transition mặc định: lịch sử luôn `cut` (khớp `concat -c copy` hiện tại); chuyện đời `crossfade 0.8s` (khớp hằng `FADE` hiện tại) trừ shot đầu `cut`.
- Emotion mặc định lịch sử suy từ `moodOfShot` (`battle→tension`, `elegy→sadness`, `march/calm→calm`); chuyện đời `calm` đồng nhất (spec không có nguồn suy emotion cho chuyện đời ở task này).
- Cold open: chạy `coldOpenShots` trên các `HistoryShot` đã gắn `sourceIndex` để map ngược về `DirectorShot.id` chính xác (không dựa vào reference equality vì `coldOpenShots` trả object spread mới); `seconds` lấy từ `end` thực của shot cuối cùng trong mở đầu (chính xác hơn hằng số `COLD_OPEN_SECONDS.min`).
- **Giả định cần review:** `maxNonCutPerMinute` (lịch sử 6, chuyện đời 4) và `paceSeconds` theo kênh là số tôi tự chọn hợp lý theo mô tả phong cách — spec mục 12 để builder tự quyết "đo trên video thật"; CHƯA đo trên video thật, cần hiệu chỉnh khi có dữ liệu. `sfx`/`grades` cho phép cả 2 kênh dùng toàn bộ danh sách (spec không giới hạn riêng theo kênh ở §7.1).

## Test

Lệnh: `node node_modules/vitest/vitest.mjs run src/lib/crew/edl.test.ts`
Kết quả: **11 passed (11)** — bao gồm đủ các case brief yêu cầu: transitionIn lạ→cut (fixes=1 dòng), zoomTo/zoomFrom kẹp, shotId lạ/thiếu/trùng/thứ tự, vượt `maxNonCutPerMinute`, music cắt theo `seconds` + chồng lấp, sfx bỏ theo `at`/kẹp `gain`, coldOpen lọc id lạ + kẹp `seconds` [30,45], raw hỏng toàn bộ → `defaultEdl` + fix "EDL hỏng".

Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "src/lib/crew/(edl|channel-style)"` → không có lỗi (0 dòng output).

Lint: `node node_modules/eslint/bin/eslint.js src/lib/crew/edl.ts src/lib/crew/channel-style.ts src/lib/crew/edl.test.ts` → sạch, 0 problem.

## Clean-scan

Lệnh: `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`

Lần đầu: 2 blocking (tên chung `item`/`result` trong khối dài; `clampColdOpen` 5 tham số) → đã sửa (`item`→`rawSegment`, `result`→`playableSegments`, `clampColdOpen` gộp 5 tham số thành `ClampColdOpenInput`).

Lần cuối (output dán nguyên):
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:463: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
════════════════════════════════════════════
Kết quả: 0 blocking · 1 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking, 1 cảnh báo — cảnh báo duy nhất ở `pipeline/history-render.ts` không thuộc phạm vi task này (file không được tạo/sửa bởi task 4; hiện hữu trên nhánh từ trước).

## Bằng chứng clean code (`file:symbol`)

- `edl.ts:clampEdl` — input `(raw: unknown, shots: DirectorShot[], channel: ChannelId, seconds: number)`, output `{ edl: Edl; fixes: string[] }`; guard đầu tiên `if (!isPlainObject(raw)) return defaultEdl + fix` (early return, không ternary lồng); mỗi phần EDL (shots/music/sfx/coldOpen/notes) tách hàm con 1 trách nhiệm (`clampShot`, `clampMusic`, `clampSfx`, `clampColdOpen`), đối chiếu exemplar `storyboard.ts` (schema + pure transform cùng file, không service/DI).
- `edl.ts:defaultEdl` — thuần, không `await`/I/O; tái dùng nguyên hàm pipeline đã có qua import thay vì viết lại (đối chiếu `pipeline/history-audio.ts:moodOfShot`).
- `edl.ts:clampColdOpen` — từ 5 input gộp thành `ClampColdOpenInput` (STRUCT-PARAMS, PARAM-INLINE-TYPE).
- `edl.ts:limitNonCutPerMinute` — predicate rõ (`count <= style.maxNonCutPerMinute` early return), không lồng ternary.
- Không có class/service nào trong file này → DI-LOOSE-FN/DI-PURE-AWAIT không áp dụng (file policy/pure, không nhận dependency qua tham số, không `await`).
- `find-reuse.sh`: đã dò `moodOfShot`, `coldOpenShots`, `cameraMove` trước khi viết — không định nghĩa lại, chỉ tái dùng qua import (xem mục Quyết định kỹ thuật).

## Việc còn nợ / giả định

- `maxNonCutPerMinute` và `paceSeconds` theo kênh là số ước lượng, chưa đo trên video thật — Task sau (Film Editor dùng `pace`/kẹp này) nên hiệu chỉnh khi có dữ liệu thật, không coi là số chốt cuối.
- `pace` không được `clampEdl` tự co giãn shot theo `paceSeconds` (brief chỉ yêu cầu field tồn tại/được kẹp enum hợp lệ cho task này, không yêu cầu tách/gộp shot — việc tách/gộp thuộc trách nhiệm Film Editor/EDL ở task sau theo spec §7.1 "Editor được tách/gộp shot").

---

## Fix round 1 (review coordinator, commit `70b8456` → `2313c63`)

### Files changed / created

- `src/lib/crew/history-defaults.ts` (mới) — phần THUẦN của kênh lịch sử tách khỏi `pipeline/history-audio.ts`/`pipeline/history-coldopen.ts`: `HISTORY_MUSIC_MOODS`, `MusicMood`, `moodOfShot`, `musicMoodSegments`, `drumBeats`, `shoutBeats`, `tension`, `COLD_OPEN_SECONDS`, `COLD_OPEN_SHOT_MAX`, `coldOpenShots`. Không `fs`/`ffmpeg`/`child_process` → `edl.ts` import được ở client (item 8).
- `pipeline/history-audio.ts` (sửa) — chỉ còn phần cần `node:path` (chọn file nhạc) + `historyAudioArgs` (ffmpeg); re-export `drumBeats`/`HISTORY_MUSIC_MOODS`/`moodOfShot`/`shoutBeats`/`MusicMood` từ `history-defaults.ts` để giữ nguyên API cho `history-audio.test.ts`/`history-render.ts`.
- `pipeline/history-coldopen.ts` (sửa) — chỉ còn `renderColdOpen` (ffmpeg); re-export `coldOpenShots`/`COLD_OPEN_SECONDS`/`COLD_OPEN_SHOT_MAX` từ `history-defaults.ts`.
- `src/lib/crew/channel-style.ts` (sửa) — thêm `CAMERA_MOVES`/`CameraMove`, `EMOTIONS`/`Emotion`, `EMPHASIS_TAGS`/`Emphasis` (dời từ `edl.ts` để `edl-clamp.ts` không phải import vòng); thêm field `cappedTransitions`, `maxTransitionSeconds`, `cameraMoves` vào `ChannelStyle`; đổi `maxNonCutPerMinute` lịch sử 6→3, chuyện đời 4→3; đổi `paceSeconds.normal` chuyện đời [5,8]→[8,12] (đúng ruling coordinator).
- `src/lib/crew/edl-clamp.ts` (mới) — toàn bộ hàm kẹp (`clampEdlShots`, `clampMusic`, `clampSfx`, `clampColdOpen`, `isPlainObject` + helper riêng) tách khỏi `edl.ts` để cả 2 file dưới ngưỡng 400 dòng logic (clean-scan STRUCT-FN-LEN/file-length).
- `src/lib/crew/edl.ts` (sửa) — `DirectorShot` thêm `route?`, `places?`, `kind` đổi sang `Shot["kind"]` (không còn `string` chung); `toHistoryShot` giữ nguyên `kind`/`route`/`places`/`battles` (bug cũ: ép `kind:"art"` làm sai mood/tension); `clampEdl` giờ chỉ orchestrate, gọi hàm export từ `edl-clamp.ts`.
- `src/lib/crew/edl.test.ts` (sửa) — viết lại, 24 test (từ 11), thêm test cho tất cả điểm review.

### Sửa theo từng điểm review

1. **(Critical) mood/cold-open sai do ép `kind:"art"`** — `toHistoryShot` nay giữ `kind`/`route`/`places` thật. Test mới: `defaultEdl > "mood suy đúng theo kind/route/battles..."` so khớp trực tiếp với `moodOfShot`/`musicMoodSegments` thuần; `defaultEdl > "mở đầu chọn cảnh đúng theo tension..."` so khớp `coldOpenShots` thuần trên fixture 20 shot trộn `map`/`art`/battles.
2. **(Important) music/sfx thiếu → base, không phải `[]`** — `clampMusic`/`clampSfx` nhận `base` làm fallback khi `raw` không phải mảng. Test: `"thiếu raw.music/raw.sfx → giữ mặc định của kênh (không rỗng)"`.
3. **(Important) `clampEdl({})` == `defaultEdl` cả 2 kênh** — `cappedTransitions` (lịch sử: `ink,smoke,dip_black`; chuyện đời: chỉ `dip_black`, crossfade miễn) + fallback base cho music/sfx/coldOpen/notes khi field vắng. Test: `"raw = {} khớp đúng defaultEdl ở cả 2 kênh (không fix giả)"` (cả 2 kênh trong 1 loop), `maxNonCutPerMinute` đổi 3, `paceSeconds.normal` chuyện đời [8,12].
4. **(Important) trần giây chuyển cảnh** — `clampTransitionSeconds` kẹp `min(maxTransitionSeconds kênh, 40% độ dài shot)`. Test đúng case brief: `seconds:30` trên shot 4s (lịch sử) → `1.2`; thêm case chuyện đời (`1.0`).
5. **(Important) `clampColdOpen`** — chuyện đời luôn `{shotIds:[],seconds:0}` bất kể `raw`; lịch sử: `upperBound = min(45, tổng giây tư liệu các shot được chọn)`, nếu tư liệu < 30s → trả `base` (mặc định) nguyên vẹn. 3 test: đủ tư liệu (45s, kẹp [30,45]), thiếu tư liệu (8s → fallback mặc định), chuyện đời luôn rỗng.
6. **(Minor) guard NaN / cap sfx / clamp mood** — `parseMusicSegment` chặn `NaN` ở `from`/`to` bằng `Number.isNaN`; `clampSfxDuration` kẹp `≤10s`; `limitSfxPerMinute` giữ tối đa 4 sfx/phút (sớm nhất giữ trước); `mood` lạ → `baseMoodAt` (mood của đoạn mặc định bao mốc đó, không phải hằng cứng). 4 test riêng.
7. **(Minor) `camera.move` theo renderer hỗ trợ** — `ChannelStyle.cameraMoves`: lịch sử `["hold","push_in","pan_right"]` (đúng 3 máy `scene-art.ts` làm được hôm nay); chuyện đời để mở (`CAMERA_MOVES` đầy đủ) vì renderer chưa có — ghi rõ giả định. Test: `move` lạ ("tilt_up") → giữ máy mặc định của shot đó (không rơi về "hold" mù).
8. **(Critical) không kéo ffmpeg/child_process vào `edl.ts`** — tách `src/lib/crew/history-defaults.ts` như trên; `pipeline/history-audio.test.ts`/`pipeline/history-coldopen.test.ts`/`pipeline/history-render.test.ts` chạy lại xanh nguyên (hành vi không đổi, chỉ re-export).
9. **(Minor) `shotIdOf` 4 chữ số + Map** — `SHOT_ID_WIDTH=4` (`"s0012"`); `rawShotsById` build `Map<string, unknown>` một lần rồi `.get(id)` O(1) thay vì `.find` mỗi shot.

### Test

Lệnh: `node node_modules/vitest/vitest.mjs run src/lib/crew/edl.test.ts pipeline/history-audio.test.ts pipeline/history-coldopen.test.ts pipeline/history-render.test.ts`

```
 Test Files  4 passed (4)
      Tests  53 passed (53)
```
(edl.test.ts: 24 passed; history-audio.test.ts + history-coldopen.test.ts + history-render.test.ts: 29 passed — không đổi hành vi pipeline sau khi tách file thuần.)

Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "src/lib/crew/|pipeline/history-(audio|coldopen)"` → không có lỗi (0 dòng output).

Lint: `node node_modules/eslint/bin/eslint.js src/lib/crew/edl.ts src/lib/crew/edl-clamp.ts src/lib/crew/channel-style.ts src/lib/crew/edl.test.ts src/lib/crew/history-defaults.ts pipeline/history-audio.ts pipeline/history-coldopen.ts` → sạch, 0 problem.

### Clean-scan (output dán nguyên, lần cuối)

Lệnh: `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:463: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
════════════════════════════════════════════
Kết quả: 0 blocking · 1 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking. Cảnh báo duy nhất ở `pipeline/history-render.ts` không thuộc phạm vi task này (file không sửa bởi fix round này; tồn tại trên nhánh từ trước task 4).

Trong lúc sửa, clean-scan từng chặn 2 lần (đã xử lý trước khi commit):
- Lần 1: `item`/`result` (tên chung trong khối dài), `clampColdOpen` 5 tham số — đã sửa ở commit `70b8456`.
- Lần 2 (fix round 1 này): file `edl.ts` vượt 400 dòng, `clampTransitionSeconds`/`clampMusic`/`clampSfx` vượt 4 tham số, magic number `0.3` trong `history-defaults.ts` → tách `edl-clamp.ts`, gộp tham số thành object, đặt hằng `SHOUT_BEAT_DELAY_SECONDS`.

### Bằng chứng clean code bổ sung (`file:symbol`)

- `edl-clamp.ts:clampEdlShots` — 1 input object, output `EdlShot[]`, gộp toàn bộ pipeline tra-cứu/kẹp/giới hạn chuyển cảnh thành 1 điểm export duy nhất cho `edl.ts` gọi (giảm surface, đúng SRP: `edl.ts` không biết chi tiết khớp `shotId` bằng `Map` hay giới hạn/phút).
- `edl-clamp.ts:clampTransition`/`clampTransitionSeconds` — input object (`ClampTransitionInput`/`ClampTransitionSecondsInput`), guard rõ (`isPlainObject` early return), không ternary lồng.
- `history-defaults.ts` — toàn bộ pure, không `fs`/`ffmpeg`/`child_process`/`await`; đối chiếu nguyên trạng với bản gốc trong `pipeline/history-audio.ts`/`history-coldopen.ts` (copy 1:1 logic, chỉ đổi vị trí) nên hành vi pipeline không đổi — bằng chứng là 29 test pipeline cũ xanh nguyên không sửa file test.

### Giả định cần review thêm

- `ChannelStyle.cameraMoves` cho chuyện đời để mở (toàn bộ `CAMERA_MOVES`) vì renderer chuyện đời (`render-timeline`, theo spec §7.1) chưa xây ở task này — khi task đó xây renderer thật, cần thu hẹp danh sách theo đúng cameraMove renderer làm được, giống cách đã làm cho lịch sử.
- `MUSIC_MOODS_BY_CHANNEL["chuyen-doi"] = ["calm", "elegy"]` là vocab tạm tôi chọn (tĩnh/cảm xúc) — chuyện đời chưa có hệ nhạc theo mood thật (giống `HISTORY_MUSIC_MOODS`), cần task Sound/Music (§7.2) chốt lại.
- `maxNonCutPerMinute=3` và `maxTransitionSeconds` (1.2s/1.0s) theo đúng ruling coordinator — không còn là số tôi tự đoán.

---

## Fix round 2 (review coordinator, commit `2313c63` → `94e30e8`)

### Vấn đề

`clampColdOpen` (`src/lib/crew/edl-clamp.ts`) không khử trùng `shotIds` trước khi tính `sourceDurationOf`. AI gửi `shotId` lặp (vd `Array(20).fill("s0001")` trên một shot 2 giây) bị cộng tư liệu 20 lần → `available = 40s` giả, qua được ngưỡng "< 30s → fallback mặc định", và `coldOpen.shotIds` giữ nguyên 20 bản sao của cùng 1 cảnh (lặp 1 cảnh 20 lần trong mở đầu).

### Sửa

`src/lib/crew/edl-clamp.ts`:
- Thêm `dedupeIds(ids)` — bỏ `id` lặp, **giữ lần xuất hiện ĐẦU TIÊN**, giữ nguyên thứ tự còn lại đúng thứ tự AI gửi (quyết định coordinator: thứ tự trailer là lựa chọn biên tập, không sắp lại).
- `clampColdOpen`: sau khi lọc `shotId` lạ (biến đổi tên `shotIds`→`knownIds` cho rõ 2 bước), gọi `dedupeIds(knownIds)` TRƯỚC khi đưa vào `sourceDurationOf`/trả về `shotIds` cuối. Dedupe làm thay đổi gì → ghi fix `"coldOpen.shotIds trùng bị bỏ (giữ lần xuất hiện đầu)"`.

`src/lib/crew/edl.test.ts`: thêm test `"coldOpen.shotIds lặp không được tính nhiều lần tư liệu — thiếu tư liệu thật thì dùng mặc định"` — 1 shot 2 giây, `shotIds` lặp 20 lần cùng id, `seconds: 30`; kỳ vọng `edl.coldOpen` rơi về `defaultEdl(...).coldOpen` (không đủ 30s tư liệu thật), `fixes` có cả dòng "trùng" và "không đủ".

### Test

Lệnh: `node node_modules/vitest/vitest.mjs run src/lib/crew/edl.test.ts pipeline/history-audio.test.ts pipeline/history-coldopen.test.ts pipeline/history-render.test.ts`

```
 Test Files  4 passed (4)
      Tests  54 passed (54)
```
(edl.test.ts: 25 passed — thêm 1 test dedupe; pipeline 29 passed không đổi.)

Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "src/lib/crew/|pipeline/history-(audio|coldopen)"` → 0 dòng output.

Lint: `node node_modules/eslint/bin/eslint.js src/lib/crew/edl-clamp.ts src/lib/crew/edl.test.ts` → sạch, 0 problem.

### Clean-scan (output dán nguyên)

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:463: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
════════════════════════════════════════════
Kết quả: 0 blocking · 1 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking; cảnh báo duy nhất vẫn là `pipeline/history-render.ts` (ngoài phạm vi, tồn tại từ trước task 4).

### Bằng chứng clean code bổ sung

- `edl-clamp.ts:dedupeIds` — input/output đơn giản `string[] → string[]`, guard rõ (`seen.has(id)` early `continue`), 1 trách nhiệm (chỉ khử trùng, không lọc hợp lệ — việc đó đã làm ở bước trước).
- `edl-clamp.ts:clampColdOpen` — 2 bước lọc tách biệt rõ (`knownIds` rồi `shotIds` đã dedupe), mỗi bước có fix message riêng — dễ debug AI gửi sai chỗ nào (lạ hay lặp).
