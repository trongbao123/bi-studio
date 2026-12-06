# HISTORY-MULTIPASS — báo cáo build

> Vòng 3 (trên `6bcd4bd`) ở CUỐI file này — đọc từ mục "## Sửa vòng 3" nếu chỉ cần phần mới.


## File đã sửa/tạo
- `pipeline/history-scene-store.ts` (mới) — hợp đồng "cảnh đã dựng": `sceneArtifactPaths(dir,index)`,
  `readSceneResult(paths)`, `writeSceneResult(paths,result)`, `outOfBudget(startedAt,budgetMs,now)`,
  `HISTORY_SCENE_BUDGET_MINUTES=230`, `historySceneBudgetMs()`. Module thuần, test không cần ffmpeg/DB thật.
- `pipeline/history-scene-store.test.ts` (mới) — 10 test cho 4 hàm trên (mp4 dở dang, duration() lỗi/0, json
  hỏng/thiếu field, outOfBudget biên, roundtrip write→read).
- `pipeline/history-render.ts` — `renderAllScenes`: trước mỗi cảnh đọc `readSceneResult` (có → dùng lại, không
  gọi renderer); chưa có + quá `historySceneBudgetMs()` → bỏ qua (không dựng), không ném giữa pool; sau pool
  nếu còn cảnh chưa dựng thì ném `QuotaExhaustedError` (class có sẵn trong `@/lib/ai`, dùng lại nguyên vẹn, đã
  có cơ chế exit 0 + `historyAuto` bắt riêng từ trước). `renderHistoryVideo`: catch phân biệt
  `QuotaExhaustedError` → `track.pause` + status `queued` (không `failed`), khác với mọi lỗi khác (`track.fail`
  + `failed`).
- `pipeline/history-render.test.ts` — 4 test mới: AC-2/AC-3 (cảnh có cache → không gọi renderer, ảnh ghi công
  vẫn đủ), AC-1 (budget=0 → QuotaExhaustedError "0/2 cảnh, còn 2"), AC-1+AC-2 phối hợp (1 cảnh cache + 1 cảnh
  hết ngân sách → "1/2 cảnh, còn 1"), AC-5 (đọc thẳng `render.yml` kiểm chuỗi khoá cache).
- `pipeline/history-script.ts` — chỉ sửa TSDoc của `pickHistoryVideoToRebuild` cho đúng hành vi mới (quota/
  ngân sách → `queued` ngay, không còn kẹt `rendering` chờ `requeueStuck`). Không đổi code chạy — toàn bộ điều
  phối lượt kế tiếp đã có sẵn qua `historyAuto` bắt `QuotaExhaustedError` + `dispatchHistoryAuto`/daily cron.
- `.github/workflows/render.yml` — khoá cache `.render` đổi từ `render-${{ github.run_id }}` sang
  `render-${{ inputs.video_id }}-${{ github.run_id }}` (+ `restore-keys` tương ứng) ở cả bước restore và save,
  cho cả hai video lịch sử dựng dở không lấy nhầm cache nhau (AC-5).

## Test
- `node node_modules/vitest/vitest.mjs run pipeline/history-scene-store.test.ts pipeline/history-render.test.ts pipeline/history-script.test.ts pipeline/history-transitions.test.ts`
  → 96/96 pass.
- `node node_modules/vitest/vitest.mjs run pipeline/` (toàn bộ) → 934/934 pass; chỉ `three-render.test.ts` lỗi
  (thiếu package `esbuild` trong môi trường — lỗi môi trường có từ trước, không liên quan thay đổi).
- tsc `--noEmit -p .` lọc 3 file đã sửa: 0 lỗi (repo vẫn còn lỗi cũ không liên quan ở `pipeline/three-render.ts`).

## Clean code / lint
- `node node_modules/eslint/bin/eslint.js pipeline/history-scene-store.ts pipeline/history-scene-store.test.ts pipeline/history-render.ts pipeline/history-render.test.ts pipeline/history-script.ts` → 0 warning/error.
- `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch` → **0 blocking · 0 cảnh báo** (lần
  đầu bị chặn vì `history-render.ts` vượt 400 dòng logic sau khi thêm logic cache/budget inline; đã chuyển
  `historySceneBudgetMs()` sang `history-scene-store.ts` để hàm chính gọi lại thay vì giữ logic đọc env tại
  `history-render.ts` — giảm đúng xuống dưới ngưỡng, không đổi hành vi).
- Bằng chứng tách trách nhiệm:
  - `history-scene-store.ts`: 4 hàm input→output rõ (`paths`/`result`/`now` là tham số, không biến toàn cục
    ẩn), không DB/ffmpeg trực tiếp ngoài 1 lệnh `duration()` (I/O đọc, không ghi) để loại mp4 dở dang theo
    đúng yêu cầu AC "job bị kill giữa chừng".
  - `history-render.ts:renderAllScenes`: không thêm tầng mới — chỉ chèn 2 bước (đọc cache, kiểm ngân sách) vào
    đúng chỗ pool() đã có, dùng lại `QuotaExhaustedError`/`track.pause` đã có sẵn trong repo (file `render.ts`,
    `images.ts`) thay vì tự định nghĩa cơ chế dừng mới — đúng VET exemplar, không nhân bản pattern.

## Việc còn nợ / giả định (vòng 1)
- Không sửa `pipeline/daily.ts` (ngoài scope) — tin vào cơ chế dispatch đã có (`dispatchHistoryAuto` +
  `historyAuto` bắt `QuotaExhaustedError`) để đẩy lượt kế tiếp; không thêm self-dispatch mới trong
  `render.yml`/`history-script.ts`.
- `MIN_VALID_SCENE_BYTES = 1024` (ngưỡng "mp4 quá nhỏ chắc là dở dang") là số ước lượng, chưa đo trên cảnh thật
  ngắn nhất của kênh lịch sử — nếu cảnh hợp lệ ngắn nhất từng nhỏ hơn 1 KB (rất khó vì video H.264 dù 1 khung
  cũng lớn hơn) thì sẽ bị coi là hỏng và dựng lại (an toàn — tốn thêm chứ không mất dữ liệu).
- Chưa chạy thử thật trên runner GitHub (không có ffmpeg/video thật trong môi trường build) — test dùng
  renderer giả + `duration()` giả theo đúng quy ước test sẵn có của `history-render.test.ts`.

---

## Sửa vòng 1 (review BLOCKED, commit `3f84fdd`)

### C1 — scene.json không được cất khi lùi cấp TẠM THỜI (video #10000 toàn thẻ chữ)
- `pipeline/history-scene.ts`: `RenderedScene`/`artFor`/`pickSceneRenderer` thêm `transientFailure: boolean`
  — `true` khi `artFor` bắt exception (AI/mạng hỏng ngay lúc này), `false` khi lùi cấp ĐÚNG nghiệp vụ (không
  `artQuery`/`artPrompt`, thiếu toạ độ, kind `card`/`map`/`terrain` bình thường).
- `pipeline/history-render.ts:renderAllScenes`: `if (!used.transientFailure) await writeSceneResult(...)` —
  cảnh lùi cấp tạm thời KHÔNG cất, lượt sau thử dựng lại thật (không đóng băng ở thẻ chữ).
- Test (`history-render.test.ts`): "C1: artFor lùi cấp vì AI hết lượt (transient) → KHÔNG cất scene.json" và
  "C1: artFor lùi cấp ĐÚNG nghiệp vụ → vẫn cất scene.json như cũ".

### C2 — cache nhận diện cảnh bằng vân tay shot, không chỉ chỉ số
- `pipeline/history-scene-store.ts`: `SceneFingerprint = {kind, from, to, start (round 2 lẻ), end}`,
  `sceneFingerprint(shot)`; `readSceneResult(paths, fingerprint)`/`writeSceneResult(paths, fingerprint, result)`
  ghi/so vân tay — lệch bất kỳ trường nào → `null` (dựng lại). `scene.json` trên đĩa giờ có dạng
  `{shotFingerprint, kind, images}`; mọi field được kiểm kiểu (`isStoredScene`/`isSceneFingerprint`/
  `isArtImage`) thay vì cast mù (Minor review).
- Test: "vân tay KHÔNG khớp → null, dựng lại", "C2: vân tay cất lệch với shot hiện tại → KHÔNG dùng lại".

### I1 — đẩy lượt kế render.yml ngay khi hết ngân sách
- `pipeline/history-render.ts`: `HistoryScenesPendingError extends QuotaExhaustedError` (định nghĩa ở
  `history-scene-store.ts`, re-export qua `history-render.ts`) — `renderAllScenes` ném lỗi này (thay generic
  `QuotaExhaustedError`) khi còn cảnh chưa dựng.
- `pipeline/history-dispatch.ts` (mới) — `dispatchHistoryAuto(seriesId)` tách từ `daily.ts`, dùng chung cho cả
  `daily.ts` (dispatch theo chu kỳ) và `history-script.ts:historyAuto` (dispatch NGAY).
- `pipeline/history-script.ts:historyAuto` — bắt `HistoryScenesPendingError` TRƯỚC `QuotaExhaustedError`
  (subclass): log/Telegram đúng nghĩa "hết ngân sách dựng cảnh — đẩy lượt kế tiếp ngay" rồi gọi
  `dispatchHistoryAuto`; `QuotaExhaustedError` khác (hết lượt AI free thật) giữ nguyên hành vi cũ (chờ daily).
- `pipeline/daily.ts` — import `dispatchHistoryAuto` từ `history-dispatch.ts` thay vì định nghĩa cục bộ.
- Test (`history-dispatch.test.ts`, mới): có token → POST đúng endpoint; thiếu token → log
  "không đẩy được lượt kế, chờ daily", không gọi fetch; AI tạm ngưng / `studioAiPaused()` ném lỗi → không
  dispatch, không ném tiếp.

### I2 — gác chắn `HISTORY_SCENE_BUDGET_MINUTES`
- `pipeline/history-scene-store.ts:configuredBudgetMinutes` — `Number.isFinite` + kẹp `[30, 300]`; rỗng/rác/
  `"0"`/số ≤ 0 → mặc định 230 (KHÔNG ép lên 30, tránh hiểu lầm đã cấu hình đúng).
- `.github/workflows/render.yml` — truyền `HISTORY_SCENE_BUDGET_MINUTES: ${{ vars.HISTORY_SCENE_BUDGET_MINUTES }}`
  vào bước dựng.
- Test: `""`, `"abc"`, `"0"`, `"9999"`, `"120"`, `"5"` (5 phút → kẹp lên 30) trong `history-scene-store.test.ts`.

### I3 — dọn cache sau khi cất video
- `pipeline/history-revision.ts:assembleHistoryVideo` — sau `keepVideo` + lưu manual-source thành công, nếu
  `process.env.GITHUB_ACTIONS` thì `rm(dir, {recursive:true, force:true})` (lỗi chỉ `console.warn`, không ném).
  Chỉ xoá trên CI — giữ nguyên hành vi dev/test (nhiều test đọc lại file trong `dir` sau `buildHistoryVideo`).
- Test (`history-render.test.ts`): `GITHUB_ACTIONS=true` → `stat(dir)` reject sau khi dựng xong; không đặt →
  dir vẫn còn.

### I4 — đo ngân sách từ lúc tiến trình bắt đầu
- `pipeline/history-scene-store.ts:PROCESS_STARTED_AT` (module-level `performance.now()`, nạp cực sớm) +
  `historySceneBudgetStartedAt()`; `renderAllScenes` dùng mốc này cho `outOfBudget` thay cho `scenesStarted`
  (vẫn giữ `scenesStarted` riêng cho dòng log "⏱ Dựng X cảnh: Y phút" — chỉ đo riêng vòng dựng cảnh).
- Test: mốc cố định, không tính lại mỗi lần gọi; nhỏ hơn mọi `performance.now()` sau đó.

### Minor
- `outOfBudget({startedAt, budgetMs, now})` — object input thay 2 số trần liền nhau.
- `archivistJob`/`imageArtistJob` gọi `.returned(...)` (không `.done(...)`) khi lượt dừng dở vì hết ngân sách.
- Telegram: thêm nhãn riêng "hết ngân sách dựng cảnh — đẩy lượt kế tiếp ngay" cho `HistoryScenesPendingError`,
  giữ nhãn "hết lượt AI free hôm nay" cho `QuotaExhaustedError` khác.
- `readSceneResult` kiểm từng field `ArtImage`/`kind`/`shotFingerprint` qua `isArtImage`/`isStoredScene`/
  `isSceneFingerprint`, không cast `as Partial<RenderedScene>` mù như trước.

### Tách thêm để qua ngưỡng 400 dòng/file (do thêm logic C1/C2/I1-I4)
- `artBreakdown` → `pipeline/scene-art.ts` (đã có hàm liên quan `ArtImage`).
- `resolveThumbnailSource` + `downloadCommonsThumbnailSource` + `resolveCommonsImageUrl` → `pipeline/history-meta.ts`
  (đã có `pickThumbnailImage` cùng domain).
- `dispatchHistoryAuto` → `pipeline/history-dispatch.ts` (file mới, dùng chung `daily.ts` + `history-script.ts`).

### Test + check (vòng 1)
- `node node_modules/vitest/vitest.mjs run pipeline/history-scene-store.test.ts pipeline/history-render.test.ts pipeline/history-script.test.ts pipeline/history-dispatch.test.ts pipeline/history-transitions.test.ts pipeline/history-revision.test.ts pipeline/history-meta.test.ts pipeline/history-finish.test.ts pipeline/daily.test.ts pipeline/daily-pause.test.ts pipeline/scene-art.test.ts pipeline/manual-history-render.test.ts`
  → **168/168 pass**.
- `node node_modules/vitest/vitest.mjs run pipeline/` (toàn bộ) → **954/954 pass**; chỉ `three-render.test.ts`
  lỗi môi trường cũ (thiếu package `esbuild`), không liên quan.
- `tsc --noEmit -p .` lọc các file đã sửa: 0 lỗi.
- `eslint` các file đã sửa/tạo: 0 warning/error.
- `clean-scan.sh --branch`: **0 blocking · 0 cảnh báo** (đã sửa 2 lần vượt ngưỡng 400 dòng/file bằng cách tách
  thêm 3 hàm/module như trên; đã sửa 1 cảnh báo TSDOC-EXPORT thiếu doc trực tiếp trên `outOfBudget`, 1 cảnh báo
  MAGIC-NUMBER ở `round2`, 1 cảnh báo BOOL-COMPARE false-positive trong văn bản comment).

### Việc còn nợ / giả định (vòng 1)
- `historyAuto`'s full integration path (DB/`getSeries`/`historyAutoStep` thật) KHÔNG có test trực tiếp cho
  nhánh `HistoryScenesPendingError` — chỉ test riêng `dispatchHistoryAuto` (đủ mock) và riêng
  `renderAllScenes`/`buildHistoryVideo` ném đúng lỗi; nối hai nhánh lại dựa vào đọc code, không có integration
  test (thiếu hạ tầng mock DB cho `historyAuto` trong `history-script.test.ts`, chưa có từ trước).
- I3 chỉ xoá SAU KHI `keepVideo` + lưu manual-source xong trong CÙNG lượt — video QC `held`/`reject` vẫn bị xoá
  dir local (đã lên release an toàn); chưa kiểm tay trên runner GitHub thật (không có ffmpeg/CI thật trong môi
  trường build).

---

## Sửa vòng 2 (review BLOCKED, commit `6bcd4bd`)

### C2-mới — vân tay cue theo `align.json`, không gác bằng `alignmentDownloaded` của lượt này
- `pipeline/history-render.ts:narrateHistory` — bỏ tham số `alignmentDownloaded`; luôn THỬ gọi `withAlignedCues`
  cho VieNeu. `withAlignedCues` (tts-kaggle.ts, không đổi) đã tự đọc `dir/align.json` + so vân tay
  (`matchesAlignFingerprint`), tự bỏ qua nếu thiếu/lệch — không cần gác thêm ở lớp gọi.
- `buildHistoryVideo`: bỏ biến `ttsOutcome` (chỉ còn `await kaggleTts?.join()` để chờ TTS Kaggle xong trước khi
  đọc local, không dùng `.alignmentDownloaded` nữa).
- Test (`history-render.test.ts`): "lượt resume — mọi đoạn TTS đã cache (Kaggle skip, alignmentDownloaded=false
  của LƯỢT NÀY) nhưng align.json của lượt trước vẫn còn → vẫn dùng mốc WhisperX".

### C1-còn — đẩy cờ "lỗi tạm thời" lên từ nguồn (geocode + Commons), không chỉ ở catch-all của `artFor`
- `src/lib/story/geocode.ts` — `geocodeAll` trả `{found, transientFailures}` (trước: `Map` trần); thêm
  `lookupGeoPoint` nội bộ phân biệt "Nominatim tra xong, thật không có" (`transient:false`) với "lỗi mạng/
  HTTP/timeout NGAY LÚC NÀY" (`transient:true`). `geocodePlace` giữ nguyên chữ ký cũ (tương thích ngược, đại
  diện `.point`).
- `pipeline/scene-art.ts:pickArtwork` — Commons lỗi HTTP (429/503)/mạng thì NÉM thay vì tự nuốt thành `[]`;
  "Commons tra xong, không có tranh hợp" vẫn trả `[]` như cũ (không ném). `artFor` (history-scene.ts, không đổi
  logic) đã có catch-all coi mọi exception là `transientFailure`.
- `pipeline/history-scene.ts` — `SceneJob` thêm `transientPlaces?: ReadonlySet<string>`; nhánh map→card (thiếu
  địa danh) kiểm tên địa danh yêu cầu của shot có nằm trong `transientPlaces` không để quyết `transientFailure`.
- `pipeline/history-render.ts` — `geocodeAll` gọi 1 lần ở `planHistoryScenes`, `transientPlaces` xuyên qua
  `renderAllScenes` → `pickSceneRenderer`.
- Test: `geocode.test.ts` (transient vs "tra xong không có"), `scene-art.test.ts` (pickArtwork ném khi 429/lỗi
  mạng), `history-render.test.ts` (map thiếu địa danh do lỗi mạng → thẻ chữ + `transientFailure=true`; Commons
  lỗi mạng ở art → thẻ chữ + `transientFailure=true`, KHÔNG gọi `drawArt`).

### I1-còn + I1-log — chốt tiến bộ trước khi đẩy lượt kế, notify đúng kết quả thật
- `pipeline/history-scene-store.ts:HistoryScenesPendingError` thêm `builtThisPass` (cảnh MỚI dựng lượt này,
  KHÔNG tính cảnh lấy từ cache). `pipeline/history-render.ts:renderAllScenes` đếm riêng `newlyBuilt`.
- `pipeline/history-dispatch.ts:dispatchHistoryAuto` đổi `Promise<void>` → `Promise<boolean>` (dispatch thật
  thành công hay không).
- `pipeline/history-script.ts` — hàm mới `resumeOrStopAfterBudget` (export để test trực tiếp, "hàm lá" theo
  đúng ý review): `builtThisPass < 1` → notify "lượt này không dựng thêm được cảnh nào, dừng để chủ kênh xem",
  KHÔNG dispatch; `>= 1` → dispatch rồi notify ĐÚNG theo kết quả thật ("đã đẩy lượt kế tiếp ngay" hay "chưa đẩy
  được lượt kế, chờ daily dispatch"), không báo trước khi biết kết quả.
- Test: `history-render.test.ts` (builtThisPass đúng 0 ở 2 ca đã có từ vòng 1 + ca mới "dựng 1 cảnh rồi mới hết
  ngân sách → builtThisPass=1"); `history-script.test.ts` (4 test cho `resumeOrStopAfterBudget`: builtThisPass
  0, dispatch thành công, dispatch thất bại, dispatch ném lỗi).

### Test flakiness note (I1-còn)
Test "dựng được 1 cảnh MỚI" không dựa vào THỨ TỰ 2 shot chạy song song (pool() không đảm bảo) — mock
`outOfBudget` bằng bộ đếm dùng chung (`calls++ > 0`): lần gọi ĐẦU TIÊN (bất kể shot nào) trả `false` (dựng
được), các lần sau `true`. Kết quả tổng (1 cảnh mới / 1 cảnh còn lại) đúng dù không biết trước shot nào "thắng".
Chạy lại 3 lần liên tiếp để xác nhận không flaky trước khi coi là xong.

### Minor (vòng 2)
- `history-script.ts`/`daily.ts` import `HistoryScenesPendingError`/`dispatchHistoryAuto` trực tiếp từ
  `history-scene-store.ts`/`history-dispatch.ts` (module nhẹ), không qua `history-render.ts` (graph render nặng).
- `daily.ts:` sửa comment trỏ đúng `history-dispatch.ts` (trước ghi nhầm `history-script.ts`).
- `history-revision.ts` — TSDoc chỗ xoá `.render/history-<id>` ghi rõ: xoá CẢ KHI QC held/reject (an toàn vì đã
  lên release), nên lượt dựng lại sau phải dựng lại từ đầu (không còn cache) — chủ ý, không phải thiếu sót.
- `history-scene-store.ts:readSceneResult` — thêm bước `stat(image.file)` cho từng ảnh ghi công; thiếu file →
  coi cache hỏng, trả `null` (dựng lại cảnh) thay vì trả về metadata trỏ tới file không còn tồn tại.

### Tách thêm để qua ngưỡng 400 dòng/file, 80 dòng/hàm (vòng 2)
- `applyHistoryCrewMedia` → `applyCrewMedia` tại `pipeline/crew/pre-render.ts` (nhận `sceneParallel` qua tham
  số, tránh import ngược hằng số đọc env của `history-render.ts`).
- `shotKindBreakdown` + `SHOT_KIND_LABEL` → `pipeline/crew/director-shots.ts` (đã có `compactDirectorShots`
  cùng domain "tóm tắt lượt director").
- `buildHistoryVideo`'s đoạn đạo diễn+geocode+terrain → hàm nội bộ `planHistoryScenes` (ở lại trong file, chỉ
  để hàm `buildHistoryVideo` xuống dưới 80 dòng logic — không giảm tổng dòng file, chỉ 2 tách ở trên mới giảm).

### Test + check (vòng 2)
- `node node_modules/vitest/vitest.mjs run pipeline/history-scene-store.test.ts pipeline/history-render.test.ts pipeline/history-script.test.ts pipeline/history-dispatch.test.ts pipeline/history-transitions.test.ts pipeline/history-revision.test.ts pipeline/history-meta.test.ts pipeline/history-finish.test.ts pipeline/daily.test.ts pipeline/daily-pause.test.ts pipeline/scene-art.test.ts pipeline/manual-history-render.test.ts src/lib/story/geocode.test.ts pipeline/tts-kaggle.test.ts pipeline/crew/pre-render.test.ts pipeline/crew/director-shots.test.ts`
  → **233/233 pass**.
- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/story/geocode.test.ts` (toàn bộ) → **972/972
  pass**; chỉ `three-render.test.ts` lỗi môi trường cũ (thiếu `esbuild`), không liên quan.
- `tsc --noEmit -p .` lọc các file đã sửa: 0 lỗi.
- `eslint` các file đã sửa/tạo: 0 warning/error.
- `clean-scan.sh --branch`: **0 blocking · 0 cảnh báo** (đã sửa: tên `res` → `searchResponse` ở scene-art.ts;
  file `history-render.ts` vượt 400 dòng 2 lần — tách `applyCrewMedia`/`shotKindBreakdown` ra ngoài; hàm
  `buildHistoryVideo` vượt 80 dòng — tách `planHistoryScenes`; TSDoc/clean-scan-allow của `buildHistoryVideo`
  bị lạc chỗ khi chèn hàm mới phía trên — dời lại đúng vị trí).

### Việc còn nợ / giả định (vòng 2)
- Chưa chạy thử thật trên runner GitHub với Kaggle TTS + WhisperX thật (không có hạ tầng đó trong môi trường
  build) — test C2-mới dựa vào `align.json` giả + fixture `writeAlignment` đã có sẵn trong test suite.
- `geocodePlace` (API cũ, không phân biệt transient) vẫn còn export để tương thích — hiện không còn ai gọi
  trực tiếp ngoài test riêng của nó; có thể dọn ở lượt sau nếu không ai cần nữa (ngoài scope review này).

---

## Sửa vòng 3 (review BLOCKED, review evidence `.devkit/reviews/HISTORY-MULTIPASS.md` review_version 2)

### [Important] `newlyBuilt` đếm cả cảnh `transientFailure` → có thể lặp job vô hạn không tiến
- `pipeline/history-render.ts:renderAllScenes` — đổi tên `newlyBuilt` → `persistedThisPass`, chỉ `++` NGAY
  TRONG nhánh `if (!used.transientFailure) { await writeSceneResult(...); persistedThisPass++; }` (trước đó
  `newlyBuilt++` đứng NGOÀI, đếm bất kể cảnh có cất được hay không). Grok/Commons sập kiểu timeout chậm: mỗi
  lượt tốn hết ngân sách dựng toàn thẻ chữ tạm thời, 0 cảnh cất được, nhưng guard I1 (`builtThisPass >= 1`)
  trước đây vẫn thấy "có tiến" → đẩy lượt kế vô hạn tới khi dịch vụ sống lại.
- Test mới (`history-render.test.ts`): "review round 3: cảnh mới duy nhất xử lý được lượt này đều
  transientFailure (Commons+AI sập) → builtThisPass=0, KHÔNG đẩy lượt kế dù done=1" — 2 shot cùng kind "art",
  renderer Commons+AI đều hỏng, `outOfBudget` chặn 1 shot; shot còn lại dù "xử lý xong" (ra thẻ chữ) vẫn không
  được tính vì `transientFailure=true`.

### [Important] Commons lỗi tạm thời làm `artFor` bỏ qua `drawArt` → hồi quy so với main
- `pipeline/history-scene.ts:artFor` — tách bước tìm tranh ra hàm riêng `findArtOrTransient` (bắt lỗi
  `findArt`, KHÔNG ném tiếp, trả `{images: [], transientFailure: true}`); `artFor` giờ LUÔN thử `renderers.
  drawArt` khi không có tranh tư liệu dùng được, bất kể lý do (Commons tra xong không có HAY Commons lỗi mạng
  tạm thời) — khác bản vòng 2: Commons ném lỗi thì catch-all của `artFor` bắt luôn, không gọi `drawArt`, cảnh
  thành thẻ chữ dù AI vẽ vẫn sẵn sàng (hồi quy so với main, trái AC-4 "hành vi không đổi"). `drawArt` vẽ được
  thì vẫn trả `transientFailure` thừa hưởng từ `findArtOrTransient` (Commons lỗi tạm thời → `true`, không cất,
  lượt sau thử lại Commons trước khi tốn lượt AI lần nữa) — `drawArt` cũng hỏng thì thẻ chữ, `transientFailure=
  true` như cũ.
- `pipeline/history-scene.ts:pickSceneRenderer` nhánh `kind === "art"` — sửa nốt một lỗi ăn theo: trước đây
  khi `art` (ảnh dùng được) tồn tại, hàm LUÔN trả `transientFailure: false` cứng (bỏ qua giá trị `artFor` trả
  về) — nên dù `findArtOrTransient` đã đúng cờ `true`, `pickSceneRenderer` vẫn xoá cờ đó trước khi ra
  `RenderedScene`. Giờ truyền thẳng `transientFailure` từ `artFor`.
- Test sửa (`history-render.test.ts`, khoá hành vi sai của vòng 2): "C1 review round 2: tìm tranh trên Commons
  lỗi mạng → vẫn ra thẻ chữ... KHÔNG tốn lượt AI vẽ" → đổi thành "review round 3: tìm tranh trên Commons lỗi
  mạng → vẫn thử AI vẽ..., ảnh dùng được nhưng transientFailure=true"; thêm ca mới "Commons lỗi mạng VÀ AI vẽ
  cũng hỏng → lùi về thẻ chữ, transientFailure=true".

### [Minor] `MAX_BUDGET_MINUTES` = trần timeout bước dựng → không còn giờ ghép/QC/lưu cache
- `pipeline/history-scene-store.ts:MAX_BUDGET_MINUTES` 300 → 260 (dưới trần `timeout-minutes: 300` của bước
  dựng trong `render.yml`, chừa ~40 phút cho ghép/phụ đề/QC/lưu cache sau khi dựng cảnh xong).
- Test sửa (`history-scene-store.test.ts`): "vượt trần → kẹp xuống 300 phút" → "... kẹp xuống 260 phút"; "hợp
  lệ trong [30,300]" → "[30,260]".

### [Minor] Log "dừng để chủ kênh xem" không đúng hành vi thật (video vẫn `queued`, daily tự đẩy lại)
- `pipeline/history-script.ts:resumeOrStopAfterBudget` — đổi câu notify khi `builtThisPass < 1` thành "tạm
  ngưng tự đẩy lượt kế — video vẫn `queued`, daily sẽ tự dựng lại" (không đổi hành vi, chỉ sửa câu chữ cho
  đúng — `daily.ts:hasQueuedVideo` vẫn tự dispatch lại 2 lần/ngày như cũ). Test cũ (`history-script.test.ts`)
  chỉ assert substring "không dựng thêm được cảnh nào" nên không cần sửa.

### [Minor] Comment sai vị trí / mồ côi
- `pipeline/history-scene-store.ts:readSceneResult` — sửa comment "ảnh ghi công nằm trong `dir` của VIDEO"
  thành đúng "nằm trong thư mục của CẢNH (`sceneDir`)" (đúng với `pickArtwork`/`drawArt` ghi vào `sceneDir`,
  không phải `dir` của video).
- `pipeline/daily.ts` — xoá comment mồ côi kể lại việc `dispatchHistoryAuto` đã dời sang `history-dispatch.ts`
  ở vòng 1 (COMMENT-HISTORY — không còn giá trị tham chiếu, chỉ kể lịch sử sửa đổi).

### Không làm (theo brief vòng 3, để task sau)
- Minor film-editor gọi lại AI mỗi lượt (EDL không chốt qua lượt) — KHÔNG sửa.
- Minor restore-keys `render.yml`/`daily.yml` (áp lực cache 10 GB với kênh chuyện đời) — KHÔNG sửa.
- Không đổi kênh chuyện đời.

### Test + check (vòng 3)
- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/story/` → **1198/1198 pass** (118/118 file).
- `npx tsc --noEmit -p .` → 0 lỗi mới.
- `npx eslint pipeline/history-render.ts pipeline/history-scene.ts pipeline/history-scene-store.ts
  pipeline/history-script.ts pipeline/daily.ts pipeline/history-render.test.ts
  pipeline/history-scene-store.test.ts` → 0 warning/error.
- `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch` → **0 blocking · 0 cảnh báo**.

### Bằng chứng clean code (vòng 3)
- `pipeline/history-scene.ts:findArtOrTransient` — hàm lá tách riêng đúng 1 trách nhiệm (tìm tranh + phân loại
  lỗi tạm thời), input/output rõ (`{shot,dir,renderers}` → `{images,transientFailure}`), không `await` ngoài
  lệnh gọi `renderers.findArt` được tiêm vào — không thêm layer mới, chỉ tách 1 nhánh có sẵn trong `artFor` ra
  để test độc lập và để `artFor` không còn 1 catch-all nuốt luôn quyết định có thử `drawArt` hay không.
- `pipeline/history-render.ts:renderAllScenes` — không đổi shape hàm/control flow, chỉ sửa đúng điều kiện
  tăng biến đếm (early-return style `if (!used.transientFailure) { ...; persistedThisPass++; }`), không thêm
  ternary/nesting mới.
- Đối chiếu exemplar: giữ nguyên pattern `checkpointDirector`/`QuotaExhaustedError` đã vet từ vòng 1, không
  thêm cơ chế dừng/pattern mới ở vòng 3.

### Việc còn nợ / giả định (vòng 3)
- Live run thật trên GitHub Actions (canary `render.yml` với `HISTORY_SCENE_BUDGET_MINUTES=30`) — chưa chạy,
  vẫn là finding major "chưa có bằng chứng Live" từ review vòng 3, KHÔNG thuộc 5 mục builder được giao sửa lần
  này (brief chỉ giao 2 Important + 3 Minor liệt kê trên).
- Finding minor restore-keys `render.yml`/`daily.yml` và minor film-editor gọi lại AI mỗi lượt: để task sau
  theo đúng chỉ định "KHÔNG làm" của brief vòng 3.
