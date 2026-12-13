# AI-ROLE-ROUTING — Định tuyến AI theo việc, một nguồn duy nhất (bản 2, sau plan review vòng 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`).

**Goal:** Mỗi nơi gọi AI khai `job` id; MỘT resolver trả chuỗi hiệu lực (mặc định + ghi đè DB + chính sách); backend, web và script cùng dùng; thống kê theo việc (lượt, token, chi phí quy đổi, GPU, thời gian); Voice/QC không fallback cloud; Film Director/Editor dùng Astra mọi cửa sổ.

**Architecture:** `src/lib/ai/jobs.ts` (bảng `AI_JOBS` thuần) → `job-routing.ts` (resolver thuần + nạp ghi đè khoá `ai_job_routes`) → `RouterProvider.chainFor` và mọi trang web. Thống kê ở bảng mới `ai_job_usage`; `ai_usage` giữ nguyên cho quota.

**Tech Stack:** TypeScript, drizzle (postgres), vitest (`pnpm exec vitest run <file>`), Next.js bản trong repo (đọc `node_modules/next/dist/docs/` trước khi sửa trang/server action), tsx cho script.

**Brief:** `.devkit/design/AI-ROLE-ROUTING.md` (nguồn thiết kế; đổi hướng = sửa brief trước). **Worktree:** `C:/Users/admin/ma-ton-studio-feat-AI-ROLE-ROUTING`.

## Global Constraints

- Chủ kênh đã chốt 13/12: Director = life-director; Film Director = storyboard lịch sử; Film Editor = cửa sổ + cold open; Technical Editor = sửa EDL theo QC; Script Doctor chỉ VIẾT LẠI (Opus), CHẤM = `script-critic` (Codex → Gemini); bản tin hằng ngày = `producer` (Codex → Gemini); Gemini việc phụ = carbon-medium; bỏ HẲN API trả phí (không cờ `allowMetered`); Voice mọi kênh chỉ VieNeu; QC giữ Qwen3-VL-2B + Whisper small CPU.
- Bảng chuỗi mặc định đúng bảng chủ kênh (brief mục 1); Writer giữ `gemini-cli gemini-4-neon-high → gemini-cli gemini-4-carbon-medium → codex-cli ""`. Astra = `codex-cli gpt-6.2-astra`; Opus = `claude-cli opus`; Sonnet = `claude-cli sonnet`; Gemini phụ = `gemini-cli gemini-4-carbon-medium` (câu hỏi mở Q2); Codex = `codex-cli ""`.
- KHÔNG route trả phí (anthropic/openai/gemini API/openrouter) ở mặc định LẪN override — resolver lọc vô điều kiện. Router KHÔNG tự chèn route nào ngoài chuỗi.
- Kiểu: `TextRequest`/`TextProvider` (provider thật) không có `job`; `RoutedTextRequest = TextRequest & {job: AiJobId}` / `RoutedTextProvider` chỉ cho router. Gọi provider trực tiếp (ai-check, testAiAction, colorist) không là job.
- Mọi Server Action ghi DB gọi `isStudioAuthorized()` đầu tiên.
- Thống kê ghi fire-and-forget + `drainPendingUsage()` trước `process.exit`; ngày thống kê theo giờ VN, ghi rõ trên web.
- Opus chỉ ở job `allowOpus` = director, story-architect, outline, hook, script-doctor, film-editor (dự phòng), film-director (dự phòng).
- Voice và video-qc là `kind:"local"`: không route văn bản, không fallback cloud (ivoi, Gemini TTS ở MỌI kênh kể cả lịch sử và `main`, Gemini QC, API).
- Danh sách job CHỐT 29 (xem brief mục 4): 13 job bảng + 3 local (voice, video-qc, render) + 13 phụ (script-critic, outline-doctor, opening-grader, voice-cast, hook-line-picker, scene-prompts, reference-analyst, trend-analyst, analyst, producer, retention, colorist, researcher). Không có `thumbnail-text`, `description-headings`.
- Quy tắc devkit: commit test đỏ RIÊNG trước code (`bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/test-first.sh record --task AI-ROLE-ROUTING --label <nhãn> -- <lệnh test>`); đặt tên theo `naming-cleancode.md`/`naming-variables.md`, TSDoc theo `tsdoc.md`; không verb `handle/process/manage/perform/do/check` đứng đầu tên hàm mới; không ternary lồng; `pipeline/render.ts` đã lớn: thay đổi trong nó chỉ nhỏ tại chỗ, logic mới đặt module riêng.
- KHÔNG ghi DB thật khi dev. Dry-run migrate chỉ SELECT. `--apply` chỉ chạy khi chủ kênh duyệt (ngoài plan).
- Lệnh kiểm: `pnpm exec vitest run <file>` từng task; cuối: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/verify.sh large` (Windows: `MATON_AGY_BIN=` xem memory devkit-windows-quirks).

## Review Focus

- Mọi nơi gọi AI (kể cả `architect-dryrun.ts:76`) có `job` đúng nghĩa, không gán nhầm Opus job cho việc phụ → Task 5–7 + Task 16 (quét tĩnh + typecheck).
- Resolver không bao giờ trả chuỗi rỗng/trái chính sách; override sai không làm sập pipeline → Task 2, 3.
- Web == backend cùng một chuỗi (kể cả `accountGeminiRoutes`, lọc chính sách, colorist qua `allowedProviders`) → Task 15.
- Voice/QC không đường rơi cloud còn sót, CẢ HAI kênh (grep `speak(`, `speakTurns(`, `HISTORY_GEMINI_VOICE`, `reviewVideoWindow`, `ivoi`) và VoiceUnavailableError được nối đủ 3 chỗ queued + trần lượt + Telegram → Task 9, 10.
- Token: CLI không trả token là null, không 0/bịa; `--json` của codex không làm `classify` mất nhận diện hết lượt → Task 12.
- Server Action ghi chuỗi từ chối khi chưa đăng nhập → Task 4.
- Migrate idempotent, dry-run không ghi, writer giữ chuỗi hiệu lực, thứ tự vận hành merge → build → chờ run cũ → apply → Task 14.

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

- [ ] **Step 1: Test đỏ** (`index.test.ts`, mock providers sẵn có): (a) `generateText({job:"seo",...})` thử đúng thứ tự [codex, gemini]; (b) request thiếu `job`/job lạ → ném `Error` tiếng Việt nêu id; (c) `generateText({job:"voice"})` (local) → ném, không gọi provider; (d) claude-cli hết lượt mà chuỗi không có codex → KHÔNG gọi `codex-cli gpt-6-luna` (kỳ vọng `QuotaExhaustedError`) — XOÁ test hiện có `index.test.ts:134` (đang khẳng định hành vi chèn Codex) và thay bằng test này, ghi rõ trong commit; (e) mọi route hết quota → `QuotaExhaustedError`; (f) override trong DB (mock `loadJobOverrides`) thắng; (g) không còn `req.routes`/`req.task` (kiểm bằng typecheck); (h) gọi provider trực tiếp không cần `job`.
- [ ] **Step 2:** chạy đỏ, commit test.
- [ ] **Step 3: Cài**: Tách kiểu: `RoutedTextRequest = TextRequest & { job: AiJobId }`, `RoutedTextProvider` (generateText/generateJson nhận `RoutedTextRequest`) do `textProvider()` trả; `TextRequest` (provider thật) xoá `task`, `routes`, `role` và KHÔNG có `job`; các tham số `ai: TextProvider` ở `src/lib/story/**`, `pipeline/**` đổi sang `RoutedTextProvider` (dòng cũ `tier` giữ vì CLI dùng `cheap` chọn reasoning effort codex); `chainFor` = `resolveJobChain(req.job, await loadJobOverrides()).routes.filter(canRun)`; xoá nhánh luna (`index.ts` khối `if (route.provider === "claude-cli" && …)`) và `PLAN_MODEL` nếu không còn dùng; `withUsageRole` → `withJob(req.job, …)`: Task 3 tạo bản tối thiểu của `withJob` (AsyncLocalStorage trong `usage.ts`, giữ `recordUsage` cũ); Task 11 mở rộng ghi `ai_job_usage`. `loadRouting/ROUTING_KEY` giữ tạm CHỈ cho migrate (Task 14), đánh dấu `@deprecated`.
- [ ] **Step 4:** `pnpm exec vitest run src/lib/ai` — **typecheck sẽ đỏ ở các nơi gọi** (làm Task 5–8). Commit (`pnpm typecheck` chưa bắt buộc xanh cho tới Task 8).

### Task 4: Server action lưu chuỗi theo job — có kiểm đăng nhập (nền cho Task 15)

**Files:** Create `src/app/studio/ai/actions.ts`, `src/app/studio/ai/actions.test.ts`.

- [ ] **Step 1: Test đỏ**: (a) chưa đăng nhập (`isStudioAuthorized()` false, mock như `src/app/studio/actions.test.ts`) ⇒ trả lỗi, KHÔNG gọi DB; (b) job lạ ⇒ lỗi; (c) route vi phạm chính sách (Opus ở job không `allowOpus`, route trả phí, provider ngoài `allowedProviders` của colorist) ⇒ lỗi, không ghi; (d) hợp lệ ⇒ chuẩn hoá route, chỉ giữ override khi khác mặc định, vá JSON theo từng job ở SQL (không đè job khác, như `saveCrewOverrideAction` `src/app/studio/actions.ts:40-56`), cập nhật cache.
- [ ] **Step 2–4:** đỏ → commit test → cài (`isStudioAuthorized()` là dòng đầu tiên; `normalizeJobOverrides`, `assertChainAllowed`) → xanh → commit. `ActionState` tái dùng từ `src/app/actions.ts`.

### Task 5: Gán `job` — nhóm chuyện đời/lịch sử (src/lib/story)

**Files:** Modify `src/lib/story/service.ts`, `editor.ts`, `fact-check.ts`, `life-architect.ts`, `life-director.ts`, `life-doctor.ts`, `life-doctor-revision.ts`, `life-doctor-rounds.ts`, `life-outline-doctor.ts`, `life-outline-rounds.ts`, `script-critic.ts`, `storyboard.ts`, `pipeline/architect-dryrun.ts`; các `*.test.ts` đi kèm.

Ánh xạ (file:line theo brief, xác minh lại khi sửa):
`service.ts:82` story-bible · `:111` outline · `:354/361` summary · `:371` writer · `editor.ts:95` opening-grader · `:116` hook · `:214` script-critic · `:285` script-doctor · `fact-check.ts:87` fact-check · `life-architect.ts:94,96` story-architect · `life-director.ts:131` director · `life-doctor.ts:181` script-critic · `life-doctor-revision.ts:69` script-doctor · `life-doctor-rounds.ts:107` script-doctor (viết lại cả chương; KHÔNG writer) · `life-outline-doctor.ts:66` outline-doctor, `:128` story-architect · `storyboard.ts:107` film-director · `pipeline/architect-dryrun.ts:76` script-critic (bỏ `crewRoutes("critic")`).

- [ ] **Step 1: Test đỏ** — mỗi module có test mock `TextProvider` ghi lại request: khẳng định `job` đúng (dùng helper `src/lib/ai/job-spy.ts` hoặc mock sẵn trong test; tạo helper trong test dir, không export production). Thêm test mới cho `service.ts` (summary/outline/bible/writer), `fact-check.ts`, `editor.ts` (hook, opening-grader, doctor), `storyboard.ts`.
- [ ] **Step 2:** chạy đỏ; commit test.
- [ ] **Step 3: Cài**: thay `task:/role:/routes:` bằng `job:`; XOÁ `crewRoutes(...)`, `noChargeRoutes(...)` ở các nơi này (resolver đã áp chính sách); `ReviseScriptInput.routes`, `critique({routes})` bỏ tham số routes (dọn kiểu + test).
- [ ] **Step 4:** `pnpm exec vitest run src/lib/story` xanh; commit từng nhóm nhỏ (`refactor(ai): …`).

### Task 6: Gán `job` — pipeline nội dung/SEO/tăng trưởng

**Files:** Modify `pipeline/prompts.ts`, `history-meta.ts`, `episode.ts`, `compile.ts`, `clips.ts`, `short-backfill.ts`, `rethumb.ts`, `life-rethumb.ts`, `description.ts`, `companion-export.ts`, `trends.ts`, `i2v.ts`, `life-reference.ts`, `voice-cast.ts`, `src/lib/seo-optimize.ts`, `pipeline/render.ts` (chỉ dòng hook-line `:1828` → `job:"hook-line-picker"`); tests đi kèm.

Ánh xạ: seo = `prompts.ts:74 (videoMeta)`, `history-meta.ts:120`, `episode.ts:70`, `compile.ts:162`, `clips.ts:52`, `short-backfill.ts:38`, `rethumb.ts:43`, `life-rethumb.ts:47` (chữ thumbnail cũng là seo), `companion-export.ts:81`, `seo-optimize.ts:49`; `description.ts:48` dùng job `summary` (không job riêng); scene-prompts = `prompts.ts:114,140`, `i2v.ts:23`; trend-analyst = `trends.ts:84`; reference-analyst = `life-reference.ts:183,191`; voice-cast = `voice-cast.ts:183`.

- [ ] **Step 1:** test đỏ cho từng module có test sẵn (spy request.job); module chưa có test dùng quét tĩnh Task 15.
- [ ] **Step 2–4:** đỏ → commit test → sửa → xanh → commit.

### Task 7: Gán `job` — đoàn phim (pipeline/crew) + bỏ `routesForWindow`

**Files:** Modify `pipeline/crew/film-editor.ts`, `owner-return-edl.ts`, `analyst-job.ts`, `daily-brief.ts`, `research-job.ts`, `retention-editor.ts`, `pre-render.ts`, `colorist.ts`; Delete `src/lib/crew/window-routes.ts`, `window-routes.test.ts`; tests liên quan (`film-editor.test.ts`, `daily-brief.test.ts`, `analyst-job.test.ts`…).

- [ ] **Step 1: Test đỏ**: film-editor cửa sổ đầu VÀ cửa sổ sau cùng `job:"film-editor"` (không tham số cửa sổ); cold open `film-editor`; `patchEdl` `technical-editor`; `owner-return-edl` `technical-editor`; daily-brief = `producer` (Codex → Gemini; chủ kênh đã chốt, KHÔNG director/Opus; bỏ `FALLBACK_PRODUCER_ROUTES`); analyst `analyst`; retention `retention`; colorist: lặp trên chuỗi `resolveJobChain("colorist")` lọc `gemini-cli` (mỗi route tạo `CliProvider("gemini")` như cũ, bọc `withJob("colorist")`); `colorist.allowedProviders=["gemini-cli"]` nên web chỉ sửa được model Gemini => web == backend; researcher fallback `researcher`. Test xoá `window-routes.test.ts`; thêm test "không còn file window-routes" (grep trong test coverage Task 15).
- [ ] **Step 2–4:** commit test → cài (xoá `routesForWindow`, `FALLBACK_PRODUCER_ROUTES`, `crewRoutes(...)` ở pipeline; colorist/pre-render lấy chuỗi qua `resolveJobChain("colorist", overrides)`; `pre-render.ts:61` lọc Gemini giữ qua `resolveJobChain("retention")`) → xanh → commit.

### Task 8: Dọn kiểu cũ và làm typecheck xanh

**Files:** Modify `src/lib/ai/routing.ts` (xoá `AiTask`, `TASKS`, `Routing`, `defaultRouting`, `promote`, `normalizeRouting`; giữ `Route`, `PROVIDERS`, `DEFAULT_MODEL`, `normalizeRouteList`, `accountGeminiRoutes`, `isCli`, image routing), `routing.test.ts`, `src/lib/crew/overrides.ts` (xoá `crewRoutes`, `primaryRouteLabel`, `models` khỏi `CrewOverrideEntry`; giữ `enabled/limit`), `overrides.test.ts`, `roster*.ts` (thay `models: Route[]` bằng `jobs: AiJobId[]`; vai không có job: `[]`), `roster.test.ts`, `pipeline/ai-check.ts` (`defaultRouting().story` → model mặc định cố định theo provider), `src/lib/flow/*`; `PROVIDERS["codex-cli"].models` thêm `gpt-6.2-astra` (mặc định của 7 job; bộ chọn model web phải chọn được).

- [ ] **Step 1: Test đỏ**: `roster.test.ts`: mọi `job` trong roster tồn tại; `writer.jobs` chứa `writer`; vai local (voice, qc, subtitles…) `jobs` rỗng hoặc `local`; `overrides.test.ts` không còn `models`.
- [ ] **Step 2–4:** commit test → cài → `pnpm typecheck && pnpm exec vitest run src/lib` xanh → commit. (Đây là mốc typecheck xanh đầu tiên.)

### Task 9: Voice — mọi kênh chỉ VieNeu, lỗi => hàng chờ có trần

**Files:** Modify `pipeline/render.ts` (`narratorEngines` ~`:287`; vòng engine ~`:1918-1940`; nhánh Gemini `else if (life)` ~`:1941-1965` và `else narrate(...)`; chỗ `retryable` ~`:2243-2252`; `process.exit` ~`:2361`), `pipeline/history-render.ts` (`narrateHistory` `:59-77` + `HISTORY_GEMINI_VOICE`; catch `:270`), tạo `pipeline/voice-engines-policy.ts` + test, `pipeline/tts-engines.test.ts`, `pipeline/history-render.test.ts` (tạo nếu chưa có), `src/lib/crew/roster-front.ts` (Voice: tools/fallback ghi "chỉ VieNeu"), `pipeline/tts.ts` (xoá `speak`/`speakTurns` Gemini nếu hết người dùng; giữ `toWav` nếu còn nơi dùng).

- [ ] **Step 0 (đọc, ghi vào handoff):** `grep -rn "speak(\|speakTurns(\|HISTORY_GEMINI_VOICE\|isEngineUnavailable\|ivoiReady" pipeline src`; liệt kê bước chạy TRƯỚC giọng của từng kênh và bước nào có cache khi chạy lại (`voice-script*.json`, `hook-line-*.json`, ảnh/cảnh `.render`); bước nào không cache => ghi chi phí chạy lại vào handoff, KHÔNG làm lại kiến trúc render.
- [ ] **Step 1: Test đỏ** — `voice-engines-policy.test.ts`: (a) `narratorEngines` mọi kênh (chuyện đời, lịch sử, `main`) = [VieNeu] (không ivoi); `TTS_ENGINE=ivoi` tường minh vẫn cho ivoi (log cảnh báo trả tiền); (b) mọi engine lỗi `isEngineUnavailable` => ném `VoiceUnavailableError` (KHÔNG rơi Gemini) — test RIÊNG cho kênh chuyện đời (render.ts) và lịch sử (`narrateHistory`), cả hai không gọi `speak`/`speakTurns` (mock ném nếu gọi); (c) hàm thuần `voiceFailureOutcome(streak)`: streak 1–2 ⇒ `queued`; streak ≥3 (`MAX_VOICE_FAIL_STREAK = 3`) ⇒ `failed` + `needsOwner` + cần Telegram; streak reset khi giọng thành công; (d) `VoiceUnavailableError` được coi là requeue ở 3 chỗ: `render.ts` `retryable`, `history-render.ts` catch (`requeue`), `process.exit` (mã 0 khi queued); nhánh queued do giọng gửi Telegram khi chạm trần (mock `notify`). Cập nhật `tts-engines.test.ts` (kỳ vọng cũ `["VieNeu","ivoi"]` → `["VieNeu"]`).
- [ ] **Step 2:** chạy đỏ; commit test (`test-first.sh record --label voice-local-only`).
- [ ] **Step 3: Cài**: `narratorEngines` bỏ ivoi (trừ `TTS_ENGINE=ivoi`); xoá nhánh Gemini ở cả 2 file; `VoiceUnavailableError` (KHÔNG kế thừa `QuotaExhaustedError`, để không lẫn với hết lượt) + đếm `meta.voiceFailStreak`; nối 3 chỗ queued + Telegram khi chạm trần.
- [ ] **Step 4:** `pnpm exec vitest run pipeline/tts-engines.test.ts pipeline/voice-engines-policy.test.ts pipeline/history-render.test.ts` (+ `render` test hiện có) xanh; grep xác nhận không còn `HISTORY_GEMINI_VOICE`, `speak(` ở nhánh giọng; commit.

### Task 10: Video QC — khoá local, không đổi cấu hình

**Files:** Modify `src/lib/ai/gemini-video.ts` (chỉ đánh dấu `@deprecated` cho `reviewVideoWindow` và `defaultGeminiCli`; GIỮ nguyên `QcWindow`, `qcWindows`, `RouteUnavailableError`, `QcShapeError` vì `revision.ts:5`, `qc-sampling.ts:1` đang dùng), tạo `pipeline/crew/qc-local-only.test.ts`, `src/lib/crew/roster-back.ts` (QC `jobs: []`, tools giữ).

- [ ] **Step 1: Test đỏ/khoá**: (a) quét tĩnh: không file production nào ngoài `gemini-video.ts` import `reviewVideoWindow`/`defaultGeminiCli`; (b) `qcEngine()` với `QC_ENGINE` trống ⇒ `configuredEngineDeps` trả `{}` và `DEFAULT_DEPS.reviewWindow` ném `QC_DISABLED_REASON` (không gọi mạng); (c) `QC_ENGINE=kaggle` lỗi ⇒ rơi CPU, KHÔNG gọi provider văn bản (mock `textProvider` ném nếu bị gọi).
- [ ] **Step 2–4:** (a)-(c) đa số đã xanh ngay (khoá hồi quy, ghi rõ trong commit); sửa mọi chỗ còn sót nếu đỏ → commit `test(ai): khoá QC chỉ chạy local`.

### Task 11: Bảng thống kê `ai_job_usage` + ghi nhận (hạ tầng)

**Files:** Modify `src/db/schema.ts` (bảng `aiJobUsage`), `drizzle/<số kế tiếp>_ai_job_usage.sql` (+ meta, sinh bằng `pnpm exec drizzle-kit generate`; TRƯỚC khi sinh: `git ls-tree origin/main drizzle/` và `git ls-tree feat-CREW drizzle/` để chắc số không đụng nhánh đang dở crew-t17…; SQL `CREATE TABLE IF NOT EXISTS`, chỉ THÊM bảng, an toàn nếu build Preview có `DATABASE_URL` vì `package.json` build chạy `scripts/migrate.mjs`), tạo `src/lib/ai/job-usage.ts`, `job-usage.test.ts`; modify `src/lib/ai/usage.ts` (+test).

- [ ] **Step 1: Test đỏ** `job-usage.test.ts` (không DB): `buildUsageDelta({job, provider, model, ok, limited, durationMs, usage})` thuần: tokens null giữ null; `estimateCostUsd({model, tokensIn, tokensOut})` trả null khi thiếu token hoặc model không có giá; có giá → số micro-USD nguyên; `mergeDeltas` cộng dồn; `jobUsageSummary(rows, days)` nhóm theo job, tính TB thời gian. `usage.test.ts`: `recordUsage` KHÔNG còn ghi `_role:`.
- [ ] **Step 2–4:** commit test → cài `aiJobUsage` (day, job, provider, model, calls, failures, quotaHits, tokensIn, tokensOut, costMicros, durationMs, gpuSeconds; unique(day,job,provider,model)), `recordJobUsage(delta)` (fire-and-forget: không await ở router, Promise gom vào tập, `drainPendingUsage()` await trước `process.exit` ở `render.ts:~2361` và script; try/catch như `recordUsage`; upsert cộng dồn; ngày = `vnDay()` giờ VN, tái dùng helper sẵn có nếu có), `withJob(job, fn)` (AsyncLocalStorage, thay `withUsageRole`), bảng giá `PRICE_PER_MTOK` tham chiếu có `source`+ngày kiểm trong TSDoc → xanh → commit. `pnpm exec drizzle-kit generate` chỉ sinh file, KHÔNG `migrate`/`push` lên DB thật.

### Task 12: Đọc token/chi phí từ CLI + router ghi usage theo lượt

**Files:** Create `src/lib/ai/cli-usage.ts`, `cli-usage.test.ts`, `src/lib/ai/__fixtures__/`; modify `src/lib/ai/cli.ts` (+`cli.test.ts`), `usage.ts` (collector), `index.ts` (router ghi usage theo lượt, kể cả lỗi/hết quota, đo thời gian).

- Usage theo LƯỢT gọi, không theo instance: `CliProvider` (instance dùng chung theo `provider:model`) KHÔNG giữ `lastUsage`; mỗi lượt router mở một collector (AsyncLocalStorage) và provider cộng token của từng lần gọi bên trong (kể cả lần `generateJson` thử lại JSON sai); router đọc tổng khi lượt kết thúc. Gọi song song không đè nhau.
- [ ] **Step 0 (spike BẮT BUỘC trước khi bật `--json` cho codex):** trên máy/runner có CLI, lấy mẫu output THẬT: (1) lượt thành công; (2) lượt HẾT LƯỢT gói; (3) lượt HẾT HẠN ĐĂNG NHẬP — cho cả `claude -p --output-format json`, `codex exec --json -o out.txt -`, `gemini -p … -o json`; Antigravity xác nhận không có token. Lưu fixture đã ẩn thông tin vào `__fixtures__/`. KHÔNG lấy được mẫu (2)+(3) của codex ⇒ KHÔNG bật `--json`, token codex để "—", ghi `BLOCKED` phần này vào handoff (không báo xong).
- [ ] **Step 1: Test đỏ**: `extractCliUsage(kind, stdout)` cho fixture claude/gemini/codex + Antigravity ⇒ token null; claude có `costUsd` từ `total_cost_usd`; JSON hỏng ⇒ null, không ném; `classify` với codex `--json` (fixture hết lượt + hết hạn đăng nhập): quét TOÀN BỘ stderr + mọi dòng sự kiện JSON `error`/`turn.failed` (không chỉ 300 ký tự cuối, kể cả khi chữ "usage limit" bị escape trong JSON) ⇒ vẫn ném `QuotaExhaustedError`/lỗi auth đúng loại; `parseOutput` codex `--json` vẫn lấy text từ `-o` file.
- [ ] **Step 2–4:** commit test → cài (`--json` chỉ thêm vào `buildCommand` khi spike xong và có cờ `CODEX_JSON_USAGE=1` mặc định tắt cho tới khi chủ kênh/review xác nhận trên runner) → router `void recordJobUsage(...)` fire-and-forget → xanh → commit.

### Task 13: GPU + thời gian cho việc local (voice, QC, render, i2v)

**Files:** Modify `pipeline/kaggle.ts` (`recordGpuUsage(seconds, day, job?)`; vẫn ghi `_kaggle_gpu` cho quota), `pipeline/tts-kaggle.ts`, `pipeline/qc-kaggle.ts`, `pipeline/qc-cpu.ts`, `pipeline/i2v.ts`, `pipeline/render.ts` (một lời gọi `recordJobUsage({job:"render", durationMs})` ở cuối dựng), tests (`kaggle.test.ts`, `tts-kaggle.test.ts`).

- [ ] **Step 1: Test đỏ**: `recordGpuUsage` có `job` ghi thêm 1 dòng `ai_job_usage` (mock db), vẫn ghi `_kaggle_gpu`; voice/QC ghi `provider:"local"`, `durationMs`, `gpuSeconds` (CPU: gpuSeconds 0).
- [ ] **Step 2–4:** đỏ → commit test → cài → xanh → commit.

### Task 14: Migrate `ai_routing` + `crew_overrides` → `ai_job_routes` (dry-run mặc định)

**Files:** Create `scripts/migrate-ai-job-routes.ts` (CLI mỏng, tsx), `src/lib/ai/job-migration.ts` (`planJobMigration` thuần), `job-migration.test.ts`; `package.json` thêm script `ai:migrate-routes`.

- [ ] **Step 1: Test đỏ** `planJobMigration({aiRouting, crewOverrides})`: (a) writer `[neon-high, carbon-medium, codex]` == mặc định ⇒ `overrides: {}`, `report` ghi "writer: trùng mặc định mới — chuỗi hiệu lực không đổi"; (b) writer override KHÁC mặc định (vd thêm openrouter) ⇒ giữ nguyên trong `overrides.writer`; (c) `ai_routing.story/summary/meta/scenes` KHÔNG sinh override (báo cáo "bỏ: thay bằng bảng chủ kênh", liệt kê route Opus/API bị bỏ); (d) `crew_overrides[role].models` của vai khác (critic, film-editor…) ánh xạ qua `legacyRoleToJob`, bỏ route vi phạm chính sách + báo cáo; (e) `enabled`/`limit` giữ ở `crew_overrides`; (f) idempotent: chạy lần 2 trên kết quả lần 1 ⇒ không đổi; (g) hàm `effectiveChainBefore/After` chứng minh writer chuỗi hiệu lực không đổi.
- [ ] **Step 2–4:** commit test → cài. CLI: mặc định `--dry-run` (chỉ SELECT, in bảng diff, thoát 0); `--apply` KHÔNG chạy ở build/Preview (chỉ chạy tay hoặc workflow_dispatch có cờ), thứ tự vận hành: merge → build xong → chờ hết run cũ (run cũ còn đọc `crew_overrides.models`; apply sớm làm chúng rơi về roster cũ) → `--apply`; cần cờ rõ + sao lưu `ai_routing_legacy`/`crew_overrides_legacy` (app_settings), ghi `ai_job_routes`, xoá `models` khỏi `crew_overrides`, KHÔNG xoá `ai_routing`. Chạy kiểm tay chỉ-đọc: `pnpm exec tsx --env-file-if-exists=.env.local scripts/migrate-ai-job-routes.ts` (không `--apply`) trên DB thật; kỳ vọng ghi vào báo cáo (xem Verification). Commit.

### Task 15: Web — nguồn chung + trang thống kê `/studio/ai`

**Files:** Modify `src/app/studio/crew/page.tsx`, `src/app/studio/workflow/staff-directory.tsx`, `src/components/crew/role-profile.tsx`, `workforce-inspector.tsx`, `role-ai-editor.tsx`, `src/components/ai-routing-editor.tsx`, `src/app/settings/ai/page.tsx`, `src/app/actions.ts` (xoá `saveAiRoutingAction` text-part, `setTaskAiAction`), `src/lib/flow/{data,model,subnodes}.ts`, `src/components/flow/panels.tsx` (`AiPicker` theo job: chương = `writer`, tiêu đề = `seo`, prompt ảnh = `scene-prompts`), `src/components/studio-nav.tsx`; Create `src/app/studio/ai/page.tsx`, `src/components/crew/ai-jobs-table.tsx`, tests (`*-model.test.ts`).

- [ ] **Step 1: Test đỏ** (model thuần, không render DOM): `jobRows(overrides)` (chuỗi hiển thị) bằng đúng `resolveJobChain(...).routes` + nhãn; `staffDirectoryRows`, `OrgView` states, `chapterCard` dùng `writer` (không đọc `ai.text.story`); thẻ "Viết chương" trên flow hiển thị chuỗi `writer` thật; `AiJobsPage` model: nhóm theo job, token null hiện "—", chi phí null hiện "—", đơn vị "quy đổi API". Test hợp đồng: với 5 bộ override, chuỗi web == chuỗi `RouterProvider.chainFor` (xuất `chainForJob` thuần để so).
- [ ] **Step 2–4:** commit test → cài (Server Components đọc `loadJobOverrides` + `aiJobUsage` 7/30 ngày, ghi chú "ngày theo giờ VN" trên trang; `src/components/studio-nav.tsx` (hoặc file nav thật, kiểm tên khi làm) thêm mục `/studio/ai`; editor ghi qua `saveJobRoutesAction`; loading/empty/error/disabled; bảng cuộn ngang trong container, không tràn trang điện thoại; nút "+ thêm tuyến" mặc định `codex-cli` thay vì gemini-cli) → `pnpm exec vitest run src/components src/app src/lib/flow` xanh → commit.

### Task 16: Quét tĩnh, tài liệu, verify, handoff

**Files:** Create `src/lib/ai/job-coverage.test.ts` (nằm trong vitest include `src/**`), `docs/ai-job-routing.md` (bảng việc, cách thêm việc, thứ tự vận hành migrate).

- [ ] **Step 1: Test** quét tĩnh `src/**`, `pipeline/**` (trừ `*.test.ts`): typecheck đã bắt buộc `job` nên test CHỈ (a) tìm import/ký hiệu cấm: `window-routes`, `routesForWindow`, `crewRoutes`, `noChargeRoutes`, `PLAN_MODEL`, `gpt-6-luna`, `HISTORY_GEMINI_VOICE`, `speak(`/`speakTurns(` ở nhánh giọng, `ROUTING_KEY` (trừ `job-migration.ts`/script migrate); (b) mọi literal `job: "x"`/`withJob("x"` tìm được bằng regex trên TOÀN FILE (chịu được spread `...common`/`...request`) thuộc `AI_JOB_IDS`; (c) mỗi job `kind:"text"` có ≥1 literal ở file nguồn nào đó. Lời gọi trực tiếp provider được liệt kê tường minh (`pipeline/ai-check.ts`, `src/app/actions.ts#testAiAction`, `gemini-video.ts`) không cần job. Thêm kiểm runtime: router ném khi `job` lạ (đã có Task 3).
- [ ] **Step 2:** Chạy toàn bộ: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm test:ffmpeg` (nếu đổi `render.ts`), `verify.sh large` → kết quả thật vào handoff; `design-brief.py audit` file ngoài Scope (phải rỗng).
- [ ] **Step 3:** Review code độc lập (dk-reviewer) theo Review Focus + chụp UI desktop/mobile `/studio/ai` và editor theo job (`verification.sh ui-shots`); sửa finding; `finish-task.sh`. Commit `docs(ai): …`.

## Verification tổng

| AC | Cách chứng minh |
|---|---|
| AC-1 | Task 15/16 quét tĩnh + typecheck bắt buộc `job` |
| AC-2/3/4/5 | Task 1, 2 snapshot + quét; Task 7 (film-* mọi cửa sổ); Task 9, 10 |
| AC-6 | Task 3(d) |
| AC-7 | Task 15 hợp đồng web == `chainForJob` (5 bộ override) |
| AC-8 | Task 4 (kiểm đăng nhập + không ghi `ai_routing`/`crew_overrides.models`) |
| AC-9 | Task 11–13 unit + kiểm tay `/studio/ai` bằng skill verification (dev server + đăng nhập basic, số đọc từ DB test) |
| AC-10 | Task 14 unit + dry-run thật chỉ đọc; kết quả kỳ vọng: writer chuỗi hiệu lực trước = sau; `ai_routing` 4 task báo "bỏ" (có Opus + API trả phí) |

Không còn câu hỏi mở: chủ kênh đã chốt Q1–Q6 đúng mặc định (cuối brief).

## Thay đổi vòng 2 (map finding plan review → chỗ sửa)

| Finding | Mức | Chỗ sửa |
|---|---|---|
| history-render.ts rơi Gemini | major | Task 9 (files, Step 0–4, test riêng lịch sử), brief AC-5/§7 |
| VoiceUnavailableError không queued / queued vô hạn / thiếu Telegram | major | Task 9 Step 1(c,d) + Step 3, trần `MAX_VOICE_FAIL_STREAK=3`, brief AC-5/§7 |
| codex `--json` làm `classify` mất nhận diện hết lượt | major | Task 12 Step 0–1 (spike mẫu hết lượt/hết hạn đăng nhập, quét toàn bộ stderr + JSON lỗi, không có mẫu thì không bật, cờ `CODEX_JSON_USAGE`) |
| Task 4 thiếu kiểm đăng nhập | major | Task 4 (viết lại) + Global Constraints + brief AC-8/§7 |
| daily-brief = director | major | Task 7 Step 1 (= `producer`), brief §1/§4 |
| `job` bắt buộc trên kiểu chung | minor | Global Constraints + Task 3 (`RoutedTextRequest`/`RoutedTextProvider`), brief §4 |
| `lastUsage` trên instance dùng chung | minor | Task 12 (collector theo lượt, cộng dồn lần thử lại) |
| Số Task tham chiếu sai, `withJob` dùng trước khi tạo | minor | Review Focus, Task 3 (bản tối thiểu `withJob`), Task 4 tiêu đề |
| brief writer vs script-doctor; rủi ro Opus quota | minor | brief §1 + §5 (rủi ro + đo sau chạy thật) |
| Scope brief thiếu file; `tests/` ngoài vitest include | minor | brief §6 (thêm job-migration, `__fixtures__`, job-coverage, package.json, studio-nav, history-render, voice policy, architect-dryrun); Task 16 đặt test ở `src/lib/ai/` |
| Tập `AiJobId` chưa chốt | minor | Global Constraints + brief §4 (29 job, bỏ thumbnail-text/description-headings) |
| `allowMetered` còn trong brief §8 | minor | brief §8 (xoá, bỏ hẳn API trả phí), Global Constraints |
| `architect-dryrun.ts` thiếu | minor | Task 5 |
| Quét tĩnh đòi literal tại chỗ | minor | Task 16 Step 1 (regex toàn file + typecheck) |
| colorist web != backend | minor | Task 7 (`allowedProviders`, lặp theo resolver), brief §4 |
| Test luna `index.test.ts:134`; deprecate cả gemini-video | minor | Task 3(d) xoá + thay; Task 10 chỉ 2 hàm |
| Migration ở build + thứ tự apply | minor | Task 11 (số migration, IF NOT EXISTS), Task 14 (thứ tự vận hành), brief §7 |
| Ghi usage fire-and-forget + múi giờ | minor | Task 11 (`drainPendingUsage`, `vnDay`), Global Constraints, brief §5 |
| Giọng Gemini kênh `main` | minor | Task 9 (mọi kênh chỉ VieNeu, gỡ cloud kể cả `main`), brief AC-5 |
| `gpt-6.2-astra` thiếu trong PROVIDERS | minor | Task 8 |

