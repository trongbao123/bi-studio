# Design Brief — LIFE-OPENING-GATE

- branch: feat-LIFE-OPENING-GATE
- created_at: 2026-12-07
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Số liệu YouTube Analytics 7/12/2026 (workflow audit) kênh chuyện đời: ~100% người xem còn ở ~45 giây, chỉ còn 34–59% ở ~1,5 phút, 15–32% ở ~4 phút; xem trung bình 6–13%. CTR 2,3–5% (không phải vấn đề chính). Kịch bản #21: đoạn 1 là hook tốt, đoạn 2 ("Sáu năm trước, tôi 24 tuổi, thợ hàn… lương 18 triệu… nhà cấp bốn… sổ đỏ…") là khối tiểu sử — đúng thứ `src/lib/story/life.ts:108` đã CẤM. Luật có nhưng không được thực thi vì:
(1) `polishOpening` (src/lib/story/editor.ts:103) hết lượt viết lại vẫn không đạt → trả bản ít lỗi nhất + `warning`, pipeline đi tiếp (cổng mềm); crew_jobs ghi "script-editor returned: Mở đầu chưa đạt" mà video vẫn dựng;
(2) biên tập viên AI lỗi (không phải hết quota) → `catch` trả bản hiện có với `warning: null` — bỏ qua im lặng (editor.ts:120–123);
(3) `shouldPolishOpening` = `!VERCEL` → viết từ nút trên web bỏ hẳn bước chấm mở đầu;
(4) Critic (chấm cả kịch bản) 58–60/100 → Script Editor sửa 1 lượt, không chấm lại, đi tiếp.

- Actor: `writeChapterStep` (src/lib/story/service.ts) + chỗ duyệt/đưa chương vào dựng (pipeline/daily.ts, src/app/actions.ts).
- AC-1 Given mở đầu vẫn trượt sau hết lượt viết lại, When kết thúc bước, Then chương KHÔNG được tự đưa vào dựng: đánh dấu cần xem (trạng thái/cờ hiện có phù hợp, vd giữ ở outline/needs-review — chọn cơ chế sẵn có ít xâm lấn), gửi Telegram nêu luật trượt + tiêu đề chương; chủ kênh có thể duyệt tay để đi tiếp.
- AC-2 Given biên tập viên AI lỗi (không phải hết quota), When chấm mở đầu, Then KHÔNG coi là đạt: trả warning rõ ("chưa chấm được") và áp AC-1 (hoặc để lượt sau chấm lại) — không bao giờ im lặng cho qua.
- AC-3 Given viết chương trên Vercel (server action), When bỏ qua chấm vì giới hạn 300s, Then chương được đánh dấu "chưa chấm mở đầu" và lượt chạy GitHub (daily) kế tiếp chấm + viết lại TRƯỚC khi chương được dựng.
- AC-4 Given Critic chấm < ngưỡng (đặt hằng, đề xuất 75), When Script Editor sửa xong, Then Critic chấm lại; tối đa 2 vòng; vẫn < ngưỡng → áp như AC-1 (giữ lại + Telegram). Ghi điểm từng vòng vào crew_jobs.
- AC-5 Given kênh lịch sử, When áp các cổng, Then dùng cùng cơ chế nhưng không phá soát sự thật hiện có; không đổi luật nội dung lịch sử.
- Behavior giữ nguyên: chương đạt ngay không tốn thêm lượt AI; hết quota (QuotaExhaustedError) vẫn ném như cũ để lượt sau làm.

## 2. Reuse

Lệnh: grep `polishOpening`, `shouldPolishOpening`, `scriptCriticRound`/`editScript`, `notify(`, trạng thái chương (`chapters.status`), chỗ daily chọn chương để dựng.
- Reuse: `polishOpening`, `editScript`, `notify` (Telegram), trạng thái chương hiện có, `CrewRecorder`.
- Extend: kết quả `polishOpening`/vòng Critic trả thêm cờ "blocked"; nơi chọn chương để dựng lọc cờ này.
- Tạo mới: chỉ khi cần một hàm thuần quyết định cổng (vd `openingGateVerdict`).

## 3. Algorithm & data structure

- Phương án A (chọn): cổng cứng ở cuối bước viết — kết quả trượt → chương không đủ điều kiện dựng + Telegram; chủ kênh duyệt tay mở khoá.
- Phương án B: tiếp tục viết lại vô hạn tới khi đạt. Đốt token, có thể không bao giờ đạt.
Chọn: A (có trần vòng).
Evidence: src/lib/story/editor.ts:polishOpening · src/lib/story/service.ts:writeChapterStep

## 4. Architecture & pattern

- Phương án A (chọn): quyết định cổng là hàm thuần, lưu kết quả vào chương (field/meta sẵn có), bộ chọn chương để dựng đọc nó.
- Phương án B: kiểm lại lúc dựng (chấm lại trong render). Tốn AI 2 lần, trễ.
Chọn: A.
Evidence: src/lib/story/service.ts

## 5. Performance & scale

- Chương đạt ngay: 0 lượt AI thêm. Chương trượt: thêm tối đa 1 vòng Critic + 1 Script Editor.

## 6. Scope

- src/lib/story/editor.ts
- src/lib/story/editor.test.ts
- src/lib/story/service.ts
- src/lib/story/service.test.ts
- src/app/actions.ts
- pipeline/daily.ts
- pipeline/daily.test.ts
- src/db/schema.ts

Thêm trong lúc build (ripple cơ học từ field DB mới `chapters.openingGate`, không phải đổi logic nghiệp vụ của 2 file này):
- pipeline/multi-channel.test.ts — fixture `chapter()` khai đủ field `Chapter`, thêm `openingGate: null`.
- src/lib/story/prompts.test.ts — fixture `ch()` khai đủ field `Chapter`, thêm `openingGate: null`.
- drizzle/0014_opening_gate.sql + drizzle/meta/_journal.json + drizzle/meta/0014_snapshot.json — migration cột `chapters.opening_gate` (drizzle-kit generate).

Thêm ở fix review round 1 (dk-reviewer blocked — kênh lịch sử historyauto lách hoàn toàn cổng AC-1/AC-5, xem
`.devkit/reviews/LIFE-OPENING-GATE.md` + `.devkit/reports/review-opening-gate-fix1.diff`):
- pipeline/history-script.ts — áp cổng mở đầu/kịch bản cho đường historyauto (`writeHistoryScript`, `pickReadyScript`, `queueReadyScript`, `startNextHistoryVideo`, `historyAutoStep`, `recheckHistoryScript`).
- pipeline/history-script.test.ts — test `pickReadyScript` loại blocked/pending.

Thêm ở fix review round 2 (dk-reviewer blocked — `openingGate != null` (không chỉ `blocked`) mới đủ điều kiện
chặn tự duyệt/dựng; sửa tay phải xoá cờ, không để sweep viết đè; xem `.devkit/reviews/LIFE-OPENING-GATE.md` +
`.devkit/reports/review-opening-gate-fix2.diff`):
- src/lib/story/opening-gate.ts (mới) — tách `hasUnresolvedOpeningGate`/`unnotifiedUnresolvedOpeningGate`/
  `markOpeningGateNotifiedStuck`/`notifyUnresolvedOpeningGateOnce` khỏi service.ts (tránh vượt ngưỡng dòng file,
  `OpeningGateState.notifiedStuck` mới — không migration, jsonb linh hoạt).
- pipeline/opening-gate-sweep.ts (mới) — tách `regradeOpeningGateBacklog` khỏi daily.ts (cùng lý do).
- src/db/schema.ts — `OpeningGateState` thêm field optional `notifiedStuck`.

File mới:
- .devkit/design/LIFE-OPENING-GATE.md — design brief của task này; không gộp vào file nào vì mỗi task một brief

Non-goals: đổi nội dung luật mở đầu/hook (life.ts) — chỉ thực thi; giao diện duyệt mới (dùng chỗ duyệt có sẵn).

## 7. Risk & verification

- Invariant: không chương nào trượt cổng được tự dựng; hết quota vẫn ném.
- Failure mode: Telegram lỗi → vẫn chặn, log cảnh báo.
- Test strategy: AC-1 polishOpening trượt → chương blocked + notify; AC-2 AI lỗi → warning khác null + blocked/để chấm lại; AC-3 viết trên Vercel → cờ chưa chấm, daily chấm trước khi dựng; AC-4 Critic < ngưỡng → chấm lại, 2 vòng vẫn thấp → blocked; chương đạt → không thêm lượt AI.
- Vận hành: hằng ngưỡng Critic + MAX vòng; rollback = revert.
- Nếu cần cột DB mới: ưu tiên dùng field JSON/meta sẵn có thay vì migration; nếu bắt buộc migration thì theo quy trình drizzle của repo.
