# Task 18 report — Research: đối thủ + đề tài

Worktree: `C:/Users/admin/crew-t18` (branch `crew-t18`), commit `557470f`.

## Files
- `src/lib/crew/research.ts` (mới) — thuần: `outliers()` (view ≥ trung vị kênh × hệ số, mặc định 3), `medianViews()`.
- `src/lib/crew/research.test.ts` (mới) — 8 test: biên 3x, factor tuỳ chỉnh, trung vị 0, median lẻ/chẵn/rỗng.
- `pipeline/crew/research-job.ts` (mới) — `runResearch(channel)`: tra/lưu `app_settings["competitors"]` (hạt giống Thanh Pahm/旅順 1904/Tiểu Hồ Review, không hard-fail khi không tra được), gọi YouTube Data API v3 (`channels`/`playlistItems`/`videos`/`search`, quota ghi qua `recordYoutubeUnits`), gọi `proposeTopics` (Grok chat có tìm kiếm, lùi `crewRoutes("researcher")` khi lỗi/hết lượt/thiếu `GROK_AUTH_JSON`/JSON sai khuôn), ghi 1 lượt `crew_jobs(researcher)`.
- `pipeline/crew/research-job.test.ts` (mới) — 11 test: skip khi chưa tra được đối thủ, done rỗng khi không outlier, outlier đúng/sai biên 7 ngày, resolve seed thành công/thất bại, fail khi AI lỗi, 4 test riêng `proposeTopics` (thiếu token, Grok OK, Grok hết lượt, Grok JSON sai khuôn — đều lùi AI dự phòng đúng).
- `src/lib/ai/grok.ts` — thêm `grokChat()` (Responses API `tools: web_search`, model `grok-4.7`, tái dùng refresh token của `grokImage`).
- `src/lib/ai/grok.test.ts` — thêm 4 test `grokChat` (output_text, output[].content[].text, 429→QuotaExhaustedError, không có text→lỗi).
- `src/lib/limits.ts` — thêm `YT_COSTS.search` (100 unit) và `channelsList` (1 unit).
- `pipeline/daily.ts` — thêm `runResearchDaily()` (2 kênh, lỗi chỉ cảnh báo), gọi sau `runAnalystDaily()`.
- `.env.example` — ghi chú `YOUTUBE_API_KEY` (khoá public Data API — khác OAuth per-channel, dùng đọc kênh ĐỐI THỦ) và `GROK_AUTH_JSON` (đã có, dùng lại cho chat).
- `docs/superpowers/specs/2026-12-01-doan-phim-ai-research-tools.md` (mới) — kết luận spike 5 repo.

## Spike (5 repo, clone --depth 1 ngoài worktree `C:/Users/admin/spike-research`, chỉ đọc)
SamurAIGPT/Open-VidIQ (MIT, cần MuAPI trả phí), pandich93/youtube-niche-finder (MIT, còn bảo trì nhất nhóm niche-finder, đúng công thức outlier theo trung vị nhưng là cả stack tự host trùng lặp), springmusk026/Open-Monitor-YT (license BSL-1.1 không permissive + Firecrawl trả phí), adityaarsharma/youtube-marketing-skills (MIT, MCP cho agent hội thoại, không hợp cron), mrabr381/open-vidiq (MIT, commit mới nhất 1/12/2026, CLI Python chỉ cần YOUTUBE_API_KEY — gần đúng "open-vidiq Agent" nhất). Quyết định: không gắn repo nào, tự viết trên YouTube Data API v3 theo đúng công thức outlier mà 2 repo tốt nhất dùng (trung vị, không trung bình).

## Test
`node node_modules/vitest/vitest.mjs run src/lib/crew pipeline/crew` → **177 passed (14 test files)**, không regress. `src/lib/ai/grok.test.ts` → 9 passed.

## tsc / lint / clean-scan
- `tsc --noEmit -p .` lọc theo file đổi: không có lỗi nào thuộc các file trên (lỗi tsc sẵn có của repo — three-render.ts, RouteContext… — không liên quan, không xuất hiện trong output lọc).
- `eslint` 8 file đã đổi: không có output (sạch).
- `clean-scan.sh --branch`: **0 blocking · 2 cảnh báo** (2 cảnh báo đều ở file KHÁC, có từ trước: `pipeline/history-audio.ts:104`, `pipeline/render.ts:1877`, `pipeline/still.ts:179` MAGIC-NUMBER; `pipeline/history-transitions.ts:129`, `src/lib/crew/analyst.test.ts:67` NAME-WITH — không thuộc diff Task 18). Pre-commit hook chạy cùng lệnh, commit đã qua.

## Bằng chứng clean code
- `src/lib/crew/research.ts:outliers` — policy thuần, input `CompetitorVideoSample[]` (typed), guard `channelMedian > 0` tránh chia 0, một trách nhiệm (lọc outlier). Đối chiếu exemplar `src/lib/crew/analyst.ts` (cùng file, cùng kiểu thuần không I/O, cùng cách đặt hằng `DEFAULT_OUTLIER_FACTOR`).
- `pipeline/crew/research-job.ts:runResearch` — I/O qua `deps` tiêm được (giống `runAnalyst` ở `analyst-job.ts`), guard sớm (`competitorIds.length === 0` → skip, `flagged.length === 0` → done rỗng), không ternary lồng, tham số nghiệp vụ gói trong `RunResearchInput`/`ProposeTopicsInput` (typed object, không positional).
- `src/lib/ai/grok.ts:grokChat` — cùng khuôn `grokImage` (refresh token, `QuotaExhaustedError` cho hết lượt), TSDoc nói rõ hợp đồng + ruling fallback.

## Việc còn nợ / giả định
- `GROK_AUTH_JSON` hiện chỉ dùng thật cho ảnh (`pipeline/images.ts`); `grokChat`/model `grok-4.7`/endpoint `/v1/responses` + `tools:[{type:"web_search"}]` xác minh qua `docs.grok.com/docs/guides/live-search` (chưa chạy thật với token thật — chủ kênh nên chạy thử 1 lượt `runResearch` thật để xác nhận token OAuth hiện có cũng dùng được cho Responses API, không chỉ Images API; nếu không, Research tự lùi `crewRoutes("researcher")` nên vẫn ra việc, không chặn job daily).
- Chưa dựng UI đọc đề xuất Research ở Phòng Nghiên cứu (`/studio/room/...`) — ngoài phạm vi Task 18 (file list brief không có UI).
- Kênh Nhật Lữ Thuận 1904 còn ở trạng thái "chờ chủ kênh xác nhận" vĩnh viễn trừ khi chủ kênh cho một video id cụ thể của đúng kênh đó (xem Fix round 1) — hiện Research vẫn chạy được cho lịch sử nhờ Thanh Pahm, chỉ thiếu đối thủ thứ 2.

## Fix round 1 (review) — commit `e21c23b`
- **[Important] Bỏ `YOUTUBE_API_KEY`:** gọi YouTube Data API v3 (`channels`/`playlistItems`/`videos`/`search`) bằng CHÍNH access token OAuth của kênh (`channelToken(channel)`, scope `youtube.force-ssl` đã có từ lúc kết nối YouTube) — không cần khoá mới. Sửa luôn comment sai trong `.env.example` (OAuth đọc được dữ liệu công khai của kênh khác, không chỉ kênh mình).
- **Hạt giống đối thủ tách "video" (đáng tin, tự lưu) vs "search" (có thể trúng nhầm, chỉ `autoSave` khi đã xác định đủ đặc trưng):** kênh Nhật Lữ Thuận 1904 chưa có video mẫu nào biết trước trong repo/spec → để `autoSave: false`, kết quả tìm được (nếu có) chỉ ghi vào `summary` job là "cần chủ kênh xác nhận", KHÔNG tự thêm vào danh sách theo dõi. Tiểu Hồ Review (đã có trong brief gốc, đủ đặc trưng) giữ `autoSave: true`.
- **Retry + cap quota:** hạt giống chưa lưu được thử lại mỗi lượt daily, nhưng tối đa 1 lần/ngày VN (trạng thái lưu `app_settings["research_competitor_seeds"][channel][seedKey]` gồm `channelId`/`lastAttemptDay`/`saved`) — chặn đốt unit `search` (100/lượt) lặp lại nhiều lần trong ngày (job daily chạy ~3h/lần).
- **`AbortSignal.timeout(30_000)`** trên mọi lệnh gọi YouTube Data API v3 (`callYoutubeDataApi`).
- **Chống Grok đề xuất lặp:** video outlier đã đề xuất trong 7 ngày gần nhất (`app_settings["research_processed:<channel>"]`, khoá videoId → ISO lúc đề xuất, tự dọn mục quá 30 ngày) bị loại trước khi gọi `proposeTopics`; nếu toàn bộ outlier đều trùng, job `done` với summary nói rõ lý do, không gọi AI.
- **Cổng Grok dùng chung:** tách `withGrokAuth` + `saveGrokAuthRefresh` sang `src/lib/ai/grok-auth.ts`; `pipeline/images.ts` (vẽ ảnh) và `pipeline/crew/research-job.ts` (chat) giờ dùng đúng 1 cổng — tránh 2 lượt cùng làm mới token Grok đua nhau.
- **Spike doc:** thêm bảng "mỗi repo làm thêm gì NGOÀI Data API thẳng" (velocity, keyword-gap, SERP, diff lịch sử, viết ngược YouTube/WordPress) và vì sao Task 18 không cần tới phần đó.
- Sửa `STRUCT-PARAMS` (clean-scan blocking) ở `resolveSeedState` bằng cách gói 5 tham số thành `ResolveSeedStateInput`.

### Test / tsc / lint / clean-scan (fix round 1)
- `node node_modules/vitest/vitest.mjs run src/lib/crew pipeline/crew src/lib/ai pipeline/images.test.ts pipeline/daily.test.ts` → **283 passed (24 test files)**, không regress (gồm cả test ảnh Grok sau khi tách cổng dùng chung).
- `tsc --noEmit -p .` lọc theo file đổi: sạch.
- `eslint` trên các file đổi (research.ts, research-job.ts(+test), grok.ts(+test), grok-auth.ts, images.ts, daily.ts, limits.ts): không có output.
- `clean-scan.sh --branch`: **0 blocking · 2 cảnh báo** (2 cảnh báo đều ở file khác, có từ trước — `pipeline/history-audio.ts:104`, `pipeline/render.ts:1877`, `pipeline/still.ts:179` MAGIC-NUMBER; `pipeline/history-transitions.ts:129`, `src/lib/crew/analyst.test.ts:67` NAME-WITH).
