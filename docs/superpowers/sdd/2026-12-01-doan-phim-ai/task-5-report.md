# Task 5 — Film Editor: báo cáo

## Files

- `src/lib/crew/qc-types.ts` (mới) — `QcCriterion`, `QcIssue` (Task 9/10/11 import từ đây; chưa có vai QC thật nên chốt kiểu trước theo brief).
- `src/lib/crew/prompts/film-editor.ts` (mới) — prompt + schema Film Editor:
  - `filmEditorFragmentSchema` (shots/music/sfx, tái dùng `edlSchema.shape.*` — không định nghĩa lại).
  - `filmEditorFinalSchema` (coldOpen + notes, lượt cuối).
  - `filmEditorPatchSchema` (shots, vòng sửa).
  - `filmEditorWindowPrompt`, `filmEditorColdOpenPrompt`, `filmEditorPatchPrompt` — tiếng Việt, kéo biên phong cách từ `CHANNEL_STYLE[channel]` (không chép tay số liệu), `lessons` truyền verbatim, luôn nhắc KHÔNG đổi lời kể/mốc giây.
- `pipeline/crew/film-editor.ts` (mới) — `editWindows`, `runFilmEditor`, `patchEdl` theo đúng chữ ký brief.
- `pipeline/crew/film-editor.test.ts` (mới) — TDD, 5 case theo Step 1 của brief.

## Thiết kế chính

- `editWindows(shots, windowSeconds=600, context=30)`: đóng cửa sổ ngay khi shot đang xét đẩy độ dài cửa sổ ≥ `windowSeconds` (không cắt giữa shot); phần dư cuối < `context` giây thì nhập vào cửa sổ trước (tránh cửa sổ cuối vài giây không đủ ngữ cảnh) — dùng thật tham số `context`, không phải stub rỗng.
- `runFilmEditor`: mỗi cửa sổ 1 lượt AI (chỉ xin fragment đúng shot của cửa sổ, shot lân cận ±30s chỉ đọc làm ngữ cảnh) → lượt cuối riêng xin `coldOpen`/`notes` dựa trên tóm tắt toàn video → gộp raw (shots/music/sfx concat theo cửa sổ, coldOpen/notes từ lượt cuối) → một lượt `clampEdl` duy nhất để kẹp toàn cục (đúng quyết định "nối liền rồi để `clampEdl` fix overlaps/gaps"). Cửa sổ nào AI lỗi (bất kỳ lỗi, gồm `QuotaExhaustedError`) → dùng đúng phần `defaultEdl` của cửa sổ đó, ghi 1 dòng vào `fixes`, không ném — nên "mọi cửa sổ lỗi" tự nhiên cho kết quả bằng `defaultEdl` toàn bộ, không cần nhánh riêng.
- `patchEdl`: suy shot cần sửa từ `issue.shotIds` (nếu QC định vị được) hoặc từ shot đạo diễn chạm `[at, until)`; chỉ gọi AI cho đúng các shot đó, kẹp bằng `clampEdlShots` (tái dùng từ `edl-clamp.ts`), rồi `edl.shots.map(shot => clampedById.get(shot.shotId) ?? shot)` — shot không bị nêu giữ **đúng tham chiếu cũ** (test `toBe`).
- `recorder?: CrewJobHandle` trong `RunFilmEditorInput` nhận nhưng không gọi trong hàm này (TSDoc ghi rõ lý do: đóng lượt `crew_jobs` là việc của nơi gọi — Post Supervisor — vì `done/fail/...` chỉ đóng được một lần).

## Test

Lệnh: `node node_modules/vitest/vitest.mjs run pipeline/crew/film-editor.test.ts`

```
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

5 case đúng Step 1 brief: `editWindows` 5400s/4s-shot → 9 cửa sổ không trùng/thiếu, cửa sổ cuối = tổng; `runFilmEditor` mọi cửa sổ thành công → gộp đúng thứ tự + nhạc nối liền; cửa sổ 3 lỗi → dùng `defaultEdl` cho đúng shot đó, `fixes` ghi rõ; mọi cửa sổ (+ lượt cuối) `QuotaExhaustedError` → bằng `defaultEdl(shots, channel)` toàn bộ, không ném; `patchEdl` chỉ đổi shot nêu trong issue, shot khác giữ tham chiếu cũ (`toBe`).

Chạy lại cả thư mục liên quan để không phá test cũ:
`node node_modules/vitest/vitest.mjs run src/lib/crew pipeline/crew` → **56 passed (56)**.

## Typecheck & lint

```
$ node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "film-editor|qc-types"
(không có output — sạch)

$ node node_modules/eslint/bin/eslint.js pipeline/crew/film-editor.ts pipeline/crew/film-editor.test.ts src/lib/crew/prompts/film-editor.ts src/lib/crew/qc-types.ts
(không có output — sạch)
```

## Clean-scan (bắt buộc)

```
$ bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:463: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
════════════════════════════════════════════
Kết quả: 0 blocking · 1 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

0 blocking. 1 cảnh báo (`pipeline/history-render.ts`) **không liên quan Task 5** — file/symbol có từ trước, không phải do commit này đụng tới (`git show --stat` của commit chỉ gồm 4 file mới của Task 5).

## Bằng chứng clean code (`file:symbol`)

- `pipeline/crew/film-editor.ts:editWindows` — input/output rõ (`DirectorShot[]` → `FilmEditorWindow[]`), guard `shotIds.length === 0` early-return, một trách nhiệm (chia cửa sổ), không ternary lồng, không magic number trần (hằng `FILM_EDITOR_WINDOW_SECONDS`/`FILM_EDITOR_CONTEXT_SECONDS` đặt tên).
- `pipeline/crew/film-editor.ts:runWindow` — tách khỏi `runFilmEditor` để hàm chính không vượt ngưỡng dòng; input là object đặt tên (không inline ẩn danh), trách nhiệm đơn: 1 cửa sổ → fragment hoặc fallback.
- `pipeline/crew/film-editor.ts:patchEdl` — early return khi `affectedIds.size === 0`; dùng lại `clampEdlShots`/`defaultEdl` có sẵn (không viết lại kẹp), merge giữ tham chiếu đúng yêu cầu.
- `src/lib/crew/prompts/film-editor.ts:styleRules` — đọc trực tiếp `CHANNEL_STYLE[channel]`, không chép số liệu tay (đổi hằng ở `channel-style.ts` thì prompt tự theo) — đối chiếu exemplar `life-director.ts` (prompt builder thuần, trả `{system, prompt}`).
- Mọi tham số nghiệp vụ ≥2 đều gói object có tên (`FilmEditorWindowInput`, `RunFilmEditorInput`, `PatchEdlInput`…), không positional/boolean soup.
- `find-reuse.sh` không chạy được trong môi trường này (không có trong PATH bash của worktree) — đã tự rà bằng `grep -rn` các symbol (`TextProvider`, `generateJson`, `CrewJobHandle`, `clampEdlShots`, `crewRoutes`…) trước khi viết, dùng lại toàn bộ hạ tầng EDL/AI có sẵn, không viết lại schema/clamp.

## Việc còn nợ / giả định

- `recorder?: CrewJobHandle` nhận nhưng không gọi `done/fail` — để nơi gọi (Post Supervisor, task sau) đóng lượt `crew_jobs` đúng 1 lần; nếu task sau cần `runFilmEditor` tự đóng job thì phải sửa lại chỗ này.
- Lượt gọi AI cho `coldOpen`/`notes` luôn chạy cả 2 kênh (kể cả `chuyen-doi`, nơi `clampColdOpen` luôn trả rỗng) — chấp nhận 1 lượt gọi "lãng phí" để không rẽ nhánh theo kênh ở tầng điều phối, giữ `notes` nhất quán cho cả 2 kênh; có thể tối ưu bỏ qua coldOpen-field cho `chuyen-doi` ở task sau nếu cần giảm lượt gọi AI.
- Chưa có caller thật nào gọi `runFilmEditor`/`patchEdl` (post-supervisor dispatch là task sau) — test dùng provider giả, không gọi AI thật, đúng ràng buộc.

---

## Fix round 1 (review của coordinator trên commit 5ea2119)

Commit: `39e8463 fix(crew): Film Editor — kẹp toàn EDL khi vá, cắt nhạc/sfx đúng cửa sổ`
Phạm vi sửa: chỉ `pipeline/crew/film-editor.ts`, `pipeline/crew/film-editor.test.ts`, `src/lib/crew/prompts/film-editor.ts` (đúng yêu cầu — một agent khác đang sửa file khác trong worktree).

### Đã sửa

1. **[Important] patchEdl chỉ kẹp per-minute trên shot vá** → giờ gộp raw shots (shot vá + shot cũ không đổi) rồi gọi `clampEdl` trên TOÀN BỘ EDL (không chỉ `clampEdlShots` cho tập con) — trần "≤N chuyển cảnh không-cut/phút" tính đúng trên cả video. Thêm `seconds` vào `PatchEdlInput` như brief gốc. Test mới: `patchEdl` test "vòng sửa đẩy một phút đã đủ 3 ink vượt trần…" — 3 shot cũ `ink`, shot vá trả `smoke` → merge có đúng 3 chuyển cảnh không-cut/phút, shot vá bị kẹp về `cut`.
2. **[Important] Nhạc/sfx cửa sổ không bị cắt theo biên, prompt không nêu biên giây** → `runWindow` (nhánh thành công) giờ gọi `clipMusicToWindow`/`clipSfxToWindow` trước khi gộp; `filmEditorWindowPrompt` nhận thêm `from`/`to`, in rõ "[from, to)" trong cả `system` và `prompt`. Test mới: `runFilmEditor` test "nhạc cửa sổ 1 lố hết video…" — cửa sổ 1 trả nhạc phủ 0–1800, sau cắt chỉ còn đúng 0–600, nhạc cửa sổ 2/3 không bị nuốt mất.
3. **(minor) patchEdl lỗi dùng defaultEdl thay vì EDL cũ; không có cách báo lỗi; gọi AI dù danh sách rỗng/không cần coldOpen:**
   - AI lỗi → giữ nguyên **giá trị EDL cũ** cho shot bị nêu (trước đây rơi về `defaultEdl`, có thể mất phần đã qua nghiệm thu). Đổi kiểu trả về thành `PatchEdlResult = { edl: Edl; failed: boolean }` (chọn trả object thay ném lỗi, vì "vá lỗi" là luồng bình thường cần tiếp tục render — không phải điều kiện ngoại lệ chương trình; Task 11 đọc `failed` để quyết thử lại/giữ bản cũ). Test mới xác nhận giữ đúng giá trị cũ khi AI lỗi.
   - `runFilmEditor`: gặp `QuotaExhaustedError` ở một cửa sổ → các cửa sổ còn lại **không gọi AI nữa**, dùng dựng mặc định luôn (biết trước sẽ lỗi, khỏi tốn lượt gọi). Test mới xác nhận `generateJson` chỉ gọi 1 lần thay vì 1 lần/cửa sổ.
   - `patchEdl`: issues không khớp shot nào → return sớm, **không gọi AI** (đã có từ bản đầu, giờ có test tường minh + assert `generateJson` không được gọi).
   - `runFilmEditor`: bỏ lượt gọi AI mở đầu/ghi chú khi `shots.length === 0` hoặc kênh `chuyen-doi` (kênh này luôn bị `clampColdOpen` ép rỗng, gọi AI là vô ích). Test cập nhật xác nhận kênh `chuyen-doi` chỉ gọi `generateJson` đúng số cửa sổ, không có lượt thứ 4.
4. **(minor) Schema fragment quá chặt, 1 field sai rớt cả cửa sổ** → viết lại `filmEditorFragmentSchema`/`filmEditorPatchSchema` bằng schema LỎNG (`looseShotSchema`/`looseMusicSegmentSchema`/`looseSfxEventSchema`): field tuỳ chọn + `.passthrough()`, không còn dùng `edlSchema.shape.*` (schema chặt dành cho EDL đã kẹp xong). Field sai/thiếu không làm zod ném nữa — nhường việc sửa cho `clampEdl`/`clampEdlShots` như vốn đã làm.

### Tác dụng phụ đã biết (ghi lại để review không bất ngờ)

- `patchEdl` không còn đảm bảo **giữ nguyên tham chiếu object** cho shot không bị nêu lỗi (test cũ dùng `toBe`) — giờ chỉ đảm bảo **giữ nguyên giá trị** (`toEqual`), vì chạy `clampEdl` toàn cục luôn dựng object mới cho mọi shot. Đánh đổi có chủ đích theo đúng yêu cầu review #1 (đúng > giữ identity). Nếu nơi gọi (Task 11) cần diff theo tham chiếu để biết "shot nào đổi", phải so sánh theo giá trị (`JSON.stringify`/deep-equal) từ nay, không dùng `===`.
- Shot không liên quan tới issue VẪN có thể đổi `transitionIn` nếu việc vá đẩy một phút vượt trần không-cut (xem test #4 ở patchEdl) — đây chính là hành vi review yêu cầu, không phải lỗi.

### Test

```
$ node node_modules/vitest/vitest.mjs run pipeline/crew/film-editor.test.ts
 Test Files  1 passed (1)
      Tests  9 passed (9)
```

9 case (5 cũ đã cập nhật theo contract mới + 4 mới): editWindows; runFilmEditor thành công/lỗi cửa sổ 3/hết-quota-dừng-gọi-AI/cắt nhạc đúng biên; patchEdl thành công+failed=false/AI lỗi giữ EDL cũ+failed=true/issues rỗng không gọi AI/trần không-cut-phút toàn cục.

### Typecheck & lint

```
$ node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "film-editor"
(không có output — sạch)

$ node node_modules/eslint/bin/eslint.js pipeline/crew/film-editor.ts pipeline/crew/film-editor.test.ts src/lib/crew/prompts/film-editor.ts
(không có output — sạch)
```

### Clean-scan (bắt buộc)

```
$ bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:463: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
❌ Cấu trúc vượt ngưỡng (tối đa: hàm 80 dòng logic · file 400 · 4 tham số · lồng 4 cấp)
  pipeline/history-transitions.ts:115 — `joinTexturePair` nhận 5 tham số (ngưỡng 4) — gộp thành typed parameter object
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:163:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 1 blocking · 2 cảnh báo
```

**1 blocking còn lại (`pipeline/history-transitions.ts`) KHÔNG thuộc phạm vi Task 5** — file này do một agent khác đang sửa đồng thời trong worktree (`git status` lúc commit cho thấy file này `??` chưa add, không nằm trong commit `39e8463`). Trước khi fix round này, clean-scan trên đúng 3 file Task 5 sửa (`pipeline/crew/film-editor.ts`/`.test.ts`, `src/lib/crew/prompts/film-editor.ts`) sạch 0 blocking — đã tự rà bằng cách sửa biến `result` (tên chung trong khối 13 dòng) → `windowOutcome` ngay khi clean-scan báo, xác nhận lại 0 blocking cho 3 file này trước khi commit.

## Bằng chứng clean code bổ sung (`file:symbol`, fix round 1)

- `pipeline/crew/film-editor.ts:patchEdl` — early return khi không có shot bị nêu; gộp raw rồi `clampEdl` một lần duy nhất (không tự viết lại logic kẹp per-minute); trả object có tên field rõ nghĩa (`failed`) thay vì ném lỗi cho một luồng bình thường.
- `pipeline/crew/film-editor.ts:clipMusicToWindow`/`clipSfxToWindow` — input/output rõ (`unknown[]`, `FilmEditorWindow` → `unknown[]`), một trách nhiệm (cắt về biên cửa sổ), không ternary lồng.
- `pipeline/crew/film-editor.ts:defaultsForWindow` — tách khỏi `runWindow` để dùng lại ở cả nhánh lỗi và nhánh "bỏ qua AI vì hết quota", tránh lặp code.
- Biến `windowOutcome` (sau khi clean-scan báo `result` là danh từ chung) đặt tên theo domain (kết quả XỬ LÝ MỘT CỬA SỔ), đúng `naming-variables.md §2`.
