# Task 3 — Gắn các vai đang có vào crew_jobs — báo cáo

## Tóm tắt

Đã gắn `CrewRecorder` (Task 2) vào các vai đang có trong `pipeline/history-render.ts`,
`pipeline/history-script.ts`, `pipeline/youtube.ts`, không đổi hành vi dựng/đăng cũ (Tracker cũ
vẫn ghi song song). `pipeline/images.ts`/`src/lib/story/storyboard.ts`: không cần sửa — model đã
lấy được qua `drawImage()` trả model (có sẵn) và `textProvider().lastModel` (pattern đã dùng ở
render.ts), chỉ cần đọc ra ở nơi tạo crew job.

**KHÔNG sửa**: `pipeline/render.ts`, `pipeline/compile.ts`, `src/lib/story/editor.ts` — xem mục
"Việc chưa làm / concern" ở cuối.

## Bảng role → nơi start/done → summary

| Vai (`CrewRoleId`) | File:dòng gọi `start`/`done`/`fail`/`returned` | Summary mẫu |
|---|---|---|
| `voice` | `pipeline/history-render.ts` `buildHistoryVideo` — start trước `narrateHistory`, `done`/`fail` ngay sau | `Đọc 1800 giây`, `model` = tên bộ máy đã đọc (`narration.engine`, vd `"VieNeu duc-tri"`) |
| `director` | `pipeline/history-render.ts` `buildHistoryVideo` — start trước `directScript(...)`, `done`/`fail` sau `await directing` + `scenesToShots` | `Chia 412 cảnh: 180 bản đồ, 150 tranh, 78 thẻ, 4 3D` (đúng mẫu brief), `model` = `textProvider().lastModel` |
| `archivist` | `pipeline/history-render.ts` `renderAllScenes` (helper mới, gọi từ `buildHistoryVideo`) — start trước `pool(...)`, `done`/`fail` sau khi gom `images` | `113 tranh Commons` |
| `image-artist` | `pipeline/history-render.ts` `renderAllScenes` — cùng chỗ với archivist | `Vẽ 37 tranh (grok-2-image 31, gpt-image-1 6), 113 tranh Commons` (đúng mẫu brief), `model` = AI đầu tiên trong danh sách |
| `character` | `pipeline/history-render.ts` `realRenderers` → `infantrySprite` (memoize, vẽ 1 lần/video) — start/done/fail ngay trong closure | `Vẽ lính giấy: <side>` |
| `post-supervisor` | `pipeline/history-render.ts` `assembleHistoryVideo` (helper mới) — start trước ghép body/subs/mix/coldopen, `done` sau `keepVideo`, `fail` nếu lỗi giữa đường | `Ghép 412 cảnh, video 1820 giây` (+ `— N lỗi QC` nếu QC trượt) |
| `writer` | `pipeline/history-script.ts` `writeHistoryScript` — start trước loop `writeChapterStep`, `done` sau lượt "finish" hoặc khi fact-check trượt (viết xong, chờ sửa) | `Viết 8200 từ` / `Viết xong — chờ sửa sau soát sự thật` |
| `fact-checker` | `pipeline/history-script.ts` `writeHistoryScript` — cùng chỗ với writer; `done` khi soát đạt, `returned(message)` khi `FactCheckFailedError` | `Soát sự thật đạt — không có lỗi sự thật` / `returned`: trích message lỗi sự thật |
| `seo` | `pipeline/history-script.ts` `resolveHistoryMeta` — chỉ start khi sinh meta MỚI (bỏ qua khi `existing.title` đã có, giữ hành vi cũ không gọi AI lại) | `Tiêu đề: <title đã chọn>` |
| `graphic` | `pipeline/history-script.ts` `finishHistoryVideo` — quanh lệnh `thumbnail(...)` | `Thumbnail từ ảnh tư liệu` / `Thumbnail AI vẽ (không có ảnh tư liệu)` |
| `channel-manager` | `pipeline/youtube.ts` `publishToYoutube` — start ngay sau `track.start("youtube", ...)`, `done` ở nhánh thành công, `fail` ở catch chung. Một chỗ sửa áp dụng cho MỌI nơi gọi `publishToYoutube` (history-script.ts, render.ts, compile.ts, publish.ts, replace-youtube.ts) | `Đã lên lịch đăng: youtu.be/<id> + Short` |

`script-editor` (polishOpening, `src/lib/story/editor.ts`): **chưa gắn** — xem concern.

## File đã sửa + lý do

- `pipeline/history-render.ts` — gắn voice/director/archivist/image-artist/character/post-supervisor;
  tách `buildHistoryVideo` thành 2 helper (`renderAllScenes`, `assembleHistoryVideo`) để không vượt
  ngưỡng `STRUCT-FN-LEN`; export `buildHistoryVideo` + thêm `recorder`/`renderers` tiêm được trên
  `HistoryBuild` để test không cần DB/ffmpeg thật; `narrateHistory` trả thêm `engine` (tên bộ máy đã đọc).
- `pipeline/history-render.test.ts` — thêm mock cho các module I/O (`@/db`, `./release`, `./ffmpeg`,
  `./tts-narrators`, `@/lib/story/geocode`, `./history-coldopen`, `@/lib/ai`, `@/lib/story/storyboard`,
  `./render`) + 2 test case theo đúng Step 1 của brief.
- `pipeline/history-script.ts` — gắn writer/fact-checker (`writeHistoryScript`), seo
  (`resolveHistoryMeta`), graphic (`finishHistoryVideo`); thêm `CrewRecorder`/`CrewJobCtx` import
  + `recorder`/`runUrl()` module-level (theo đúng pattern `runUrl()` đã có ở history-render.ts).
- `pipeline/youtube.ts` — gắn channel-manager trong `publishToYoutube` (một chỗ, dùng chung mọi
  pipeline gọi hàm này).
- `pipeline/scene-art.ts` — `ArtImage` thêm field optional `model?: string` (AI đã vẽ, chỉ có khi
  `synthetic`), additive — không phá chỗ nào đang dùng `ArtImage`.

## Test đã chạy

```
node node_modules/vitest/vitest.mjs run pipeline/history-render.test.ts
  → 16 passed

node node_modules/vitest/vitest.mjs run   (toàn repo)
  → 127 passed | 1 failed (pipeline/three-render.test.ts — lỗi môi trường
    sẵn có "Cannot find package 'esbuild'"/"playwright-core", KHÔNG liên
    quan task này, không chạm file nào của task)
  → 1249 tests passed
```

Lệnh `tsc --noEmit` trên các file đã sửa: 0 lỗi (các lỗi còn lại trong repo là lỗi sẵn có
`three-render.ts`, `RouteContext`/`PageProps` — đúng như common-context đã ghi chú).

## Clean-scan + lint (bằng chứng thật)

```
$ bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:467: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
════════════════════════════════════════════
Kết quả: 0 blocking · 1 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

0 blocking. 1 cảnh báo DUP-SYMBOL còn lại dù đã đặt `clean-scan-allow` ngay trên dòng khai báo —
lý do thật (không phải nhân bản): `history-script.ts`'s `buildHistoryVideo(videoId)` là entrypoint
CLI gọi `renderVideo`; `history-render.ts`'s `buildHistoryVideo({videoId, chapter, dir, track, …})`
là bước dựng NỘI BỘ của `renderHistoryVideo` trong cùng file, **đã tồn tại từ trước task này** với
đúng tên đó — chỉ mới `export` ra để test tiêm `recorder`/`renderers` giả (trước đây không export
nên scan không soi tới). Không đổi tên vì brief/test literal dùng tên này.

```
$ node node_modules/eslint/bin/eslint.js pipeline/history-render.ts pipeline/history-render.test.ts \
    pipeline/history-script.ts pipeline/youtube.ts pipeline/scene-art.ts
(không có output — 0 lỗi/cảnh báo)
```

## Bằng chứng clean code (`file:symbol`)

- `pipeline/history-render.ts:renderAllScenes` — input `RenderScenesInput` (typed param object,
  7 field business), output `{ sceneFiles, images }`; trách nhiệm RÕ MỘT việc (dựng + ghi
  archivist/image-artist), tách ra khỏi `buildHistoryVideo` đúng lúc hàm chính vượt ngưỡng
  `STRUCT-FN-LEN` (123 dòng logic → sau tách còn trong ngưỡng).
- `pipeline/history-render.ts:assembleHistoryVideo` — cùng mẫu: input `AssembleVideoInput`, output
  `{ file, measured, problems }`, không ném lỗi QC (chỉ trả `problems`) — giữ đúng hợp đồng cũ
  (bên gọi `buildHistoryVideo` tự quyết định `throw HistoryQcError`).
- `pipeline/history-render.ts:artBreakdown`, `shotKindBreakdown` — pure function, predicate rõ
  (`i.synthetic`), không I/O, không side effect — đúng khuôn "policy nhỏ" theo
  `engineering-judgment.md` (không thêm layer, chỉ hàm thuần tính tóm tắt).
- `pipeline/youtube.ts:publishToYoutube` — thêm đúng 1 điểm start + 1 done + 1 fail, KHÔNG đổi
  logic nghiệp vụ hiện có (upload/playlist/thumbnail/short/notify) — guard `if (!v) return` giữ
  nguyên trước khi job được tạo (không log job cho video không tồn tại).
- Không thêm layer/pattern mới (không class mới, không interface mới ngoài 2 typed-param-object
  nói trên) — đúng checklist chống over-engineering.

## Giả định đã đặt

- `CrewJobCtx.seriesId` cho vai `voice`/`director`/`archivist`/`image-artist`/`post-supervisor`:
  lấy từ `chapter.seriesId` (đã có sẵn trên `HistoryChapter`).
- `model` của `image-artist` khi nhiều AI cùng vẽ trong 1 video: chọn AI đầu tiên gặp (theo thứ tự
  chèn `Map`) làm giá trị cột `model` — cột này chỉ chứa 1 chuỗi, breakdown đầy đủ nằm trong
  `summary`.
- `seo` chỉ `start`/`done` khi **sinh meta mới** (branch `historyVideoMeta`), KHÔNG log khi meta đã
  có sẵn (chủ kênh đã sửa tay/lượt trước đã sinh) — giữ đúng hành vi cũ (không gọi AI lại), và
  tránh crew_jobs đầy job "seo" rỗng cho mọi lượt `finishHistoryVideo`.

## Việc chưa làm / concern — để reviewer soi đúng chỗ

1. **`src/lib/story/editor.ts` (script-editor) — chưa gắn.** `polishOpening` (hàm thực sự chấm +
   viết lại đoạn mở đầu) được gọi từ `src/lib/story/service.ts:writeChapterStep` — file này KHÔNG
   nằm trong danh sách file được giao của brief. Gắn `script-editor` riêng trong `editor.ts` mà
   không sửa `service.ts` sẽ là code chết (không ai truyền `recorder`/`ctx` thật vào). Tạm bỏ vai
   này, chờ quyết định có mở rộng scope sang `service.ts` hay không.
2. **`pipeline/render.ts`, `pipeline/compile.ts` — chưa sửa.** Đây là pipeline kênh "chuyện đời"
   (`render.ts:renderVideo` ~354 dòng 1 hàm, `compile.ts:compileSeries`), rất tangled theo đúng cảnh
   báo của brief ("Keep each integration small... note as concern rather than restructuring").
   `channel-manager` ĐÃ được gắn gián tiếp cho các pipeline này vì cả hai đều gọi
   `publishToYoutube()` (đã sửa ở `youtube.ts`) — nhưng `graphic`/`seo`/`writer`/`director` riêng
   của luồng chuyện đời (trong `render.ts`) và `graphic`/`channel-manager` của luồng gộp nhiều
   chương (trong `compile.ts`) chưa có job riêng. Đề xuất: task riêng, nhỏ hơn, để không phải sửa
   giữa một hàm 300+ dòng đang chạy production hằng ngày.
3. Các job mới ở `history-script.ts`/`youtube.ts` (writer/fact-checker/seo/graphic/channel-manager)
   **chưa có test riêng** — chỉ xác nhận bằng đọc code + test hiện có (`history-script.test.ts`,
   vốn chỉ test pure helper, không test tích hợp các hàm này) vẫn xanh. Vai trong
   `history-render.ts` (voice/director/archivist/image-artist/post-supervisor) có test đầy đủ theo
   đúng Step 1 của brief.

(Mục 2 ở trên — `render.ts`/`compile.ts` chưa sửa — đã được xử lý ở Fix round 1 dưới đây, trừ 2 ý còn nợ
ghi lại ở cuối fix round 1.)

---

## Fix round 1 (review trên commit 5b60993) — báo cáo

Commit sửa: `43e5734 fix(crew): gắn vai chuyện đời + đóng job mồ côi + script-editor + runUrl chung`.

### 1. pipeline/render.ts (chuyện đời) + pipeline/compile.ts — gắn director/agent, voice, image-artist, graphic

- `pipeline/render.ts:renderVideo` — khai báo `crewCtx`/`openCrewJobs`/`startCrewJob`/`finishCrewJob`
  NGAY TRƯỚC `try` (gần dòng cũ ~1225, trước `try` cũ ~1239) đúng gợi ý reviewer. Gắn:
  - `director` quanh `track.start("agent", …)` / `track.finish("agent")` (dòng cũ ~1282/~1490) — summary
    `Tiêu đề: <title>; <N> cảnh (đạo diễn AI)`, `model` = `textProvider().lastModel`.
  - `voice` quanh `track.start("tts", …)` / `track.finish("tts")` (dòng cũ ~1344/~1458) — summary
    `Đọc <N> giây [+ Short]`, `model` = `ttsEngineId(engine)`.
  - `image-artist` quanh `track.start("images", …)` / `track.finish("images")` (dòng cũ ~1500/~1590) —
    summary `Vẽ <N> ảnh (<models>)`, `model` = AI đầu tiên trong `imageModels`.
  - `graphic` quanh đúng đoạn vẽ thumbnail (dòng cũ ~1575/~1590, nằm trong khoảng "images") — summary
    phân biệt thumbnail chọn từ ảnh truyện (chuyện đời có `lifeThumbs`) hay AI vẽ.
  - Catch chung cuối hàm (dòng cũ ~1637): `for (const job of openCrewJobs.values()) await job.fail(e); openCrewJobs.clear();`
    chạy TRƯỚC các việc dọn dẹp khác — không job nào bị bỏ sót "running" nếu lỗi rơi giữa 2 giai đoạn.
  - KHÔNG gắn ở `renderInternalChapter` (dòng ~1107, nhánh `episodeChapters > 0`) — reviewer chỉ chỉ định
    dòng của luồng chính; nhánh kia là hàm khác, để task sau nếu cần.
- `pipeline/compile.ts:compileSeries` — gắn `graphic` quanh `makeThumbnail(...)` (nhánh KHÔNG phải tập,
  dòng cũ ~330) — `makeThumbnail` không bao giờ `throw` (tự bắt lỗi nội bộ) nên không cần try/catch riêng.
  `channel-manager` cho cả `render.ts` và `compile.ts` ĐÃ có sẵn từ round 0 (gắn một lần trong
  `publishToYoutube` ở `pipeline/youtube.ts`, dùng chung cho mọi nơi gọi).

### 2. pipeline/history-render.ts — director job mồ côi khi voice hỏng

`directorJob` mở song song với bước TTS (chạy nền cùng `narrateHistory`) nhưng chỉ `done()`/`fail()` ở
nhánh `scenes = await directing` — nếu `narrateHistory` ném lỗi TRƯỚC khi chạy tới nhánh đó, `directorJob`
không bao giờ được đóng (kẹt `running` vĩnh viễn trong `crew_jobs`). Sửa: trong catch của `voiceJob`, gọi
thêm `await directorJob.fail(e)` trước khi rethrow — tại điểm đó `directorJob` luôn chắc chắn còn mở (code
chỉ `await directing` ở dòng SAU, không bao giờ chạy tới nếu nhánh này đã throw).

Test mới (`pipeline/history-render.test.ts`): "giọng đọc hỏng → job director (đang chạy song song) cũng
ghi fail, không kẹt 'running' mãi" — mock `narrate` (từ `./render`) `mockRejectedValueOnce`, assert cả
`voice` và `director` đều `.fail(boom)`, `director.done` KHÔNG được gọi, và không job nào khác (archivist…)
được mở.

### 3. src/lib/story/service.ts — gắn script-editor tại đúng chỗ polishOpening() chạy

`writeChapterStep` thêm tham số thứ 3 `recorder: CrewRecorder = new CrewRecorder()` (optional, không đổi
chữ ký với bên gọi cũ — `pipeline/daily.ts`, `pipeline/history-script.ts`, `src/app/actions.ts` đều gọi
2 tham số, không cần sửa). Gắn job `script-editor` quanh lệnh `polishOpening(...)` trong nhánh
`mode === "start" && shouldPolishOpening()` (chỗ DUY NHẤT thật sự chạy biên tập mở đầu — Task 3 round 0 đã
bỏ qua vai này vì tưởng phải sửa `history-script.ts`, nhưng lệnh gọi thật nằm ở đây):
- `polishOpening` ném lỗi (chỉ `QuotaExhaustedError`) → `scriptEditorJob.fail(e)`, rethrow.
- Có `warning` (chưa đạt hết các luật sau tối đa 2 lần viết lại) → `scriptEditorJob.returned(warning)`.
- Đạt (không `warning`) → `scriptEditorJob.done({ summary: … })`, phân biệt "đạt ngay" / "đạt sau viết lại".

`CrewRecorder` đã tự nuốt lỗi DB (chỉ `console.warn`, không ném) nên chạy trên Vercel (server action) vẫn
an toàn — khớp yêu cầu "crew writes only warn".

Chưa có test riêng cho nhánh này: `writeChapterStep` KHÔNG có test tích hợp nào từ trước (0 file test
import `service.ts`), viết test mới cần mock DB/AI/dossier/fact-check ở quy mô tương đương
`history-render.test.ts` — ghi nhận là việc còn nợ, không mở rộng thêm trong fix round này.

### 4. Dùng chung runUrl()

Thêm `export const runUrl = (): string | undefined => …` vào `pipeline/crew.ts`. Xoá 3 bản sao cục bộ ở
`pipeline/history-render.ts`, `pipeline/history-script.ts`, `pipeline/youtube.ts`; tái dùng (đổi tên import
thành `runUrl as crewRunUrl` ở `render.ts` vì file đã có biến local `runUrl: string | null` riêng) ở
`pipeline/render.ts` và `pipeline/compile.ts`. Giữ đúng hành vi cũ ở các chỗ ghi `videos.runUrl` (cột
nullable) bằng `runUrl() ?? null` — không đổi `undefined` thành `null` một cách ngầm định qua Drizzle.

### Test đã chạy lại

Lệnh: `node node_modules/vitest/vitest.mjs run pipeline/history-render.test.ts`
Kết quả: 17 passed (16 cũ + 1 test mới cho fix #2).

Lệnh: `node node_modules/vitest/vitest.mjs run` (toàn repo)
Kết quả: 127 passed | 1 failed (pipeline/three-render.test.ts — lỗi môi trường sẵn có, "Cannot find
package 'esbuild'"/"playwright-core", không liên quan task này). 1250 tests passed (1249 trước đó + 1
test mới).

Lệnh: `node node_modules/typescript/bin/tsc --noEmit -p .` rồi lọc theo tên file đã sửa (render.ts,
compile.ts, history-render.ts, history-script.ts, youtube.ts, crew.ts, service.ts) — 0 dòng khớp, 0 lỗi.
Các lỗi còn lại trong output toàn repo là `three-render.ts` + `RouteContext`/`PageProps` (lỗi môi trường
có sẵn, đã ghi ở round 0).

Lệnh: `node node_modules/eslint/bin/eslint.js pipeline/render.ts pipeline/compile.ts
pipeline/history-render.ts pipeline/history-render.test.ts pipeline/history-script.ts pipeline/youtube.ts
pipeline/scene-art.ts pipeline/crew.ts src/lib/story/service.ts` — không có output, 0 lỗi/cảnh báo.

### clean-scan.sh --branch

Lượt đầu (trước khi sửa tên biến) ra 2 blocking:
- `pipeline/render.ts:1232,1237` — biến `handle` khớp blacklist NAME-JUNK → đổi tên thành `job`.
- `pipeline/compile.ts:178` — `compileSeries` có 135 dòng logic (ngưỡng 80); hàm điều phối có từ trước
  (đã ~132 dòng trước khi task này thêm 3 dòng ghi crew_jobs) — thêm `clean-scan-allow` trên dòng khai báo,
  cùng mẫu với `renderVideo` ở `render.ts` đã có từ trước.

Sau khi sửa — kết quả cuối:

Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit).
Còn 1 cảnh báo (không chặn): DUP-SYMBOL `buildHistoryVideo` — giống round 0, đã giải thích ở trên (2 hàm
khác lớp, cùng tên có từ trước, chỉ mới export để test). Kết quả: 0 blocking · 1 cảnh báo — CLEAN SCAN
xanh.

### Còn nợ sau fix round 1

- `src/lib/story/service.ts:writeChapterStep` chưa có test tích hợp cho `script-editor` (xem mục 3) —
  không có test cũ nào để đối chiếu "không vỡ", chỉ xác nhận qua tsc/eslint/đọc code.
- `pipeline/render.ts:renderInternalChapter` (nhánh `episodeChapters > 0`, dòng ~1107) chưa gắn — reviewer
  không chỉ định dòng này, và nó là một hàm độc lập khác `renderVideo`.
- `pipeline/compile.ts` nhánh "tập/episode" (`buildEpisodeContent`, dòng ~236) có thumbnail riêng
  (trong `episode.ts`, không phải `compile.ts`) — chưa gắn `graphic` cho nhánh đó; reviewer chỉ chỉ định
  dòng ~330 (nhánh bản gộp thường, không phải tập).
