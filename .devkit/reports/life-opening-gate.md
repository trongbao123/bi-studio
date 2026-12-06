# Báo cáo — LIFE-OPENING-GATE

Brief: `.devkit/design/LIFE-OPENING-GATE.md` (brief_version 1, mục 6 Scope đã cập nhật thêm 2 file ripple cơ học
+ migration drizzle — xem mục 6).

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
