# Spike — 5 dự án mở nguồn thay vidIQ (Task 18, 2/12/2026)

Theo gợi ý chủ kênh (1/12/2026, §9 spec): Open-VidIQ, YouTube Niche Finder, Open Monitor YT, YouTube Marketing
Skills, open-vidiq Agent. Clone `--depth 1` (chỉ đọc README/LICENSE/commit, KHÔNG chạy install/code) vào
`C:/Users/admin/spike-research/<repo>` ngoài worktree. GitHub có nhiều trùng tên — repo thật chọn theo mô tả
khớp nhất với tên gợi ý + có hoạt động gần đây.

| Gợi ý | Repo chọn | License | Commit gần nhất | Headless trên Actions? |
|---|---|---|---|---|
| Open-VidIQ | `SamurAIGPT/Open-VidIQ` | MIT | 2026-09-17 (~2,5 tháng) | Có, nhưng cần mua `MUAPI_API_KEY` (SERP + sinh media trả theo lượt, ~0,002–0,006$/lượt) |
| YouTube Niche Finder | `pandich93/youtube-niche-finder` | MIT | 2026-11-14 (còn bảo trì) | Có — Playwright chỉ ở test frontend (devDependency), runtime chỉ gọi `YOUTUBE_API_KEY` |
| Open Monitor YT | `springmusk026/Open-Monitor-YT` | **BSL-1.1** (không permissive) | 2026-06-26 (~5,5 tháng, sát mép 6 tháng) | Cần Firecrawl (scrape, trả phí) + Redis/BullMQ/Postgres riêng |
| YouTube Marketing Skills | `adityaarsharma/youtube-marketing-skills` (npm `youtube-channel-mcp`) | MIT | 2026-10-10 (còn bảo trì) | MCP server — thiết kế cho agent tương tác (Claude Code/Cursor), không phải job cron |
| open-vidiq Agent | `mrabr381/open-vidiq` | MIT | 2026-12-01 (hoạt động nhất) | Có — Python CLI, chỉ cần `YOUTUBE_API_KEY` (+ `GEMINI_API_KEY` tuỳ chọn) |

## Mỗi repo làm gì NGOÀI việc gọi thẳng Data API (review round 1 — chỉ đọc, không chạy)

Việc Task 18 cần (outlier theo trung vị kênh, 7 ngày gần nhất) chỉ là MỘT phần nhỏ trong cả 5 repo. Phần "ngoài
Data API" là lý do các repo này tồn tại — nhưng cũng chính là phần không cần cho Task 18:

| Repo | Ngoài Data API làm thêm gì | Có cần cho Task 18 không |
|---|---|---|
| `SamurAIGPT/Open-VidIQ` | SERP rank tracking (từ khoá → thứ hạng video thật trên YouTube, không lấy được qua Data API), tải + tìm trong TOÀN BỘ transcript (SRT/TXT), đọc bình luận tìm câu hỏi khán giả hay hỏi — cả 3 đều gọi qua MuAPI trả phí | Không — Task 18 chỉ cần view + ngày đăng |
| `pandich93/youtube-niche-finder` | Worker nền tự poll định kỳ + lưu lịch sử vào Postgres riêng, dashboard 27 mục, MCP server 100 tool, cảnh báo kênh đang tăng tốc ("accelerating") | Không — `crew_jobs` + `app_settings` + job daily hiện có làm đúng phần cần (poll theo lịch, lưu trạng thái), không cần DB/worker riêng |
| `springmusk026/Open-Monitor-YT` | Diff engine so sánh TỪNG LẦN quét (tiêu đề/thumbnail/mô tả/tag đổi gì), lưu lịch sử đổi, LLM sinh "insight" từ diff | Không — Task 18 chỉ cần video MỚI + view, không cần theo dõi sửa đổi video cũ |
| `adityaarsharma/youtube-marketing-skills` | Viết NGƯỢC lại YouTube (đổi title/description/tag qua API), xuất bài WordPress kèm schema VideoObject, 21 "lệnh" nội dung (kịch bản Short, lịch đăng, A/B thumbnail…) | Không — Task 18 chỉ ĐỀ XUẤT đề tài, không tự sửa video/đăng bài ngoài |
| `mrabr381/open-vidiq` | Velocity (view ÷ ngày từ lúc đăng, so công bằng video cũ/mới), keyword-gap (từ khoá xuất hiện nhiều hơn ở video outlier — "lift"), nhận diện mẫu tiêu đề + giờ đăng tốt nhất, sinh sẵn tiêu đề/mô tả/tag | Không trực tiếp, nhưng Grok chat (đã thay cho phần "sinh tiêu đề" của repo này) được giao đúng việc này ở `proposeTopics` — không cần thêm code riêng |

Không repo nào có outlier theo trung vị + hệ số khác công thức `outliers()`/`medianViews()` đã viết — 2 repo còn
tốt nhất (`pandich93`, `mrabr381`) dùng đúng công thức này, chỉ khác là họ còn xây thêm hạ tầng (worker/DB/MCP)
hoặc phân tích sâu hơn (velocity, keyword-gap, SERP) mà Task 18 chưa cần tới.

## Kết luận từng repo

**SamurAIGPT/Open-VidIQ** — MIT, còn bảo trì, nhưng lõi phụ thuộc MuAPI (dịch vụ trả phí ngoài danh sách đã
duyệt ở global-constraints: "Không mua AI mới"). Không gắn.

**pandich93/youtube-niche-finder** — MIT, hoạt động tích cực nhất trong nhóm "niche finder", chạy đúng trên
YouTube Data API v3 (không scrape), không phụ thuộc dịch vụ trả phí. Nhưng là một STACK tự host trọn vẹn
(worker + Postgres riêng + dashboard) để làm đúng một việc nhỏ (outlier theo trung vị kênh) mà `app_settings`
+ `crew_jobs` hiện có đã làm được gọn hơn — gắn vào sẽ là thêm hạ tầng trùng lặp (vi phạm "không thêm
layer/pattern mới không cần"). Không gắn, nhưng dùng tham khảo công thức outlier (trung vị kênh, không phải
trung bình — tránh 1 video viral kéo lệch ngưỡng) — `outliers()`/`medianViews()` trong
`src/lib/crew/research.ts` áp đúng ý tưởng này.

**springmusk026/Open-Monitor-YT** — license BSL-1.1 (không permissive thật, hạn chế dùng để cung cấp dịch vụ
cạnh tranh) + bắt buộc Firecrawl (scrape, trả phí, chưa có trong danh sách công cụ đã duyệt) + cả cụm
Redis/BullMQ/Postgres riêng chỉ để polling. Không gắn (license + chi phí + hạ tầng không hợp constraint).

**adityaarsharma/youtube-marketing-skills** — MIT, còn bảo trì, đọc OAuth Analytics (đúng scope ta đã có) và
viết lại SEO qua MCP. Thiết kế cho agent hội thoại (Claude Code/Cursor gọi tool theo lượt chat), không phải
script chạy 1 lần trong `daily.yml`/GitHub Actions — tích hợp MCP server vào job cron tốn công hơn tự gọi
YouTube Data API + Analytics trực tiếp (vai `analyst`/`seo` đã làm vậy từ Task 1/9). Không gắn, giữ làm tham
khảo ý tưởng prompt khi mở rộng vai `seo`.

**mrabr381/open-vidiq** — MIT, commit mới nhất trong nhóm (1/12/2026, hôm trước ngày spike), CLI headless chỉ
cần `YOUTUBE_API_KEY` (tuỳ chọn thêm `GEMINI_API_KEY` để AI tinh chỉnh tiêu đề) — không khoá/dịch vụ mới nào
ngoài danh sách đã duyệt. Gần khớp nhất với mô tả "open-vidiq Agent". Viết bằng Python/Streamlit, lệch ngôn
ngữ với pipeline Next.js/TypeScript hiện có — gọi nó như subprocess trong `daily.ts` (Node) phức tạp hơn tự
viết phần cần (công thức outlier chỉ là so view với trung vị × hệ số, vài chục dòng). Không gắn làm
dependency, nhưng README của nó xác nhận ĐÚNG công thức "outlier = view ≥ trung vị kênh × hệ số" mà
`outliers()` đã dùng.

## Quyết định

**Không gắn repo nào** làm công cụ runtime của vai `researcher`/`seo`/`analyst`. Lý do chung: (1) phần lõi cần
— tra kênh đối thủ, lấy video mới, so trung vị — chỉ vài chục dòng trên YouTube Data API v3 miễn phí (đã có
OAuth/khoá Google trong repo), nhẹ hơn hẳn việc tích hợp một stack/ngôn ngữ/license khác; (2) 2/5 repo phụ
thuộc dịch vụ trả phí ngoài danh sách đã duyệt (MuAPI, Firecrawl); (3) 1/5 license không permissive (BSL-1.1).
Tự viết `src/lib/crew/research.ts` (outlier thuần) + `pipeline/crew/research-job.ts` (gọi YouTube Data API v3:
`search`/`channels`/`playlistItems`/`videos`, Grok chat có tìm kiếm, ghi `crew_jobs`), theo đúng công thức mà
2 repo còn hoạt động tốt nhất (`pandich93/youtube-niche-finder`, `mrabr381/open-vidiq`) đều dùng: outlier = view
≥ trung vị kênh × hệ số (mặc định 3 lần).

vidIQ (`VIDIQ_API_KEY`) giữ làm nguồn phụ khi còn credit (hiện cạn tới 6/12/2026 theo bộ nhớ) — không đổi gì
ở `pipeline/trends.ts`.
