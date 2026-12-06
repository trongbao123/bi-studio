# Review Evidence — STUDIO-UI-REFRESH

- review_version: 2
- branch: feat-STUDIO-UI-REFRESH
- commit_reviewed: fdb1d683f32d2abb1cf381aa0d713b0661b60213
- created_at: 2026-12-06T18:48:42Z
- reviewer: dk-reviewer (Claude, adversarial)

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | 3 major, 2 minor | channelWatchMinutes gộp Shorts (youtube-analytics.ts:322); CTR/%xem chỉ có cho kênh main (vidiq-stats.ts:108) nên 2 kênh chủ lực luôn "—"; classifier gán nhầm (video-error.ts:17,29); "Yếu nhất" = video mới đăng 0 view |
| Security | sạch | không authz/input mới; connect link encodeURIComponent; raw error message (SECRETS_KEY) lộ ra UI trang chủ — minor |
| Performance | 1 major | "use cache" in-memory trên Vercel serverless không giữ qua request (docs use-cache.md:251) → mỗi lần mở / gọi Analytics 2 kênh; cron +30 fetch tuần tự không timeout |
| Clean Code | 1 minor | titleOf trùng 3 nơi (page.tsx:247, video-row.tsx:50, studio-cards.tsx:185); VideoLibraryRow thành export chết |
| Dependency | n/a — không thêm package | — |
| Pattern vetting | sạch | retention-snapshot bám vidiq-stats.ts (snapshot app_settings, không ném) — mẫu đã chạy prod; cachedMonetizationProgress bám cachedLimits nhưng exemplar đó không cache lỗi/token |
| Engineering judgment | 1 major | chọn "use cache" default handler cho dữ liệu cần sống nhiều giờ trên serverless là sai công cụ; nên lưu snapshot qua cron như retention |
| Distributed architecture | n/a — chỉ 1 app Next + API ngoài đọc | — |
| Kiến trúc DI & control flow | sạch | 0 ternary lồng (titleOf page.tsx:250 1 tầng); monetization.ts hàm rời await I/O nhưng repo không NestJS, mẫu cachedLimits có sẵn |
| Tuân bảng quy tắc (rule id) | clean-scan 0 blocking, 12 MAGIC-NUMBER warn | RV-* xem Ghi chú bên dưới |
| Tests | 1 minor | 95 test xanh (21 file); thiếu ca: Shorts lọc, YouTube quotaExceeded, '429' trong id, invalid_grant không phải Codex, syncRetentionSnapshot lỗi từng video |
| Live | partial | ảnh ui-shots-v3: trang chủ Tiến độ kiếm tiền chỉ hiện lỗi "Thiếu SECRETS_KEY" — chưa từng thấy thanh tiến độ thật; cron retention chưa có log chạy thật; mobile analytics bảng vỡ cột |

clean-scan --branch: `0 blocking · 1 cảnh báo` (MAGIC-NUMBER page.tsx:259,280; publication-analytics.tsx:62,74; publication-insights.tsx:82,83,88; videos/page.tsx:112).

RV ids:
- RV-POLICY-IN-ADAPTER: OK (chọn best/worst ở component, thuần)
- RV-POLICY-SHAPE: OK
- RV-REUSE: src/app/page.tsx:247 titleOf trùng studio-cards.tsx videoTitle (khác format "Tập N (Chương a–b)")
- RV-OVERENGINEER: OK
- RV-NAME-MEANING: src/lib/monetization.ts:26 `cachedMonetizationProgress` — tên hứa "cached" nhưng serverless không cache; src/app/studio/analytics/page.tsx:121 "Kéo kênh lên/Yếu nhất" thực chất là max/min lượt xem tuyệt đối
- RV-TEST-QUALITY: thiếu ca phủ AC-13 (cache) và ca phân loại sai
- RV-SECURITY: OK (minor: lộ error.message thô)
- RV-PERF: src/lib/monetization.ts:27; src/lib/retention-snapshot.ts:54 (không timeout/ngân sách thời gian)
- RV-EDGE-CASES: src/lib/youtube-analytics.ts:322 (Shorts), src/app/page.tsx:233 (video mới 0 view)

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

- Rỗng/null: rows rỗng → 0 giờ (OK); curve rỗng → null (test); measured<2 → ẩn (OK).
- Thời gian/độ trễ: video vừa đăng 0 view thành "Yếu nhất" — KHÔNG xử lý.
- Lỗi phụ thuộc ngoài: lỗi tạm thời bị cache vào kết quả (in-memory, theo instance); fetch không timeout trong cron.
- Trùng lặp: dedupe theo youtube id OK; retention-snapshot có thể gọi 2 lần cùng id nếu 2 dòng DB trùng (minor).

<!-- có .devkit/edge-cases/STUDIO-UI-REFRESH.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

## Findings

- [major] src/lib/youtube-analytics.ts:322 — channelWatchMinutes lấy estimatedMinutesWatched toàn kênh không filter creatorContentType; kênh lich-su/chuyen-doi có Short đồng hành (bảng analytics: Short 3.830 view > mọi video dài) → giờ xem Shorts cộng vào tiến độ YPP 4.000 giờ (Shorts không tính) → thanh tiến độ báo cao hơn thật, "Đã đạt mốc" sai. Cần filters creatorContentType==VIDEO_ON_DEMAND (+LIVE_STREAM) hoặc dimension creatorContentType rồi cộng phần không phải SHORTS — status: open
- [major] src/lib/monetization.ts:27 — "use cache" handler mặc định là in-memory; docs Next (01-directives/use-cache.md:251,259) nói trên serverless entry thường không tồn tại qua request → AC-13 "không gọi lại ở mỗi lần tải trang" sai trên Vercel: mỗi lần mở / gọi 2 lượt Analytics + đọc token; đồng thời không có cacheTag nên sau khi chủ kênh "Kết nối lại YouTube" instance còn sống vẫn hiện "Cần quyền" tới 6h, và lỗi tạm thời (catch dòng 33) bị cache như kết quả. Sửa: tính trong cron, lưu snapshot app_settings (giống retention-snapshot), trang chỉ đọc; hoặc 'use cache: remote' + cacheTag và không cache nhánh lỗi — status: open
- [major] src/app/studio/analytics/page.tsx:74 — cột CTR/% xem TB đọc vidiq.videos[id], nhưng syncVidiqStats chỉ lấy video series.channel=="main" (src/lib/vidiq-stats.ts:108), kênh main đã dừng từ 21/11; 2 kênh đang chạy (lich-su, chuyen-doi) luôn "—" (thấy trong mobile-analytics-overview.png). Thêm: CTR là cửa sổ 28 ngày, %xem 90 ngày, lượt xem trọn đời — cùng 1 hàng không nhãn khoảng thời gian → dễ hiểu nhầm. Nguồn CTR (thumbnail_ctr của Studio qua extension) đúng là CTR hiển thị, nhưng cần nhãn "CTR 28 ngày (vidIQ, chỉ kênh gốc)" hoặc ẩn cột khi kênh không có nguồn — status: open
- [major] src/app/videos/video-error.ts:29 — mẫu quota bắt mọi quotaExceeded/429 kể cả YouTube Data API: "Upload YouTube lỗi: 403 ... quotaExceeded" → "Hết hạn mức AI — đổi model trong Cài đặt" (sai cách sửa); `429` không có \b nên "đẩy kernel lỗi: dataset 54291" → quota. Dòng 17: "Gemini lỗi: invalid_grant" (pipeline/crew/revision.ts:188) → "Codex hết phiên, cập nhật CODEX_AUTH_JSON"; YoutubeAuthError "Token YouTube đã hết hạn hoặc bị thu hồi" (src/lib/youtube.ts:58) → "Lỗi khác". Đã chạy probe xác nhận cả 4 ca. Banner nhân lỗi này lên N video với hướng dẫn sai — status: open
- [minor] src/app/page.tsx:233 + src/app/studio/analytics/page.tsx:121 — "Yếu nhất — nên xem lại" = min lượt xem tuyệt đối, so lẫn Short với video dài và video mới đăng vài giờ (ảnh: "Quang Trung… 0 lượt xem"); cần chuẩn hoá theo tuổi video/định dạng hoặc loại video < 48h — status: open
- [minor] src/lib/retention-snapshot.ts:54 — 30 lượt retentionCurve tuần tự, fetch không AbortSignal; một lượt treo kéo cron chạm maxDuration=300 → save() ở cuối không chạy, mất cả lô (vidIQ/dispatch đã xong trước nên không hỏng việc cũ). Thêm timeout/ngân sách hạn chót và lưu dần — status: open
- [minor] src/app/studio/analytics/publication-analytics.tsx:54 — mobile: bảng 11 cột trong overflow-x-auto nhưng cột tên bị bóp còn 1 từ/dòng (mobile-analytics-overview.png), hàng cao ~400px; cần min-w cho cột tên hoặc dạng thẻ trên mobile — status: open
- [minor] src/lib/monetization.ts:34 — hiện error.message thô ("Thiếu SECRETS_KEY — …", "YouTube API 500 …") lên trang chủ, trái mục tiêu nhãn tiếng Việt gọn; video-error rules: vieneu đứng trước kaggle nên "Kaggle lỗi: kernel bi-vieneu-tts" → TTS; FailedErrorBanner (videos/page.tsx:105) bỏ qua bộ lọc kind/q nên số banner lệch danh sách; titleOf trùng 3 nơi, VideoLibraryRow (studio-cards.tsx:240) thành export chết — status: open

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/STUDIO-UI-REFRESH.md (người duyệt rồi mới add). -->

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: blocked
