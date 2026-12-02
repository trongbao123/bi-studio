# Task 1 — Sổ nhân sự + chuỗi AI theo vai

## What

- `src/lib/crew/roster.ts`: `CrewRoleId` (28 id đúng danh sách brief), `Department`, `LessonScope` (= `CrewRoleId`, vai đọc bài học của chính mình), `CrewRole` type đúng §5.1, `ROSTER` (ghép `ROSTER_FRONT` + `ROSTER_BACK`), `CREW_ROLE_IDS`, `roleById`. Thuần — chỉ import type `Route` từ `@/lib/ai/routing`, không DB.
- `src/lib/crew/roster-front.ts` / `roster-back.ts`: dữ liệu 28 vai (copy trách nhiệm/AI/công cụ/chuẩn nghiệm thu/dự phòng từ spec §5.2 + §7–9), tách làm 2 file vì gộp một file vượt ngưỡng 400 dòng logic của clean-scan.
- `src/lib/crew/overrides.ts`: `CrewOverrides`, `CREW_OVERRIDES_KEY = "crew_overrides"`, `crewRoutes(id, overrides)` (ghi đè `models` không rỗng thắng mặc định), `roleEnabled(id, overrides)` (ghi đè `enabled` thắng; vai không `optional` luôn bật), `loadCrewOverrides(fresh?)` (đọc `app_settings["crew_overrides"]`, cache 60 giây, cùng mẫu với `loadRouting`/`loadImageRouting`). Helper thuần (`crewRoutes`, `roleEnabled`, `normalizeCrewOverrides`) tách khỏi loader DB.
- `src/lib/ai/types.ts`: thêm `TextRequest.routes?: Route[]`.
- `src/lib/ai/index.ts`: tách `RouterProvider.chainFor(req)` — có `req.routes` (lọc theo `canRun` như chuỗi task) thì dùng chuỗi đó thay `task`; không có thì giữ nguyên hành vi cũ (suy `task` từ `tier`, đọc `loadRouting()`).

## Tests (TDD)

- RED (trước khi implement): `node node_modules/vitest/vitest.mjs run src/lib/crew src/lib/ai/index.test.ts` → 2 suite lỗi "Cannot find module './roster'"/"'./overrides'" + 1 test index.test.ts fail (`lastModel` = 'gpt-5' thay vì 'model-b', vì `routes` chưa được RouterProvider dùng, rơi về `task` mặc định).
- GREEN (sau implement): cùng lệnh → `3 passed (3 files) / 18 passed`.
- Toàn bộ `src/lib/ai` + `src/lib/crew`: `9 passed / 78 passed` (không phá routing.test.ts, cli.test.ts, grok.test.ts… hiện có).

Nội dung test:
- `roster.test.ts`: đúng 28 vai/id duy nhất; mọi vai có `responsibilities/skills/tools/permissions` length ≥ 1 + `title/qualityGate/fallback` không rỗng; `video-artist.optional === true`; `film-editor/qc/critic` có `models[0]`; `critic.models[0].provider !== writer.models[0].provider`; `writer` đầu `claude-cli`, `critic` đầu `codex-cli`; `qc.models[0]==="gemini-cli"`, `qc.models[1]==="gemini"`; `video-artist` không có route/tool Grok.
- `overrides.test.ts`: `crewRoutes` mặc định/ghi đè thắng/ghi đè rỗng → mặc định; `roleEnabled` mặc định tắt (`video-artist`)/mặc định bật (`qc`)/ghi đè `enabled:true` bật vai tuỳ chọn.
- `src/lib/ai/index.test.ts` (mới): mock `AnthropicProvider`/`OpenAIProvider` + `loadSecrets`; route A lỗi thường → sang B, `lastModel` đúng model B; A và B đều `QuotaExhaustedError` → ném `QuotaExhaustedError`; không truyền `routes` → vẫn chạy theo `task` như cũ (không set `DATABASE_URL` nên không đụng DB thật).

## Verify

- Typecheck file đã sửa: `tsc --noEmit -p .` lọc theo path — không có lỗi mới ở `src/lib/crew/*`, `src/lib/ai/index.ts`, `src/lib/ai/types.ts`, `src/lib/ai/index.test.ts`.
- Lint: `eslint src/lib/crew/*.ts src/lib/ai/index.ts src/lib/ai/types.ts src/lib/ai/index.test.ts` → sạch.
- Clean-scan: `clean-scan.sh --branch` → ban đầu 2 blocking (tên chung `value`/`result` trong `overrides.ts`, `roster.ts` vượt 400 dòng) — đã sửa (đổi tên biến theo domain, tách roster thành `roster-front.ts`/`roster-back.ts`) → **0 blocking · 0 cảnh báo**.

## Files

- Create: `src/lib/crew/roster.ts`, `src/lib/crew/roster-front.ts`, `src/lib/crew/roster-back.ts`, `src/lib/crew/roster.test.ts`, `src/lib/crew/overrides.ts`, `src/lib/crew/overrides.test.ts`, `src/lib/ai/index.test.ts`
- Modify: `src/lib/ai/types.ts`, `src/lib/ai/index.ts`

## Concerns

- `LessonScope` (§5.1 `memory: LessonScope[]`) chưa có định nghĩa chính thức trong spec ngoài câu "vai đọc loại bài học nào" — tôi định nghĩa `LessonScope = CrewRoleId` (đọc bài học của chính vai mình), khớp §9 "Writer, Director, Film Editor, Image Artist, SEO đọc quy tắc active + trial của vai mình". Task 2 (bảng `crew_lessons`) nên xác nhận lại giả định này.
- Vài vai có AI thật là nhà cung cấp ảnh/giọng đọc (Grok, Codex ảnh, VieNeu, WhisperX…) không nằm trong `ProviderId` hiện tại (`anthropic/openai/gemini/claude-cli/codex-cli/gemini-cli/openrouter`) nên `models: []` theo đúng hướng dẫn brief, mô tả AI thật trong `tools`. `researcher` (Grok chat/X search) cũng không có provider text tương ứng trong `ProviderId` nên dùng `claude-cli` làm AI chính trong `models` và ghi "grok-search" ở `tools` — builder task sau (nếu thêm Grok text provider) nên xem lại vai này.
- `input`/`output` của từng vai là mô tả tự do (schema zod thật sẽ do Task 2+ định nghĩa, ví dụ `edl.ts` cho `film-editor`) — không ràng buộc test, chỉ mang tính tài liệu.

Commit: `cabe96c feat(crew): sổ nhân sự 28 vai + chuỗi AI theo vai`

## Fix report — review round 1

Hai finding từ coordinator trên `cabe96c`:

1. **[Important] Trùng logic lọc route**: `overrides.ts` tự khai `ALL_PROVIDER_IDS` (chép tay `PROVIDERS.map(p => p.id)`) và `normalizeRoutes` chép lại cách lọc của `normalizeRouting` trong `src/lib/ai/routing.ts` nhưng thiếu `trim().slice(0,80)` và trần `MAX_ROUTES` — đã lệch khỏi bản gốc.
2. **[Spec §5.1] `roleEnabled` cho tắt cả vai bắt buộc**: `{"qc":{"enabled":false}}` trước đây tắt được `qc` (không `optional`), trái §5.1 ("vai bật/tắt được trên trang Quy trình" chỉ áp dụng vai `optional: true`).

### Fix

- `src/lib/ai/routing.ts`: tách phần lọc route dùng chung thành `export function normalizeRouteList(raw: unknown): Route[]` (bỏ provider không hợp lệ, `trim().slice(0,80)` model, cắt tối đa `MAX_ROUTES`). `normalizeRouting` giờ gọi hàm này thay vì tự lọc.
- `src/lib/crew/overrides.ts`: xoá `ALL_PROVIDER_IDS`/`normalizeRoutes` riêng, `normalizeCrewOverrides` (đổi từ private sang export để test được trực tiếp, không cần DB) gọi `normalizeRouteList` từ `@/lib/ai/routing`.
- `src/lib/crew/overrides.ts`: `roleEnabled` đọc `roleById(id).optional` trước — vai không `optional` trả `true` luôn, bỏ qua `overrides[id]?.enabled`; vai `optional` mới xét ghi đè (mặc định `false` khi không ghi đè).

### Tests thêm

- `src/lib/ai/routing.test.ts` → `describe("normalizeRouteList")`: cắt khoảng trắng model (`" opus "` → `"opus"`); mọi `provider` hiện có trong `PROVIDERS` được nhận (lặp qua `PROVIDERS` thay vì hard-code — provider mới thêm vào `PROVIDERS` tự được chấp nhận); bỏ route sai hình dạng/provider lạ và cắt về tối đa 8 route (`MAX_ROUTES`).
- `src/lib/crew/overrides.test.ts`:
  - `roleEnabled("qc", { qc: { enabled: false } }) === true` (vai bắt buộc không tắt được).
  - `describe("normalizeCrewOverrides")`: cắt khoảng trắng model ghi đè qua `crew_overrides`; nhận provider lấy từ `PROVIDERS` (test dùng `openrouter`) thay vì danh sách hard-code riêng.

### Verify

```
node node_modules/vitest/vitest.mjs run src/lib/ai src/lib/crew
# Test Files  9 passed (9)
# Tests  84 passed (84)

node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "src/lib/crew|src/lib/ai/(routing|index|types)"
# (không có output — không lỗi mới)

node node_modules/eslint/bin/eslint.js src/lib/crew/*.ts src/lib/ai/routing.ts src/lib/ai/routing.test.ts src/lib/ai/index.ts src/lib/ai/types.ts
# (không có output — sạch)

bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch
# lần đầu: 1 blocking (tên `list` chung trong routing.ts normalizeRouteList) → đổi tên thành `rawRoutes`
# lần sau: Kết quả: 0 blocking · 0 cảnh báo — ✅ CLEAN SCAN xanh
```

Commit fix: `19a027f fix(crew): dùng chung normalizeRouteList, chỉ vai optional mới bật/tắt được`
