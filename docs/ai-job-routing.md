# Định tuyến AI theo việc

Mỗi nơi gọi AI văn bản khai một `job` (id trong `AI_JOBS`, file `src/lib/ai/jobs.ts`). Một resolver duy nhất, `resolveJobChain(job, overrides)` (`src/lib/ai/job-routing.ts`), trả chuỗi AI hiệu lực. `RouterProvider`, mọi trang web và script cùng gọi resolver này nên web luôn khớp với backend (test hợp đồng: `src/lib/ai/web-backend-contract.test.ts`).

## Bảng việc

Bảng đầy đủ (29 việc: 13 việc theo bảng chủ kênh, 3 việc local, 13 việc phụ) xem `AI_JOBS`. Mặc định theo chủ kênh 13/12/2026:

| Việc | Chuỗi mặc định |
|---|---|
| director, story-architect, outline, hook, script-doctor | Opus → Astra |
| story-bible | Sonnet → Gemini |
| writer | Gemini neon-high → Gemini carbon-medium → Codex |
| fact-check | Gemini → Codex |
| summary | Gemini → Sonnet |
| seo | Codex → Gemini |
| film-director, film-editor | Astra → Opus (mọi cửa sổ) |
| technical-editor | Codex → Sonnet |
| voice | VieNeu-TTS local, không fallback cloud |
| video-qc | Qwen3-VL-2B + Whisper small local, không fallback cloud |
| render | FFmpeg + Three.js |

Quy tắc chính sách (áp ở resolver và ở server action lưu): không route trả phí (API, OpenRouter); Opus chỉ ở việc `allowOpus`; `claude-cli` phải ghi rõ model; `colorist` chỉ Gemini CLI. Ghi đè vi phạm thì bị loại và việc về chuỗi mặc định.

## Thêm một việc mới

1. Thêm một dòng vào `AI_JOBS` (nhãn, nhóm, chuỗi mặc định, `allowOpus`).
2. Ở nơi gọi, truyền `job: "<id>"` vào `generateText`/`generateJson` của `textProvider()` (hoặc bọc `withJob("<id>", ...)` nếu gọi provider trực tiếp cần file).
3. Thêm nơi gọi vào bảng `EXPECTED_JOBS` trong `src/lib/ai/job-coverage.test.ts`. Việc nào không có nơi gọi nào khai thì test quét tĩnh đỏ.

## Cấu hình và thống kê

- Ghi đè chuỗi lưu ở `app_settings["ai_job_routes"]`, chỉ phần khác mặc định, sửa ở `/studio/ai` (server action `saveJobRoutesAction`, kiểm đăng nhập đầu tiên). Cache 60 giây; tiến trình lưu cập nhật cache ngay.
- Thống kê ở bảng `ai_job_usage` (migration 0017): lượt, lỗi, hết quota, token (null khi CLI không trả), chi phí quy đổi API (null khi thiếu token hoặc giá), thời gian, giờ GPU. Ngày theo giờ Việt Nam. Ghi fire-and-forget; mọi CLI thoát bằng `exitWhenUsageSettled` để chờ ghi xong.
- Token: Claude CLI (`total_cost_usd` + usage), Gemini CLI (`stats.models.*.tokens`); Gemini qua Antigravity và Codex không có token (Codex `--json` chỉ bật khi đặt `CODEX_JSON_USAGE=1`, mặc định tắt).

## Giọng đọc

Mọi kênh chỉ dùng VieNeu local. VieNeu không chạy được thì `VoiceUnavailableError`: video về `queued` và chạy lại lượt sau; sau 3 lượt liên tiếp (`MAX_VOICE_FAIL_STREAK`) thì `failed`, báo Telegram, thoát mã 1. `TTS_ENGINE=ivoi` là cách duy nhất dùng ivoi (trả tiền, cảnh báo trong log).

## Migrate cấu hình cũ

`pnpm ai:migrate-routes` (mặc định chỉ đọc, in báo cáo). Thứ tự vận hành: merge nhánh → build xong (migration 0017 chỉ thêm bảng, `IF NOT EXISTS`) → chờ các run cũ chạy xong (run cũ còn đọc `crew_overrides.models`) → chủ kênh duyệt → chạy tay `pnpm ai:migrate-routes -- --apply`. `--apply` sao lưu `ai_routing_legacy` và `crew_overrides_legacy` (bản đầu giữ mãi), ghi `ai_job_routes`, gỡ `models` khỏi `crew_overrides`; không xoá `ai_routing`.
