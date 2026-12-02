# Task 10 — Chấm điểm QC + quyết định

## Files
- `src/lib/crew/qc-score.ts` (mới) — `QC_WEIGHTS`, `QcThresholds`/`DEFAULT_QC_THRESHOLDS`/`loadQcThresholds`/`normalizeQcThresholds`, `PublishPolicy`, `scoreVideo`, `QcDecision`/`QcDecisionInput`/`MAX_REVISION_ROUNDS`/`decide`. Pure scoring/decision logic tách khỏi DB; chỉ `loadQcThresholds` chạm `app_settings` (cache 60s, theo đúng pattern `overrides.ts`).
- `src/lib/crew/qc-score.test.ts` (mới) — TDD cho `scoreVideo` (điểm đều nhau, redistribute trọng số khi `characterConsistency` null, coverage khi có window `skipped`, `technical` lấy từ QC máy chứ không từ verdict AI) và toàn bộ bảng quyết định trong brief (machinePass fail × round, hybrid 93/85/70/55, coverage<1, score null, policy auto/approve, ngưỡng tuỳ chỉnh).

## Thiết kế quyết định (không có trong signature brief, cần làm rõ để code đúng)
- `decide` nhận thêm `thresholds?` tuỳ chọn (mặc định `DEFAULT_QC_THRESHOLDS`) để giữ hàm thuần, không tự đọc DB — caller gọi `loadQcThresholds()` rồi truyền vào.
- Băng điểm `[light, pass)`: round 0 luôn `light_fix` (chính sách không ảnh hưởng, đây là bước tự sửa lỗi major); round ≥ 1 thì `auto` → `publish` (không có hàng chờ duyệt), còn lại (`approve`, `hybrid`) → `approval`.
- Băng điểm ≥ `pass`: `approve` luôn `approval` (không bao giờ tự đăng dù điểm cao); `auto`/`hybrid` → `publish`.
- `score === null` hoặc `aiCoverage < 1` → luôn `approval`, không phân theo policy (đúng tinh thần "không tự đăng khi chưa ai xem" trong spec §8.4, dù câu chữ chỉ nêu rõ cho hybrid).
- Băng `[revise, light)` và dưới `revise`: policy-độc lập (QC chưa qua ngưỡng tối thiểu thì không có chuyện tự đăng theo bất kỳ chính sách nào).

## Test
`node node_modules/vitest/vitest.mjs run src/lib/crew/qc-score.test.ts` → **21 passed**.

## Lint / typecheck
- `node node_modules/eslint/bin/eslint.js src/lib/crew/qc-score.ts src/lib/crew/qc-score.test.ts` → không output (sạch).
- `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep qc-score` → không output (sạch; lỗi tsc có sẵn trong repo ở file khác không liên quan).

## clean-scan --branch
Chạy sau khi stage đúng 2 file của task này:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:477: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 3 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking cho phạm vi của task này. 3 cảnh báo còn lại đều ở `pipeline/history-audio.ts`, `pipeline/still.ts`, `pipeline/history-render.ts`, `pipeline/history-transitions.ts` — thuộc Task 8 đang được agent khác hoàn thiện song song (không chạm trong task này, đúng chỉ dẫn "đừng động vào file đó").
Lần chạy đầu phát hiện 1 blocking thật trong file của tôi (`decide(input: ...)` — tên `input` chung chung), đã sửa đổi tên tham số sang `qc` (đúng domain — đối tượng đang xét quyết định QC) rồi chạy lại cho tới 0 blocking.

## Bằng chứng clean code `file:symbol`
- `qc-score.ts:decide` — input là 1 typed parameter object `QcDecisionInput` (5 trường nghiệp vụ, không positional/boolean soup); guard đầu hàm (`!qc.machinePass`) là early return, không ternary lồng — các nhánh phân theo băng điểm dùng early-return tuần tự rồi gọi hàm phụ có tên (`decideAtPassThreshold`, `decideAtLightThreshold`, `pastMaxRevisionRounds`) thay vì ternary lồng trong `decide`.
- `qc-score.ts:scoreVideo` — tách trách nhiệm: `scoreByCriterion` (gộp theo tiêu chí), `averageCriterionScore` (trung bình 1 tiêu chí), `weightedTotal` (redistribute trọng số), `aiCoverageOf` (tỉ lệ xem) — mỗi hàm 1 việc, không nhận dependency qua tham số, không `await`.
- `qc-score.ts:loadQcThresholds` — I/O (DB) tách hẳn khỏi `decide`/`scoreVideo`, cache 60s, theo đúng exemplar `overrides.ts:loadCrewOverrides` (cùng cache pattern, cùng cách đọc `app_settings`, cùng cách fallback khi thiếu `DATABASE_URL`).
- Không magic number trần: `MAX_REVISION_ROUNDS`, `FULL_AI_COVERAGE`, `QC_THRESHOLDS_CACHE_MS` đặt hằng có tên; trọng số 8 tiêu chí nằm trong `QC_WEIGHTS` (không rải số trong hàm).
- Mọi export mới có TSDoc tiếng Việt giải thích hợp đồng input/output (không chỉ đọc lại tên hàm).

## Việc còn nợ / giả định
- Chính sách cho băng `score===null`/`aiCoverage<1` tôi chọn là **policy-độc lập** (luôn `approval`) vì brief không ghi rõ policy cho 2 case này và spec §8.4 chỉ nêu câu chữ cho hybrid; nếu Task 12 (loader `publish_policy`) hoặc review phát hiện ý khác (vd `auto` vẫn tự đăng khi chỉ qua QC máy), cần sửa `decide` — đã ghi rõ lý do ở trên để reviewer soi đúng chỗ.
- `loadQcThresholds`/`normalizeQcThresholds` chưa có test riêng với DB thật (theo đúng chỉ dẫn "không gọi AI/DB thật trong test") — chỉ test `normalizeQcThresholds` thuần; nhánh đọc DB thật sẽ được phủ khi vai nào đó gọi `loadQcThresholds` trong luồng thật (tương tự `loadCrewOverrides` chưa có test DB thật trong `overrides.test.ts`).

## Fix round 1 (review 50ef781 → blocked)

Commit: `31ee633 fix(qc): score null khi chưa cửa sổ nào chấm, auto publish khi skip/partial, validate thresholds`

1. **scoreVideo score null khi không có verdict nào** — `verdicts.length === 0` (toàn bộ window `"skipped"` hoặc mảng rỗng) → `score: null` ngay, không rơi vào `weightedTotal` (trước đây `technical` một mình đủ để `weightedTotal` trả một số, sai). Sửa test "mọi cửa sổ bị skip" để assert `result.score` null, thêm test video rỗng (`scoreVideo([], machine)`).
2. **Ruling (d) — policy `auto` không có hàng chờ duyệt**: thêm `decideNotFullyReviewed(policy)` — `auto` → `publish` khi `score===null` hoặc `aiCoverage<1`; `hybrid`/`approve` → `approval` như cũ. Băng điểm theo ngưỡng (pass/light/revise/reject) giữ nguyên logic cũ, chính sách-độc lập trừ bước cuối publish/approval. Cập nhật doc comment đầu file + doc `decide`/`decideAtLightThreshold`/`decideNotFullyReviewed`. Thêm test: `auto` + coverage<1 → publish, `auto` + score null → publish, `approve` + coverage<1/score null → approval (để đối chiếu rõ khác `auto`).
3. **normalizeQcThresholds**: validate `pass > light > revise`; sai thứ tự → `console.warn` + trả nguyên `DEFAULT_QC_THRESHOLDS` (không vá từng trường, vì nhập sai kiểu này thường là sai cả bộ). Thêm test 2 case thứ tự sai.
   **loadQcThresholds**: tách bạch lỗi đọc DB (try/catch quanh `db().select(...)`) khỏi đọc thành công nhưng không có dòng — chỉ cache khi đọc thành công (có hoặc không có dòng); lỗi DB trả cache cũ nếu có, không cache mặc định, để lần sau thử đọc lại thật khi DB hồi phục.
   **Doc**: ghi rõ `light_fix` tính là một vòng sửa (round tăng sau `light_fix` giống sau `revise`) — Task 11 cần tăng `round` ở cả hai nhánh.
   `reject` giữ nguyên là trạng thái cuối cho vòng hiện tại (round 0 terminal) — không đổi, theo đúng chỉ đạo để Task 11/12 ánh xạ sau.

### Test
`node node_modules/vitest/vitest.mjs run src/lib/crew/qc-score.test.ts` → **27 passed** (21 → 27, thêm 6 test cho các fix trên).

### Lint / typecheck
- `node node_modules/eslint/bin/eslint.js src/lib/crew/qc-score.ts src/lib/crew/qc-score.test.ts` → sạch, không output.
- `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep qc-score` → sạch, không output.

### clean-scan --branch (stage đúng 2 file của task)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Symbol export trùng tên định nghĩa đã có — reuse (find-reuse.sh) thay vì định nghĩa lại
  pipeline/history-render.ts:477: `buildHistoryVideo` đã được export ở pipeline/history-script.ts — reuse thay vì định nghĩa lại?
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — đặt constant có tên nói nghĩa/đơn vị (vd TIMEOUT_MS) thay vì số trần
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(sceneFiles: string[], plan: TransitionPlanEntry[], out: string): Promise<void> {
════════════════════════════════════════════
Kết quả: 0 blocking · 3 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking cho file của task này; 3 cảnh báo còn lại vẫn thuộc Task 8 (file khác, không chạm).

### Việc còn nợ / giả định (cập nhật)
- `console.warn` trong `normalizeQcThresholds` là side-effect cảnh báo nhẹ (log), không throw — chấp nhận được vì file không nằm trong `policies/|utils/|helpers/|builders/|mappers/` (PURE-EFFECT chỉ áp các thư mục đó); tương tự cách `machineQc` ghi log phụ trợ không chặn render.
- Task 11 cần nhớ tăng `round` sau cả `light_fix` và `revise` (đã ghi rõ trong doc comment `decideAtLightThreshold`) — chưa tự enforce được trong `decide` vì `decide` không sở hữu state `round`, chỉ đọc.
