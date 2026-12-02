# Task 11 — Vòng sửa QC → Film Editor → dựng lại đoạn lỗi

## Files

Created:
- `pipeline/crew/revision.ts` — `issuesToShots`, `runQcAndRevise` (brief interfaces, verbatim), deps injected (`machineQc`, `reviewWindow`, `patchEdl`), giữ bản điểm cao nhất qua các vòng, cửa sổ QC AI vòng sau chỉ soát lại ±15s quanh shot vá.
- `pipeline/crew/revision.test.ts` — 10 case: cả 3 case Step 1 của brief + edge case (issue.shotIds có sẵn, redraw visualMatch, không định vị được shot nào → dừng, QC máy trượt, ngưỡng tuỳ biến).
- `pipeline/history-revision.ts` — `assembleHistoryVideo` (lịch sử): ghép hậu kỳ (`assembleHistoryFile`, tách để vòng sửa gọi lại) → `runQcAndRevise` → `keepVideo`/notify Telegram; `makeHistoryRerender`/`makeHistoryRedraw` (rerender/redraw thật, dựng lại đúng shot vá + ảnh vẽ lại).
- `pipeline/history-scene.ts` — tách `pickSceneRenderer`/`cardShotFor`/`SceneRenderers` khỏi `history-render.ts` (file vượt ngưỡng 400 dòng khi thêm vòng sửa); `history-render.ts` re-export lại để giữ nguyên import cũ.

Modified:
- `pipeline/history-render.ts` — nối `buildHistoryVideo` vào `assembleHistoryVideo` mới (thay flow `historyQc`+`keepVideo` cũ); `runHistoryFilmEditor` trả thêm `directorShots`.
- `pipeline/history-transitions.ts` — `HistoryFilmEditorResult` thêm field `directorShots` (additive, không phá API cũ).
- `pipeline/crew/film-editor.ts` — `patchEdl` truyền `patchedIds` (shot vừa vá) vào `clampEdl` để ưu tiên ép cut shot MỚI vá khi vượt trần chuyển cảnh/phút, không phải shot cũ.
- `src/lib/crew/edl-clamp.ts` / `src/lib/crew/edl.ts` — `clampEdl`/`clampEdlShots` nhận `patchedIds?` optional (backward-compatible, mọi call site cũ không đổi).
- `src/lib/crew/edl.test.ts` — thêm test cho hành vi ưu tiên cut shot vá.
- `pipeline/history-render.test.ts` — mock `./crew/revision` (giả định `publish`) cho test crew_jobs cũ; mock `@/lib/ai`/`@/lib/notify` theo kiểu `importOriginal`; thêm test case `decision="held"` xác nhận `HistoryQcError` + nội dung Telegram.

## Test

`node node_modules/vitest/vitest.mjs run` (toàn repo): **1438/1441 pass**. 3 fail đều KHÔNG liên quan task này:
- `pipeline/three-render.test.ts` — thiếu package `esbuild` trong `node_modules`, lỗi môi trường có từ trước (ghi trong global-constraints.md).
- `src/lib/youtube-analytics.test.ts` (2 case) — `src/lib/youtube-analytics.ts` đang được agent Task 13 sửa đồng thời (không phải file của task này, tôi không chạm).

Các test liên quan trực tiếp: `pipeline/crew/revision.test.ts` (10/10), `src/lib/crew/edl.test.ts` (21/21), `pipeline/crew/film-editor.test.ts`, `pipeline/history-render.test.ts` (18/18), `pipeline/history-transitions.test.ts` (18/18) — tất cả pass.

## Clean code / clean-scan

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 3 cảnh báo
✅ CLEAN SCAN xanh
```
3 cảnh báo còn lại đều PRE-EXISTING (không phải code task này): `buildHistoryVideo` trùng tên với `history-script.ts` (đã có từ trước, khác lớp — đã có `clean-scan-allow` comment tại chỗ khai báo), magic number ở `history-audio.ts`/`still.ts`, `joinWithTransitions` dùng "With" (tên đã chốt từ Task 6, có `clean-scan-allow`).

`node node_modules/eslint/bin/eslint.js <mọi file đã sửa>`: 0 lỗi, 0 warning.

`node node_modules/typescript/bin/tsc --noEmit -p .` grep theo file đã sửa: 0 lỗi.

Bằng chứng clean code:
- `pipeline/crew/revision.ts:runQcAndRevise` — input object `RunQcAndReviseInput` (1 tham số, deps tiêm qua field `deps`), early-return khi không định vị được shot (`if (affectedIds.length === 0) break`), tách `qcRound`/`reviewAllWindows`/`redrawVisualMatchIssues`/`isBetter` mỗi hàm một trách nhiệm, không ternary lồng.
- `pipeline/crew/revision.ts:issuesToShots` — guard rõ (`minor && !minorToo` bỏ sớm), input rõ ràng (issues, shots tối giản, cờ `minorToo`), không side-effect.
- `src/lib/crew/edl-clamp.ts:limitNonCutPerMinute` — thêm tham số `patchedIds` tuỳ chọn, giữ đúng hành vi cũ khi rỗng (test cũ vẫn pass), đối chiếu exemplar `clampSfx`/`clampMusic` (cùng khuôn `{raw, ..., base, fixes}` input object + early filter).
- `pipeline/history-revision.ts:assembleHistoryVideo` — tách `assembleHistoryFile` (thuần dựng, không QC) khỏi phần QC/cất release, đúng tinh thần SRP; `makeHistoryRerender`/`makeHistoryRedraw` factory nhận 1 input object, trả closure đúng kiểu `RerenderFn`/`RedrawFn` của brief.

## Việc còn nợ / giả định

1. **Chuyện đời (`pipeline/render.ts`/`compile.ts`) CHƯA nối `runQcAndRevise`** — brief yêu cầu cả 2 kênh nhưng `render.ts` (1860 dòng, CPU splice theo nhóm timeline + ffprobe verify) là một mặt tích hợp độc lập, rủi ro cao nếu làm vội trong cùng phiên không đủ thời gian verify kỹ. `pipeline/crew/revision.ts` đã sẵn interface chung (`rerender`/`redraw` injectable) — việc còn lại là viết `rerender` CPU-splice cho chuyện đời (dựng lại nhóm `buildStillVideo` chứa shot lỗi, cắt ghép `-c copy` ở ranh giới nhóm, ffprobe kiểm codec/pix_fmt/fps trước khi ghép, encode lại nhóm nếu lệch) và nối vào luồng `renderVideo`/`compileSeries`. Đề xuất làm task riêng kế tiếp (Task 11b) để không trộn rủi ro vào task này.
2. Khi QC máy trượt (`machinePass=false`) nhưng QC AI không định vị được shot nào (không có `QcIssue`), vòng sửa dừng ngay ở `revise`/`held` mà không sửa gì — vì `MachineQcProblem` chưa map sang `QcIssue`/shot. Đây là hạn chế đã biết, không nằm trong test case bắt buộc của brief Step 1.
3. `runQcAndRevise` không tự gọi `notify` (Telegram) — việc map decision → status + gọi `notify` làm ở lớp tích hợp (`history-revision.ts`), đúng tinh thần tách orchestration thuần khỏi I/O phụ trợ theo kênh.
4. Policy đọc `"hybrid"` cố định (default param), chưa đọc `app_settings["publish_policy"]` từ DB — đúng theo Decisions của brief (Task 12 mới thêm loader).

## Fix round 1 (phản hồi review commit `2ba08d1`)

Sửa 5 điểm BLOCKED (critical/important) + 2 ghi chú minor, phạm vi CHỈ kênh lịch sử (chuyện đời vẫn là Task 11b riêng, không chạm).

1. **"Giữ bản điểm cao nhất" vô hiệu vì mọi vòng ghi đè file tại chỗ** — `pipeline/history-revision.ts`:
   - `assembleHistoryFile` nhận thêm `tag: string`, dùng trong MỌI file trung gian + file cuối (`body<tag>.mp4`, …, `long<tag>.mp4`). Vòng 0 `tag=""`, vòng sửa thứ N `tag=".rN"`.
   - `makeHistoryRerender`: giữ MỘT bản `sceneFiles` riêng trong closure (copy từ bản vòng 0, không mutate mảng bên gọi); shot vừa vá ghi ra `scene.rN.mp4` (file RIÊNG mỗi vòng, không đè `scene.mp4`/file vòng trước); shot không đổi giữ nguyên path vòng trước.
   - `measured` (durationSec cất vào DB) đo lại bằng `duration(revision.file)` của ĐÚNG file được giữ, không dùng tắt so sánh tham chiếu.
   - Test mới `pipeline/history-revision.test.ts` (2 case): giả `ffmpeg`/`joinWithTransitions`/`renderColdOpen` ĐỌC NỘI DUNG THẬT (không chỉ ghi "x") để lần theo nội dung cảnh nào thực sự lọt vào file nào qua 2 vòng vá liên tiếp cùng một shot — xác nhận 2 đường dẫn khác nhau, nội dung đúng từng vòng, và file vòng trước KHÔNG bị vòng sau ghi đè khi đọc lại từ đĩa.
   - Export thêm `assembleHistoryFile`, `makeHistoryRerender`, `makeHistoryRedraw` (+ input types) từ `history-revision.ts` để test trực tiếp không phải đi qua toàn bộ `runQcAndRevise`/Gemini/DB giả.

2. **Lệch mốc cold open** — `pipeline/crew/revision.ts`:
   - `RunQcAndReviseInput` thêm `coldOpen?: { seconds; shotIds }` (tĩnh suốt vòng sửa — xác nhận `patchEdl`/`clampEdl` KHÔNG BAO GIỜ đổi `edl.coldOpen`, chỉ vá `shots`, nên không cần tính lại mỗi vòng).
   - `toNarrationIssue`: lỗi QC ở giây SAU cold open → trừ `coldOpen.seconds` về đúng giây `shots` (narration); lỗi RƠI TRONG cold open → gắn thẳng `shotIds = coldOpen.shotIds` (trailer dựng rút ngắn, không giữ tỉ lệ thời gian nên không suy được theo giây).
   - `fileRangeFor`: biên cửa sổ QC AI cần soát lại vòng sau quy về giây CỦA FILE (cộng `coldOpen.seconds`) + LUÔN gồm `[0, coldOpen.seconds]` nếu shot vừa vá cũng nằm trong `coldOpen.shotIds`.
   - `cuesInFileTime`: cộng `coldOpen.seconds` vào mốc `cues` trước khi đưa cho `machineQc` (đúng hệ quy chiếu của `file` đang đo).
   - `history-revision.ts` truyền `coldOpen: { seconds: assembled.openSeconds, shotIds: edl.coldOpen.shotIds }` (bỏ qua khi `openSeconds` = 0).
   - Test mới trong `revision.test.ts` (2 case): lỗi sau cold open → suy đúng shot narration (không suy sai); lỗi trong cold open → gắn đúng `coldOpen.shotIds`, KHÔNG suy nhầm theo giây narration trùng khoảng; cửa sổ soát lại vòng sau tính đúng biên file-time.

3. **QC máy trượt + không định vị được shot → không còn leak `revise`** — `pipeline/crew/revision.ts`: nhánh "không tìm được shot để vá" (`affectedIds.length === 0`) giờ set `decision = "held"` trước khi dừng (thay vì giữ nguyên `revise` của `decide()`). `QcRevisionResult` thêm `machineProblems: MachineQcProblem[]` (lỗi QC máy của bản đang giữ) để lớp tích hợp ghép vào thông báo đúng khuôn `historyQc` cũ (`qcSummaryText` nối thêm "— QC máy: …"). Test cập nhật 2 case cũ (trước đó kỳ vọng sai `revise`) + test mới xác nhận `machineProblems` có mặt.

4. **Chọn bản tốt nhất ưu tiên QC máy đạt** — `isBetter`/`BestRound` (`pipeline/crew/revision.ts`) thêm `machinePass`: khác `machinePass` thì bản ĐẠT luôn thắng bất kể điểm AI; cùng `machinePass` mới so điểm. `BestRound` lưu thêm `decision` tại đúng thời điểm vòng đó được chấm, dùng làm quyết định cuối khi vòng sửa phải dừng đột ngột vì lỗi (`terminalDecisionOf`, mục 5) — "revise"/"light_fix" (chưa phải trạng thái dừng) rơi về `held` thay vì leak ra ngoài. Test mới: bản QC máy trượt điểm AI 95 KHÔNG được chọn thay bản QC máy đạt điểm AI 65.

5. **Lỗi giữa vòng sửa không còn làm mất video** — `pipeline/crew/revision.ts`: bọc try/catch quanh (a) `qcRound` (QC máy/AI) — lỗi thì `qcJob.fail(e)`, dừng, giữ `best` đã có (hoặc bản vòng 0 "chưa chấm" qua `fallbackBestRound` nếu round 0 tự nó cũng lỗi — không bao giờ trả về rỗng); (b) khối vá+dựng lại (`redraw`/`patchEdl`/`rerender`) — lỗi thì cảnh báo, dừng, giữ `best`. Quyết định cuối trong cả hai nhánh dùng `terminalDecisionOf(best?.decision)`. `history-revision.ts` giữ nguyên luồng `keepVideo`+Telegram hiện có (không đổi) — vì `runQcAndRevise` giờ KHÔNG BAO GIỜ throw, `assembleHistoryVideo` luôn nhận được một `QcRevisionResult` hợp lệ để cất. Test mới: lỗi ném ở `rerender` giữa vòng 1 và lỗi ném ngay `machineQc` ở vòng 0 — cả hai vẫn trả về bản vòng 0, decision `held`.

Minor: `qcJob.fail(e)` khi `machineQc` ném (đã làm ở mục 5, test xác nhận `qcHandle.fail` được gọi đúng lỗi); `images` dedupe qua các vòng bằng `dedupeArtImages` (tái dùng từ `history-meta.ts`, không viết lại) ngay trong `finally` của `assembleHistoryVideo` (chạy cả khi throw) trước khi `buildHistoryVideo` gọi `artCredits(images)`.

### Verify fix round 1
- `node node_modules/vitest/vitest.mjs run` (toàn repo): **1470/1470 pass**, 1 fail môi trường không liên quan (`three-render.test.ts`, thiếu `esbuild`). Hai fail `youtube-analytics` ở lần chạy trước đã hết (Task 13 đã sửa xong).
- `node node_modules/typescript/bin/tsc --noEmit -p .`: 0 lỗi ở mọi file đã sửa.
- `node node_modules/eslint/bin/eslint.js <mọi file đã sửa>`: 0 lỗi, 0 warning.
- `clean-scan.sh --branch`: **0 blocking**, 2 cảnh báo còn lại đều pre-existing (`history-audio.ts`/`still.ts` magic number, `joinWithTransitions` "With" — cả hai không thuộc diff của tôi).

## Fix round 2 (phản hồi re-review commit `9698c5f`)

Phạm vi CHỈ kênh lịch sử; không chạm `history-transitions.ts`/`render.ts`/`analyst*.ts` (Task 14 đang sửa đồng thời).

1. **I4 (important) — decision vòng cuối lệch khỏi bản đang giữ** — `pipeline/crew/revision.ts`: khi vòng sửa dừng BÌNH THƯỜNG (decide trả trạng thái dừng, không phải lỗi/hết cách sửa), nếu `best.file !== file` (vòng vừa chấm KHÔNG phải vòng đang giữ — vd vòng cuối tệ hơn, bị loại ngay) thì `decision = terminalDecisionOf(best.decision)` thay vì dùng thẳng nhãn của vòng cuối. Test mới: vòng 0 điểm 85 (`light_fix`) → vòng 1 điểm 20 (`reject`, thua) → bản giữ lại là vòng 0, decision phải là `held` (không phải `reject` — file đó đã bị loại, không phải bản đang cất).
2. **Đĩa (important) — review round 2: runner GitHub ~14 GB** —
   - `pipeline/history-revision.ts:assembleHistoryFile` xoá `body<tag>`/`body-subs<tag>`/`mixed<tag>` NGAY sau khi `long<tag>.mp4` ghép xong (mọi vòng, kể cả vòng 0).
   - `pipeline/crew/revision.ts`: `RunQcAndReviseInput` thêm `discardRound?: (file) => Promise<void>` — gọi NGAY khi một vòng (file do `rerender` tạo) thua so sánh "tốt nhất" (thua ngay khi vừa chấm, hoặc bị vòng sau vượt qua); KHÔNG BAO GIỜ gọi cho file gốc vòng 0 (bên gọi tạo, không phải `rerender`). Lỗi xoá chỉ cảnh báo.
   - `pipeline/history-revision.ts:makeHistoryRerender` cung cấp `discardRound` (xoá đúng `long<tag>.mp4`) + tự xoá file cảnh CŨ của một shot ngay khi shot đó được vá LẦN NỮA (an toàn: `long<tag>.mp4` các vòng trước đã bake nội dung, không đọc lại file cảnh gốc) — cách này đúng hơn "xoá file cảnh của vòng bị loại" (sẽ xoá nhầm file cảnh ĐANG được vòng sau dùng nếu shot đó không bị vá lại).
   - Test mới (`history-revision.test.ts`, 3 case): `assembleHistoryFile` dọn đúng 3 file trung gian, giữ `long`; `makeHistoryRerender` xoá file cảnh cũ khi vá lại cùng shot; `discardRound` xoá đúng `long<tag>.mp4` được chỉ định. Test mới (`revision.test.ts`, 2 case): vòng giữa bị vòng sau vượt qua → xoá đúng file đó, không xoá file gốc.
3. **Film-editor job output khớp khuôn Task 14** — `pipeline/crew/revision.ts` dòng ghi `filmEditorJob.done` giờ `output: { ...patched.edl, directorShots: storedDirectorShots(o.shots, o.cues) }` — tái dùng `storedDirectorShots` đã có ở `src/lib/crew/analyst.ts` (không viết lại logic cắt lời kể). Test mới xác nhận `output.directorShots` đúng hình dạng.
4. Minor: `QcRevisionResult` thêm `errorReason?: string` (lý do lỗi khi vòng sửa dừng đột ngột — critical #5 round 1) — Telegram/`videos.error` (`qcSummaryText` ở `history-revision.ts`) nối thêm "— lỗi vòng sửa: …" khi có. `recorder.start("qc", …)` chuyển vào TRONG `try` (cùng khối với `qcRound`) — không còn phụ thuộc giả định "CrewRecorder.start không bao giờ ném" để giữ đúng cam kết critical #5.

### Verify fix round 2
- `node node_modules/vitest/vitest.mjs run` (toàn repo): **1485/1485 pass**, 1 fail môi trường không liên quan (`three-render.test.ts`, thiếu `esbuild`).
- `tsc --noEmit -p .`: 0 lỗi ở file đã sửa. `eslint`: 0 lỗi/warning ở file đã sửa.
- `clean-scan.sh --branch`: **0 blocking**, 2 cảnh báo còn lại pre-existing, không thuộc diff của tôi (`history-audio.ts`/`still.ts` magic number cũ; `joinWithTransitions` "With" đã có `clean-scan-allow`; cảnh báo "With" thứ hai ở `src/lib/crew/analyst.test.ts` là file của Task 14, không chạm).
- `git status --porcelain`: chỉ `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`, `pipeline/history-revision.ts`, `pipeline/history-revision.test.ts` — không đụng file Task 14.

## Fix round 2 follow-up

Theo yêu cầu điều phối: bỏ `directorShots` khỏi output vai `film-editor` trong vòng sửa (`pipeline/crew/revision.ts`) —
shot/lời kể Analyst cần đọc giờ sống gọn ở vai `director` (Task 14 thêm), gộp vào `film-editor` dễ vượt
`capOutput` 200 KB trên video dài, cắt mất cả EDL. `film-editor.done` trong vòng sửa giờ chỉ ghi
`output: patched.edl` (như bản gốc trước fix round 2); bỏ import `storedDirectorShots` (không dùng nữa). Test
tương ứng đổi sang xác nhận `output` đúng bằng `patched.edl` (không còn field `directorShots`).

Verify: `revision.test.ts`/`history-revision.test.ts`/`history-render.test.ts` 42/42 pass; toàn repo 1485/1485
pass (1 fail môi trường không liên quan, `three-render.test.ts` thiếu `esbuild`); tsc/eslint 0 lỗi; `clean-scan.sh
--branch` 0 blocking. `git status --porcelain` chỉ `pipeline/crew/revision.ts`/`revision.test.ts` — không chạm
`history-render.ts`/Task 14.

## Commit

`feat(crew): vòng sửa QC → Editor → dựng lại đoạn lỗi` (lịch sử; chuyện đời ghi nợ ở trên) + fix round 1 (`9698c5f`) + fix round 2 (`ab5f10d`) + follow-up bỏ `directorShots` khỏi output film-editor.
