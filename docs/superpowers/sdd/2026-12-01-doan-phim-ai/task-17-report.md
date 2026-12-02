# Task 17 — Critic + Script Editor toàn kịch bản

## Phạm vi thực hiện
Chỉ sửa `src/lib/story/editor.ts` (+ test), đúng brief. Không chạm `service.ts`/wiring —
brief liệt kê duy nhất `editor.ts` là file cần sửa; việc gọi `editScript` từ `writeChapterStep`
không nằm trong scope task này (ghi vào "việc còn nợ" bên dưới).

## Thiết kế
Brief chỉ cho 2 interface nguyên thuỷ (`critiqueScript`, `reviseScript`) nhưng test bullet #3
("lịch sử → gọi fact-check cho đoạn sửa") và #4 ("provider quota → trả nguyên văn + warning")
chỉ có ý nghĩa ở mức một vòng orchestrate (giống `polishOpening` orchestrate `review`+`rewrite`
cho đoạn mở đầu). Nên thêm 1 hàm thứ ba `editScript(ai, o)` ghép `critiqueScript` → `reviseScript`
→ (lịch sử + có `dossierText`) soát lại sự thật **chỉ đoạn vừa đổi** — tối đa 1 vòng, không lặp
như `polishOpening` (đúng "vòng tối đa 1 lần sau mở đầu" trong brief).

Mọi hàm nhận `ai: Ai` làm tham số đầu (DI, cùng kiểu/thứ tự với `review()`/`polishOpening` sẵn
có trong file) + object nghiệp vụ đúng field brief cho (`text, channel, rules, routes` /
`text, issues, channel, routes`).

## File đã sửa
- `C:/Users/admin/crew-t17/src/lib/story/editor.ts` — thêm:
  - `SCRIPT_ISSUE_KINDS`, `ScriptIssueKind`, `ScriptIssue`, `scriptIssueSchema`
  - `scriptCritiqueSchema`, `ScriptCritique`, `CritiqueScriptInput`, `critiqueScriptPrompt`, `critiqueScript`
  - `ReviseScriptInput`, `reviseScriptSchema`, `reviseScriptPrompt`, `reviseScript`
  - `factCheckRevisedParagraphs` (nội bộ, không export) — soát sự thật chỉ đoạn Script Editor đổi
  - `EditScriptInput`, `editScript` — orchestrator 1 vòng Critic → Script Editor (+ fact-check lịch sử), bắt `QuotaExhaustedError` → trả nguyên văn + warning
- `C:/Users/admin/crew-t17/src/lib/story/editor.test.ts` — thêm `queueAi` helper (AI giả trả lần lượt đúng y nguyên mỗi response, khác `fakeAi` cũ vì schema mỗi lượt khác nhau) + 4 `describe` block mới: `critiqueScript`, `reviseScript`, `editScript` (9 test case).

## Test
Lệnh: `node node_modules/vitest/vitest.mjs run src/lib/story/editor.test.ts`
Kết quả: **25/25 PASS** (16 test cũ không đổi + 9 test mới).

Các case mới cover đúng Step 1 của brief:
- `critiqueScript` chấm điểm + góp ý theo đoạn, prompt đánh số đủ đoạn, `routes` truyền thẳng vào request.
- `reviseScript`: không góp ý → giữ nguyên, không gọi AI; **chỉ đoạn có issue bị thay, số đoạn giữ nguyên**; góp ý trỏ `para` ngoài biên (AI bịa) → bỏ qua, không gọi AI.
- `editScript`: Critic sạch → giữ nguyên, không gọi Script Editor (1 lượt AI); có góp ý + kênh chuyện đời → chỉ sửa đúng đoạn, không fact-check; **kênh lịch sử + có `dossierText` → gọi fact-check cho đoạn sửa** (xác nhận đúng 3 lượt `generateJson`: critique → revise → fact-check); **hết quota giữa chừng → trả nguyên văn + warning khớp `/hết quota/`**, không ném lỗi.

## Typecheck / Lint / Clean-scan
`tsc --noEmit -p .` lọc theo file: 0 lỗi trên `src/lib/story/editor.ts` / `editor.test.ts` (1 lỗi ban đầu — ép kiểu `Ai`→`TextProvider` khi gọi `factCheckScript` — đã sửa bằng cast tường minh có ghi chú lý do).

`eslint src/lib/story/editor.ts src/lib/story/editor.test.ts`: không output (sạch).

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — ...
  pipeline\render.ts:1877 — MAGIC-NUMBER: số literal `60` — ...
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — ...
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(...)
  src/lib/crew/analyst.test.ts:67:  const edlWithColdOpen: Edl = { ... };
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking. 2 cảnh báo còn lại nằm ở file KHÔNG thuộc task này (pipeline/history-audio.ts,
pipeline/render.ts, pipeline/still.ts, pipeline/history-transitions.ts, src/lib/crew/analyst.test.ts)
— không sửa vì ngoài phạm vi được giao.

Lần quét đầu có 1 blocking trong chính diff của task (`editor.ts:204` biến `result` đặt tên chung
+ `editor.ts:149` magic number `100`) — đã sửa: đổi `result` → `revision`, thêm hằng
`SCRIPT_SCORE_MAX = 100` có TSDoc; quét lại 0 blocking.

## Bằng chứng clean code
- `editor.ts:critiqueScript` — contract rõ: input `{ text, channel, rules, routes }` + `ai`
  (dependency đầu, cùng style `review(ai, opening, check)` sẵn có), output
  `Promise<ScriptCritique>` (điểm + issues theo đoạn). Một trách nhiệm: gọi Critic, không sửa văn.
- `editor.ts:reviseScript` — guard rõ: `issuesByParagraph` lọc `para` ngoài biên trước khi dùng
  (AI bịa số đoạn không làm hỏng kết quả); early return khi không có góp ý hợp lệ (không gọi AI
  phí lượt) — đối chiếu đúng exemplar `polishOpening` (early return khi `!content.trim()`).
  Một trách nhiệm: chỉ viết lại đúng đoạn được chỉ, không đụng đoạn khác.
- `editor.ts:editScript` — orchestrator giống `polishOpening` về hình dạng (dependency `ai` đầu,
  `try/catch` phân biệt `QuotaExhaustedError` khỏi lỗi khác), nhưng khác hành vi theo đúng brief
  (quota → trả cảnh báo thay vì rethrow). `factCheckRevisedParagraphs` tách riêng, không export,
  chỉ xử lý đúng phần đoạn đổi — không tốn lượt fact-check cả kịch bản.
- Không ternary lồng, không object inline ẩn danh cho tham số export (mọi input đặt type có tên:
  `CritiqueScriptInput`, `ReviseScriptInput`, `EditScriptInput`), không dependency (*Service/*Repository)
  truyền vào hàm rời — chỉ `ai: Ai` (interface thuần sẵn có trong file, không phải class Nest).

## Việc còn nợ / giả định
- Giả định `channel: ChannelId` (`"lich-su" | "chuyen-doi"`) đúng kiểu brief ngụ ý (không ghi rõ
  kiểu, chỉ ghi tên field) — dùng type có sẵn trong `@/lib/crew/channel-style` để nhất quán với
  `film-editor.ts`/`CHANNEL_STYLE` thay vì `string` tự do.
- `rules: readonly string[]` để nơi gọi tự chọn bộ luật theo kênh (giống cách `OpeningCheck.rules`
  hiện có) — `editor.ts` không tự định nghĩa luật chấm toàn kịch bản mới, tránh trùng lặp với
  `OPENING_RULES`/`HISTORY_OPENING_RULES`/`LIFE_OPENING_RULES` đã có ở `prompts.ts`/`history.ts`/`life.ts`.

## Cập nhật: wiring vào `writeChapterStep` (theo ruling coordinator — "unwired code is a spec gap")

### Thay đổi thêm
- `src/lib/story/editor.ts` — `editScript` đổi kiểu trả về thành `EditScriptResult = { text; warning; critique: ScriptCritique | null }`
  (thêm field `critique` để nơi gọi ghi điểm/số góp ý vào `crew_jobs`; `critique` chỉ `null` khi Critic
  lỗi/hết quota ngay lượt chấm). Cập nhật `editor.test.ts` theo kiểu trả về mới (vẫn 25/25 pass).
- `src/lib/story/service.ts`:
  - Import `editScript`, `crewRoutes`/`loadCrewOverrides` (`@/lib/crew/overrides`), `ChannelId`
    (`@/lib/crew/channel-style`), `TextProvider` (`@/lib/ai/types`).
  - Trong `writeChapterStep`, NGAY SAU lượt chấm mở đầu (`if (mode === "start" && shouldPolishOpening())`,
    cùng khối đã ghi job `script-editor` từ Task 3): nếu `history || isLifeStory(s)` → gọi
    `runScriptCriticRound` (hàm mới, tách riêng để `writeChapterStep` không vượt ngưỡng 80 dòng logic
    của clean-scan) — hàm này gọi `editScript` với `rules: openingRules.rules` (TÁI DÙNG đúng
    `HISTORY_OPENING_CHECK.rules`/`LIFE_OPENING_CHECK.rules` đã tính sẵn ở `openingCheckFor(s, history)`
    ngay phía trên, không phát sinh rule set mới), `dossierText: history ? dossierText(chapter.dossier!) : undefined`,
    ghi 2 dòng `crew_jobs`: `critic` (`score`, `model`, summary "Điểm N, M góp ý"; lỗi/hết quota → `fail()`)
    và `script-editor` (summary theo có sửa hay không; có cảnh báo → `returned()`). Tiên hiệp (không
    `history`, không `isLifeStory`) không có Critic/Script Editor trong sổ nhân sự nên bỏ qua đúng spec §5.2.
  - Skip Vercel: dùng lại guard `shouldPolishOpening()` đã bọc cả khối (không thêm check riêng) — đúng yêu cầu "same guard".
  - Không chặn chương: `editScript` không bao giờ ném (đã thiết kế ở editor.ts); `writeChapterStep`
    không có try/catch quanh `runScriptCriticRound` vì không cần — lỗi Critic/Script Editor chỉ đi vào
    `warning`/`crew_jobs`, chương vẫn `save()` và trả `{ words, enough, warning }` như thường.
- `src/lib/story/service.test.ts` (**mới**) — fakes cho `@/db` (chain tối giản phân biệt theo bảng
  `chapters`/`series` + có/không `cols`), `@/lib/ai` (`textProvider` trả `generateText`/`generateJson` giả),
  `CrewRecorder` (ghi lại role/ctx + spy `done/returned/fail` theo đúng thứ tự `start`). 2 test case
  đúng yêu cầu coordinator:
  1. "Critic góp ý → Script Editor chỉ sửa đoạn bị chê, bản sửa được lưu + ghi crew_jobs critic/script-editor":
     ghép 3 lượt `generateJson` giả (chấm mở đầu đạt ngay → Critic góp ý 1 đoạn → Script Editor sửa đúng đoạn đó);
     assert nội dung đã lưu đúng bản sửa, thứ tự vai `["script-editor","critic","script-editor"]`,
     `critic.done` có `score`/`model`, `script-editor` (revision) `done` không `returned`.
  2. "Critic lỗi (AI hỏng) → giữ nguyên kịch bản vừa viết, không chặn chương, critic job ghi failed":
     `generateJson` ném lỗi ở lượt Critic → chương giữ đúng bản draft gốc, `warning` vẫn `null` (lỗi không
     phải quota — theo thiết kế editScript), `critic.fail` được gọi, `script-editor` (revision) `done`
     với summary "Không góp ý, giữ nguyên kịch bản".

### Test / Lint / Typecheck / Clean-scan (sau khi wiring)
- `node node_modules/vitest/vitest.mjs run src/lib/story` → **24 file / 210 test PASS** (gồm 2 test mới + 25 test editor.ts không đổi hành vi).
- `tsc --noEmit -p .` lọc theo file đã sửa: 0 lỗi trên `service.ts`/`service.test.ts`/`editor.ts`/`editor.test.ts`.
- `eslint` 4 file trên: sạch (1 warning `no-unused-vars` ở bản draft đầu của `service.test.ts` đã sửa trước khi chốt).
- `clean-scan.sh --branch` (sau khi tách `runScriptCriticRound` để qua ngưỡng 80 dòng logic của `writeChapterStep`):
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — ...
  pipeline\render.ts:1877 — MAGIC-NUMBER: số literal `60` — ...
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — ...
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(...)
  src/lib/crew/analyst.test.ts:67:  const edlWithColdOpen: Edl = { ... };
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking. 2 cảnh báo còn lại nằm ở file ngoài phạm vi (pipeline/*, analyst.test.ts), không sửa.
Lần quét đầu sau khi wiring có 1 blocking (`writeChapterStep` 81 dòng logic, vượt ngưỡng 80) — sửa bằng
cách tách `runScriptCriticRound` (hàm riêng, một trách nhiệm: gọi `editScript` + ghi 2 dòng `crew_jobs`);
quét lại 0 blocking.

### Commit
`ff5a7eb` — "feat(crew): wire Critic + Script Editor whole-script round into writeChapterStep" (branch `crew-t17`).

### Việc còn nợ / giả định (phần wiring, TRƯỚC khi có correction dưới đây — đã sửa)
- Theo đúng chỉ dẫn coordinator LÚC ĐÓ, `editScript` chạy NGAY SAU lượt chấm mở đầu, tức chỉ ở `mode === "start"`
  — coordinator đã gửi correction sửa đúng điểm này (xem mục "Correction" bên dưới), đã làm theo correction.

## Correction: chuyển vòng Critic toàn kịch bản từ `start` sang `finish`

Coordinator chỉnh lại: Critic chấm **CẢ kịch bản** nên phải chạy khi kịch bản đã CHỐT — ở `finish` (sau lượt
`continue` cuối, và với chương một lượt thì ở đúng lượt làm nội dung thành bản chốt), KHÔNG chạy ở `start`
(lúc đó phần lớn chương chưa viết xong). Giữ lượt chấm mở đầu (`polishOpening`) đúng nguyên vị trí cũ.

### Thay đổi
- `src/lib/story/service.ts`:
  - Gỡ lệnh gọi `runScriptCriticRound` khỏi khối `mode === "start"` (khối chấm mở đầu `polishOpening` giữ
    nguyên 100% như trước khi có correction).
  - Thêm lệnh gọi `runScriptCriticRound` vào khối `if (mode === "finish")`, chạy SAU `factCheckChapter`
    (soát sự thật CẢ kịch bản cho lịch sử — nếu còn lỗi không giải được, `factCheckChapter` ném
    `FactCheckFailedError` trước, Critic không chạy trên bản chưa đạt) và TRƯỚC khi sinh `summary`/lưu
    `status: "draft"` — để `content`/`summary`/`status` lưu cuối cùng đã phản ánh đúng bản Critic/Script
    Editor đã sửa. Lịch sử: `dossierText` vẫn được truyền vào `editScript` nên đoạn Script Editor sửa tiếp
    tục được soát sự thật lại (cơ chế có từ commit trước, không đổi) trước khi lưu.
  - Cùng guard Vercel với lượt chấm mở đầu: `(history || isLifeStory(s)) && shouldPolishOpening()` (giới
    hạn 300 giây/lượt của Vercel — Critic+Script Editor cho cả kịch bản còn tốn hơn chấm mở đầu).
  - `ctx: CrewJobCtx` chuyển lên đầu hàm (dùng chung cho cả 2 lượt ghi `crew_jobs` ở `start` và `finish`,
    thay vì khai lại trong khối `start`).
- `src/lib/story/service.test.ts` — viết lại theo đúng tình huống coordinator yêu cầu: chương **nhiều lượt**
  (`content` sẵn 3 đoạn, mô phỏng đã qua `start`+`continue` trước đó) rồi gọi `writeChapterStep(id, "finish")`:
  1. "Critic chấm đúng 1 lần ở finish, trên CẢ kịch bản": assert `generateJson` (critiqueScript+reviseScript)
     gọi đúng 2 lần tổng (không lặp theo số lượt continue), prompt của lượt chấm chứa đủ cả 3 đoạn `[0]`..`[2]`
     (chứng minh chấm trên toàn văn, không phải từng lượt), chỉ đoạn bị chê đổi, `status` → `"draft"`.
  2. "Critic lỗi ở finish": `content` giữ nguyên nguyên văn 3 đoạn, chương vẫn chốt sang `"draft"` (không bị
     chặn), job `critic` ghi `failed`.

### Test / Lint / Typecheck / Clean-scan (sau correction)
- `node node_modules/vitest/vitest.mjs run src/lib/story` → **24 file / 210 test PASS**.
- `tsc --noEmit -p .` lọc `service.ts`/`service.test.ts`: 0 lỗi.
- `eslint service.ts service.test.ts`: sạch (không output).
- `clean-scan.sh --branch`:
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` — ...
  pipeline\render.ts:1877 — MAGIC-NUMBER: số literal `60` — ...
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` — ...
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:export async function joinWithTransitions(...)
  src/lib/crew/analyst.test.ts:67:  const edlWithColdOpen: Edl = { ... };
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
⚠️  Có cảnh báo — review naming ledger thủ công, không chặn.
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
0 blocking (2 cảnh báo còn lại vẫn là file ngoài phạm vi task).

### Commit
`162c0e1` — "fix(crew): move whole-script Critic round from start to finish" (branch `crew-t17`, trên `ff5a7eb`).

### Việc còn nợ / giả định (sau correction)
- "Single-pass chapters wherever the chapter text becomes final" được hiểu là: với chương ngắn, caller có
  thể gọi `start` rồi gọi `finish` ngay (không cần `continue`) — vì `mode === "finish"` luôn là lượt cuối
  trước khi chuyển `status: "draft"`, hook ở `finish` tự động đúng cho cả 2 trường hợp (nhiều lượt / một
  lượt) mà không cần thêm logic phát hiện "đây là lượt cuối" riêng.
- Không thêm guard riêng cho tiên hiệp (XIANXIA) vì nó không `history` và không `isLifeStory` — giữ đúng
  điều kiện `history || isLifeStory(s)` đã có từ trước.
