# Handoff AI-ROLE-ROUTING (BUILD đợt 1: Task 1–8; đợt 2: Task 9–16)

Nhánh feat-AI-ROLE-ROUTING, HEAD 7a545e6. Chưa push/merge. Không ghi DB thật.

## Đã làm (commit test đỏ riêng + test-first record cho từng nhãn)
- T1 jobs-table: `src/lib/ai/jobs.ts` (AI_JOBS 29 việc, `allowOpus`, `allowedProviders`, `localEngine`).
- T2 resolver: `job-routing.ts` (`resolveJobChain`, `assertChainAllowed(job, routes, "filter"|"reject")`, `ChainPolicyError`, `normalizeJobOverrides`, `describeJobChain`, `describeJobRoute`, `loadJobOverrides` 60s, `setJobOverridesCache`); `routing.ts` thêm `isMeteredProvider`. `allowedProviders` (minor 4) đã áp trong resolver.
- T3 router: `RoutedTextRequest/RoutedJsonRequest/RoutedTextProvider`, `RouterProvider` dùng resolver, bỏ chèn luna, job lạ/thiếu/local ném lỗi; `withJob` (AsyncLocalStorage) thay `withUsageRole` (vẫn ghi `_role:`, Task 11 bỏ).
- T4 `src/app/studio/ai/actions.ts` `saveJobRoutesAction` (đăng nhập đầu tiên, reject chính sách, chỉ giữ override khác mặc định, vá JSON từng job).
- T5 story, T6 pipeline nội dung/SEO, T7 đoàn phim (xoá `window-routes`, `FALLBACK_PRODUCER_ROUTES`, daily-brief = `producer`).
- T8 xoá `AiTask/Routing/TASKS/defaultRouting/promote/normalizeRouting/ROUTING_KEY/PLAN_MODEL/noChargeRoutes/loadRouting/crewRoutes/primaryRouteLabel`; roster `models` -> `jobs`; `crew_overrides.models` không còn đọc/ghi; PROVIDERS thêm `gpt-6.2-astra`. tsc xanh; `pnpm test` 347 file / 3491 test xanh; eslint file đổi sạch; clean-scan 0/0.
- Quét tĩnh bắt đầu sớm: `src/lib/ai/job-coverage.test.ts` (bảng file -> job, ký hiệu cũ bị cấm). Task 16 mở rộng.

## Lệch plan (lý do)
1. Task 8 phải đụng web (plan để Task 15) vì xoá kiểu cũ làm tsc đỏ: `/settings/ai` chỉ còn khoá+vẽ ảnh, mục "AI cho từng việc" là LINK tới `/studio/ai` (CHƯA CÓ, Task 15); `RoleAiEditor` tạm chỉ đọc chuỗi (+ bật/tắt, trần clip), không sửa chuỗi; `AiPicker` (flow) lưu bằng `saveJobRoutesAction` (đưa AI lên đầu). Task 15 phải làm editor theo job + trang `/studio/ai` + nav.
2. `loadRouting`/`ROUTING_KEY` xoá hẳn (plan nói giữ tạm cho migrate): Task 14 đọc thô `app_settings` key `ai_routing` trong `job-migration.ts`/script (khai key ở đó).
3. Spy test `job` bằng mock provider chỉ làm cho module có test sẵn mock provider (service, editor, life-*, fact-check, storyboard, life-director, seo-optimize, life-reference, film-editor, daily-brief, analyst, research); phần còn lại (prompts, history-meta, episode, compile, clips, short-backfill, rethumb, life-rethumb, companion-export, description, trends, i2v, voice-cast, render hook-line, retention-editor, owner-return-edl, colorist) khoá bằng bảng tĩnh trong job-coverage.test.ts + typecheck.
4. `pre-render.ts`: bộ lọc "Gemini chỉ khi QC đã dùng Gemini hôm nay" nay chỉ làm CỔNG bỏ qua (chuỗi retention đã lọc rỗng thì skip); router vẫn dùng chuỗi đầy đủ của job `retention` (không thu hẹp theo lượt vì `RoutedTextRequest` không còn `routes`). Chủ kênh/reviewer cân nhắc nếu cần giữ ràng buộc cũ.
5. `FlowData.ai.text` đổi khoá: `writer/seo/scenePrompts/trendAnalyst` (thẻ Xu hướng nay hiện job trend-analyst thay vì chung chuỗi meta).
6. Brief: thêm vào Scope `src/lib/seo-optimize.test.ts`, `src/app/studio/actions.test.ts`; thêm symbol `JobOverrides, isMeteredProvider, RoutedJsonRequest, PolicyMode, setJobOverridesCache, primaryTextJob, roleJobChain, roleJobViews, RoleJobView, describeJobRoute...`; sửa Evidence trỏ symbol còn tồn tại (`roleEnabled`, `isMeteredProvider`, `roleJobChain`).
7. Roster -> jobs: story-architect [story-architect, story-bible, outline]; writer [writer, hook, summary]; critic [script-critic, opening-grader]; script-editor [script-doctor]; director [director, film-director]; film-editor [film-editor, technical-editor]; image-artist [scene-prompts]; voice [voice, voice-cast]; qc [video-qc]; seo [seo, hook-line-picker]; researcher [researcher, reference-analyst]; analyst [analyst, trend-analyst]; gpu-engineer [render]; còn lại theo tên. Mỗi job đúng 1 vai (có test). Chủ kênh/reviewer có thể đổi gom.

## Đợt 2 (Task 9–16) — đã làm
- T9 giọng: `pipeline/voice-engines-policy.ts` (`VoiceUnavailableError`, `narrateUsingEngines`, `voiceFailureOutcome`, `MAX_VOICE_FAIL_STREAK=3`), `voice-fail-streak.ts` (`meta.voiceFailStreak`). `narratorEngines` mọi kênh = [VieNeu] (ivoi chỉ khi `TTS_ENGINE=ivoi`); xoá `tts.ts` phần Gemini TTS và nhánh Gemini ở render.ts + history-render.ts (`narrate` quy tên giọng Gemini cũ về VieNeu cùng giới). Nối queued ở render.ts (retryable), history-render.ts (catch), history-script.ts, daily.ts; exit mã 0 khi queued, chạm trần 3 lượt => `VoiceGiveUpError` + Telegram + exit 1; `resetVoiceFailStreak` sau khi đọc xong (cả 2 file). Thẻ flow `tts-used.ts` và roster Voice ghi VieNeu.
- T10 QC: `pipeline/crew/qc-local-only.test.ts` (khoá hồi quy, xanh sẵn), `@deprecated` cho `reviewVideoWindow`/`defaultGeminiCli`. Roster QC giữ nguyên (`jobs:["video-qc"]` là việc local, không phải chuỗi AI).
- T11 `ai_job_usage` (schema + migration `drizzle/0017_ai_job_usage.sql`, IF NOT EXISTS, số 0017 không trùng main/crew-t17..t21; chỉ generate, không chạy DB), `job-usage.ts` (`buildUsageDelta`, `mergeDeltas`, `recordJobUsage` fire-and-forget, `drainPendingUsage`, `exitWhenUsageSettled`, `jobUsageSummary`, `vnDay`), `recordUsage` bỏ dòng `_role:`. Thoát chờ ghi: render.ts, daily.ts, life-short-backfill.ts (ai-check.ts, youtube-ai-label.ts không gọi AI nên giữ `process.exit`).
- T12 token: `cli-usage.ts` (`extractCliUsage`, `collectCliUsage` theo lượt bằng AsyncLocalStorage, `classifyCodexJsonFailure`), `cli-output.ts` (tách `classify`/`lastJson`, thêm `classifyAny`), router ghi từng tuyến vào `ai_job_usage`.
- T13 GPU/thời gian: `recordGpuUsage(seconds, day, job?)`, `recordLocalJob`/`recordLocalDuration` cho voice, QC CPU, render (provider `local`).
- T14 migrate: `job-migration.ts` (pure), `job-migration-store.ts` (đọc / `--apply`), `scripts/migrate-ai-job-routes.ts`, `pnpm ai:migrate-routes`.
- T15 web: `/studio/ai` (`src/app/studio/ai/page.tsx`, `components/crew/ai-jobs-{model,table}`, `ai-job-route-editor.tsx`), nav "AI theo việc" ở tab Thêm, link từ hồ sơ vai; `saveAiRoutingAction` kiểm `isStudioAuthorized()` đầu tiên (+ test).
- T16 `job-coverage.test.ts` mở rộng, `docs/ai-job-routing.md`.

## Step 0 Task 9 — chi phí chạy lại khi thiếu giọng (đọc từ code, chưa đo thật)
- Chuyện đời: trước giọng có `lifeVoiceScript` (cache `voice-script<tag>.json`) và chọn hook-line (cache `hook-line-<key>.json`) nên lượt chạy lại không gọi AI lại nếu `.render` còn. Giọng đã đọc dở được cache theo từng đoạn (`ttsChunkFile` + `markTts`); Kaggle prefetch nạp sẵn cache.
- Lịch sử: `prefetchNarration` (Kaggle) + `prepareStoryboard` chạy song song trước giọng; storyboard cache bằng `checkpointDirector` (khoá theo đầu vào). Giọng hỏng thì ném trước khi dựng cảnh nên không tốn ảnh/cảnh đã vẽ.
- Mất `.render` (runner mới không có cache Actions) thì các bước trên chạy lại (tốn lượt AI). Chưa kiểm cache Actions thật.

## Lệch plan (đợt 2)
1. Task 9: `narrate()` không ném khi gặp tên giọng Gemini cũ mà quy về VieNeu (`vieneuVoiceFor`) để tập `episode.ts`/Short/`render.ts` cũ vẫn chạy, giọng cloud vẫn không còn đường gọi. Xoá luôn `toWav` + test (hết nơi dùng). Cập nhật `tts-used.ts` và test flow (UI hết hiện "Gemini TTS").
2. Task 11: `estimateCostUsd` trả USD (không phải micro-USD như plan), `buildUsageDelta` đổi sang micro-USD nguyên. `PRICE_PER_MTOK` để TRỐNG: chưa có giá đã đối chiếu nguồn chính thức; chi phí hiện chỉ từ `total_cost_usd` của Claude CLI, còn lại "—". Chủ kênh cần cấp bảng giá nếu muốn quy đổi codex/gemini.
3. Task 15: không xuất `chainForJob` riêng; test hợp đồng chạy `RouterProvider` thật với 5 bộ override và so thứ tự tuyến với `resolveJobChain` (mạnh hơn so hàm thuần). Không đụng lại staff-directory/role-profile (đã xong ở Task 8).
4. Task 12: xem mục Spike codex dưới đây. Antigravity không có token (đúng brief).
5. Test-first: voice-fail-streak.test.ts, mở rộng ai-jobs-model và vài test cập nhật flow nằm trong commit code (không có commit test đỏ riêng); các commit test đỏ chính đều có `.devkit/red/AI-ROLE-ROUTING-*.log`.

## Spike codex --json (Task 12)
- Mẫu THẬT lấy được: (2) hết lượt gói (`codex-quota-real.jsonl`: tài khoản này đang hết lượt tới 19/12, sự kiện `error` + `turn.failed` chứa "You've hit your usage limit"), (3) đăng nhập sai/hết hạn mô phỏng bằng credential rác (`codex-auth401-real.jsonl`: chuỗi `Reconnecting… 401` nhiễu rồi `turn.failed`). KHÔNG lấy được (1) lượt thành công (hết hạn mức) nên chưa kiểm hình `turn.completed.usage` thật; `codex-completed-docs.jsonl` chỉ theo tài liệu.
- Kết luận: `--json` đã code sau cờ `CODEX_JSON_USAGE=1`, MẶC ĐỊNH TẮT; token codex hiển thị "—". `classifyCodexJsonFailure` soi mọi sự kiện lỗi nên không mất nhận diện hết lượt dù nhiễu. Bật cờ trên runner chỉ sau khi chủ kênh có một mẫu thành công thật.
- Claude CLI không cài trên máy dev nên fixture claude/gemini là theo tài liệu (`*-docs.json`), chưa có mẫu thật; Gemini CLI máy này bị Google chặn ("migrate to Antigravity").

## Việc dở / rủi ro
- `--apply` migrate CHƯA chạy (chờ chủ kênh duyệt, sau khi merge + build + run cũ xong). Dry-run thật (chỉ đọc) kết quả: writer giữ chuỗi hiệu lực, 4 task `ai_routing` báo "bỏ" kèm Opus và API trả phí, không ghi đè nào cần ghi; xem `.devkit/shots/migrate-dryrun.txt`.
- Migration 0017 chưa áp lên DB thật: `/studio/ai` hiện cảnh báo "Chưa đọc được thống kê" cho tới khi build chạy `scripts/migrate.mjs`.
- `verify.sh large` chưa chạy; `pnpm lint` toàn repo chưa chạy (chỉ eslint file đổi); chưa có dk-reviewer độc lập.
- `testAiAction`, `saveSecretAction` ở `src/app/actions.ts` vẫn không gọi `isStudioAuthorized()` (ngoài phạm vi giao, nên vá riêng).
- pre-render.ts cổng Gemini theo QC (đợt 1, lệch #4) và roster gom job (lệch #7) vẫn chờ chủ kênh/reviewer.
- Rủi ro quota Opus: đo bằng `/studio/ai` sau 3 ngày chạy thật.

## DỪNG 14/12 rạng sáng (orchestrator dừng builder Task 9–16 giữa chừng, chủ kênh tắt máy)
HEAD 70fdc79, worktree sạch. Đã commit tới Task 16 (docs + test quét tĩnh) theo log: migrate dry-run (ca3d617), saveAiRoutingAction auth (b85119f), trang /studio/ai (f883866), docs/test (70fdc79).
CHƯA xác minh: builder chưa báo cáo — kiểm lại từng Task 9–16 đã đủ chưa (Voice VieNeu-only + voiceFailStreak reset + thoát mã 1 ở trần; codex --json spike; ai_job_usage + drainPendingUsage mọi process.exit), chạy pnpm test + test:ffmpeg + tsc + clean-scan, chạy migrate --dry-run (chỉ đọc) lấy output cho chủ kênh, chụp ảnh /studio/ai 1920 + 390. Sau đó dk-reviewer review code toàn nhánh (chỉ chặn major), verify.sh large, chủ kênh duyệt dry-run → merge → chờ run cũ xong → --apply.
