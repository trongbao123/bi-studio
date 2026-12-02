# Task 9 report — Gemini xem video (QC AI theo cửa sổ)

## Commit
`3edf96b feat(qc): Gemini xem video theo cửa sổ (CLI gói Pro → API)` — 7 file, worktree `C:/Users/admin/ma-ton-studio-feat-CREW` (branch `feat-CREW`).

## Files đã sửa/tạo
- `src/lib/ai/gemini-video.ts` (mới) — `qcWindows`, `reviewVideoWindow`, prompt tiếng Việt chấm 8 tiêu chí, hai route mặc định (`defaultGeminiCli` dùng `CliProvider` + `@<path>`; `defaultGeminiApi` dùng Files API SDK `@google/genai`: upload → poll ACTIVE → `generateContent` với `PartMediaResolutionLevel.MEDIA_RESOLUTION_LOW` → xoá file).
- `src/lib/ai/gemini-video.test.ts` (mới) — test `qcWindows` (phủ kín/không trùng/chia hết/cửa sổ tuỳ chỉnh) + `reviewVideoWindow` (cộng `window.from`, kẹp điểm, tiêu chí thiếu → null, route 1 ném → route 2, mọi route quota → `QuotaExhaustedError`, issue criterion lạ/mốc không phải số bị bỏ không ném).
- `src/lib/ai/cli.ts` (sửa) — thêm hàm thuần `attachFileReference(kind, prompt, file)` (gắn `@<path>` vào đầu prompt, chỉ `gemini` CLI đọc được); `CliProvider.generateText`/`generateJson` nhận thêm tham số tuỳ chọn `file` và truyền qua `attachFileReference` trước khi build lệnh — đáp ứng "gemini-cli nhận file" trong brief.
- `src/lib/ai/cli.test.ts` (sửa) — thêm `describe("attachFileReference")`: gemini-cli gắn `@path`, claude/codex và khi không có file thì giữ prompt như cũ.
- `src/lib/crew/qc-types.ts` (sửa) — thêm `QC_CRITERIA` (mảng 8 tiêu chí, runtime) và `QcWindowVerdict = { scores; issues }` theo đúng brief.
- `pipeline/qc-proxy.ts` (mới) — `makeProxy(file, out, window: QcWindow)`: cắt `[from,to]` (seek sau `-i` để chính xác tới khung hình), scale 480p, audio AAC 64k, output mp4.
- `pipeline/qc-proxy.test.ts` (mới) — dựng clip nguồn 20s (màu + sine) bằng ffmpeg thật, kiểm `makeProxy` cắt đúng độ dài, hạ đúng 480p (ffprobe qua `streamSignature`), còn luồng audio; test cửa sổ cuối (to = hết video).

## Test
```
node node_modules/vitest/vitest.mjs run src/lib/ai/gemini-video.test.ts src/lib/ai/cli.test.ts pipeline/qc-proxy.test.ts
```
→ **3 test files, 23 tests PASS** (9 gemini-video + 12 cli + 2 qc-proxy — `qc-proxy.test.ts` dùng ffmpeg thật có sẵn trên máy, không mock).

```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "gemini-video|lib/ai/cli|qc-types|qc-proxy"
```
→ không có output (sạch; lỗi tsc còn lại trong repo thuộc file khác, không liên quan — theo `common-context.md`).

```
node node_modules/eslint/bin/eslint.js src/lib/ai/gemini-video.ts src/lib/ai/gemini-video.test.ts src/lib/ai/cli.ts src/lib/ai/cli.test.ts src/lib/crew/qc-types.ts pipeline/qc-proxy.ts pipeline/qc-proxy.test.ts
```
→ không có output (sạch).

## clean-scan.sh --branch (sau khi sửa theo cảnh báo lần đầu)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:477: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
2 cảnh báo còn lại nằm ở `pipeline/history-render.ts` và `pipeline/history-transitions.ts` — KHÔNG phải file Task 9 (thuộc việc khác đang chạy đồng thời trong worktree), không sửa theo chỉ dẫn CONCURRENCY. 0 blocking trên code Task 9.

Trong lúc sửa, đã tự fix 2 vòng vi phạm trên chính file Task 9 trước khi tới trạng thái trên:
- `NAME-JUNK` (danh từ chung trong khối dài): `item`→`rawIssue`, `input`→`review`, `result`→`generated`.
- `PARAM-INLINE-TYPE`: `makeProxy`/`reviewVideoWindow` đổi tham số object inline ẩn danh → `QcWindow` (tái dùng) / `ReviewVideoWindowParams` (type mới, đặt cạnh `VideoReviewInput`).
- `MAGIC-NUMBER`: `100`/`0` trong `clampScore` → hằng `SCORE_MIN`/`SCORE_MAX`.
- Cảnh báo `With`: `promptWithFile` → đổi tên `attachFileReference`.

## Bằng chứng clean code (file:symbol)
- `src/lib/ai/gemini-video.ts:qcWindows` — hàm thuần, 1 trách nhiệm (chia cửa sổ), input/output rõ, không I/O.
- `src/lib/ai/gemini-video.ts:reviewVideoWindow` — policy orchestration: nhận `ReviewVideoWindowParams` (typed object, không inline), `deps: GeminiVideoDeps = DEFAULT_DEPS` tiêm được cho test (không gọi mạng/CLI thật trong test), early-return khi route thành công, không ternary lồng — guard rõ (`chain.length`, `quotaCount === chain.length`). Đối chiếu exemplar `RouterProvider.run` ở `src/lib/ai/index.ts` (cùng pattern: thử lần lượt route, đếm quota, `QuotaExhaustedError` khi tất cả hết lượt).
- `src/lib/ai/gemini-video.ts:toVerdict/scoresOf/issueOf/issuesOf` — tách rời theo từng bước biến đổi dữ liệu (map/filter/clamp), mỗi hàm 1 việc, không nested ternary; `issueOf` trả `null` để `issuesOf` filter bỏ (không ném khi AI bịa criterion/mốc NaN).
- `src/lib/ai/cli.ts:attachFileReference` — hàm thuần (test trực tiếp ở `cli.test.ts`, không cần spawn tiến trình như `CliProvider.generateText`), tách khỏi effect để giữ `CliProvider` dễ test theo đúng pattern có sẵn của file (buildCommand/parseOutput/classify đều thuần).
- `pipeline/qc-proxy.ts:makeProxy` — 1 lệnh ffmpeg, hằng có tên (`PROXY_HEIGHT`, `AUDIO_BITRATE`, `VIDEO_PRESET`, `VIDEO_CRF`) thay số/chuỗi trần, tái dùng type `QcWindow` từ `gemini-video.ts` thay vì định nghĩa type cục bộ trùng lặp.
- Không áp dụng RV-POLICY-SHAPE kiểu "guard sớm nhiều nhánh" cho `makeProxy` vì hàm chỉ gọi 1 lệnh ffmpeg, không có quyết định rẽ nhánh.

## Việc còn nợ / giả định
- **Spike Step 1 (brief) CHƯA chạy**: chủ kênh chưa mua gói Google AI Pro (dự định 1/12/2026 theo spec) nên không đăng nhập `gemini` CLI thật được trên máy nhà để thử đọc video `@clip.mp4` — đúng theo Ruling của agent điều phối (không tự đăng nhập). Route CLI đã viết (`defaultGeminiCli` + `attachFileReference`) theo đúng mô tả spec §8.2 nhưng CHƯA được xác minh bằng CLI thật; khi route đó chạy thật mà không có `GEMINI_OAUTH_CREDS`, nó tự ném lỗi thường (không phải quota) → `reviewVideoWindow` tự chuyển sang route `gemini` API, không chặn pipeline.
- **Giả định về cách Gemini CLI đọc file `@<path>`**: gắn tham chiếu vào đầu nội dung gửi qua stdin (cùng dòng với prompt chính), dựa trên quy ước hiện có của `buildCommand` (prompt thật đi qua stdin, `-p` chỉ là câu lệnh cố định "Thực hiện đúng yêu cầu ở trên."). Giả định: Gemini CLI (`--skip-trust`, `GEMINI_CLI_TRUST_WORKSPACE=true`) cho phép đọc file theo đường dẫn tuyệt đối nằm NGOÀI thư mục tạm `home`/`work` — chưa kiểm chứng (phụ thuộc trực tiếp vào spike Step 1 còn nợ).
- **Model Gemini API cho xem video**: dùng fallback `DEFAULT_GEMINI_VIDEO_MODEL = "gemini-3.8-flash"` khi `route.model` rỗng — chưa xác nhận model này hỗ trợ input video + `mediaResolution` trên phiên bản API hiện dùng (SDK `@google/genai@2.32.0` có hỗ trợ kiểu trong `.d.ts`, nhưng chưa gọi API thật trong task này — theo đúng constraint "không gọi AI thật trong test").
- Chưa đấu nối `reviewVideoWindow`/`makeProxy` vào `pipeline/qc.ts` hay `pipeline/qc-machine.ts` — nằm ngoài phạm vi Task 9 (thuộc Task 10/11 hoặc agent Task 8 đang làm `pipeline/qc-machine.ts` cùng worktree), không chạm theo đúng CONCURRENCY note.

---

## Fix round 1 (review blocked `3edf96b`)

Commit fix: `d2c83a3 fix(qc): round-1 review fixes cho QC AI xem video (Task 9)` — 5 file (`pipeline/qc-machine.ts` của Task 8 KHÔNG đụng, để unstaged đúng CONCURRENCY).

### Đã sửa theo từng điểm review
1. **`pipeline/qc-proxy.ts`**: thêm `-vf scale=-2:480,fps=1` (1 khung/giây, KHÔNG đổi tốc độ phát — chỉ giảm số khung lưu) + giữ audio AAC 64k như cũ.
2. **`pipeline/qc-proxy.ts`**: `-ss <from>` chuyển ra TRƯỚC `-i`, `-t <to-from>` (thay `-to`) — vẫn chính xác vì lệnh có re-encode (ffmpeg seek tới keyframe gần nhất trước `-ss` rồi giải mã chính xác tới đúng mốc); nhanh hơn seek sau `-i` trên video 45–90+ phút (không giải mã lại từ đầu mỗi cửa sổ). Test `qc-proxy.test.ts` xác nhận `duration` vẫn đúng ±0.5s và `r_frame_rate = "1/1"` qua `streamSignature`.
3. **`gemini-video.ts:issueOf`**: `at` ngoài `[0, windowLen]` (`windowLen = window.to - window.from`) → BỎ cả issue (test: `at=700` trong cửa sổ 600s → `issues: []`). `until` kẹp hai chiều vào `[at, windowLen]` (`Math.min(windowLen, Math.max(at, until))`); sau kẹp vẫn kiểm `until < at` như bất biến phòng thủ (không xảy ra với công thức trên, chỉ đề phòng đổi công thức sau). **Lựa chọn đã chốt cho ca `{at:50, until:10}`**: GIỮ issue, kẹp `until` lên thành `50` (bằng `at`) — coi `until < at` là Gemini ghi nhầm chiều chứ không phải issue vô nghĩa cần loại; một issue dài 0 giây vẫn định vị đúng mốc lỗi (`at`) có ích hơn mất hẳn thông tin. Ghi lại lựa chọn này trong TSDoc của `issueOf` để reviewer sau không cần đoán lại. Test riêng cho cả hai nhánh (bỏ issue ngoài cửa sổ / kẹp `until`).
4. **Quota API + CLI "chưa sẵn sàng"**:
   - `classifyGeminiApiError(e)` (export mới, test riêng): regex `\b429\b|RESOURCE_EXHAUSTED|quota exceeded` → `QuotaExhaustedError`; lỗi khác giữ nguyên nguyên bản (không viết lại message/stack). `defaultGeminiApi` bọc toàn bộ thân (`upload` → `waitForActiveFile` → `generateContent`) trong `try` và áp `classifyGeminiApiError` ở `catch`.
   - `RouteUnavailableError` (export mới, kế thừa `Error`): `defaultGeminiCli` ném khi `!cliReady("gemini")` hoặc thiếu `GEMINI_OAUTH_CREDS`; `defaultGeminiApi` ném khi thiếu `GEMINI_API_KEY`.
   - `reviewVideoWindow`: tách biến đếm `attempted` (route đã thử THẬT, không gồm `RouteUnavailableError`) khỏi `quotaCount`; chỉ ném `QuotaExhaustedError` khi `attempted > 0 && quotaCount === attempted`. Route `RouteUnavailableError` bị `continue` lặng lẽ, không cộng vào `attempted`/`quotaCount`.
   - Test: (a) `geminiCli: defaultGeminiCli` thật (máy test không có CLI/chưa đăng nhập → tự `RouteUnavailableError`) + `geminiApi` giả ném `QuotaExhaustedError` → `reviewVideoWindow` vẫn ném `QuotaExhaustedError` (chỉ 1 route thật sự được thử, và route đó hết quota). (b) cả hai route đều `RouteUnavailableError` (xoá cả `GEMINI_OAUTH_CREDS`/`GEMINI_API_KEY`) → ném `RouteUnavailableError`, KHÔNG phải `QuotaExhaustedError` (đúng ý "chưa có route nào thử được thì không thể coi là hết quota"). (c) `classifyGeminiApiError` unit test riêng cho 429/RESOURCE_EXHAUSTED và lỗi khác.
5. **Shape check (`QcShapeError`, export mới, kế thừa `Error`)**: `assertValidShape(raw, scores, issues)` ném khi (a) `raw` không phải plain object (loại cả mảng `[]`/`null`) hoặc `raw.scores` không phải plain object, HOẶC (b) mọi điểm đều `null` VÀ `issues` rỗng sau khi đã lọc — cả hai coi là Gemini trả rác, không phải verdict hợp lệ "toàn cảnh N/A". Test đúng 3 ca coordinator đưa: `[]`, `{}`, `{"result":1}` → cả 3 ném `QcShapeError` (không phải `QuotaExhaustedError`). **Phải sửa lại test cũ** "tiêu chí thiếu trong JSON trả về → null" (trước dùng `{scores:{}, issues:[]}` — đúng ca rơi vào `QcShapeError` mới) → đổi thành `{scores:{visualMatch:80}, issues:[]}` để test đúng ý gốc "một vài tiêu chí thiếu, số khác có giá trị" mà không đụng ca rỗng toàn bộ.

### Minor
- `waitForActiveFile`: trần `TEN_MINUTES_MS` (600_000, hằng có tên+TSDoc) thay 60s cũ, backoff tăng dần `2s → ×2 → trần 15s` mỗi lần poll chưa `ACTIVE`.
- `generateContent` nhận `config.abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS)` (SDK `@google/genai` hỗ trợ `abortSignal` trong `GenerateContentConfig`, đã kiểm `.d.ts`).
- `defaultGeminiApi`: `upload` nằm trong `try`, biến `uploadedName` khai ngoài try — `finally` chỉ gọi `files.delete` khi đã có tên (không rò file dù lỗi ở bước nào sau upload).
- Model mặc định: `DEFAULT_GEMINI_VIDEO_MODEL = process.env.GEMINI_VIDEO_MODEL || GEMINI_QUALITY[0]` — export thêm `GEMINI_QUALITY` từ `src/lib/ai/index.ts` (trước đó là const nội bộ không export; chỉ thêm `export`, không đổi giá trị/logic) thay vì tự đặt tên model cứng riêng cho QC.
- **CLI route `--include-directories` / copy file vào work dir: CHƯA làm.** `attachFileReference` (cli.ts) vẫn gắn `@<path tuyệt đối>` thẳng vào prompt qua stdin, không quote đường dẫn, không thêm `--include-directories` hay copy file vào `home/work`. Lý do: route này vẫn hoàn toàn chưa xác minh được bằng CLI thật (spike Step 1 còn nợ — chủ kênh chưa mua gói Google AI Pro) nên chưa biết CLI thật cần cú pháp nào (có đọc được đường dẫn tuyệt đối ngoài workspace không, có cần quote khi path có khoảng trắng không). Ghi nợ lại rõ ở đây để không bị quên khi gói Pro có — việc này nên làm NGAY LÚC chạy spike Step 1 (test thật bằng CLI thật), làm mù trước dễ sai mà không ai phát hiện được tới khi CLI chạy thật.

### Test / tsc / lint / clean-scan sau fix
```
node node_modules/vitest/vitest.mjs run src/lib/ai/gemini-video.test.ts src/lib/ai/cli.test.ts pipeline/qc-proxy.test.ts src/lib/ai/index.test.ts
```
→ **4 test files, 33 tests PASS** (16 gemini-video + 12 cli + 2 qc-proxy + 3 index.test.ts không đổi nhưng chạy lại để chắc `export GEMINI_QUALITY` không vỡ gì).

```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "gemini-video|lib/ai/cli|lib/ai/index|qc-types|qc-proxy"
```
→ không có output (sạch).

```
node node_modules/eslint/bin/eslint.js src/lib/ai/gemini-video.ts src/lib/ai/gemini-video.test.ts src/lib/ai/cli.ts src/lib/ai/cli.test.ts src/lib/ai/index.ts src/lib/crew/qc-types.ts pipeline/qc-proxy.ts pipeline/qc-proxy.test.ts
```
→ không có output (sạch).

```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
```
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:477: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking; 2 cảnh báo còn lại nằm ở `pipeline/history-render.ts`/`pipeline/history-transitions.ts` — KHÔNG phải file Task 9, thuộc việc khác đang chạy đồng thời.

### Việc còn nợ sau fix round 1 (bổ sung)
- CLI route vẫn chưa gắn `--include-directories`/copy file/quote path — xem mục Minor trên; cần làm cùng lúc với spike Step 1 khi có CLI thật để kiểm chứng đúng.
- `GEMINI_API_KEY` thiếu giờ cũng ném `RouteUnavailableError` (trước đó là `Error` thường) — mở rộng hợp lý ngoài yêu cầu gốc của review (chỉ nói CLI) để đối xứng hành vi "route chưa cấu hình xong" giữa hai route; cờ này để reviewer soi lại nếu muốn tách riêng.

