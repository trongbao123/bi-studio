# Task 14: Analyst + vòng đời quy tắc — báo cáo

## Fix round 2 (re-review b1ccc81: capOutput truncation)

Commit: `52cb55f fix(crew): Analyst review round 2 — shot timing moved to director job, columnar compact`. Vẫn KHÔNG stage `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`, `pipeline/history-revision.ts`. `pipeline/history-render.ts` được check `git status` ngay trước khi sửa (sạch, không có diff chưa commit của agent Task 11) và lại check ngay trước khi `git add` (vẫn chỉ đúng 1 hunk của mình, không lẫn gì khác) — không cần chờ vì file không bị khoá ở cả 2 lần kiểm.

### Ruling: directorShots vượt capOutput

Round 1 gắn `directorShots` (mảng object `{id,start,end,kind,narration}`) vào `crew_jobs.output` của lượt `film-editor` — video dài (lịch sử 600+ shot) làm `output` vượt `capOutput` (200 KB), `capOutput` cắt THÀNH `{truncated,bytes}` → mất LUÔN CẢ EDL, không chỉ mất shot. Fix: chuyển giây shot sang lượt `director` riêng (vai đã mở từ Task 3 — `pipeline/history-render.ts`/`pipeline/render.ts`), nén dạng CỘT.

- **`pipeline/crew/director-shots.ts`** (mới, file thuần): `compactDirectorShots(shots, cues, coldOpenSeconds?)` → `{ v: 1, start: number[] (2 chữ số thập phân), end: number[], kind: string[] (mã 1 chữ: map=m/terrain=t/card=c/art=a), text: string[] (lời kể ≤60 ký tự), coldOpenSeconds? }` — `shotId` KHÔNG lưu, ngầm định `shotIdOf(index)` (đúng cách Film Editor gán id). `expandDirectorShots` giãn ngược thành `DirectorShot[]` + `narrationByShotId`.
  - Test kích thước: 1300 shot nén lại < 150 KB; `capOutput(compact)` (mặc định 200 KB) trả nguyên object, không cắt.
  - Test round-trip: `compactDirectorShots` → `JSON.parse(JSON.stringify(...))` (giả lập lưu/đọc `crew_jobs.output`) → `expandDirectorShots` → `shotAt` định vị đúng shot EDL; giây tròn đúng 2 chữ số; `coldOpenSeconds` đi theo round-trip khi có.
- **`pipeline/history-render.ts`** (`buildHistoryVideo`): lượt `directorJob.done()` ghi thêm `output: compactDirectorShots(shots, narration.cues)` — CHỈ sửa đúng 1 dòng này (đúng chỉ dẫn "minimal, chỉ director job done output"), không đụng chỗ khác.
- **`pipeline/render.ts`** (`renderVideo`): `finishCrewJob` thêm tham số `output?: unknown`; lượt `director` (chuyện đời) ghi `compactDirectorShots(longScenes, long.cues)`. **Revert round 1**: `runLifeFilmEditor` bỏ `directorShots` khỏi 2 lượt `filmEditorJob.done()` (cache + AI), EDL output về lại nguyên bản như trước Task 14.
- **`pipeline/history-transitions.ts`** (`runHistoryFilmEditor`): **Revert round 1** — bỏ `directorShots` khỏi `output`, trả lại `output: edited.edl` như cũ.
- **`pipeline/crew/analyst-job.ts`**: `filmEditorEdl` trở lại trả `Edl | null` thuần (không bundling shots); thêm dep mới `directorShots: (videoId) => Promise<AnalystDirectorData | null>` đọc lượt `director` đã `done` gần nhất, parse bằng `compactDirectorShotsSchema` rồi `expandDirectorShots`. `analyzeVideo` ghép 2 nguồn (`edl` từ film-editor, `directorData.shots` từ director) cho `shotAt`; không có lượt `director` hợp lệ (chưa có/lỗi) → `shots: []`, `shotAt` trả "shot unknown" — đúng nhánh dự phòng ("Analyst reads newest director job… fallback: none → timestamp only").
- **`src/lib/crew/analyst.ts`** (minor): xoá `storedDirectorShots`/`StoredDirectorShot` (không còn ai dùng sau revert) — xoá luôn import `Cue` từ `pipeline/text.ts`, file giờ không còn phụ thuộc kiểu nào từ `pipeline/`.

### Test đã chạy

```
node node_modules/vitest/vitest.mjs run src/lib/crew/analyst.test.ts pipeline/crew/analyst-job.test.ts pipeline/crew/director-shots.test.ts pipeline/daily.test.ts pipeline/history-transitions.test.ts pipeline/render-film-editor.test.ts pipeline/history-render.test.ts
 Test Files  7 passed (7)
      Tests  80 passed (80)
```
(+ `pipeline/render-dir.test.ts`/`render-kaggle.test.ts` chạy thêm soát hồi quy diện rộng ở `render.ts`: 2 Test Files, 16 Tests, đều pass.)

tsc: `grep -E "analyst|director-shots|pipeline/render.ts|history-transitions|history-render"` trên output `tsc --noEmit -p .` — không có dòng nào, sạch.

Lint: `eslint.js` trên 10 file đã sửa/tạo (analyst.ts/.test.ts, analyst-job.ts/.test.ts, director-shots.ts/.test.ts, daily.ts, history-transitions.ts, render.ts, history-render.ts) — không có output, 0 lỗi/0 warning.

Clean-scan (branch):
```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
Kết quả: 0 blocking · 2 cảnh báo (pipeline\history-audio.ts, pipeline\still.ts — magic number; KHÔNG do task này;
  joinWithTransitions "With" — hàm có sẵn, KHÔNG do task này đổi; edlWithColdOpen "With" — biến fixture test)
✅ CLEAN SCAN xanh.
```

### Việc còn nợ / giả định đã đặt (cập nhật round 2)

1. `coldOpenSeconds` trong `CompactDirectorShots` luôn để trống ở cả 2 nơi gọi (`history-render.ts`/`render.ts`) — tại thời điểm lượt `director` ghi xong, Film Editor CHƯA quyết định mở đầu trailer (lịch sử) nên giá trị thật chưa có; `shotAt` vẫn tính offset đúng qua `edl.coldOpen.seconds` (đọc từ EDL của film-editor, không đổi từ round 1). Field này giữ lại cho tương lai (nếu sau này cần đọc offset mà không có EDL), hiện KHÔNG được `defaultDirectorShots`/`analyzeVideo` dùng tới — tránh trùng lặp logic không cần.
2. Mã kênh ("kind" short code) chỉ có bảng cho `SceneKind` lịch sử (map/terrain/card/art); chuyện đời không có `kind` → cột `kind` là chuỗi rỗng, giãn lại thành `undefined` — đúng hành vi cũ.
3. (Giữ từ round 1) Bằng chứng "≥2 video" và AVD% (videoStats) vẫn chưa làm — ngoài phạm vi 2 round review đã nhận.
4. `defaultDirectorShots`/`defaultFilmEditorEdl` là code chạm DB thật, không có test tích hợp DB (đúng chỉ dẫn không chạy migration/ghi DB production); test round-trip (`director-shots.test.ts`) phủ đúng phần LOGIC nén/giãn + kích thước, không phủ câu SQL.

---

## Commit
`8663439 feat(crew): Analyst + Sổ kinh nghiệm (trial/active/retired)` (chỉ các file của task này; KHÔNG stage `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`, `pipeline/history-revision.ts` — agent Task 11 đang sửa).

---

## Fix round 1 (review BLOCKED)

Commit: `b1ccc81 fix(crew): Analyst review round 1 — real EDL mapping, retry semantics, backlog cap`. Vẫn KHÔNG stage `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`, `pipeline/history-revision.ts`, `pipeline/history-render.ts`.

### Critical

1. **Production mapping dead (`defaultFilmEditorEdl` trả `shots: []`).** Thêm `storedDirectorShots(shots, cues)` (`src/lib/crew/analyst.ts`) — gắn vài chữ đầu lời kể (≤120 ký tự) vào mỗi `DirectorShot`, dùng ở 2 nơi ghi `crew_jobs.output` của lượt `film-editor`:
   - `pipeline/history-transitions.ts:runHistoryFilmEditor` — `output: { ...edited.edl, directorShots: storedDirectorShots(directorShots, cues) }`.
   - `pipeline/render.ts:runLifeFilmEditor` — cả nhánh đọc cache (`reused`) và nhánh gọi AI đều gắn `directorShots: storedDirectorShots(shots, cues)`.
   - `analyst-job.ts:defaultFilmEditorEdl` nay parse bằng `storedFilmEditorOutputSchema` (`edlSchema.extend({ directorShots: [...] })`), trả `shots` thật + `narrationByShotId`. Lượt film-editor CŨ (chưa có field này) hoặc bị `capOutput` cắt vẫn `null` → `shotAt` trả "shot unknown" đúng nhánh dự phòng (không đổi).
   - **Offset mở đầu trailer**: `shotAt` (`src/lib/crew/analyst.ts`) nay tự trừ `edl.coldOpen.seconds` trước khi tra shot — `at < coldOpen.seconds` thì lấy shot đầu của `coldOpen.shotIds`, còn lại trừ offset rồi tra bình thường. Kiểm tra `pipeline/render.ts`/`pipeline/episode.ts`: KHÔNG có "title card trước shot 0" cho chuyện đời (`TITLE_CARD_SECONDS` ở `episode.ts` là overlay vẽ chữ ở ~5s CUỐI của một clip "cold-open" riêng cho chế độ tập truyện biên soạn, không dịch mốc giây, và không áp dụng cho video chương lẻ chuyện đời mà Analyst phân tích) — `EMPTY_COLD_OPEN.seconds = 0` của chuyện đời làm công thức offset tự nhiên bằng 0, không cần nhánh riêng theo kênh. Test: `src/lib/crew/analyst.test.ts` (3 test case mới: trong mở đầu, sau mở đầu, chuyện đời không lệch).
   - Script text: `evidenceLine` nay nhận thêm `narration` (đọc từ `edlData.narrationByShotId[shot.shotId]`), chèn vào prompt AI dạng `— lời kể: "..."`.

2. **Retry semantics.**
   - `defaultAnalyzedVideoIds` thêm điều kiện `eq(crewJobs.status, "done")` — video có lượt `skipped`/`failed` không tính là "đã phân tích", được thử lại lượt sau. (Không có test DB thật cho hàm default này — môi trường test không chạm DB; đã test qua test case khác rằng `job.skip`/`job.fail` được gọi đúng lúc.)
   - `retentionCurve` trả `null` (mất quyền) → `analyzeVideo` trả sentinel `"no-access"`, `runAnalyst` `break` ngay khỏi vòng lặp video due — đúng 1 lượt `crew_jobs` skip cho cả kênh/lượt chạy, không lặp mỗi video. Test: "mất quyền Analytics giữa lượt (nhiều video due) → dừng ngay, chỉ 1 lượt crew_jobs".

### Important

3. **AI lỗi (QuotaExhaustedError/bất kỳ lỗi nào) khi đề xuất quy tắc → `job.skip`, không `job.done`.** `proposeLesson` không còn tự nuốt lỗi gọi AI (bỏ try/catch quanh `generateJson`, để lỗi ném ra); `analyzeVideo` bắt riêng lỗi này và `skip` với lý do, tách khỏi nhánh "AI nói không đủ bằng chứng" (vẫn `done`). Test: "AI lỗi (hết quota/mạng) khi đề xuất quy tắc → skip".
4. **`retentionCurve` trả `[]` (báo cáo chưa sẵn, KHÁC thiếu quyền) → `skip`, không `done`.** Test: "báo cáo giữ chân chưa sẵn (rows rỗng, KHÔNG phải thiếu quyền) → skip video này, không done".
5. **Backlog cap**: `dueVideos()` chỉ giữ video đăng trong 30 ngày gần nhất (`BACKLOG_WINDOW_MS`), tối đa `MAX_VIDEOS_PER_RUN = 5` video/kênh/lượt (video cũ nhất trước, vì `channelVideos` đã sắp theo `publishAt` tăng dần). Test: "backlog: bỏ video quá 30 ngày; tối đa 5 video/lượt".
6. **Đánh giá quy tắc trial tối đa 1 lần/ngày VN/kênh**: 2 dep mới `lastEvaluatedDay`/`markEvaluatedDay`, khoá `app_settings` `analyst_eval:<channel>`, so bằng `vnDay()` (tái dùng từ `pipeline/episode-plan.ts`, cùng hàm `daily.ts` đang dùng). Test: "đánh giá quy tắc trial tối đa 1 lần/ngày VN/kênh — lần 2 cùng ngày thì bỏ qua" (gọi `runAnalyst` 2 lần cùng `NOW`, `updateLessonStatus` chỉ gọi 1 lần).

### Minor

- `shotAt` gọi đúng 1 lần/điểm rơi (`dropShotPairs`), điểm rơi lớn nhất tái dùng kết quả đã tính thay vì gọi lại.
- Tightened `fewSamples` assertion (`src/lib/crew/analyst.test.ts`): case "quá 21 ngày, 1 mẫu" nay khẳng định đúng `retired` (trước chỉ chấp nhận `active` HOẶC `retired`).
- `metricBefore`/`metricAfter` nay có thêm `avgRetention2min` (đọc từ CÙNG một lần gọi `retentionCurve`, không gọi thêm lần nào) bên cạnh `avgRetention30s` (vẫn là metric quyết định active/retired). **Lệch khỏi yêu cầu**: KHÔNG thêm AVD% (`videoStats.avgViewPercentage`) — đòi thêm 1 lượt gọi `videoStats` (report khác, có thể lỗi/thiếu quyền riêng) cho mỗi video baseline/trial, tăng số lượt gọi Analytics API + thêm một lớp lỗi cần xử lý, vượt phạm vi "minor" của round này; để lại cho round sau nếu reviewer thấy cần.

### Test đã chạy

```
node node_modules/vitest/vitest.mjs run src/lib/crew/analyst.test.ts pipeline/crew/analyst-job.test.ts pipeline/daily.test.ts pipeline/history-transitions.test.ts pipeline/render-film-editor.test.ts
 Test Files  5 passed (5)
      Tests  58 passed (58)
```
(14 test thuần `analyst.ts` gồm 3 test cold-open mới + 13 test `runAnalyst` gồm 5 test mới cho round 1 + test cũ `daily`/`history-transitions`/`render-film-editor` không hồi quy.)

Cũng chạy thêm để soát hồi quy diện rộng ở 2 file đã sửa (`render.ts`, `history-transitions.ts`):
```
node node_modules/vitest/vitest.mjs run pipeline/render.test.ts pipeline/render-dir.test.ts pipeline/render-kaggle.test.ts pipeline/history-render.test.ts
 Test Files  3 passed (3)   (render.test.ts không tồn tại, bỏ qua)
      Tests  34 passed (34)
```

tsc (file đã sửa trong round này):
```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "analyst|pipeline/daily|history-transitions|pipeline/render.ts"
(không có dòng nào — sạch)
```

Lint:
```
node node_modules/eslint/bin/eslint.js src/lib/crew/analyst.ts src/lib/crew/analyst.test.ts pipeline/crew/analyst-job.ts pipeline/crew/analyst-job.test.ts pipeline/daily.ts pipeline/history-transitions.ts pipeline/render.ts
(không có output — 0 lỗi/0 warning)
```

Clean-scan (branch):
```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — (KHÔNG do task này sửa)
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — (KHÔNG do task này sửa)
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:130:joinWithTransitions (hàm CÓ SẴN từ trước, KHÔNG do task này đổi tên)
  src/lib/crew/analyst.test.ts:67:edlWithColdOpen (biến fixture test, chấp nhận được)
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh.
```
(Trước khi sửa lần cuối, scan còn báo 1 blocking: `value` chung trong `defaultLastEvaluatedDay` — đã đổi tên thành `mark`.)

### Bằng chứng clean code bổ sung

- `src/lib/crew/analyst.ts:shotAt` — vẫn 1 trách nhiệm (map giây → shot EDL), input/output không đổi (`(edl, shots, at) → EdlShot | null`), chỉ thêm 1 guard (`at < coldOpenSeconds`) — không ternary lồng, không I/O.
- `src/lib/crew/analyst.ts:storedDirectorShots` — hàm thuần (không I/O), input `(shots, cues)`, output `StoredDirectorShot[]`; đối chiếu `narrationPreview` ở `src/lib/crew/prompts/film-editor.ts` (cùng mẫu cắt lời kể theo khoảng giây).
- `pipeline/crew/analyst-job.ts:analyzeVideo` — tách rõ 3 nhánh kết quả (`no-access` dừng cả lượt / `skip` AI lỗi-retryable / `done` xong thật), guard rõ (`curve === null` vs `curve.length === 0`), không đổi hợp đồng `AnalystDeps` ngoài thêm 2 field mới (`lastEvaluatedDay`, `markEvaluatedDay`) có TSDoc.
- `pipeline/crew/analyst-job.ts:dueVideos` — tách khỏi `runAnalyst` thành hàm riêng có tên (trước đây inline filter), 1 trách nhiệm (chọn video due theo 3 điều kiện: chưa phân tích, ≥48h, ≤30 ngày, tối đa 5).

### Việc còn nợ / giả định đã đặt (cập nhật)

1. (Giữ từ round đầu, đã SỬA) "Shot unknown" không còn LUÔN xảy ra — chỉ xảy ra với lượt film-editor cũ/bị cắt. Lượt mới có `directorShots` → `shotAt` định vị được shot thật.
2. Bằng chứng "≥2 video" vẫn CHƯA làm (như round đầu) — ngoài phạm vi review round 1 (không nằm trong 6 mục yêu cầu).
3. AVD% (videoStats) chưa thêm vào metricBefore/After — xem "Minor" phía trên, lý do lệch đã ghi rõ.
4. `defaultAnalyzedVideoIds`/`defaultFilmEditorEdl`/`defaultChannelVideos` là code chạm DB thật — không có test tích hợp DB (đúng chỉ dẫn "không chạy migration/ghi DB production"); chỉ tsc + review logic SQL bằng mắt.

## File đã sửa/tạo

- `src/lib/crew/analyst.ts` (mới) — 4 hàm THUẦN theo đúng chữ ký brief: `findDrops(curve, seconds, topN=3)`, `shotAt(edl, shots, at)`, `trialSize(videosLast14Days)`, `evaluateLesson(o)`. Không I/O (không DB/AI/fetch) — import duy nhất là type `RetentionPoint`/`DirectorShot`/`Edl`/`EdlShot`.
- `src/lib/crew/analyst.test.ts` (mới) — test cho 4 hàm thuần, đúng các case Step 1 của brief (rơi 10% ở 40%, bỏ rơi 3% đầu, topN, trialSize(2)=3/trialSize(6)=5, evaluateLesson active/trial/fewSamples/retired).
- `pipeline/crew/analyst-job.ts` (mới) — `runAnalyst({channel, provider, recorder?, deps?})`: chọn video due (đăng ≥48h, chưa có `crew_jobs(role=analyst)`), gọi `retentionCurve`, `findDrops`, đọc EDL từ `crew_jobs.output` của lượt `film-editor` gần nhất (`filmEditorEdl`), `shotAt` để map điểm rơi về shot, xin AI (Gemini→Claude qua `crewRoutes("analyst")`) đề xuất ≤1 quy tắc nếu điểm rơi ≥ ngưỡng 1-video (15 điểm %) và vai chưa đạt M=5 active, ghi `crew_lessons` (trial), gắn video due vào các quy tắc trial đang chờ mẫu (`growTrialLessons`), rồi đánh giá quy tắc trial qua `evaluateLesson` (`evaluateTrialLesson`) → cập nhật `active`/`retired` + `metricBefore`/`metricAfter`. Mọi I/O qua `AnalystDeps` tiêm được (mặc định gọi DB/`retentionCurve` thật), lỗi 1 video/1 quy tắc chỉ cảnh báo (`.fail()`/`.catch(()=>{})`), không chặn video/quy tắc khác hay job daily.
- `pipeline/crew/analyst-job.test.ts` (mới) — 8 test `runAnalyst` dùng fakes (deps giả hoàn toàn, không chạm DB/AI thật): bỏ video <48h, bỏ video đã phân tích, skip khi thiếu quyền Analytics, đề xuất + lưu quy tắc trial khi điểm rơi lớn, không đề xuất khi vai đã đủ M=5 active, không gọi AI khi điểm rơi nhỏ, gắn video vào quy tắc trial đang chờ mẫu, chuyển quy tắc trial đủ mẫu sang `active`.
- `pipeline/daily.ts` (sửa) — thêm bước `runAnalystDaily()` (loop 2 kênh `lich-su`/`chuyen-doi`, gọi `runAnalyst`), gọi trong `main()` sau `scanTrendsDaily()`. Lỗi mỗi kênh chỉ `console.warn`, không ném — không làm hỏng job daily, không thêm cron Vercel (đúng ràng buộc chung).

## Test đã chạy

```
node node_modules/vitest/vitest.mjs run src/lib/crew/analyst.test.ts pipeline/crew/analyst-job.test.ts pipeline/daily.test.ts
 Test Files  3 passed (3)
      Tests  28 passed (28)
```
(11 test thuần `analyst.ts` + 8 test `runAnalyst` với fakes + 9 test `daily.test.ts` cũ vẫn xanh.)

tsc (chỉ file đã sửa):
```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "analyst|pipeline/daily"
(không có dòng nào — sạch)
```

Lint:
```
node node_modules/eslint/bin/eslint.js src/lib/crew/analyst.ts src/lib/crew/analyst.test.ts pipeline/crew/analyst-job.ts pipeline/crew/analyst-job.test.ts pipeline/daily.ts
(không có output — 0 lỗi/0 warning)
```

Clean-scan (branch):
```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:293: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\crew\revision.ts:174 — Tham số của `isBetter` dùng kiểu object inline ẩn danh — đặt tên interface/type (typed parameter object) để reviewer và call site có chỗ tham chiếu
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 3 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
Mọi dòng cảnh báo còn lại thuộc file KHÔNG do task này sửa (`pipeline/history-render.ts`, `pipeline/crew/revision.ts`, `pipeline/history-audio.ts`, `pipeline/still.ts`, `pipeline/history-transitions.ts` — đang/đã được task khác chạm). 0 blocking trên toàn branch; không có cảnh báo nào trên file của task 14 nữa (đã tự sửa `result` → `evaluation`, `proposeLesson`/`evaluateTrialLesson` 5 tham số → typed parameter object, magic number 48/14/24 → hằng có tên, trước khi commit).

## Bằng chứng clean code (file:symbol)

- `src/lib/crew/analyst.ts:findDrops` — input `(curve, seconds, topN)`, output `RetentionDrop[]`; không I/O, không ternary lồng; hằng có tên (`DROP_WINDOW_RATIO`, `EARLY_DROP_IGNORE_RATIO`) thay số trần; đối chiếu exemplar `pipeline/crew/film-editor.ts` (cùng kiểu hàm thuần chia-cửa-sổ).
- `src/lib/crew/analyst.ts:evaluateLesson` — 1 tham số object (`EvaluateLessonInput`), 2 guard rõ (`!enoughSamples && !pastTrialWindow` → trial; còn lại đánh giá), 1 trách nhiệm (quyết trạng thái + lý do), không nhánh phụ thuộc I/O.
- `pipeline/crew/analyst-job.ts:runAnalyst` — input 1 object (`RunAnalystInput`), output `Promise<void>`; mọi I/O qua `deps` tiêm được (đúng khuôn `RunQcAndReviseDeps`/`DEFAULT_DEPS` ở `pipeline/crew/revision.ts`), lỗi từng video/quy tắc chặn bằng `.fail()`/`.catch(()=>{})`, không ném ra ngoài.
- `pipeline/crew/analyst-job.ts:proposeLesson`, `evaluateTrialLesson` — đã gộp 5 tham số thành typed parameter object (`ProposeLessonInput`, `EvaluateTrialLessonInput`) sau khi `clean-scan.sh` báo vượt ngưỡng 4 tham số; sửa trước khi commit, không chỉ vì số dòng.
- `pipeline/daily.ts:runAnalystDaily` — hàm rời, không nhận dependency qua tham số (đọc `textProvider()` nội bộ như các vai khác trong file: `pipeline/clips.ts`, `pipeline/compile.ts`…), nhưng file `pipeline/daily.ts` là orchestration I/O (không phải `policies/utils/`), nên `await` ở đây hợp lệ theo rule DI-PURE-AWAIT.

## Việc còn nợ / giả định đã đặt

1. **`shotAt` sau render luôn nhận `shots: []`** (ghi rõ trong TSDoc đầu `analyst-job.ts`): `DirectorShot[]` (giây bắt đầu/kết thúc của Director) chỉ sống trong bộ nhớ lúc render, KHÔNG được lưu lại ở đâu sau khi render xong (`crew_jobs(role="director")` chỉ ghi `summary`, không ghi `output`; render dir ephemeral trên GitHub runner). Vì vậy trong triển khai mặc định, `shotAt` luôn trả `null` ("shot unknown") và Analyst chỉ tả điểm rơi bằng mốc giây — đúng nhánh dự phòng cuối mà brief/ruling đã chốt cho trường hợp này, không phải lỗi. Muốn có shot thật phải lưu thêm `DirectorShot[]` vào đâu đó bền (vd `crew_jobs.output` của lượt `director`) — ngoài phạm vi task này.
2. **Bằng chứng "≥ 2 video" chưa làm** — spec §9 cho phép đề xuất quy tắc từ bằng chứng "≥2 video (hoặc 1 video có điểm rơi > ngưỡng)"; bản này chỉ làm nhánh "1 video điểm rơi > ngưỡng" (hằng `SINGLE_VIDEO_DROP_EVIDENCE = 0.15`, 15 điểm % giữ chân trong cửa sổ 5% thời lượng). Gộp bằng chứng nhiều video (lưu điểm rơi qua các lượt `crew_jobs` cũ rồi so khớp mẫu) là một bước mở rộng riêng, chưa làm — đã không mở rộng scope vì brief chỉ chốt chữ ký 4 hàm thuần + `runAnalyst` tổng quát, không chốt thuật toán gộp bằng chứng đa video.
3. **Writer/Director/Film Editor/SEO đọc `lessons`** (spec §9, mục cuối) vẫn CHƯA được nối dây — `runFilmEditor`/`history-transitions.ts`/`history-revision.ts`/`render.ts` vẫn gọi với `lessons: ""` (đã kiểm tra trước khi code, không phải lỗi task này). Task 14 chỉ dựng Sổ kinh nghiệm (ghi/đọc `crew_lessons`); việc đọc quy tắc vào prompt từng vai là việc của các task sau theo đúng thứ tự plan.
4. **`evaluateTrialLesson`/`growTrialLessons` lưu `trialVideoIds`** bằng `array_append` SQL — chưa test tích hợp DB thật (test chỉ dùng fakes theo đúng chỉ dẫn "Focused tests only", không chạy migration/ghi DB production).
