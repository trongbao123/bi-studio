# Task 21 report — Studio: nav, Command Center, Nhân sự AI

Worktree: `C:/Users/admin/crew-t21` (branch `crew-t21`), commit `c3537d9`.

## Files

- `src/lib/nav.ts` — thêm mục nav "Đoàn phim" (`/studio`, icon `Users`) + breadcrumb cho `/studio`, `/studio/crew`, `/studio/crew/[role]`.
- `src/lib/crew/roster.ts` — thêm `DEPARTMENT_LABEL` (tên tiếng Việt phòng ban) để lưới Nhân sự nhóm thẻ theo phòng.
- `src/lib/crew/queries.ts` (mới) — dữ liệu Command Center + hồ sơ vai: `crewNow()`, `recentJobsForRole()`, `roleWeekStats()`, cùng các hàm thuần test được: `parseQcScoreFromError`, `sortAwaitingApproval`, `latestRunningByRole`, `quotaWarningsOf`. "Chờ duyệt" lọc `videos.status="failed"` có `error` bắt đầu `"QC: approval"` (đúng brief, tạm thời tới khi Task 12 thêm trạng thái thật).
- `src/lib/crew/queries.test.ts` (mới) — 12 test cho các hàm thuần trên.
- `src/app/studio/page.tsx` (mới) — Command Center: cảnh báo "Kết nối lại YouTube" (dựa `needsReconnect` cho cả 2 kênh), 4 khối (đang làm theo vai, Chờ duyệt, nút thắt tuần + tỉ lệ chưa QC AI, bản tin ngày) + cảnh báo quota.
- `src/app/studio/crew/page.tsx` (mới) — lưới 28 vai nhóm theo phòng ban, mỗi thẻ: đang làm/rảnh, số việc 7 ngày, cờ "Nút thắt".
- `src/app/studio/crew/[role]/page.tsx` (mới) — hồ sơ vai: thống kê 7 ngày, trình chỉnh chuỗi AI + bật/tắt, các trường hồ sơ (trách nhiệm, kỹ năng, công cụ, quyền, đầu vào/ra, chuẩn nghiệm thu, dự phòng), bảng 20 việc gần nhất.
- `src/app/studio/actions.ts` (mới) — `saveCrewOverrideAction` (ghi `app_settings["crew_overrides"]`); không đụng `approveVideo`/`returnVideo` (thuộc Task 12).
- `src/components/crew/role-ai-editor.tsx` (mới) — client component chỉnh chuỗi AI (Select hiện có) + bật/tắt, gọi `saveCrewOverrideAction`.
- `src/components/crew/approval-row.tsx` (mới) — 1 dòng video Chờ duyệt; nút Duyệt/Trả về **khoá cứng** (`disabled`, `title="Sắp có — nút Duyệt/Trả về cần server action của Task 12."`).

## Test

- `node node_modules/vitest/vitest.mjs run src/lib/crew` → **110 passed (7 test files)**, gồm 12 test mới của `queries.test.ts` (gom running theo vai, parse điểm QC từ `videos.error`, sắp Chờ duyệt theo điểm, cảnh báo quota skip).
- `node node_modules/typescript/bin/tsc --noEmit -p .` → không có lỗi ở file của task (đã chạy `next dev` một lần để sinh `.next/types`/`PageProps`; baseline lỗi cũ trong `pipeline/three-render.ts` v.v. không liên quan, giữ nguyên).
- `node node_modules/eslint/bin/eslint.js <các file đã sửa>` → sạch, 0 lỗi/cảnh báo.

### clean-scan.sh --branch

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER (code cũ, không thuộc task)
  pipeline\render.ts:1877 — MAGIC-NUMBER (code cũ, không thuộc task)
  pipeline\still.ts:179 — MAGIC-NUMBER (code cũ, không thuộc task)
  src\app\studio\crew\[role]\page.tsx:14 — TSDOC-EXPORT: default export trang (không file page.tsx nào trong repo có TSDoc trên default export — giữ đúng quy ước hiện có)
  src\app\studio\crew\[role]\page.tsx:45 — MAGIC-NUMBER: `100` (tỉ lệ % → text, cùng kiểu literal size/percent dùng khắp codebase, vd usage/page.tsx)
  src\app\studio\crew\[role]\page.tsx:135 — MAGIC-NUMBER: `12` (kích thước icon Loader2, theo đúng quy ước `size={12..16}` dùng khắp components hiện có)
  src\app\studio\crew\page.tsx:12 — TSDOC-EXPORT: default export trang (như trên)
  src\app\studio\crew\page.tsx:60 — MAGIC-NUMBER: `13` (icon size)
  src\app\studio\page.tsx:20 — TSDOC-EXPORT: default export trang (như trên)
  src\app\studio\page.tsx:41 — MAGIC-NUMBER: `16` (icon size)
  src\app\studio\page.tsx:61 — MAGIC-NUMBER: `16` (icon size)
  src\app\studio\page.tsx:78 — MAGIC-NUMBER: `14` (icon size)
⚠️  Tên gộp concern bằng "With" (pipeline/history-transitions.ts, src/lib/crew/analyst.test.ts — code cũ, không thuộc task)
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh
```

Đã sửa 1 lỗi blocking ban đầu (`NAME-JUNK` ở `src/app/studio/actions.ts` — tham số `input`/biến `value` quá chung) bằng cách đổi tên `override`/`merged`/`normalizedOverrides` theo domain trước khi commit. Các cảnh báo còn lại (MAGIC-NUMBER cho icon size/percent, TSDOC-EXPORT trên default export trang) đúng quy ước đang dùng khắp codebase (không file `page.tsx` nào có TSDoc trên default export, icon size luôn là literal `size={N}`) — giữ nguyên để không lệch exemplar, không tự thêm hằng số/quy ước mới.

## Bằng chứng clean code

- `src/lib/crew/queries.ts:parseQcScoreFromError` — input `string`, output `number | null`, guard rõ (regex không khớp hoặc "chưa chấm được" → `null`), một trách nhiệm (parse), không I/O.
- `src/lib/crew/queries.ts:sortAwaitingApproval` — thuần, không sửa mảng gốc (test riêng kiểm), rank `null` thành `-Infinity` với TSDoc giải thích rõ lý do nghiệp vụ.
- `src/lib/crew/queries.ts:latestRunningByRole` — guard `status !== "running"` early-continue, dedupe theo `startedAt` mới nhất, không ternary lồng.
- `src/app/studio/actions.ts:saveCrewOverrideAction` — I/O (DB) nằm ở server action (`"use server"`), không phải file policy/util; input là 1 object `SaveCrewOverrideInput` có tên (không positional).
- `src/components/crew/role-ai-editor.tsx` — client component, không chạm DB trực tiếp, gọi qua server action; theo đúng khuôn `AiRoutingEditor` đã có (exemplar vetted: `Select` hiện có, nút đưa lên/xuống/xoá/thêm cùng class `btn-secondary`/`btn-primary`).

## Việc còn nợ / giả định

- **Không chạy được `next build`/`next dev` (turbopack) trong worktree này** — lỗi môi trường có sẵn, không do task: turbopack coi `node_modules/next` (symlink trỏ ra ngoài `crew-t21`, tới store pnpm của repo chính `ma-ton-studio`) là "ngoài workspace root" nên từ chối hermetic build (`Could not find the Next.js package`). Chạy `next dev --webpack` thì qua được lỗi đó nhưng gặp lỗi khác, có sẵn, không liên quan: thiếu gói `three` trong `node_modules` (dùng ở `src/components/three/engine.ts`, tải bởi layout nền toàn site) → mọi trang (cả trang cũ như `/series`) đều 500 khi chạy `--webpack`, không riêng `/studio`. Đã xác minh KHÔNG đụng tới việc cài lại `node_modules` (theo đúng ràng buộc common-context). Vì vậy không chụp được màn hình thật; đã dùng `next dev` (turbopack, dù lỗi render) để sinh `.next/types` xác nhận các route `/studio`, `/studio/crew`, `/studio/crew/[role]` được Next nhận diện đúng (`routes.d.ts` có đủ 3 route).
- Không có `ADMIN_PASSWORD` trong `.env.local` của worktree — không login được qua UI thật; đã dùng Basic Auth (`isAuthorized`) với password tạm đặt qua env khi test cục bộ (không ghi vào `.env.local`, không commit).
- Mobile 390px: chưa xác minh bằng mắt do không chụp được màn hình (xem trên); đã dùng layout `grid`/`flex-wrap` nhất quán với các trang hiện có (`usage/page.tsx`, `settings/ai/page.tsx`) nên tin cậy không tràn ngang, nhưng CẦN reviewer tự mở `/studio` trên máy có `node_modules`/`three` đầy đủ để xác nhận bằng mắt.
- `roleWeekStats`/`crewNow` mỗi lần load trang kéo toàn bảng `crew_jobs` (giống `pipeline/crew.ts` hiện có) — chưa phân trang/cache; nếu bảng lớn sau này cần tối ưu, không nằm trong phạm vi task này.
