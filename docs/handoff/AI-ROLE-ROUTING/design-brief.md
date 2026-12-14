# Design Brief — AI-ROLE-ROUTING

- branch: feat-AI-ROLE-ROUTING
- created_at: 2026-12-13T15:13:39Z
- brief_version: 4
- tier: large
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Actor: chủ kênh (sửa chuỗi AI trên web), pipeline/runner (gọi AI), trang Studio (hiển thị + thống kê).

ĐÃ XÁC NHẬN (chủ kênh 13/12, "theo đúng bảng"): mỗi VIỆC có chuỗi AI riêng đúng bảng dưới. Astra = `codex-cli gpt-6.2-astra`; Codex = `codex-cli` model mặc định gói; Opus = `claude-cli opus`; Sonnet = `claude-cli sonnet`; Gemini = `gemini-cli` (Antigravity); Writer giữ NGUYÊN chuỗi hiện tại.

| Job id | Chính → dự phòng (thứ tự bảng) |
|---|---|
| director (Giám đốc) | Opus → Astra |
| story-architect | Opus → Astra |
| story-bible | Sonnet → Gemini |
| outline | Opus → Astra |
| writer | gemini-cli gemini-4-neon-high → gemini-cli gemini-4-carbon-medium → codex-cli |
| hook | Opus → Astra |
| script-doctor (sửa) | Opus → Astra |
| fact-check | Gemini → Codex |
| summary | Gemini → Sonnet |
| seo | Codex → Gemini |
| voice | Local VieNeu-TTS, KHÔNG fallback cloud |
| film-director | Astra → Opus |
| film-editor | Astra → Opus (mọi cửa sổ, bỏ routesForWindow) |
| technical-editor (timeline) | Codex → Sonnet |
| video-qc | Local (giữ nguyên cấu hình hiện có), KHÔNG fallback cloud |
| render | FFmpeg + Three.js, không có chuỗi AI |

Yêu cầu hành vi:
- AC-1 Mỗi nơi gọi AI văn bản khai `job` (id ở bảng trên hoặc việc phụ ở mục 4 dưới); một resolver duy nhất `resolveJobChain(job, overrides)` trả chuỗi hiệu lực; `RouterProvider`, mọi trang web và script đều gọi resolver này.
- AC-2 Chuỗi mặc định của 16 việc trong bảng khớp snapshot test từng route (provider, model, thứ tự); không route trả phí (anthropic/openai/gemini API/openrouter) trong chuỗi mặc định.
- AC-3 Không có route Opus (claude-cli opus hoặc claude không ghi model) ở job ngoài danh sách `allowOpus` = {director, story-architect, outline, hook, script-doctor, film-editor(dự phòng), film-director(dự phòng)}; test quét toàn bộ AI_JOBS.
- AC-4 Film Director và Film Editor dùng đúng chuỗi trên ở MỌI cửa sổ (xoá `routesForWindow`); tuyến Astra luôn đầu.
- AC-5 Voice và video-qc là job `kind:"local"`: chuỗi engine cố định; MỌI kênh (chuyện đời, lịch sử, kênh `main` đã dừng) chỉ VieNeu — KHÔNG ivoi, KHÔNG Gemini TTS (kể cả `narrateHistory` ở `pipeline/history-render.ts`), KHÔNG Gemini QC/API trả phí. VieNeu lỗi => `VoiceUnavailableError`: video về hàng chờ (`queued`, không `failed`); sau 3 lượt liên tiếp lỗi giọng => đánh dấu cần người xem (`failed` + lý do rõ) và gửi Telegram. Ghi đè `TTS_ENGINE=ivoi` thủ công vẫn được (không phải "tự").
- AC-6 Router không tự chèn `codex gpt-6-luna` (xoá nhánh index.ts:112-114): hết lượt cả chuỗi => QuotaExhaustedError như hiện có.
- AC-7 Web Nhân sự, Quy trình (flow), `/settings/ai`, hồ sơ vai hiển thị chuỗi lấy từ cùng resolver; test so sánh chuỗi web == chuỗi `RouterProvider` dùng cho cùng job (cùng overrides).
- AC-8 Chủ kênh sửa chuỗi trên web ghi vào override theo job id (server action kiểm `isStudioAuthorized()` trước mọi thao tác, chưa đăng nhập => lỗi, không ghi); bỏ ghi `ai_routing` và `crew_overrides.models`.
- AC-9 Thống kê theo job: lượt gọi, lượt thất bại/hết quota, token vào/ra (nếu CLI trả), chi phí ước tính, giây GPU, tổng thời gian xử lý, theo ngày, hiển thị ở `/studio/ai` kèm chuỗi hiệu lực.
- AC-10 Migrate `ai_routing` + `crew_overrides` sang khoá job có `--dry-run` (mặc định) in diff, không ghi DB; `--apply` ghi, idempotent, sao lưu key cũ; không mất ghi đè writer.

Behavior HIỆN CÓ cần giữ: `noChargeRoutes` (chặn API trả phí) giữ ý nghĩa nhưng thành chính sách của job (mặc định mọi job); `accountGeminiRoutes` (gemini API -> gemini-cli); cache override 60 giây; xoay tài khoản Claude 2; `QuotaExhaustedError` khi hết lượt mọi route; `enabled`/`limit` của vai (video-artist) vẫn ở `crew_overrides`; Grok vẫn là nguồn đầu của Researcher (không phải LLM văn bản trong bảng).

ĐÃ CHỐT 13/12 (chủ kênh xác nhận đúng mặc định): ánh xạ "Director – Giám đốc / Film Director / Film Editor / Technical Editor" vào nơi gọi cụ thể trong code (không có vai nào tên đúng như bảng). Ánh xạ mặc định, nằm trọn trong MỘT bảng `AI_JOBS` nên đổi = 1 dòng:
- director = `life-director.ts:131` (chuyện đời, đọc cả truyện chia cảnh) — CHỦ KÊNH ĐÃ CHỐT 13/12
- film-director = `storyboard.ts:107` (lịch sử, chia storyboard)
- producer (bản tin hằng ngày `daily-brief.ts:110`) = job `producer`, Codex → Gemini (KHÔNG phải director)
- film-editor = `film-editor.ts:158` (cửa sổ) + `:233` (cold open)
- technical-editor = `film-editor.ts:346` (patchEdl theo lỗi QC) + `owner-return-edl.ts:27` (chọn shot theo ghi chú chủ kênh)
- script-doctor (chỉ VIẾT LẠI, Opus → Astra) = `editor.ts:285`, `life-doctor-revision.ts:69`, `life-doctor-rounds.ts:107` (viết lại cả chương); phần CHẤM (critic: `editor.ts:214`, `life-doctor.ts:181`, `script-critic.ts`, `pipeline/architect-dryrun.ts:76`) = job `script-critic` giữ Codex → Gemini (chủ kênh: "Codex chấm chuẩn").
- writer = `service.ts:371` (viết chương) — KHÔNG còn gồm lượt viết lại của Doctor.
- story-bible = `service.ts:82`; hồ sơ truyện chuyện đời (`life-architect.ts:94,96`) thuộc story-architect; outline = `service.ts:111`; hook = `editor.ts:116`.

Cả 6 câu hỏi mở của bản 1 đã được chủ kênh chốt đúng mặc định (xem cuối mục 8). QC giữ Qwen3-VL-2B Q4_K_M + faster-whisper small (CPU runner/Kaggle GPU).

## 2. Reuse

Lệnh đã chạy: grep `generateJson|generateText|textProvider|crewRoutes|loadRouting|ROUTING_KEY|ROLE_USAGE_PREFIX` trên src/pipeline/runner; đọc index.ts, routing.ts, overrides.ts, window-routes.ts, usage.ts, cli.ts, render.ts (TTS), revision.ts + qc-kaggle-review.ts (QC); đọc DB thật (chỉ SELECT) `ai_routing`, `crew_overrides`, `ai_usage` 10-12/12.

Phát hiện gốc lệch (xác minh file:line):
- `src/lib/ai/index.ts:92` chainFor: `req.routes` (nơi gọi tự chọn) thắng `ai_routing[task]`; 4 task (story/summary/meta/scenes) quá thô: bible/dàn ý/viết lại mở đầu/soát sự thật/phân vai giọng đều dùng `task:"story"` => cùng Opus. Nhãn usage `req.role ?? req.task` (index.ts:125).
- Web đọc `crewRoutes()` (`overrides.ts:21`) trong khi backend nhiều nơi đọc `ai_routing`: thẻ flow "Viết chương" (`flow/model.ts:283`, `panels.tsx:302`) đọc/ghi `ai_routing.story` nhưng chương thật dùng `crewRoutes("writer")` (`service.ts:373`) => hiển thị sai việc.
- DB thật: `ai_routing` story/meta/summary = [claude opus, astra, anthropic opus-5-5], scenes = [sonnet, astra, anthropic opus] (có tuyến API trả phí). `crew_overrides` = writer [neon-high, carbon-medium, codex] + video-artist enabled.
- Opus rò sang việc phụ (số lượt 12/12): `_role:story` claude-opus 170 (bible, dàn ý, viết lại mở đầu, fact-check, phân vai giọng), `_role:summary` opus 14, `_role:meta` opus 8. Film Editor 2 opus + 2 sonnet nhờ `routesForWindow` (window-routes.ts:14).
- Router tự chèn luna: `index.ts:112-114`. `FALLBACK_PRODUCER_ROUTES` (daily-brief.ts:29) dùng claude-cli không model + gemini API. Roster nhiều vai có `claude-cli` model "" (không rõ Opus/Sonnet): critic, outline-doctor, script-editor, fact-checker, researcher, retention, producer, seo, analyst.
- Voice: `pipeline/render.ts:287` `narratorEngines` = VieNeu -> ivoi (TRẢ TIỀN) -> rơi về Gemini TTS API (`pipeline/tts.ts` `speak`/`speakTurns`, gọi generativelanguage.googleapis.com) khi `isEngineUnavailable` (render.ts:1930-1939); roster ghi "VieNeu lỗi -> ivoi -> Gemini TTS". => HIỆN CÓ fallback cloud; phải chặn.
- Video QC: biến repo `QC_ENGINE=cpu` (gh variable, 11/12). Đường chấm = `pipeline/qc-cpu.ts` + `kaggle/qcvlm/cpu.py` (llama.cpp Qwen3-VL-2B-Instruct Q4_K_M + faster-whisper small int8, scripts/qc-cpu.sh:7-9); `QC_ENGINE=kaggle` = cùng model trên GPU Kaggle, lỗi thì CPU (qc-kaggle-review.ts configuredBatchReviewer). Không đặt QC_ENGINE => QC AI tắt (`QC_DISABLED_REASON`, revision.ts:209). `reviewVideoWindow` Gemini CLI (`gemini-video.ts:113`) KHÔNG được nối vào production. => QC đã LÀ local; "Local Model" và "giữ nguyên cấu hình" KHÔNG mâu thuẫn. Chỉ cần khoá bằng test để không ai nối Gemini vào.
- Token/chi phí: ai_usage chỉ có (day, model, calls, limited); dòng `_role:*` được ghi nhưng KHÔNG nơi nào đọc (grep ROLE_USAGE_PREFIX: chỉ usage.ts); GPU Kaggle ghi `_kaggle_gpu` (kaggle.ts:299) theo ngày, không theo việc.

Quyết định: EXTEND resolver mới trên `routing.ts` (Route, PROVIDERS, normalizeRouteList, accountGeminiRoutes tái dùng nguyên); TẠO MỚI `jobs.ts` (bảng việc) + `job-routing.ts` (resolver + nạp override) + `job-usage.ts`; XOÁ `window-routes.ts`, `TASKS/AiTask/Routing/defaultRouting/promote`, `crewRoutes/primaryRouteLabel` (thay bằng resolver).

## 3. Algorithm & data structure

N: ~35 việc/job id, <10 route mỗi chuỗi, ~vài trăm lượt gọi AI/ngày (ai_usage 12/12: opus 257 + astra 114 + ...). 10x vẫn nhỏ; mọi tra cứu là `Record<JobId, ...>`/Map O(1), resolver thuần O(route).

- Phương án A: Bảng `AI_JOBS: Record<AiJobId, JobDef>` (nhãn, nhóm, kind text|local, chuỗi mặc định, chính sách {allowOpus, noCloudFallback, noMetered}) + 1 khoá app_settings `ai_job_routes` = chỉ phần GHI ĐÈ `Partial<Record<AiJobId, Route[]>>`. Resolver thuần `resolveJobChain(job, overrides)` = override nếu không rỗng (đã qua kiểm chính sách) ngược lại mặc định. Router/web/script cùng gọi.
- Phương án B: Giữ 2 nguồn (`ai_routing` theo task + `crew_overrides` theo vai) và chỉ thêm vá: nới `AiTask` thêm task, bắt nơi gọi truyền routes. Ít đổi hơn nhưng giữ nguyên 2 nguồn nên web/backend tiếp tục lệch; 35 nơi gọi vẫn mỗi nơi tự chọn.
Chọn: A — gốc lỗi là 2 nguồn + nơi gọi tự chọn; A thêm 1 bảng mà bỏ được 4 khái niệm (task, role-routes, routesForWindow, luna). Thêm 1 việc = 1 dòng bảng.
Evidence: src/lib/ai/index.ts:92 (chainFor là điểm hợp nhất) · src/lib/ai/routing.ts:normalizeRouteList (chuẩn hoá route tái dùng) · src/lib/crew/overrides.ts:roleEnabled (mẫu override-thắng-mặc-định, nay là resolveJobChain) · https://code.claude.com/docs/en/headless 2026-12-13 (json có `total_cost_usd`, usage, session metadata) · https://learn.chatgpt.com/docs/non-interactive-mode 2026-12-13 (`codex exec --json` phát `turn.completed.usage` {input_tokens, cached_input_tokens, output_tokens, reasoning_output_tokens})

Thống kê (lưu ở đâu):
- Phương án A: mở rộng `ai_usage` thêm cột job/tokens… — phá unique (day, model) mà `quotaDay`/limits/metric-series đang đọc (`notLike "\\_%"`), phải sửa nhiều reader.
- Phương án B: bảng MỚI `ai_job_usage` (day, job, provider, model, calls, failures, quota_hits, tokens_in, tokens_out, cost_usd_micros, duration_ms, gpu_seconds), unique (day, job, provider, model), upsert cộng dồn. Giữ ai_usage nguyên cho quota; dòng `_role:` (không ai đọc) ngừng ghi.
Chọn: B — không đụng reader quota, truy vấn theo job một chỉ số. 1 migration drizzle (0017).
Token theo CLI (đã tra/đọc code): claude-cli có (`--output-format json`: usage + total_cost_usd + duration_ms — `cli.ts:70` đã dùng json, chưa đọc usage); codex-cli có nếu chuyển sang `codex exec --json` (hiện dùng `-o` file `cli.ts:buildCommand`; spike để xác nhận hình event, giữ `-o` làm nguồn text); gemini-cli (non-Antigravity) `-o json` có `stats.models.*.tokens`; Gemini qua Antigravity (đường thật trên runner, `buildAntigravityCommand`, stdout text thuần) KHÔNG trả token => ghi `tokens=null`, hiển thị "—" và chỉ đếm lượt + thời gian; có cột `tokens_estimated` ước lượng ký tự/4 chỉ khi bật. Chi phí = giá tham chiếu trong code × token (ước tính, ghi rõ "gói không tính tiền; số này là quy đổi API"); không có token thì để null, không bịa.

## 4. Architecture & pattern

Kiểu: `TextRequest`/`TextProvider` (provider thật) KHÔNG có `job`; `RoutedTextRequest = TextRequest & { job: AiJobId }` và `RoutedTextProvider` chỉ dành cho `RouterProvider`/mọi lời gọi qua `textProvider()`. Gọi provider trực tiếp (ai-check, testAiAction, colorist) không phải job. Usage mỗi lượt trả qua `AsyncLocalStorage` collector (cộng dồn cả lượt thử lại JSON), KHÔNG dùng `lastUsage` trên instance dùng chung.
Chiều phụ thuộc: `routing.ts` (thuần, kiểu Route) <- `jobs.ts` (thuần, bảng + chính sách) <- `job-routing.ts` (thuần resolver + `loadJobOverrides` DB) <- `index.ts` RouterProvider và các trang web/server component. `job-usage.ts` thuần tính + 1 hàm ghi DB, gọi từ `withUsageRole` (đổi tên `withJob`). Không phá boundary: `src/lib/ai/*` không import components.

- Phương án A: bảng dữ liệu + hàm thuần (không class); chính sách là cờ trong bảng, resolver áp bằng `validateChain` (lọc/ném lỗi). Thêm 1 việc = 1 dòng `AI_JOBS` + gán `job` ở nơi gọi (2 file).
- Phương án B: Strategy/Policy class mỗi việc (ChainPolicy). Thừa: chỉ 3 chính sách boolean, không có hành vi khác nhau.
Chọn: A (rule of three không đạt cho class). Pattern gọi tên được: Policy dạng dữ liệu cho `allowOpus/noCloudFallback`; dùng ≥2 nơi (resolver + test quét).
Evidence: src/lib/crew/roster.ts:roleById (bảng dữ liệu tra theo id, đã vet) · src/lib/ai/routing.ts:isMeteredProvider (chính sách lọc route, thay noChargeRoutes)

Việc phụ KHÔNG có trong bảng (mặc định KHÔNG Opus, không thêm tuyến trả phí; chủ kênh xem và sửa trên web):
| Job id | Nơi gọi | Hiện dùng | Đề xuất mặc định |
|---|---|---|---|
| script-critic (chấm) | editor.ts:214, life-doctor.ts:181, script-critic.ts | Opus (task story) / codex,gemini,claude | Codex → Gemini (giữ "Codex chấm chuẩn") |
| outline-doctor | life-outline-doctor.ts:66 | codex,gemini,claude | Codex → Gemini |
| opening-grader (chấm mở đầu) | editor.ts:95 | Opus (task summary) | Codex → Gemini |
| voice-cast (phân vai giọng) | voice-cast.ts:183 | Opus (task story) | Gemini → Codex |
| hook-line-picker | render.ts:1828 | meta (Opus) | Codex → Gemini |
| (description headings `description.ts:48`) | không có job riêng | summary (Opus) | dùng job `summary` |
| scene-prompts (prompt ảnh/chuyển động) | prompts.ts:114,140, i2v.ts:23 | Sonnet,Astra,Opus API | Gemini → Codex (theo ghi chú gốc "Gemini CLI") |
| reference-analyst | life-reference.ts:183,191 | Opus (role story-architect) | Gemini → Codex |
| trend-analyst | trends.ts:84 | meta (Opus) | Gemini → Codex |
| analyst | analyst-job.ts:151 | codex,gemini,claude(không model) | Codex → Gemini |
| producer | daily-brief.ts:110 | codex,gemini,claude | Codex → Gemini (bỏ FALLBACK_PRODUCER_ROUTES) |
| retention | retention-editor.ts:20 | codex,gemini,claude | Codex → Gemini |
| colorist | colorist.ts:70 | gemini-cli cứng (cần file ảnh) | Gemini (giữ); `allowedProviders:["gemini-cli"]` — web chỉ cho sửa model Gemini; backend duyệt chính chuỗi resolver (lọc gemini-cli) nên web == backend |
| researcher | research-job.ts:225 | Grok rồi gemini,claude | Grok (giữ ngoài resolver) → Gemini → Codex |
Danh sách job CHỐT (29): 13 job bảng (director, story-architect, story-bible, outline, writer, hook, script-doctor, fact-check, summary, seo, film-director, film-editor, technical-editor) + 3 local (voice, video-qc, render) + 13 phụ (script-critic, outline-doctor, opening-grader, voice-cast, hook-line-picker, scene-prompts, reference-analyst, trend-analyst, analyst, producer, retention, colorist, researcher). KHÔNG có `thumbnail-text` (life-rethumb = seo) và `description-headings` (= summary). Mỗi job text có ≥1 nơi gọi.
Motion/sound/music: chỉ có trên web, chưa có nơi gọi => không tạo job (YAGNI), hồ sơ vai hiển thị "chưa có việc AI".
Direct `providerFor` (pipeline/ai-check.ts, `testAiAction`) là chẩn đoán kết nối, KHÔNG qua router, không là job; test allowlist chặn thêm chỗ mới.

Symbol mới (công khai, khai trước cho giám thị): `AiJobId`, `AiJobDef`, `AI_JOBS`, `jobById`, `resolveJobChain`, `resolveJobChainFromDb`, `loadJobOverrides`, `normalizeJobOverrides`, `JobChain`, `describeJobChain`, `assertChainAllowed`, `ChainPolicyError`, `JOB_ROUTES_KEY`, `recordJobUsage`, `withJob`, `extractCliUsage`, `estimateCostUsd`, `planJobMigration`, `VoiceUnavailableError`, `RoutedTextRequest`, `RoutedTextProvider`, `drainPendingUsage`, `allowedProviders`, `jobUsageSummary`, `aiJobUsage` (bảng drizzle), `JobUsageRow`, `legacyRoleToJob`, `LegacyRouteSnapshot`, `AiJobsPage`, `isAiJobId`, `AI_JOB_IDS`, `AiJobGroup`, `AiJobKind`, `JobOverrides`, `isMeteredProvider`, `RoutedJsonRequest`, `PolicyMode`, `setJobOverridesCache`, `saveJobRoutesAction`, `SaveJobRoutesInput`, `primaryTextJob`, `roleJobChain`, `describeJobRoute`, `RoleJobView`, `roleJobViews`, `MAX_VOICE_FAIL_STREAK`, `VoiceGiveUpError`, `nextVoiceFailStreak`, `voiceFailureOutcome`, `narrateUsingEngines`, `NarrateUsingEnginesInput`, `VoiceFailureOutcome`, `resetVoiceFailStreak`, `planVoiceFailure`, `voiceFailureError`, `VoiceFailurePlan`, `vieneuVoiceFor`, `narrateHistory`, `exitWhenUsageSettled`, `buildUsageDelta`, `mergeDeltas`, `UsageDelta`, `UsageCall`, `CliUsage`, `PriceTable`, `PRICE_PER_MTOK`, `vnDay`, `CostInput`, `JobUsageSummary`, `UsageSource`, `classifyCodexJsonFailure`, `collectCliUsage`, `reportCliUsage`, `CollectedFailure`, `classifyAny`, `lastJson`, `classify`, `recordLocalJob`, `recordLocalDuration`, `LocalJobInput`, `LOCAL_PROVIDER`, `LEGACY_AI_ROUTING_KEY`, `MigrationPlan`, `MigrationLine`, `MigrationAction`, `CrewKeptOverride`, `effectiveChainBefore`, `effectiveChainAfter`, `formatMigrationReport`, `loadLegacySnapshot`, `applyMigrationPlan`, `LEGACY_ROUTING_BACKUP_KEY`, `LEGACY_CREW_BACKUP_KEY`, `loadJobUsage`, `JobUsageResult`, `buildAiJobsView`, `AiJobsView`, `AiJobRow`, `AiJobGroupView`, `JobUsageText`, `formatTokens`, `formatCostMicros`, `formatDurationMs`, `formatGpuSeconds`, `AiJobsTable`, `AiJobRouteEditor`, `AiJobRouteEditorProps`, `selectableProviders`, `StudioAiPage`.
Abstraction/dependency mới:
- abstraction AI_JOBS (bảng việc) — nhu cầu: src/lib/ai/index.ts:chainFor (nơi chọn chuỗi duy nhất) và src/lib/crew/overrides.ts:roleJobChain (nơi web chọn chuỗi; trước đây là crewRoutes lệch với backend)
- abstraction resolveJobChain — nhu cầu: src/lib/ai/index.ts:chainFor và src/components/crew/role-profile.tsx:RoleProfile cùng cần một câu trả lời
- abstraction ai_job_usage (bảng) — nhu cầu: src/lib/ai/usage.ts:recordUsage ghi _role: không ai đọc, không có token/GPU/thời gian
Không dependency npm mới.

## 5. Performance & scale

- Resolver thuần, đọc override cache 60 giây (như `loadRouting`/`loadCrewOverrides`): 0 truy vấn DB thêm/lượt gọi; web 1 truy vấn/trang.
- Ghi thống kê fire-and-forget (không await thêm vòng DB mỗi lượt; Promise đang chờ gom vào tập, `drainPendingUsage()` được await trước `process.exit` ở `render.ts` và script). Ngày thống kê theo giờ VN (`Asia/Ho_Chi_Minh`), ghi rõ trên `/studio/ai`; `ai_usage` quota giữ nguyên giờ Pacific. Ghi: +1 upsert `ai_job_usage`/lượt gọi AI (hôm nay ai_usage ghi 2 upsert: model + `_role:`) => số ghi không tăng (bỏ `_role:`). Ước ~600 lượt/ngày (12/12: ~257 opus + 114 astra + ~100 codex + ...) => ~600 upsert/ngày, bảng ~35 job × ~4 route × 365 ≈ 50.000 dòng/năm; truy vấn 7 ngày theo (day) có index unique(day,job,provider,model) — ms.
- Biên vô hạn: chuỗi ≤ MAX_ROUTES=8; ghi usage lỗi không làm hỏng việc chính (try/catch như recordUsage); lô thống kê trang `/studio/ai` giới hạn 30 ngày.
- Rủi ro quota (reviewer vòng 1): ước ~70 lượt Opus/ngày CHƯA tính script-doctor viết lại cả chương 16k token nhiều vòng (ngưỡng Doctor 95), và Claude dùng chung hạn mức giữa model nên Opus cạn kéo theo Sonnet (story-bible, dự phòng summary/technical-editor). Không đoán: đo bằng `/studio/ai` sau chạy thật 3 ngày và ghi số vào handoff; nếu vượt thì chủ kênh quyết, không tự đổi bảng.
- Chi phí quota: xoá Opus khỏi việc phụ giảm lượt Opus 12/12 từ ~257 xuống ước ~70 (director+architect+outline+hook+doctor) — ước theo `_role:` 12/12 (story 170 gồm bible/outline/hook/fact-check/voice-cast; chỉ outline+hook còn Opus); chạy thật sẽ xác minh bằng chính bảng mới.
- Router: bỏ chèn luna không đổi độ phức tạp.

## 6. Scope

- src/lib/ai/jobs.ts
- src/lib/ai/jobs.test.ts
- src/lib/ai/job-routing.ts
- src/lib/ai/job-routing.test.ts
- src/lib/ai/job-usage.ts
- src/lib/ai/job-usage.test.ts
- src/lib/ai/index.ts
- src/lib/ai/index.test.ts
- src/lib/ai/routing.ts
- src/lib/ai/routing.test.ts
- src/lib/ai/types.ts
- src/lib/ai/usage.ts
- src/lib/ai/usage.test.ts
- src/lib/ai/cli.ts
- src/lib/ai/cli.test.ts
- src/lib/ai/cli-usage.ts
- src/lib/ai/cli-usage.test.ts
- src/lib/ai/gemini-video.ts
- src/lib/crew/overrides.ts
- src/lib/crew/overrides.test.ts
- src/lib/crew/window-routes.ts
- src/lib/crew/window-routes.test.ts
- src/lib/crew/roster.ts
- src/lib/crew/roster-front.ts
- src/lib/crew/roster-back.ts
- src/lib/crew/roster.test.ts
- src/lib/crew/queries.ts
- src/lib/flow/**
- src/lib/story/**
- src/lib/seo-optimize.ts
- src/lib/seo-optimize.test.ts
- src/app/studio/actions.test.ts
- src/db/schema.ts
- drizzle/**
- scripts/migrate-ai-job-routes.ts
- scripts/migrate-ai-job-routes.test.ts
- pipeline/**
- pipeline/crew/**
- src/app/actions.ts
- src/app/settings/ai/**
- src/app/studio/ai/**
- src/app/studio/crew/**
- src/app/studio/workflow/**
- src/app/studio/actions.ts
- src/components/ai-routing-editor.tsx
- src/components/crew/**
- src/components/flow/**
- src/lib/ai/job-coverage.test.ts
- src/lib/ai/job-migration.ts
- src/lib/ai/job-migration.test.ts
- src/lib/ai/__fixtures__/**
- src/components/studio-nav.tsx
- src/components/crew/studio-nav.tsx
- package.json
- pipeline/history-render.ts
- pipeline/history-render.test.ts
- pipeline/voice-engines-policy.ts
- pipeline/voice-engines-policy.test.ts
- pipeline/architect-dryrun.ts
- .github/workflows/*.yml
- docs/superpowers/plans/2026-12-13-ai-role-routing.md
- docs/ai-job-routing.md

Non-goals: không đổi AI vẽ ảnh (`image_routing`, Grok/Codex vẽ); không đổi Researcher-Grok; không thêm AI vào QC/Voice; không viết AI mới cho Motion/Sound/Music; không ghi DB thật trong task này (migrate chỉ dry-run; `--apply` do chủ kênh duyệt); không đổi giá/quota gói; không đổi kênh tiên hiệp cũ ngoài việc hiển thị (TTS Gemini cho kênh dừng giữ nguyên, ghi ở câu hỏi mở).

## 7. Risk & verification

Invariants: (I1) mọi `generateText/JSON` của router có `job` hợp lệ — thiếu => lỗi lập trình rõ (không đoán task). (I2) chuỗi hiệu lực qua `assertChainAllowed`: không Opus ngoài allowOpus, không claude-cli thiếu model, không API trả phí/openrouter trừ khi job khai báo, local job không có route text. (I3) override rỗng/sai => rơi về mặc định (không chuỗi rỗng). (I4) migrate idempotent, không xoá khoá cũ (sao lưu `ai_routing_legacy`, `crew_overrides` giữ enabled/limit).
Trust boundary: mọi Server Action ghi DB gọi `isStudioAuthorized()` đầu tiên (proxy bỏ qua đường public, xem `src/app/studio/actions.ts:31`); override đến từ form web (server action) => `normalizeJobOverrides` lọc job id/route lạ, cắt model 80 ký tự, chạy `assertChainAllowed` ở SERVER (không tin client); `job` id từ route params phải qua `isAiJobId`.
Failure mode: DB đọc override lỗi => dùng mặc định (như loadCrewOverrides); ghi usage lỗi => cảnh báo; token không đọc được => null (không 0); nhiều worker cùng upsert => `onConflictDoUpdate` cộng dồn nguyên tử; migrate chạy 2 lần => cùng kết quả; Voice: VieNeu lỗi => `VoiceUnavailableError` => video `queued` (nối vào `render.ts:2243`, `history-render.ts:270`, `render.ts:2361` exit 0), đếm `meta.voiceFailStreak`; >=3 lượt liên tiếp => `failed` cần người xem + Telegram (hiện nhánh queued không gửi Telegram); reset khi giọng thành công; lượt chạy lại tránh làm lại bước trước giọng nhờ cache `.render` (`voice-script`, `hook-line-*`, ảnh/cảnh) — Task 9 Step 0 xác minh từng bước, bước nào không cache thì ghi chi phí vào handoff, KHÔNG làm lại kiến trúc render; codex `--json`: `classify` quét TOÀN BỘ stderr + dòng sự kiện JSON lỗi (không chỉ 300 ký tự cuối) — chỉ bật khi spike lấy được mẫu hết lượt/hết hạn đăng nhập, không thì token codex để "—"; Thứ tự vận hành: merge → build (migration drizzle chỉ THÊM bảng `IF NOT EXISTS`, an toàn nếu Preview có DATABASE_URL; kiểm số 0017 không trùng nhánh crew-t17.. khi tạo) → chờ hết run cũ → chạy tay `--apply` migrate (không chạy ở build). `--apply` xoá `crew_overrides.*.models` nên run cũ đang chạy sẽ rơi về roster cũ nếu apply sớm.
Hồi quy rủi ro cụ thể (lessons/hiện trạng): Opus quota (12/12 opus 257 lượt) giảm; mất Haiku mặc định cũ (defaultRouting) — chủ kênh đã chọn theo bảng; `claude-cli` model "" cũ trong roster bị chặn (đổi thành tên rõ).
Test strategy (map AC):
- AC-1/2: `jobs.test.ts` snapshot đủ bảng (16 hàng, từng route) + `job-routing.test.ts` (override thắng, override sai bị bỏ, override vi phạm chính sách bị bỏ+cảnh báo).
- AC-3/4/5/6: test quét AI_JOBS (không Opus ngoài allowOpus; film-director/film-editor đầu là Astra; voice/video-qc kind local không route text); `index.test.ts` chuỗi hết lượt không sinh luna; test không còn import `window-routes`.
- AC-1 nơi gọi: typecheck bắt buộc `job` ở `RoutedTextRequest` (chịu được lời gọi trải đối tượng `...common`) + `src/lib/ai/job-coverage.test.ts` quét tĩnh chỉ để bắt import cấm (`window-routes`, `crewRoutes`, `routesForWindow`, `noChargeRoutes`, `gpt-6-luna`, `HISTORY_GEMINI_VOICE`, `speak(`/`speakTurns(` ở nhánh giọng) và literal `job: "x"` ngoài AI_JOBS, và mỗi job text có ≥1 literal ở đâu đó trong file nguồn; thêm kiểm runtime: router ném khi `job` lạ; mỗi pipeline có test mock provider kiểm `job` đúng (story-bible, outline, hook, script-doctor/critic, fact-check, summary, seo, film-*, producer, voice-cast…).
- AC-7: test render chuỗi: hàm `describeJobChain(job, overrides)` là nguồn chung; test web (model/component thuần) so với `resolveJobChain` bằng nhiều bộ override.
- AC-9: `cli-usage.test.ts` fixture JSON thật của claude/codex/gemini (và Antigravity => null); `job-usage.test.ts` cộng dồn, null token, chi phí null khi thiếu token.
- AC-10: `migrate-ai-job-routes.test.ts` (writer override == mặc định => 0 override; override khác mặc định => giữ; ai_routing cũ => không biến thành override; idempotent) + CHẠY dry-run thật chỉ đọc trên DB (kỳ vọng: 0 override cần ghi, `ai_routing` bị lưu sao lưu).
- Hiển thị: kiểm tay `/studio/ai` bằng livetest (verification skill) sau build; tương phản/trạng thái loading-empty-error-disabled theo docs/quality/ui-ux.md; bảng cuộn ngang trên điện thoại không tràn trang.
Vận hành: log một dòng `job=<id> route=<provider>/<model> ms=…` mỗi lượt; rollback: revert nhánh, khoá cũ vẫn còn; migration drizzle chỉ thêm bảng.

## 8. Không làm / đơn giản hơn đã cân nhắc

- Không làm class/Strategy mỗi việc — 3 cờ boolean trong bảng đủ.
- Không mở rộng `ai_usage` — đụng reader quota; bảng mới rẻ hơn.
- Bỏ HẲN tuyến API trả phí (anthropic/openai/gemini API/openrouter) — chủ kênh đã chốt; quota cạn thì chờ lượt sau (`QuotaExhaustedError`). KHÔNG có cờ `allowMetered` hay cửa sau nào; resolver lọc vô điều kiện.
- Không tự suy token cho Antigravity bằng chữ/4 mặc định — số bịa; chỉ hiện "—".
- Không đưa Researcher/Grok vào resolver (không phải LLM văn bản của router).
- Không gộp nhiều job cho gọn (vd seo + hook): chủ kênh yêu cầu tách key từng việc; số job nhỏ.
- Không viết trang cấu hình mới riêng: `/settings/ai` + hồ sơ vai dùng lại editor, đổi nguồn dữ liệu sang job.

Quyết định chủ kênh 13/12 (đã chốt, đúng mặc định bản 1): Q1 Director = life-director, Film Director = storyboard lịch sử, Film Editor = cửa sổ + cold open, Technical Editor = sửa EDL theo QC; Q2 Gemini việc phụ = carbon-medium; Q3 Script Doctor chỉ VIẾT LẠI dùng Opus, CHẤM giữ Codex; Q4 bỏ hẳn API trả phí; Q5 Voice mọi kênh chỉ VieNeu (kể cả kênh main đã dừng — không giữ Gemini TTS); Q6 QC giữ Qwen3-VL-2B + Whisper small CPU. Bản tin hằng ngày = job producer (Codex → Gemini).
