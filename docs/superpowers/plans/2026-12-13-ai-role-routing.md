# AI-ROLE-ROUTING — Định tuyến AI theo việc, một nguồn duy nhất

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`).

**Goal:** Mỗi nơi gọi AI khai `job` id; MỘT resolver trả chuỗi hiệu lực (mặc định + ghi đè DB + chính sách); backend, web và script cùng dùng; thống kê theo việc (lượt, token, chi phí quy đổi, GPU, thời gian); Voice/QC không fallback cloud; Film Director/Editor dùng Astra mọi cửa sổ.

**Architecture:** `src/lib/ai/jobs.ts` (bảng `AI_JOBS` thuần) → `job-routing.ts` (resolver thuần + nạp ghi đè khoá `ai_job_routes`) → `RouterProvider.chainFor` và mọi trang web. Thống kê ở bảng mới `ai_job_usage`; `ai_usage` giữ nguyên cho quota.

**Tech Stack:** TypeScript, drizzle (postgres), vitest (`pnpm exec vitest run <file>`), Next.js bản trong repo (đọc `node_modules/next/dist/docs/` trước khi sửa trang/server action), tsx cho script.

**Brief:** `.devkit/design/AI-ROLE-ROUTING.md` (nguồn thiết kế; đổi hướng = sửa brief trước). **Worktree:** `C:/Users/admin/ma-ton-studio-feat-AI-ROLE-ROUTING`.

## Global Constraints

- Bảng chuỗi mặc định đúng bảng chủ kênh (brief mục 1); Writer giữ `gemini-cli gemini-4-neon-high → gemini-cli gemini-4-carbon-medium → codex-cli ""`. Astra = `codex-cli gpt-6.2-astra`; Opus = `claude-cli opus`; Sonnet = `claude-cli sonnet`; Gemini phụ = `gemini-cli gemini-4-carbon-medium` (câu hỏi mở Q2); Codex = `codex-cli ""`.
- Chuỗi mặc định KHÔNG route trả phí (anthropic/openai/gemini API/openrouter). Router KHÔNG tự chèn route nào ngoài chuỗi.
- Opus chỉ ở job `allowOpus` = director, story-architect, outline, hook, script-doctor, film-editor (dự phòng), film-director (dự phòng).
- Voice và video-qc là `kind:"local"`: không route văn bản, không fallback cloud (ivoi, Gemini TTS, Gemini QC, API).
- Quy tắc devkit: commit test đỏ RIÊNG trước code (`bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/test-first.sh record --task AI-ROLE-ROUTING --label <nhãn> -- <lệnh test>`); đặt tên theo `naming-cleancode.md`/`naming-variables.md`, TSDoc theo `tsdoc.md`; không verb `handle/process/manage/perform/do/check` đứng đầu tên hàm mới; không ternary lồng; `pipeline/render.ts` đã lớn: thay đổi trong nó chỉ nhỏ tại chỗ, logic mới đặt module riêng.
- KHÔNG ghi DB thật khi dev. Dry-run migrate chỉ SELECT. `--apply` chỉ chạy khi chủ kênh duyệt (ngoài plan).
- Lệnh kiểm: `pnpm exec vitest run <file>` từng task; cuối: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/verify.sh large` (Windows: `MATON_AGY_BIN=` xem memory devkit-windows-quirks).

## Review Focus

- Mọi nơi gọi AI (34 điểm trong brief mục 2/4) có `job` đúng nghĩa, không gán nhầm Opus job cho việc phụ → Task 5–8 + Task 15 (quét tĩnh).
- Resolver không bao giờ trả chuỗi rỗng/trái chính sách; override sai không làm sập pipeline → Task 2, 3.
- Web == backend cùng một chuỗi (kể cả `accountGeminiRoutes`, lọc chính sách) → Task 11, 12.
- Voice/QC không đường rơi cloud còn sót (grep `speak(`, `speakTurns(`, `reviewVideoWindow`, `ivoi`) → Task 9, 10.
- Token: CLI không trả token phải là null, không 0/bịa → Task 13.
- Migrate idempotent, dry-run không ghi, writer giữ chuỗi hiệu lực → Task 14.
- Deploy lệch web/runner: khoá cũ không bị xoá → Task 14, 16.

---

### Task 1: Bảng việc `AI_JOBS` + snapshot đúng bảng chủ kênh

**Files:** Create `src/lib/ai/jobs.ts`, `src/lib/ai/jobs.test.ts`. Read-only: `src/lib/ai/routing.ts` (kiểu `Route`).

- [ ] **Step 1: Test đỏ** `jobs.test.ts`: (a) snapshot toàn bộ 16 hàng bảng chủ kênh: `expect(defaultChainOf(id)).toEqual([...])` từng route (provider, model, thứ tự) — gồm writer 3 route, director/story-architect/outline/hook/script-doctor = [opus, astra], story-bible = [sonnet, gemini], fact-check = [gemini, codex], summary = [gemini, sonnet], seo = [codex, gemini], film-director = film-editor = [astra, opus], technical-editor = [codex, sonnet], voice/video-qc/render `kind:"local"` chuỗi []; (b) quét `AI_JOBS`: không route Opus ở job ngoài `allowOpus`; không `claude-cli` model rỗng; không provider thuộc {anthropic, openai, gemini, openrouter}; mọi job có `label` tiếng Việt, `group`; (c) `isAiJobId("seo") === true`, `isAiJobId("story") === false`.
- [ ] **Step 2: Chạy đỏ** `pnpm exec vitest run src/lib/ai/jobs.test.ts` (FAIL: thiếu module). Ghi `test-first.sh record --label jobs-table`, commit `test(ai): bảng việc AI theo bảng chủ kênh (đỏ)`.
- [ ] **Step 3: Cài** `jobs.ts`: `export type AiJobId = ...` (union literal 16 job bảng + 13 job phụ ở brief mục 4 + `script-critic`, `thumbnail-text`, `description-headings` nếu tách), `AiJobDef = { label; group: "content"|"production"|"post"|"growth"|"engineering"; kind: "text"|"local"; chain: readonly Route[]; allowOpus: boolean; localEngine?: string }`, `AI_JOBS: Record<AiJobId, AiJobDef>`, `jobById`, `isAiJobId`, `AI_JOB_IDS`. Hằng route đặt tên: `OPUS`, `SONNET`, `ASTRA`, `CODEX`, `GEMINI_LIGHT`, `GEMINI_WRITER_HIGH`, `GEMINI_WRITER_MEDIUM`.
- [ ] **Step 4: Chạy xanh** cùng lệnh; commit `feat(ai): bảng việc AI (AI_JOBS) khớp bảng chủ kênh`.

### Task 2: Resolver thuần + chính sách

**Files:** Create `src/lib/ai/job-routing.ts`, `src/lib/ai/job-routing.test.ts`. Modify `src/lib/ai/routing.ts` (export lại `accountGeminiRoutes`, thêm `isMeteredProvider`).

- [ ] **Step 1: Test đỏ**: `resolveJobChain("film-editor", {})` = bảng mặc định; override hợp lệ thắng, qua `accountGeminiRoutes` (gemini API → gemini-cli); override rỗng → mặc định; override chứa Opus ở job không `allowOpus` → route đó bị bỏ + `warnings` nêu lý do, còn lại giữ; mọi route bị bỏ → mặc định + cảnh báo; override có anthropic/openai → bỏ (cảnh báo `metered`); job `kind:"local"` → `routes: []` + `localEngine`; `resolveJobChain` thuần (không đổi input, gọi 2 lần cùng kết quả); film-director/film-editor kết quả giống nhau cho mọi tham số cửa sổ (không có tham số cửa sổ).
- [ ] **Step 2:** chạy đỏ; commit test (`test-first.sh record --label resolver`).
- [ ] **Step 3: Cài** `type JobChain = { job; routes: Route[]; source: "default"|"override"; warnings: string[]; localEngine?: string }`, `resolveJobChain(job, overrides)`, `assertChainAllowed(job, routes): { routes; warnings }` (+ `ChainPolicyError` khi lưu từ web), `normalizeJobOverrides(raw)` (lọc job lạ qua `isAiJobId`, route qua `normalizeRouteList`), `JOB_ROUTES_KEY = "ai_job_routes"`, `describeJobChain(job, overrides)` (chuỗi nhãn cho web: `"Opus → Astra"` dùng `PROVIDERS` label + model).
- [ ] **Step 4: Xanh**; commit.

### Task 3: Nạp override từ DB + RouterProvider dùng resolver, bỏ luna, bỏ task/routes

**Files:** Modify `src/lib/ai/index.ts`, `src/lib/ai/index.test.ts`, `src/lib/ai/types.ts`, `src/lib/ai/usage.ts`. Create nothing mới (loader nằm ở `job-routing.ts`: `loadJobOverrides(fresh?)` cache 60 s, DB lỗi → `{}`).

- [ ] **Step 1: Test đỏ** (`index.test.ts`, mock providers sẵn có): (a) `generateText({job:"seo",...})` thử đúng thứ tự [codex, gemini]; (b) request thiếu `job`/job lạ → ném `Error` tiếng Việt nêu id; (c) `generateText({job:"voice"})` (local) → ném, không gọi provider; (d) claude-cli hết lượt mà chuỗi không có codex → KHÔNG gọi `codex-cli gpt-6-luna` (kỳ vọng `QuotaExhaustedError`); (e) mọi route hết quota → `QuotaExhaustedError`; (f) override trong DB (mock `loadJobOverrides`) thắng; (g) không còn `req.routes`/`req.task` (kiểm bằng typecheck).
- [ ] **Step 2:** chạy đỏ, commit test.
- [ ] **Step 3: Cài**: `TextRequest.job: AiJobId` (bắt buộc), xoá `task`, `routes`, `role` (dòng cũ `tier` giữ vì CLI dùng `cheap` chọn reasoning effort codex); `chainFor` = `resolveJobChain(req.job, await loadJobOverrides()).routes.filter(canRun)`; xoá nhánh luna (`index.ts` khối `if (route.provider === "claude-cli" && …)`) và `PLAN_MODEL` nếu không còn dùng; `withUsageRole` → `withJob(req.job, …)` (Task 13 hoàn thiện). `loadRouting/ROUTING_KEY` giữ tạm CHỈ cho migrate (Task 14), đánh dấu `@deprecated`.
- [ ] **Step 4:** `pnpm exec vitest run src/lib/ai` — **typecheck sẽ đỏ ở các nơi gọi** (làm Task 5–8). Commit (`pnpm typecheck` chưa bắt buộc xanh cho tới Task 8).

### Task 4: Ghi nhận GIÁ và hình dạng lỗi chính sách trên web (server action) — đặt nền cho Task 11

**Files:** Create `src/app/studio/ai/actions.ts`, `src/app/studio/ai/actions.test.ts`.

- [ ] **Step 1: Test đỏ**: `saveJobRoutesAction(job, routes)` (server action) chặn job lạ, chặn route vi phạm chính sách (trả `ActionState` lỗi, KHÔNG ghi), chuẩn hoá route, chỉ giữ override khi khác mặc định (như `pruneOverrideToChanges`), cập nhật cache. Dùng lại mẫu `src/app/studio/actions.test.ts`.
- [ ] **Step 2–4:** đỏ → commit test → cài (dùng `normalizeJobOverrides`, `assertChainAllowed`) → xanh → commit. `ActionState` tái dùng từ `src/app/actions.ts`.

### Task 5: Gán `job` — nhóm chuyện đời/lịch sử (src/lib/story)

**Files:** Modify `src/lib/story/service.ts`, `editor.ts`, `fact-check.ts`, `life-architect.ts`, `life-director.ts`, `life-doctor.ts`, `life-doctor-revision.ts`, `life-doctor-rounds.ts`, `life-outline-doctor.ts`, `life-outline-rounds.ts`, `script-critic.ts`, `storyboard.ts`; các `*.test.ts` đi kèm.

Ánh xạ (file:line theo brief, xác minh lại khi sửa):
`service.ts:82` story-bible · `:111` outline · `:354/361` summary · `:371` writer · `editor.ts:95` opening-grader · `:116` hook · `:214` script-critic · `:285` script-doctor · `fact-check.ts:87` fact-check · `life-architect.ts:94,96` story-architect · `life-director.ts:131` director · `life-doctor.ts:181` script-critic · `life-doctor-revision.ts:69` script-doctor · `life-doctor-rounds.ts:107` script-doctor (viết lại) · `life-outline-doctor.ts:66` outline-doctor, `:128` story-architect · `storyboard.ts:107` film-director.

- [ ] **Step 1: Test đỏ** — mỗi module có test mock `TextProvider` ghi lại request: khẳng định `job` đúng (dùng helper `src/lib/ai/job-spy.ts` hoặc mock sẵn trong test; tạo helper trong test dir, không export production). Thêm test mới cho `service.ts` (summary/outline/bible/writer), `fact-check.ts`, `editor.ts` (hook, opening-grader, doctor), `storyboard.ts`.
- [ ] **Step 2:** chạy đỏ; commit test.
- [ ] **Step 3: Cài**: thay `task:/role:/routes:` bằng `job:`; XOÁ `crewRoutes(...)`, `noChargeRoutes(...)` ở các nơi này (resolver đã áp chính sách); `ReviseScriptInput.routes`, `critique({routes})` bỏ tham số routes (dọn kiểu + test).
- [ ] **Step 4:** `pnpm exec vitest run src/lib/story` xanh; commit từng nhóm nhỏ (`refactor(ai): …`).

### Task 6: Gán `job` — pipeline nội dung/SEO/tăng trưởng

**Files:** Modify `pipeline/prompts.ts`, `history-meta.ts`, `episode.ts`, `compile.ts`, `clips.ts`, `short-backfill.ts`, `rethumb.ts`, `life-rethumb.ts`, `description.ts`, `companion-export.ts`, `trends.ts`, `i2v.ts`, `life-reference.ts`, `voice-cast.ts`, `src/lib/seo-optimize.ts`, `pipeline/render.ts` (chỉ dòng hook-line `:1828` → `job:"hook-line-picker"`); tests đi kèm.

Ánh xạ: seo = `prompts.ts:74 (videoMeta)`, `history-meta.ts:120`, `episode.ts:70`, `compile.ts:162`, `clips.ts:52`, `short-backfill.ts:38`, `rethumb.ts:43`, `life-rethumb.ts:47`, `companion-export.ts:81`, `seo-optimize.ts:49`; description-headings = `description.ts:48` (mặc định = summary chain); scene-prompts = `prompts.ts:114,140`, `i2v.ts:23`; trend-analyst = `trends.ts:84`; reference-analyst = `life-reference.ts:183,191`; voice-cast = `voice-cast.ts:183`.

- [ ] **Step 1:** test đỏ cho từng module có test sẵn (spy request.job); module chưa có test dùng quét tĩnh Task 15.
- [ ] **Step 2–4:** đỏ → commit test → sửa → xanh → commit.

### Task 7: Gán `job` — đoàn phim (pipeline/crew) + bỏ `routesForWindow`

**Files:** Modify `pipeline/crew/film-editor.ts`, `owner-return-edl.ts`, `analyst-job.ts`, `daily-brief.ts`, `research-job.ts`, `retention-editor.ts`, `pre-render.ts`, `colorist.ts`; Delete `src/lib/crew/window-routes.ts`, `window-routes.test.ts`; tests liên quan (`film-editor.test.ts`, `daily-brief.test.ts`, `analyst-job.test.ts`…).

- [ ] **Step 1: Test đỏ**: film-editor cửa sổ đầu VÀ cửa sổ sau cùng `job:"film-editor"` (không tham số cửa sổ); cold open `film-editor`; `patchEdl` `technical-editor`; `owner-return-edl` `technical-editor`; daily-brief `director` (Q1 mặc định: nếu chủ kênh chọn Executive Producer; nếu không, đổi thành `producer` — dòng duy nhất, ghi chú trong test) ; analyst `analyst`; retention `retention`; colorist qua `withJob("colorist")`; researcher fallback `researcher`. Test xoá `window-routes.test.ts`; thêm test "không còn file window-routes" (grep trong test coverage Task 15).
- [ ] **Step 2–4:** commit test → cài (xoá `routesForWindow`, `FALLBACK_PRODUCER_ROUTES`, `crewRoutes(...)` ở pipeline; colorist/pre-render lấy chuỗi qua `resolveJobChain("colorist", overrides)`; `pre-render.ts:61` lọc Gemini giữ qua `resolveJobChain("retention")`) → xanh → commit.

### Task 8: Dọn kiểu cũ và làm typecheck xanh

**Files:** Modify `src/lib/ai/routing.ts` (xoá `AiTask`, `TASKS`, `Routing`, `defaultRouting`, `promote`, `normalizeRouting`; giữ `Route`, `PROVIDERS`, `DEFAULT_MODEL`, `normalizeRouteList`, `accountGeminiRoutes`, `isCli`, image routing), `routing.test.ts`, `src/lib/crew/overrides.ts` (xoá `crewRoutes`, `primaryRouteLabel`, `models` khỏi `CrewOverrideEntry`; giữ `enabled/limit`), `overrides.test.ts`, `roster*.ts` (thay `models: Route[]` bằng `jobs: AiJobId[]`; vai không có job: `[]`), `roster.test.ts`, `pipeline/ai-check.ts` (`defaultRouting().story` → model mặc định cố định theo provider), `src/lib/flow/*`.

- [ ] **Step 1: Test đỏ**: `roster.test.ts`: mọi `job` trong roster tồn tại; `writer.jobs` chứa `writer`; vai local (voice, qc, subtitles…) `jobs` rỗng hoặc `local`; `overrides.test.ts` không còn `models`.
- [ ] **Step 2–4:** commit test → cài → `pnpm typecheck && pnpm exec vitest run src/lib` xanh → commit. (Đây là mốc typecheck xanh đầu tiên.)

### Task 9: Voice — chặn fallback cloud

**Files:** Modify `pipeline/render.ts` (khu `narratorEngines`, vòng engine ~`:1918-1940`, nhánh `else if (life)` Gemini ~`:1941-1965`), tạo `pipeline/voice-engines-policy.ts` + test, `pipeline/tts-engines.test.ts`, `src/lib/crew/roster-front.ts` (sửa tools/fallback của Voice).

- [ ] **Step 1: Test đỏ** `voice-engines-policy.test.ts`: `narratorEnginesLocalOnly({life:true})` chỉ có `VieNeu` (không `ivoi`); `TTS_ENGINE=ivoi` tường minh vẫn cho ivoi (ghi đè thủ công, ghi log cảnh báo trả tiền); khi mọi engine local lỗi `isEngineUnavailable` → ném `VoiceUnavailableError` (hàm thuần `pickVoiceOutcome`) thay vì trả "dùng Gemini"; kênh `main` (dừng) giữ Gemini (Q5) qua tham số `channelPolicy`. Cập nhật `tts-engines.test.ts` (kỳ vọng cũ `["VieNeu","ivoi"]` → `["VieNeu"]`).
- [ ] **Step 2–4:** commit test → cài: `narratorEngines` bỏ ivoi trừ khi `TTS_ENGINE=ivoi`; vòng engine: không engine nào dùng được → `throw new VoiceUnavailableError(reasons)` (video giữ hàng đợi như `QuotaExhaustedError`, nhớ nhánh bắt ở nơi gọi render để job `voice` ghi failed + lý do); xoá nhánh Gemini cho life/history. Verify bằng `pnpm exec vitest run pipeline/tts-engines.test.ts pipeline/voice-engines-policy.test.ts pipeline/render.test.ts` (nếu có) → commit.

### Task 10: Video QC — khoá local, không đổi cấu hình

**Files:** Modify `src/lib/ai/gemini-video.ts` (đánh dấu `@deprecated`, không export mới), tạo `pipeline/crew/qc-local-only.test.ts`, `src/lib/crew/roster-back.ts` (QC `jobs: []`, tools giữ).

- [ ] **Step 1: Test đỏ/khoá**: (a) quét tĩnh: không file production nào ngoài `gemini-video.ts` import `reviewVideoWindow`/`defaultGeminiCli`; (b) `qcEngine()` với `QC_ENGINE` trống ⇒ `configuredEngineDeps` trả `{}` và `DEFAULT_DEPS.reviewWindow` ném `QC_DISABLED_REASON` (không gọi mạng); (c) `QC_ENGINE=kaggle` lỗi ⇒ rơi CPU, KHÔNG gọi provider văn bản (mock `textProvider` ném nếu bị gọi).
- [ ] **Step 2–4:** (a)-(c) đa số đã xanh ngay (khoá hồi quy, ghi rõ trong commit); sửa mọi chỗ còn sót nếu đỏ → commit `test(ai): khoá QC chỉ chạy local`.

### Task 11: Bảng thống kê `ai_job_usage` + ghi nhận (hạ tầng)

**Files:** Modify `src/db/schema.ts` (bảng `aiJobUsage`), `drizzle/0017_ai_job_usage.sql` (+ meta, sinh bằng `pnpm exec drizzle-kit generate`), tạo `src/lib/ai/job-usage.ts`, `job-usage.test.ts`; modify `src/lib/ai/usage.ts` (+test).

- [ ] **Step 1: Test đỏ** `job-usage.test.ts` (không DB): `buildUsageDelta({job, provider, model, ok, limited, durationMs, usage})` thuần: tokens null giữ null; `estimateCostUsd({model, tokensIn, tokensOut})` trả null khi thiếu token hoặc model không có giá; có giá → số micro-USD nguyên; `mergeDeltas` cộng dồn; `jobUsageSummary(rows, days)` nhóm theo job, tính TB thời gian. `usage.test.ts`: `recordUsage` KHÔNG còn ghi `_role:`.
- [ ] **Step 2–4:** commit test → cài `aiJobUsage` (day, job, provider, model, calls, failures, quotaHits, tokensIn, tokensOut, costMicros, durationMs, gpuSeconds; unique(day,job,provider,model)), `recordJobUsage(delta)` (try/catch, upsert cộng dồn), `withJob(job, fn)` (AsyncLocalStorage, thay `withUsageRole`), bảng giá `PRICE_PER_MTOK` tham chiếu có `source`+ngày kiểm trong TSDoc → xanh → commit. `pnpm exec drizzle-kit generate` chỉ sinh file, KHÔNG `migrate`/`push` lên DB thật.

### Task 12: Đọc token/chi phí từ CLI + router ghi usage theo lượt

**Files:** Create `src/lib/ai/cli-usage.ts`, `cli-usage.test.ts` (fixture JSON); modify `src/lib/ai/cli.ts` (+`cli.test.ts`), `types.ts` (`TextProvider.lastUsage?: CallUsage`), `index.ts` (router gọi `recordJobUsage` mỗi lượt, kể cả lỗi/hết quota, đo thời gian).

- [ ] **Step 0 (spike, ghi kết quả vào commit message):** trên máy/runner có CLI, chạy một lượt nhỏ để lấy JSON thật: `claude -p --output-format json` (xác nhận `usage`, `total_cost_usd`, `modelUsage`), `codex exec --json -o out.txt -` (xác nhận `turn.completed.usage`), `gemini -p … -o json` (xác nhận `stats.models.<m>.tokens`); Antigravity: xác nhận không có token. Lưu fixture đã ẩn thông tin vào `src/lib/ai/__fixtures__/`. Không chạy được ở máy dev → đánh dấu `BLOCKED` và dùng fixture theo tài liệu (nguồn trong brief mục 3), KHÔNG báo xong tác vụ này.
- [ ] **Step 1: Test đỏ** `extractCliUsage(kind, stdout)` cho 3 fixture + Antigravity ⇒ `{tokensIn:null,...}`; claude có `costUsd` từ `total_cost_usd`; hỏng JSON → `null` toàn bộ, không ném.
- [ ] **Step 2–4:** commit test → cài (codex: thêm `--json` vào `buildCommand` CHỈ nếu spike xác nhận không phá `-o`; nếu không, tokens null) → router ghi `recordJobUsage` → xanh → commit.

### Task 13: GPU + thời gian cho việc local (voice, QC, render, i2v)

**Files:** Modify `pipeline/kaggle.ts` (`recordGpuUsage(seconds, day, job?)`; vẫn ghi `_kaggle_gpu` cho quota), `pipeline/tts-kaggle.ts`, `pipeline/qc-kaggle.ts`, `pipeline/qc-cpu.ts`, `pipeline/i2v.ts`, `pipeline/render.ts` (một lời gọi `recordJobUsage({job:"render", durationMs})` ở cuối dựng), tests (`kaggle.test.ts`, `tts-kaggle.test.ts`).

- [ ] **Step 1: Test đỏ**: `recordGpuUsage` có `job` ghi thêm 1 dòng `ai_job_usage` (mock db), vẫn ghi `_kaggle_gpu`; voice/QC ghi `provider:"local"`, `durationMs`, `gpuSeconds` (CPU: gpuSeconds 0).
- [ ] **Step 2–4:** đỏ → commit test → cài → xanh → commit.

### Task 14: Migrate `ai_routing` + `crew_overrides` → `ai_job_routes` (dry-run mặc định)

**Files:** Create `scripts/migrate-ai-job-routes.ts` (CLI mỏng, tsx), `src/lib/ai/job-migration.ts` (`planJobMigration` thuần), `job-migration.test.ts`; `package.json` thêm script `ai:migrate-routes`.

- [ ] **Step 1: Test đỏ** `planJobMigration({aiRouting, crewOverrides})`: (a) writer `[neon-high, carbon-medium, codex]` == mặc định ⇒ `overrides: {}`, `report` ghi "writer: trùng mặc định mới — chuỗi hiệu lực không đổi"; (b) writer override KHÁC mặc định (vd thêm openrouter) ⇒ giữ nguyên trong `overrides.writer`; (c) `ai_routing.story/summary/meta/scenes` KHÔNG sinh override (báo cáo "bỏ: thay bằng bảng chủ kênh", liệt kê route Opus/API bị bỏ); (d) `crew_overrides[role].models` của vai khác (critic, film-editor…) ánh xạ qua `legacyRoleToJob`, bỏ route vi phạm chính sách + báo cáo; (e) `enabled`/`limit` giữ ở `crew_overrides`; (f) idempotent: chạy lần 2 trên kết quả lần 1 ⇒ không đổi; (g) hàm `effectiveChainBefore/After` chứng minh writer chuỗi hiệu lực không đổi.
- [ ] **Step 2–4:** commit test → cài. CLI: mặc định `--dry-run` (chỉ SELECT, in bảng diff, thoát 0); `--apply` cần cờ rõ + sao lưu `ai_routing_legacy`/`crew_overrides_legacy` (app_settings), ghi `ai_job_routes`, xoá `models` khỏi `crew_overrides`, KHÔNG xoá `ai_routing`. Chạy kiểm tay chỉ-đọc: `pnpm exec tsx --env-file-if-exists=.env.local scripts/migrate-ai-job-routes.ts` (không `--apply`) trên DB thật; kỳ vọng ghi vào báo cáo (xem Verification). Commit.

### Task 15: Web — nguồn chung + trang thống kê `/studio/ai`

**Files:** Modify `src/app/studio/crew/page.tsx`, `src/app/studio/workflow/staff-directory.tsx`, `src/components/crew/role-profile.tsx`, `workforce-inspector.tsx`, `role-ai-editor.tsx`, `src/components/ai-routing-editor.tsx`, `src/app/settings/ai/page.tsx`, `src/app/actions.ts` (xoá `saveAiRoutingAction` text-part, `setTaskAiAction`), `src/lib/flow/{data,model,subnodes}.ts`, `src/components/flow/panels.tsx` (`AiPicker` theo job: chương = `writer`, tiêu đề = `seo`, prompt ảnh = `scene-prompts`), `src/components/studio-nav…`; Create `src/app/studio/ai/page.tsx`, `src/components/crew/ai-jobs-table.tsx`, tests (`*-model.test.ts`).

- [ ] **Step 1: Test đỏ** (model thuần, không render DOM): `jobRows(overrides)` (chuỗi hiển thị) bằng đúng `resolveJobChain(...).routes` + nhãn; `staffDirectoryRows`, `OrgView` states, `chapterCard` dùng `writer` (không đọc `ai.text.story`); thẻ "Viết chương" trên flow hiển thị chuỗi `writer` thật; `AiJobsPage` model: nhóm theo job, token null hiện "—", chi phí null hiện "—", đơn vị "quy đổi API". Test hợp đồng: với 5 bộ override, chuỗi web == chuỗi `RouterProvider.chainFor` (xuất `chainForJob` thuần để so).
- [ ] **Step 2–4:** commit test → cài (Server Components đọc `loadJobOverrides` + `aiJobUsage` 7/30 ngày; editor ghi qua `saveJobRoutesAction`; loading/empty/error/disabled; bảng cuộn ngang trong container, không tràn trang điện thoại; nút "+ thêm tuyến" mặc định `codex-cli` thay vì gemini-cli) → `pnpm exec vitest run src/components src/app src/lib/flow` xanh → commit.

### Task 16: Kiểm tra quét tĩnh, tài liệu, verify, handoff

**Files:** Create `tests/ai-job-coverage.test.ts` (đặt trong `src/` nếu vitest include không bắt `tests/`: dùng `src/lib/ai/job-coverage.test.ts`), `docs/ai-job-routing.md` (1 trang: bảng việc, cách thêm việc, vận hành migrate); modify `.github/workflows/*.yml` nếu runner cần biến mới (không có dự kiến).

- [ ] **Step 1: Test** quét tĩnh `src/**`, `pipeline/**` (trừ `*.test.ts`): mọi `generateText(`/`generateJson(` ngoài `src/lib/ai/` có `job:` literal ∈ `AI_JOB_IDS` (allowlist `providerFor` trực tiếp: `pipeline/ai-check.ts`, `src/app/actions.ts#testAiAction`); mỗi job `kind:"text"` có ≥1 nơi gọi (ngoại lệ khai tường minh: colorist qua `withJob`); không file nào còn import `window-routes`, `ROUTING_KEY` (trừ migration), `crewRoutes`, `routesForWindow`, `noChargeRoutes`, `PLAN_MODEL`, `gpt-6-luna` trong `src/lib/ai/index.ts`.
- [ ] **Step 2:** Chạy toàn bộ: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm test:ffmpeg` (nếu đổi `render.ts`), `verify.sh large` → kết quả thật vào handoff; `design-brief.py audit` file ngoài Scope.
- [ ] **Step 3:** Review độc lập (dk-reviewer, reviewer ≠ author) theo Review Focus; sửa finding; `finish-task.sh`. Commit tài liệu `docs(ai): …`.

## Verification tổng

| AC | Cách chứng minh |
|---|---|
| AC-1 | Task 15/16 quét tĩnh + typecheck bắt buộc `job` |
| AC-2/3/4/5 | Task 1, 2 snapshot + quét; Task 7 (film-* mọi cửa sổ); Task 9, 10 |
| AC-6 | Task 3(d) |
| AC-7 | Task 15 hợp đồng web == `chainForJob` (5 bộ override) |
| AC-8 | Task 4 (không ghi `ai_routing`/`crew_overrides.models`) |
| AC-9 | Task 11–13 unit + kiểm tay `/studio/ai` bằng skill verification (dev server + đăng nhập basic, số đọc từ DB test) |
| AC-10 | Task 14 unit + dry-run thật chỉ đọc; kết quả kỳ vọng: writer chuỗi hiệu lực trước = sau; `ai_routing` 4 task báo "bỏ" (có Opus + API trả phí) |

Câu hỏi mở (Q1–Q6) nằm cuối brief; builder dùng mặc định, không dừng chờ trừ khi chủ kênh trả lời trước Task 5/7.
