# Task 2 report — bảng `crew_jobs`, `crew_lessons` + CrewRecorder

## What

- `src/db/schema.ts`: thêm `crewJobs` (cột đúng spec §6: id, video_id/chapter_id/series_id nullable, role, status, attempt, model, started_at, finished_at, summary, output jsonb, score, run_url; index `(video_id)` và `(role, started_at)`) và `crewLessons` (spec §9: id, role, channel, rule, evidence jsonb, status, created_at, trial_video_ids int[], metric_before/after jsonb, reason). `role` giữ kiểu `CrewRoleId` (text có `$type`), `status` text union theo đúng mô tả brief ("status text union"). Export `CrewJob`/`CrewLesson` qua `$inferSelect`, cộng các type phụ `CrewJobStatus`, `CrewLessonStatus`, `CrewLessonMetric`.
- `drizzle/0012_crew.sql` + `drizzle/meta/_journal.json` (+ `drizzle/meta/0012_snapshot.json`): sinh bằng `node node_modules/drizzle-kit/bin.cjs generate --name crew` — đúng quy trình repo đang dùng (mỗi migration có file `.sql` + entry journal + snapshot json), không viết SQL tay.
- `pipeline/crew.ts` (mới): `CrewRecorder` (DI constructor nhận `dbClient` — mặc định `db` thật, test tiêm bản giả), `CrewJobHandle` (`done/returned/fail/skip`), `capOutput`, `crewJobsFor`. Lỗi DB ở `start`/update (`done`/…) chỉ `console.warn`, không ném — theo mẫu `pipeline/progress.ts:Tracker`.
- `pipeline/crew.ts` (test, mới): 7 test case theo Step 1 của brief.

## TDD RED/GREEN

- RED: viết `pipeline/crew.test.ts` trước khi có `pipeline/crew.ts` → `node node_modules/vitest/vitest.mjs run pipeline/crew.test.ts` báo `Cannot find module './crew'` (1 suite failed, 0 test chạy).
- GREEN: sau khi thêm `pipeline/crew.ts` → 7/7 test pass:
  - `start` ghi `running` + `started_at` đúng payload (role, videoId...).
  - DB ném lỗi ở `start` → không ném, chỉ `console.warn`, trả handle no-op.
  - `done` ghi `finished_at`, `summary` cắt đúng 300 ký tự (test input 400 ký tự), `model`.
  - DB ném lỗi lúc `done` (update) → không ném, chỉ `console.warn`.
  - Handle no-op (do DB chết ở `start`) gọi `done/returned/fail/skip` đều không ném, không gọi `dbClient()`.
  - `capOutput` object nhỏ giữ nguyên.
  - `capOutput` object 300 KB → `{ truncated: true, bytes }` với `bytes > 200_000`.

## Verify đã chạy

```
node node_modules/vitest/vitest.mjs run pipeline/crew.test.ts
  Test Files  1 passed (1)
  Tests  7 passed (7)

node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "pipeline/crew|src/db/schema"
  (không có output — sạch; lỗi tsc có sẵn trong repo ở file khác không liên quan task này)

node node_modules/eslint/bin/eslint.js pipeline/crew.ts pipeline/crew.test.ts src/db/schema.ts
  (không có output — sạch)

bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
  🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
  ════════════════════════════════════════════
  🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
  ════════════════════════════════════════════
  Kết quả: 0 blocking · 0 cảnh báo
  ✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

(Lần chạy đầu clean-scan báo 1 blocking: tham số `done(result: CrewJobResult)` — tên chung `result` — đã đổi thành `outcome`, chạy lại → 0 blocking/0 warn.)

## Migration — ruling thay cho chạy DB thật

Theo ledger ruling, KHÔNG chạy `node scripts/migrate.mjs` lên Supabase. Thay vào đó:

- SQL sinh tự động bởi `drizzle-kit generate` (không viết tay) — cùng cơ chế mà `scripts/migrate.mjs` dùng để áp migration, nên tính nhất quán schema ↔ SQL được đảm bảo tĩnh ngay tại thời điểm generate (drizzle-kit đọc `src/db/schema.ts`, diff với snapshot `drizzle/meta/0011_snapshot.json`, xuất `0012_crew.sql` + `0012_snapshot.json` + journal entry — không cần kết nối DB cho bước `generate`, chỉ `migrate`/`push` mới cần).
- Đã đọc lại `drizzle/0012_crew.sql` để soát: 2 `CREATE TABLE`, 2 `CREATE INDEX`, không có cú pháp lạ, khớp cột đã khai trong schema.
- Không có Postgres local trong môi trường này để chạy thử `migrate.mjs` — không thử giả lập bằng DB khác ngoài phạm vi được giao.

## Concerns / giả định

- `videoId`/`chapterId`/`seriesId` trong `crewJobs` KHÔNG có FK (`.references()`) — khác với `videos.chapterId`. Lý do: bảng log/audit, nullable tuỳ vai, không muốn insert job thất bại vì ràng buộc FK khi ví dụ `videoId` tham chiếu video đã bị xoá hoặc job ghi trước khi video tồn tại. Spec §6 chỉ nói "nullable tuỳ vai", không nói rõ FK cứng — nếu reviewer muốn FK (có thể `ON DELETE SET NULL`), đây là điểm cần xác nhận lại, sẽ cần sửa migration trước khi nó chạy trên DB thật (chưa chạy nên sửa không tốn gì).
- `capOutput`: đo bằng `Buffer.byteLength(JSON.stringify(output), "utf8")` — nếu `output` là `undefined`, `JSON.stringify` trả `undefined` (không phải string); đã thêm `?? ""` để không vỡ `Buffer.byteLength`. Test chỉ phủ object nhỏ/lớn như brief yêu cầu, chưa test riêng `undefined`/`null` — nằm trong scope "không quá brief", báo để reviewer biết.
- `crewJobsFor` dùng `db()` trực tiếp (không DI) — theo đúng convention hiện có của repo (mọi hàm pipeline khác gọi `db()` thẳng); brief chỉ yêu cầu DI cho test của `start`/`done` (CrewRecorder), không có test case nào cho `crewJobsFor` nên không thêm DI ở đây để tránh vẽ thêm lớp không cần (RV-OVERENGINEER).
- Chưa có vai nào (`pipeline/crew/*.ts`) gọi `CrewRecorder` — đó là việc của các task sau (film-editor, revision…), đúng phạm vi Task 2 chỉ là hạ tầng ghi nhận.

## Fix round 1 (review 97af63e)

Phản hồi coordinator: `capOutput` gọi `JSON.stringify` ngoài try/catch — object circular hoặc `BigInt` ném `TypeError` đồng bộ ra khỏi `handle.done(...)`, vi phạm luật ràng buộc "lỗi ghi `crew_jobs` chỉ cảnh báo, không làm hỏng render" (vì `done()` không khai `async` nên throw đồng bộ, không phải promise reject). Cộng 3 việc rẻ.

Đã sửa:
- `pipeline/crew.ts:capOutput` — bọc `JSON.stringify` trong try/catch; không serialize được → trả `{ truncated: true, unserializable: true }` thay vì ném. Vì `done/returned/fail/skip` chỉ gọi `capOutput` (không còn thao tác có thể ném nào khác trước khi vào `close()`/try của `updateCrewJob`), không cần tách thêm patch-building vào try riêng.
- `pipeline/crew.ts:crewJobsFor` — `orderBy(crewJobs.startedAt, crewJobs.id)` thêm `id` làm khoá sắp phụ, tránh thứ tự không ổn định khi hai job trùng `started_at` (độ phân giải timestamp).
- `src/db/schema.ts` — thêm đoạn TSDoc giải thích `crewJobs` cố ý không có FK tới `videos/chapters/series`: đây là sổ ghi việc (audit log) cần giữ lại dù sản phẩm đã bị xoá; `pipeline/clips.ts:90,166` xoá cứng dòng `videos` (Short hết hạn/trùng) — FK cascade sẽ xoá luôn lịch sử ghi việc, không phải hành vi muốn.
- `pipeline/crew.test.ts` — bỏ dead code `const handle = await expect(...).resolves...; void handle;` (gán biến không dùng tới, dòng `void handle` đánh lừa là có xử lý); thêm test "output không serialize được (circular) thì không ném, ghi dấu unserializable".
- `pipeline/crew.ts:capOutput` dòng khai báo thêm `// clean-scan-allow: chữ ký do brief chốt verbatim, đổi tên phá hợp đồng` — thân hàm dài lên 11 dòng sau khi thêm try/catch khiến rule naming-scan (danh từ chung `output` trong khối > 8 dòng) bật; chữ ký `capOutput(output, maxBytes)` do task brief chốt nguyên văn (không tự đổi tên tham số được).

Test thêm (8/8 pass, trước là 7):
```
it("output không serialize được (circular) thì không ném, ghi dấu unserializable", async () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  await expect(handle.done({ summary: "xong", output: circular })).resolves.toBeUndefined();
  expect(patch.output).toEqual({ truncated: true, unserializable: true });
});
```

Verify đã chạy lại sau fix:
```
node node_modules/vitest/vitest.mjs run pipeline/crew.test.ts
  Test Files  1 passed (1)
  Tests  8 passed (8)

node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "pipeline/crew|src/db/schema"
  (không có output — sạch)

node node_modules/eslint/bin/eslint.js pipeline/crew.ts pipeline/crew.test.ts src/db/schema.ts
  (không có output — sạch)

bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
  🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
  ════════════════════════════════════════════
  🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
  ════════════════════════════════════════════
  Kết quả: 0 blocking · 0 cảnh báo
  ✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

Commit: `51042ac fix(crew): capOutput không ném khi output không serialize được`.
