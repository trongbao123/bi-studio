# Báo cáo — LIFE-OPENING-GATE

Brief: `.devkit/design/LIFE-OPENING-GATE.md` (brief_version 1, mục 6 Scope đã cập nhật thêm 2 file ripple cơ học
+ migration drizzle + fix review round 1 + fix review round 2 — xem mục 6).

## Fix review round 2 (verdict: blocked → xem `.devkit/reviews/LIFE-OPENING-GATE.md`, re-check 2026-12-06T18:25:07Z)

Diff đầy đủ: `.devkit/reports/review-opening-gate-fix2.diff`.

### R2-1 (Important, lách cổng): `daily.ts:448` + `history-script.ts:273`

**Root cause**: Round 1 fix #4 đổi "Critic hết quota → blocked vĩnh viễn" thành "pending" (đúng brief). Nhưng
mọi caller quyết định tự duyệt/xếp dựng (`writeSeries` daily.ts, `startNextHistoryVideo` history-script.ts) chỉ
so trường `blocked` (`=== "blocked"`) — "pending" làm `blocked` = `false`, nên các caller đó coi là "đạt" và
tự duyệt + dựng một chương/kịch bản CHƯA được Critic chấm xong. Tự tạo lỗ hổng mới khi vá lỗ hổng cũ.

**Fix tại gốc**: `writeChapterStep` (service.ts) giờ trả thêm `openingGate` (trạng thái đầy đủ, không chỉ bool
`blocked`) trong cả 4 nhánh return. Mọi nơi quyết định tự duyệt/xếp dựng đổi điều kiện từ `!ch.blocked` sang
`!hasUnresolvedOpeningGate([ch])` (xét CẢ "pending"): `pipeline/daily.ts` (`writeSeries`),
`pipeline/history-script.ts` (`startNextHistoryVideo` dùng `hasUnresolvedOpeningGate([written])`,
`writeHistoryScript` propagate `openingGate` thay vì chỉ `blocked`). `writeOutcomeNote` (daily.ts) cũng đổi
sang đọc `openingGate` để không còn báo sai "Đã tự duyệt" cho chương "pending".

**Regression test** (chuyện đời VÀ lịch sử như yêu cầu):
- `service.test.ts` — test Critic-hết-quota (round 1) mở rộng thêm `expect(hasUnresolvedOpeningGate([r])).toBe(true)` (chuyện đời).
- `pipeline/history-script.test.ts` — describe mới `[review round 2 #R2-1]`: `written` giả lập `{blocked:false, openingGate:{status:"pending"}}` → `hasUnresolvedOpeningGate([written])` phải `true` (lịch sử).
- `pipeline/daily.test.ts` — `writeOutcomeNote` thêm case "pending + autoApprove → KHÔNG báo đã tự duyệt".

### R2-2 (Important): `actions.ts:114` sửa tay bị sweep viết đè

**Root cause**: Round 1 fix đặt `openingGate: {status:"pending"}` khi chủ kênh sửa tay (`saveChapterAction`),
với ý định "để chấm lại". Nhưng "pending" chính là tín hiệu `regradeOpeningGateBacklog` (sweep daily) dùng để
TỰ CHẤM BÙ — bao gồm việc GHI ĐÈ nội dung (Script Editor viết lại đoạn bị chê) mà không hỏi, đúng lúc chủ kênh
vừa tự tay sửa xong. Có thể blocked lại → vòng lặp sửa tay/AI viết đè.

**Fix tại gốc**: `saveChapterAction` đổi từ `{status:"pending"}` sang `openingGate: null` — chủ kênh sửa tay =
chủ kênh chịu trách nhiệm cho bản đó, không chấm/viết lại tự động nữa (duyệt tay vẫn qua được bình thường, như
một chương chưa từng áp cổng).

**Regression test**: cần test riêng cho `saveChapterAction` nhưng `src/app/actions.ts` không có file test trong
repo (không có `actions.test.ts` nào, kể cả cho các action khác) — giữ đúng convention hiện có, không tự thêm
hạ tầng test mới cho 1 file ngoài phạm vi test hiện hữu của repo. Đã đọc kỹ code xác nhận field ghi đúng `null`.

### Minor

- `service.ts:203` (`verifyHistoryOpeningRewrite`): mở đầu lịch sử viết lại vẫn TRƯỢT luật kể chuyện (`polished.warning != null`) → trước đây giữ bản "ít lỗi nhất" (best) CHƯA qua soát sự thật. Fix: luôn phục hồi mở đầu GỐC (đã qua `factCheckChapter` trước đó) khi rule-check còn thất bại, bất kể nội dung đã đổi. Regression test: `service.test.ts` (lịch sử, 3 vòng review đều fail, xác nhận content phục hồi đúng bản gốc, không gọi factCheckScript).
- Bộ/sweep TẠM DỪNG vì cổng chỉ `console.log`, không báo Telegram → kênh "đứng im lặng" nếu chủ kênh bỏ lỡ tin
  báo lúc chương mới bị chặn (đặc biệt sweep lỗi không-quota lặp lại). Fix: `OpeningGateState` thêm field optional
  `notifiedStuck` (không migration, jsonb linh hoạt); hàm mới `unnotifiedUnresolvedOpeningGate` +
  `markOpeningGateNotifiedStuck` + `notifyUnresolvedOpeningGateOnce` (tách sang `src/lib/story/opening-gate.ts`)
  báo Telegram ĐÚNG MỘT LẦN rồi đánh dấu — lượt sau không lặp lại trong khi CÙNG một cổng còn đứng; cổng đổi
  trạng thái (chấm lại thành đạt/trượt khác, hoặc chủ kênh sửa tay reset) tự động gỡ cờ (không che cổng MỚI).
  Áp ở cả `writeSeries` (daily.ts) và `historyAutoStep` (history-script.ts), và ở sweep (`regradeOpeningGateBacklog`) khi lỗi không phải quota lặp lại. Test: `daily.test.ts` (`unnotifiedUnresolvedOpeningGate` 3 case).
- Tách `src/lib/story/opening-gate.ts` (4 hàm vị từ/Telegram, dùng chung daily.ts + history-script.ts) và
  `pipeline/opening-gate-sweep.ts` (`regradeOpeningGateBacklog`) ra khỏi `service.ts`/`daily.ts` — cả 2 file đó
  vừa vượt ngưỡng 400 dòng logic của `clean-scan.sh` sau khi thêm code round 2 (406 và 401 dòng); tách theo đúng
  ranh giới chức năng (vị từ/Telegram thuần không cần service.ts → file lá, tránh import vòng — caller TRUYỀN
  gate đã đọc sẵn vào `markOpeningGateNotifiedStuck` thay vì hàm tự đọc lại DB qua `getChapter`).

### Test đã chạy (sau fix round 2)

- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/ src/app/` → **2012 passed, 1 failed
  (gemini-video.test.ts — lỗi có sẵn, không liên quan), 2 skipped**.
- `npx tsc --noEmit -p .` → 0 lỗi mới.
- `npx eslint <các file đã sửa>` → sạch (1 warning `WEB_URL` unused ở service.ts đã sửa — xoá import thừa sau khi
  tách file).
- `clean-scan.sh --branch`:

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 991cb2d (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

(Lần quét đầu của vòng fix này báo file `daily.ts`/`service.ts` vượt 400 dòng logic — đã tách
`opening-gate.ts`/`opening-gate-sweep.ts` như trên, quét lại xanh.)

### Việc còn nợ sau fix review round 2

- `saveChapterAction` chưa có regression test tự động (không có hạ tầng test cho `actions.ts` trong repo — xem
  mục R2-2 trên).
- Live migration trên DB thật: vẫn CHƯA chạy (production dùng chung) — như round 1, migration chạy ở Vercel
  build sau merge. `notifiedStuck` là field mới trong jsonb (không phải cột), không cần migration riêng.

## Fix review round 1 (verdict: blocked → xem `.devkit/reviews/LIFE-OPENING-GATE.md`)

Diff đầy đủ: `.devkit/reports/review-opening-gate-fix1.diff`.

### Critical — pipeline/daily.ts:431 (+408, 417): bộ tự duyệt có chương blocked → viết vô hạn

**Root cause**: `writeSeries` tính `want` (số chương cần viết) từ kho video (`stock`/`upcoming`), nhưng chương
`blocked` không bao giờ được `queueVideo` nên kho không tăng; `MAX_PENDING` chỉ áp khi `!s.autoApprove`
(`pipeline/daily.ts:427` cũ) — bộ `autoApprove=true` (đa số kênh chuyện đời) không bị chặn, nên mỗi lượt daily
(2 lần/ngày) viết tiếp 1 chương ~17.000 từ + 2 vòng Critic mới, chương lại bị chặn (Critic brief ghi hay chấm
58–60 < 75) → vòng lặp vô hạn + spam Telegram.

**Fix tại gốc**: `pipeline/daily.ts` (`writeSeries`, trong vòng `for (let done...)`) — thêm
`hasUnresolvedOpeningGate(pending)` (hàm thuần mới, `service.ts`) kiểm TRƯỚC khi gọi `writeNext`: còn chương
"draft" `blocked` hoặc `pending` → `break` ngay, bất kể `autoApprove`. Không viết thêm tới khi chủ kênh duyệt
tay (gỡ `blocked` bằng duyệt tay giữ "blocked" nhưng chuyển status "approved" → không còn "draft" nữa nên hết
chặn) hoặc sửa tay (`saveChapterAction` nay reset về "pending" để chấm lại).

**Regression test**: `pipeline/daily.test.ts` — `hasUnresolvedOpeningGate` (3 case: rỗng/null → false; có
blocked → true; có pending → true). Không test được `writeSeries` trực tiếp (không có hạ tầng mock DB/AI cho
hàm này trong repo — cùng gap với các hàm điều phối khác của `daily.ts`, vd `dispatchHistoryJobs`), nhưng logic
quyết định (`hasUnresolvedOpeningGate`) được tách thuần và test đầy đủ.

### Important

1. **historyauto lách cổng** (`pipeline/history-script.ts:144/253/263`) — `writeHistoryScript` bỏ qua
   `done.blocked`; `pickReadyScript`/`queueReadyScript` không đọc `openingGate`; `startNextHistoryVideo` tự
   duyệt+xếp hàng dù blocked. Fix: `writeHistoryScript` trả `blocked` + báo Telegram; `pickReadyScript` loại
   chương `openingGate` khác null; `startNextHistoryVideo` không duyệt/xếp hàng khi `blocked`;
   `historyAutoStep` thêm guard `hasUnresolvedOpeningGate` (dùng LẠI hàm của blocker #1) trước khi viết đề tài
   MỚI — cùng nguyên nhân gốc với blocker #1 (viết tiếp dù chương cũ còn bị chặn), áp CHUNG 1 cơ chế cho cả 2
   đường (daily.ts autopilot thường + historyauto) đúng AC-5 "dùng cùng cơ chế". Test: `pickReadyScript` loại
   blocked/pending (`history-script.test.ts`).
2. **Mở đầu lịch sử viết lại SAU soát sự thật** (`service.ts:191` cũ, `:271`/`:320` cũ) — `gradeOpening` (chấm
   bù ở lượt KẾT, và `regradeOpeningGate`) viết lại mở đầu nhưng không soát sự thật lại; chi tiết bịa có thể
   lọt. Fix: hàm mới `verifyHistoryOpeningRewrite` (gọi trong `gradeOpening`) — lịch sử + mở đầu đã ĐỔI + đạt
   luật kể chuyện (`polishOpening.warning == null`) → soát riêng đoạn mở đầu mới bằng `factCheckScript`; còn
   chi tiết chưa đúng tư liệu → phục hồi mở đầu GỐC (trước viết lại) + warning (AC-1 chặn). Không chạy lại ở
   mode "start" (opening sẽ còn được `factCheckChapter` soát lại ở lượt KẾT sau đó — tránh soát trùng 2 lần).
   Regression test: `service.test.ts` — mở đầu viết lại có chi tiết không đúng tư liệu → phục hồi gốc + blocked.
3. **Quota lượt start → gate cũ "null" lọt cổng** (`service.ts:271` cũ) — `save()` đầu tiên ghi gate CŨ (null
   với chương mới) rồi `gradeOpening` mới ném `QuotaExhaustedError`; lượt sau `writeNext` gọi "continue" (có
   `content`) không bao giờ chấm mở đầu nữa. Fix: ghi `{status:"pending"}` TRƯỚC khi gọi `gradeOpening` (không
   phải sau), nên dù ném giữa chừng, DB vẫn phản ánh đúng "chưa chấm xong" cho tới khi chấm thật xong — lượt
   "finish"/`regradeOpeningGate` sau sẽ chấm bù. Regression test: `service.test.ts`.
4. **`editScript` nuốt quota thành blocked vĩnh viễn** (`editor.ts:382` cũ) — sửa: hết quota → ném lại
   (giống `polishOpening`), không còn nuốt thành warning. `runScriptCriticRounds` (service.ts, đổi tên từ
   `runScriptCriticRound`) bắt riêng `QuotaExhaustedError` quanh lượt gọi `editScript`, trả verdict "pending"
   (không phải "blocked") — lượt sau chấm lại, không đốt thêm quota lặp vòng. Regression test: `editor.test.ts`
   (editScript ném lại) + `service.test.ts` (Critic hết quota → pending, dừng ngay không lặp vòng 2).
5. **Duyệt tay chương "pending"** (`actions.ts:142` cũ) — `setApprovedAction` chỉ cảnh báo khi `blocked`, im
   lặng khi `pending` (viết trên web, chưa chấm) → render luôn không chấm bù. Chọn cách ÍT XÂM LẤN nhất (giữ
   hành vi "duyệt tay luôn được" theo đúng tinh thần AC-1, không chuyển sang chặn/redirect sang daily): thêm 1
   nhánh trả message rõ "Đã duyệt — NHƯNG mở đầu/kịch bản CHƯA được chấm... chủ kênh nên tự nghe lại mở đầu."
   Không đổi hành vi render (vẫn render như trước) — chỉ đổi THÔNG BÁO, rủi ro thấp nhất trong 2 phương án review
   gợi ý.
6. **Live — không chạy migration trên DB thật**: ĐÃ KHÔNG chạy `drizzle-kit migrate`/`push` hay bất kỳ lệnh nào
   chạm DB thật (production dùng chung) trong worktree này, cả ở lần build đầu và lần fix này. Migration
   `drizzle/0014_opening_gate.sql` chỉ được tạo bằng `drizzle-kit generate` (không cần kết nối DB thật, dùng
   `DB_URL` giả) và kiểm bằng đọc file (`ALTER TABLE "chapters" ADD COLUMN "opening_gate" jsonb;` — 1 cột
   nullable, không có default, không phá dữ liệu cũ) + toàn bộ test (service.test.ts/daily.test.ts/…) mô
   phỏng cột này qua `fakeDb`. Migration thật sẽ chạy tự động khi Vercel build lại sau khi PR này merge vào
   `main` (quy trình chuẩn của repo, giống các migration trước — `0001`..`0013`).

### Minor

- Sweep `regradeOpeningGateBacklog` (`pipeline/daily.ts:366` cũ) nay cô lập lỗi TỪNG chương (try/catch trong
  `for`): hết quota → dừng sweep êm (`break`, không push `failures`); lỗi khác (vd dossier thiếu) → log, bỏ
  qua, chương sau vẫn chấm.
- `dossier!` null-safe: thêm `ensureDossier` ở đầu `regradeOpeningGate` (giống `writeChapterStep`) — đảm bảo
  dossier luôn có trước khi `dossierText(chapter.dossier!)`, thay vì rải null-check rải rác.
- `runScriptCriticRounds`: thêm điều kiện dừng khi 1 vòng không đổi được gì (`text === before`, vd Critic chấm
  thấp nhưng 0 góp ý) — không lặp vòng vô ích chỉ để chấm lại đúng văn bản cũ.
- Đổi tên `runScriptCriticRound` → `runScriptCriticRounds` (giờ là vòng lặp nhiều round).
- Gộp khối Critic lặp (cũ: `service.ts:205-215` và `:320-335`) thành 1 hàm chung `applyCriticGate`, dùng ở cả
  `finishChapterGate` và `regradeOpeningGate`.
- `saveChapterAction`: chủ kênh sửa tay nội dung → `openingGate` (nếu có) chuyển về "pending" (không giữ
  "blocked" treo mãi sau khi đã sửa) để daily/web chấm lại.

### Test đã chạy (sau fix)

- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/` → **1940 passed, 1 failed (gemini-video.test.ts
  — lỗi có sẵn, không liên quan), 2 skipped**.
- `npx tsc --noEmit -p .` → 0 lỗi mới.
- `npx eslint <các file đã sửa>` → sạch.
- `clean-scan.sh --branch`:

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 991cb2d (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

(Lần quét đầu của vòng fix này báo 1 blocking tên `result` chung + 1 warning kiểu tham số inline — đã sửa:
`result` → `regraded`, thêm type `VerifyHistoryOpeningInput`.)

### Việc còn nợ sau fix review round 1

- `startNextHistoryVideo`/`writeHistoryScript`'s blocked-skip chưa có test tích hợp (cần mock sâu `@/db` +
  `@/lib/story/service` + `CrewRecorder` — hạ tầng test này chưa có sẵn trong repo cho các hàm điều phối nặng
  IO của `history-script.ts`; cùng gap với `finishHistoryVideo`/`historyAutoStep` không có test từ trước). Đã
  bù bằng test đầy đủ cho `pickReadyScript` (biên kiểm tra chính) + review logic của `startNextHistoryVideo`
  (2 dòng, guard rõ).
- AC-2 (editor.ts) chọn nhánh "luôn blocked khi AI lỗi" thay vì "để lượt sau chấm lại" — không đổi so với round
  trước (brief cho phép chọn 1 trong 2); chỉ nhánh "hết quota" (khác "lỗi AI thường") được đổi sang pending ở
  round fix này theo đúng yêu cầu review #4.

## Cơ chế chặn đã chọn

Đọc `writeChapterStep` (service.ts), `src/app/actions.ts`, `pipeline/daily.ts`, `chapters.status` trước khi
chọn. Không có field sẵn có đủ tổng quát (`factIssues` gắn chặt ngữ nghĩa "lỗi sự thật" lịch sử, dùng lại cho
mở đầu/Critic sẽ làm sai `historyTopicStatus`/`pickChapterToWrite`/`pickReadyScript`). Vì `src/db/schema.ts` đã
nằm trong Scope, chọn thêm 1 cột jsonb nullable mới `chapters.openingGate: OpeningGateState | null` (status:
"pending" | "blocked", reason) — migration 1 dòng `ALTER TABLE ... ADD COLUMN`, không phá dữ liệu cũ (NULL =
hành vi cũ, đạt).

Chặn ở **auto-approve** (`pipeline/daily.ts` `writeSeries`), KHÔNG chặn ở duyệt tay (`setApprovedAction`) —
đúng AC-1 "chủ kênh có thể duyệt tay để đi tiếp". `approvalBlockedReason` (history.ts, chặn cả duyệt tay cho
lỗi sự thật) giữ nguyên, không đụng — cổng mới là cơ chế riêng, ít xâm lấn hơn (không sửa `history.ts`, ngoài
Scope).

## Tóm tắt từng AC

- **AC-1** (mở đầu trượt hết lượt sửa → giữ lại): `polishOpening` (editor.ts) không đổi hành vi thử lại; kết
  quả được đưa qua `openingGateVerdict` (hàm thuần mới) → `{status:"blocked", reason}`. `writeChapterStep`
  lưu vào `chapters.openingGate`; `writeSeries` (daily.ts) đọc `ch.blocked` để **không** tự duyệt/tạo video dù
  `series.autoApprove=true`, và gộp vào tin Telegram (`writeOutcomeNote`, hàm thuần mới, test riêng). Duyệt
  tay (`setApprovedAction`) vẫn cho qua, trả thêm thông báo "đã bỏ qua cổng".
- **AC-2** (AI lỗi chấm mở đầu → không coi là đạt): sửa đúng 1 chỗ — nhánh `catch` của `polishOpening`
  (editor.ts) trước đây trả `warning: null` (im lặng cho qua); giờ luôn trả warning non-null. Từ đó
  `openingGateVerdict` tự động coi đây là `blocked`, dùng lại đúng cơ chế AC-1, không cần nhánh riêng.
- **AC-3** (viết trên Vercel bỏ qua chấm → "chưa chấm", daily chấm bù trước khi dựng): lượt "start"/"finish"
  trên Vercel (`shouldPolishOpening()===false`) lưu `openingGate: {status:"pending"}` thay vì chấm. Hàm mới
  `regradeOpeningGate(chapterId)` (service.ts) chấm bù (mở đầu + Critic) cho chương "draft" còn "pending";
  `pipeline/daily.ts` thêm `regradeOpeningGateBacklog()` chạy ĐẦU mỗi lượt `runDaily` (trước khi viết chương
  mới), quét mọi chương "draft" có `openingGate->>'status'='pending'` và chấm bù — không giới hạn theo series
  autopilot để không bỏ sót chương viết tay trên web.
- **AC-4** (Critic < ngưỡng → chấm lại, tối đa 2 vòng, vẫn thấp → giữ lại): thêm hằng `CRITIC_PASS_SCORE=75`,
  `MAX_CRITIC_ROUNDS=2` (editor.ts). `runScriptCriticRound` (service.ts) đổi từ gọi `editScript` 1 lần thành
  vòng lặp tối đa `MAX_CRITIC_ROUNDS`, chấm lại trên bản Script Editor VỪA SỬA, dừng sớm khi đạt ngưỡng hoặc
  Critic lỗi/hết quota (không có điểm để so — tránh lặp vô ích khi đã hỏng hạ tầng). Ghi "Vòng N" vào
  `crew_jobs.summary` mỗi vòng. Vẫn dưới ngưỡng sau vòng cuối → warning → `blocked` (AC-1).
- **AC-5** (lịch sử: không phá soát sự thật, không đổi luật nội dung): không sửa `history.ts`/`fact-check.ts`.
  `factCheckChapter` (soát sự thật trước khi lưu "draft") chạy TRƯỚC cổng mở đầu/Critic, không đổi thứ tự hay
  logic. Luật nội dung (`life.ts`, `history.ts` OPENING_RULES) không đổi — chỉ thực thi kết quả chấm.

## File đã sửa/tạo

- `src/db/schema.ts` — thêm `OpeningGateStatus`/`OpeningGateState` + cột `chapters.openingGate` (cơ chế chặn).
- `drizzle/0014_opening_gate.sql`, `drizzle/meta/0014_snapshot.json`, `drizzle/meta/_journal.json` — migration
  sinh bằng `drizzle-kit generate` (DB_URL giả, không chạm DB thật).
- `src/lib/story/editor.ts` — fix `polishOpening` catch (AC-2); thêm `openingGateVerdict`, `combineOpeningGate`
  (hàm thuần, export `Prompt`), `CRITIC_PASS_SCORE`, `MAX_CRITIC_ROUNDS` (AC-4); cập nhật comment đầu file (hết
  "không bao giờ chặn pipeline").
- `src/lib/story/editor.test.ts` — sửa test AC-2 cũ (kỳ vọng `warning: null` → nay khác null); thêm test cho
  `openingGateVerdict`/`combineOpeningGate`.
- `src/lib/story/service.ts` — `gradeOpening` (dùng chung lượt "start" + `regradeOpeningGate`), sửa
  `writeChapterStep` (lưu/đọc `openingGate`, trả `blocked`; tách `finishChapterGate` để không vượt ngưỡng dòng
  logic của `clean-scan.sh`), `runScriptCriticRound` (vòng lặp AC-4), hàm mới `regradeOpeningGate` (AC-3).
- `src/lib/story/service.test.ts` — fixture `multiPassLifeChapter` nhận `openingGate`; sửa test Critic cũ
  (điểm 55→80 để giữ đúng ý "đạt ngay 1 vòng" dưới ngưỡng mới); thêm test AC-1/AC-2/AC-3/AC-4 (2 describe mới +
  mở rộng describe Critic).
- `pipeline/daily.ts` — `writeNext` trả `blocked`/`warning`; `writeSeries` không tự duyệt khi `blocked`
  (AC-1), dùng `writeOutcomeNote` (hàm thuần mới, typed param object); `regradeOpeningGateBacklog` (AC-3) gọi
  ở đầu `runDaily`.
- `pipeline/daily.test.ts` — test `writeOutcomeNote`.
- `src/app/actions.ts` — `setApprovedAction` đọc `openingGate`, không chặn duyệt tay nhưng báo đã bỏ qua cổng.
- `pipeline/multi-channel.test.ts`, `src/lib/story/prompts.test.ts` — ripple cơ học (field mới trong `Chapter`).
- `.devkit/design/LIFE-OPENING-GATE.md` — cập nhật mục 6 Scope (2 file ripple + migration).

## Test đã chạy

- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/` → **1933 passed, 1 failed (gemini-video.test.ts
  — lỗi có sẵn, không liên quan, như brief đã nêu), 2 skipped**.
- `npx tsc --noEmit -p .` → 0 lỗi mới (39 lỗi `PageProps`/`RouteContext`/`LayoutProps`/binding `id` còn lại là
  do worktree chưa chạy `next dev`/`next build` để sinh `.next/types` — không liên quan diff này; main repo có
  `.next` nên không thấy các lỗi đó).
- `npx eslint <các file đã sửa>` → sạch, không output.
- `bash clean-scan.sh --branch` (dán nguyên output, sau khi sửa 1 blocking + 2 warn do lần quét đầu):

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 991cb2d (gồm code đã commit)
════════════════════════════════════════════
Kết quả: 0 blocking · 0 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

Lần quét đầu (trước khi sửa) báo: 1 blocking (`writeChapterStep` 83 dòng logic > ngưỡng 80 → tách
`finishChapterGate`), 2 cảnh báo (`writeOutcomeNote` kiểu inline → typed param object; magic number `0.8` →
`ENOUGH_WORDS_RATIO`; tên `openingRulesWithTitle` dùng "With" → đổi `titledOpeningRules`). Đã sửa hết, quét lại
xanh.

## Bằng chứng clean code (chọn lọc)

- `service.ts:gradeOpening` — input object (`GradeOpeningInput`), 1 trách nhiệm (chấm + viết lại mở đầu), early
  return qua try/catch rõ (lỗi AI → fail job + throw; không rơi vào trạng thái lưng chừng).
- `service.ts:finishChapterGate` — tách khỏi `writeChapterStep` đúng lúc hàm điều phối vượt ngưỡng 80 dòng
  logic; input object, không nested ternary, early return (`if (!(...)) return`, `if (!shouldPolishOpening())
  return`).
- `service.ts:regradeOpeningGate` — guard đầu hàm (`!== "pending" || !shouldPolishOpening()`) trả `ran:false`
  ngay, không lồng nhánh.
- `daily.ts:writeOutcomeNote` — pure function, typed param object, 3 early return, test độc lập
  (`daily.test.ts`), không I/O (đúng chỗ — các hàm rời trong `daily.ts` ở đây không phải `policies/`, nhưng
  vẫn giữ pure theo tinh thần dễ test).
- `editor.ts:openingGateVerdict`/`combineOpeningGate` — đúng pattern exemplar có sẵn
  (`pipeline/render.ts:shouldAutoPublish`, đã `find-reuse.sh gate` trước khi viết): input object, không AI/DB,
  trả giá trị quyết định, test thuần trong `editor.test.ts`.

## Việc còn nợ / giả định

- `regradeOpeningGateBacklog` (daily.ts) không giới hạn theo `series.autopilot` (quét toàn bộ chương "draft"
  "pending") để không bỏ sót chương viết tay trên web ở series không autopilot — không có test tích hợp riêng
  (daily.ts vốn không có test tích hợp DB/AI trong repo, chỉ test hàm thuần — theo đúng pattern
  `daily.test.ts` hiện có).
- AC-2 chọn nhánh đơn giản hơn 1 trong 2 phương án brief gợi ý ("áp AC-1 (hoặc để lượt sau chấm lại)"): luôn
  blocked, không tự chấm lại ở lượt sau cho riêng lỗi AI (khác lỗi Vercel). Nếu muốn lượt sau tự chấm lại cả
  trường hợp AI lỗi, cần thêm trạng thái gate thứ 3 — chưa làm vì ngoài AC tối thiểu và brief cho phép chọn 1
  trong 2.
- Không thêm UI mới ở Studio để hiển thị riêng "blocked" (dùng `warning` sẵn có qua `writeChapterAction` trả
  về, và thông báo Telegram) — đúng Non-goals "giao diện duyệt mới (dùng chỗ duyệt có sẵn)".
