# Task 16 — Producer: thống kê đoàn + bản tin ngày

## Status: DONE (đã qua fix round 1)

Commit gốc: `538ca6f feat(crew): thống kê đoàn + bản tin ngày` (5 file của task này).
Commit fix round 1: nội dung đúng đã lên repo (xem mục "Ghi chú race git" — hash/message bị xáo trộn do 2 agent cùng `git commit` trong một worktree chia sẻ tại cùng thời điểm, nhưng diff đã xác minh khớp 100% làm việc dưới).

## Fix round 1 (theo review)

1. **[Important] HTML Telegram không escape.** `src/lib/notify.ts`: `notify()` nay trả `boolean` (đã gửi thành công hay chưa) thay vì nuốt lỗi âm thầm. `pipeline/crew/daily-brief.ts`: gọi `deps.notify(escapeHtml(text))` — escape TOÀN BỘ bản tin trước khi gửi (không dùng tag HTML thật trong bản tin nên escape cả chuỗi là an toàn, không mất markup có chủ đích). `saveBrief` (đánh dấu "đã gửi hôm nay") chỉ chạy SAU KHI `notify` trả `true`; `notify` trả `false` → `job.fail(...)`, KHÔNG lưu `app_settings`, lượt sau tự thử lại. Test `pipeline/crew/daily-brief.test.ts` dùng tiêu đề `"Trần & Lê <1789>"`, xác nhận tin gửi Telegram có `&amp;`/`&lt;`/`&gt;` còn bản lưu `app_settings` giữ nguyên bản raw.
2. **Minor — skip rate không còn tính `failed` là skip.** `src/lib/crew/stats.ts`: `aiQcSkipRate` giờ chỉ xét lượt `qc` trạng thái `done`/`skipped` (loại `failed` khỏi CẢ tử số và mẫu số — hạ tầng sập không nói lên AI có soát hay không).
3. **Minor — lead time không bị cắt theo cửa sổ `days`.** `leadTimeHoursOf` tìm "lượt việc đầu tiên" trong TOÀN BỘ `jobs` truyền vào (không lọc theo `days`), chỉ cần `channel-manager` đăng xong NẰM TRONG cửa sổ. `pipeline/crew/daily-brief.ts` (`defaultRecentJobs`) truy vấn bù: sau khi lấy lượt trong `days` ngày, tìm `videoId` có `channel-manager done` trong đó rồi truy vấn LẠI toàn bộ lịch sử `crew_jobs` của đúng các `videoId` này (không cắt ngày), gộp vào tập trả về.
4. **Minor — published-yesterday lọc bằng SQL.** `defaultPublishedYesterday` nay lọc `publishAt` bằng `gte`/`lt` ngay trong câu `where` (mốc đầu/cuối ngày VN tính qua `vnDayRange`, dùng `VN_OFFSET_MS` export từ `pipeline/episode-plan.ts`), không kéo hết video `published` về rồi lọc JS.
5. **Minor — mở lượt crew_jobs sau khi kiểm tra 1 bản tin/ngày.** `dailyBrief` kiểm `lastBriefDay()` TRƯỚC, return sớm nếu đã có bản tin hôm nay — không còn `recorder.start("producer")` rồi `job.skip(...)` mỗi lần job daily chạy lại trong ngày đã gửi.

### Test/tsc/lint/clean-scan sau fix round 1

```
node node_modules/vitest/vitest.mjs run pipeline/crew/daily-brief.test.ts src/lib/crew/stats.test.ts
```
→ 2 test files passed, 19 tests passed (13 stats + 6 daily-brief, thêm test escapeHtml + notify-thất-bại + skip-rate-loại-failed + lead-time-ngoài-cửa-sổ).

```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "daily-brief|stats.ts|notify.ts|episode-plan.ts"
```
→ không output (sạch).

```
node node_modules/eslint/bin/eslint.js src/lib/crew/stats.ts src/lib/crew/stats.test.ts pipeline/crew/daily-brief.ts pipeline/crew/daily-brief.test.ts src/lib/notify.ts pipeline/episode-plan.ts
```
→ không output (sạch).

```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
```
→ `0 blocking · 2 cảnh báo` — 2 warn còn lại (`pipeline/history-audio.ts`, `pipeline/render.ts`, `pipeline/still.ts` magic-number; `pipeline/history-transitions.ts`, `src/lib/crew/analyst.test.ts` "With") đều KHÔNG thuộc file của task này (Task 11b/code cũ).

### Ghi chú race git (quan trọng cho reviewer)

Worktree này bị 2 agent cùng chạy `git add`/`git commit`/`git reset` đồng thời (tôi — Task 16 fix round 1 — và agent Task 11b). Hệ quả: nhiều lần commit bị XÁO TRỘN — nội dung diff đúng của một bên nhưng bị gắn message của bên kia (do cả hai cùng ghi vào `.git/refs/heads/<branch>` gần như cùng lúc). Đã xác minh kỹ bằng `git diff HEAD -- <6 file của task 16>` → **rỗng** (nội dung trên working tree khớp 100% với HEAD) và `node_modules/vitest` + `tsc` + `eslint` + `clean-scan.sh --branch` đều chạy sạch trên cây làm việc hiện tại — **không mất nội dung**, chỉ commit message/hash bị lệch cặp. Tôi không rebase/amend thêm để tránh làm hỏng tiếp commit của agent Task 11b đang chạy song song; nếu cần lịch sử git sạch, một trong hai agent (lúc không còn ai ghi đồng thời) nên `git commit --amend` lại đúng message cho đúng commit, hoặc coordinator xác nhận nội dung đã đúng và bỏ qua nhãn message bị lệch.

## Files

- `src/lib/crew/stats.ts` (mới) — `crewStats(jobs, days=7)` THUẦN (không I/O): gộp `crew_jobs` theo vai trong `days` ngày gần nhất (tính theo `startedAt`, `Date.now()` làm mốc — test khoá bằng `vi.setSystemTime`, cùng cách `pipeline/crew/analyst-job.test.ts` đang dùng).
- `src/lib/crew/stats.test.ts` (mới) — 11 test: returnRate (bỏ qua `running`, không chia 0), avgScore (trung bình/`null`), bottleneck (tổng phút không phải trung bình, hoà → returnRate), aiQcSkipRate (lượt `qc` đã xong), leadTimeHours (có/không đủ mốc), cửa sổ `days`.
- `pipeline/crew/daily-brief.ts` (mới) — `dailyBrief(o)`: đọc `crew_jobs`/video đăng hôm qua/Sổ kinh nghiệm qua `deps` tiêm được → `crewStats` → AI viết bản tin ≤ 12 dòng → Telegram + `app_settings["daily_brief"]`. Tối đa 1 bản tin/ngày (khoá `vnDay`), AI lỗi dùng bản tin số liệu thô, lỗi bất kỳ bước nào chỉ cảnh báo (ghi `crew_jobs(role="producer")` done/skip/fail).
- `pipeline/crew/daily-brief.test.ts` (mới) — 5 test: đã có bản tin hôm nay → skip; đường happy path (AI viết, lưu, gửi, đóng lượt done); AI lỗi → fallback digest; `aiQcSkipRate > 0.3` → dòng cảnh báo đầu; DB lỗi đọc `crew_jobs` → không ném ra ngoài, đóng lượt fail.
- `pipeline/daily.ts` (sửa) — thêm `import { dailyBrief } from "./crew/daily-brief"` + gọi `await dailyBrief({ provider: textProvider() }).catch(...)` ngay sau `await runAnalystDaily();`.

## Quyết định cần reviewer soi (brief để builder tự quyết)

1. **`aiQcSkipRate` — không có `output.aiCoverage` trong `crew_jobs`.** Đọc `pipeline/crew/revision.ts` (Task 11, đã có trong repo): lượt `qc` chỉ ghi `qcJob.done({ summary, score })`, KHÔNG ghi `output` — không có `aiCoverage` lưu lại ở tầng `crew_jobs`. Theo `src/lib/crew/qc-score.ts` (`scoreVideo`), `score` chỉ `null` đúng lúc `aiCoverage === 0` (toàn bộ cửa sổ bị skip). Tôi dùng dấu hiệu này (`status==="done" && score==null`, cộng `status` `skipped`/`failed`) làm tử số `aiQcSkipRate`, mẫu số là lượt `qc` ĐÃ XONG (`done|returned|failed|skipped`). **Hạn chế đã biết:** không phân biệt được skip MỘT PHẦN (vài cửa sổ trong lượt, `0 < aiCoverage < 1`) — giá trị đó không được lưu. Muốn chính xác hơn phải thêm `output: { aiCoverage }` vào `qcJob.done(...)` ở `revision.ts` (ngoài phạm vi file tôi được giao, và đang bị Task 11b sửa song song).
2. **`leadTimeHours`** — spec §9 ghi "thời gian từ 'duyệt chương' đến 'đăng'" nhưng `crew_jobs` không có lượt nào tên "duyệt chương". Tôi lấy mốc "đăng" = lượt `channel-manager` `status="done"` (`finishedAt`), mốc bắt đầu = `startedAt` SỚM NHẤT trong mọi lượt `crew_jobs` của video đó (gần nhất với lúc bắt đầu sản xuất chương, tức ngay sau duyệt). Video chưa có lượt `channel-manager` done thì không tính vào trung bình → `null` khi không video nào đủ.
3. **`LessonsOverview` (quy tắc mới/giữ/gỡ)** — `crew_lessons` không có cột thời điểm đổi trạng thái (chỉ có `createdAt` lúc tạo `trial`), nên KHÔNG thể lọc "giữ/gỡ TRONG ngày". Tôi tách: `newRules` = lượt `trial` tạo trong 7 ngày (có mốc thời gian đúng), `activeCount`/`retiredCount` = TỔNG hiện có (không giới hạn ngày) — đã ghi rõ trong TSDoc `defaultLessonsOverview` để không ai hiểu lầm là "mới đổi hôm nay". Không tự thêm cột DB (ngoài phạm vi: brief chỉ cho tạo `stats.ts`/`daily-brief.ts`, sửa bước `daily`).
4. **AI route của Producer** — `crewRoutes("producer", overrides)` luôn có `[claude-cli]` từ sổ nhân sự (`roster-front.ts`), nên nhánh fallback `[claude-cli, gemini]` (ruling task-16, tránh rơi về chuỗi viết truyện) chỉ kích hoạt khi ai đó ghi đè trên web thành rỗng — đã code đúng theo ruling, dù khó test được nhánh thật (chỉ test được `crewRoutes` trả rỗng qua override giả nếu cần; chưa viết thêm test riêng cho nhánh này vì logic 1 dòng, đã có `overrides.test.ts` phủ hành vi "override rỗng → dùng mặc định").

## Test

```
node node_modules/vitest/vitest.mjs run pipeline/crew/daily-brief.test.ts src/lib/crew/stats.test.ts
```
→ 2 test files passed, 16 tests passed.

```
node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "daily-brief|stats.ts"
```
→ không output (sạch).

## Lint

```
node node_modules/eslint/bin/eslint.js src/lib/crew/stats.ts src/lib/crew/stats.test.ts pipeline/crew/daily-brief.ts pipeline/crew/daily-brief.test.ts pipeline/daily.ts
```
→ không output (sạch, 0 lỗi/cảnh báo).

## Clean-scan

```
bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
```
Output (quét toàn bộ diff branch, gồm cả file agent Task 11b đang sửa song song trong cùng worktree):
```
❌ Biến tên vô nghĩa (temp/tmp/foo/bar/xxx/dummy/stuff) — đặt theo giá trị domain nó chứa
  pipeline/render.ts:823:  const bar = o.progressBar ? ... — KHÔNG phải file của task này (Task 11b).
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc
  pipeline\history-audio.ts:104 — KHÔNG phải file của task này.
  pipeline\still.ts:179 — KHÔNG phải file của task này.
⚠️  Tên gộp concern bằng "With"
  pipeline/history-transitions.ts:129 — KHÔNG phải file của task này.
  src/lib/crew/analyst.test.ts:67 — KHÔNG phải file của task này (test cũ, không đổi ở commit này).
Kết quả: 1 blocking · 2 cảnh báo
```
Đã xác nhận bằng `git status --porcelain` trước khi commit: `pipeline/render.ts`, `pipeline/history-revision.ts` là working-tree changes của agent khác (worktree chia sẻ), `pipeline/crew/qc-outcome.ts` là file mới của agent khác — không nằm trong 5 file đã `git add`/commit của task 16. Sau khi sửa `input` → `o` (NAME-JUNK, tham số danh từ chung) trong `daily-brief.ts`, 0 blocking/warn còn lại thuộc file của task này.

## Việc còn nợ / giả định

- `aiQcSkipRate` chỉ phát hiện skip TOÀN BỘ lượt QC, không phát hiện skip MỘT PHẦN (xem mục 1) — muốn chính xác hơn cần Task 11/11b thêm `output.aiCoverage` vào `qcJob.done(...)` ở `revision.ts`, ngoài phạm vi task này.
- `LessonsOverview.activeCount/retiredCount` là snapshot tổng hiện có, không phải "đổi trong ngày" — cần thêm cột timestamp đổi trạng thái vào `crew_lessons` nếu muốn đúng nghĩa "giữ/gỡ hôm nay" (không tự thêm cột DB, ngoài phạm vi brief).
- Chưa viết trang Studio đọc `crewStats`/`daily_brief` (không thuộc Task 16 — brief chỉ yêu cầu `stats.ts` thuần "cho Studio pages later").
