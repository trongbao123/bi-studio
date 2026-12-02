### Task 18: Research — đối thủ + đề tài

**Files:** Create: `src/lib/crew/research.ts` (+test), `pipeline/crew/research-job.ts`, `docs/superpowers/specs/2026-12-01-doan-phim-ai-research-tools.md` (kết luận spike). Modify: daily.

**Interfaces:** `app_settings["competitors"]` = `{ "lich-su": string[] /* channelId */, "chuyen-doi": string[] }` (mặc định: kênh Thanh Pahm, kênh Nhật video Lữ Thuận, Tiểu Hồ Review — tra channelId bằng YouTube Data API `search`/`videos` từ link đã có trong memory); `outliers(videos: { views; publishedAt; channelMedian }[], factor = 3)`; `runResearch(channel)`: YouTube Data API v3 lấy video mới 7 ngày của đối thủ → outlier → Grok chat (OAuth, model `grok-4.7`, có search) tóm lý do + đề xuất 3 đề tài/tiêu đề → `crew_jobs(researcher)`; quota Data API ghi log.
- [ ] **Step 1: Spike** 5 repo (Open-VidIQ, YouTube Niche Finder, Open Monitor YT, YouTube Marketing Skills, open-vidiq Agent): còn commit trong 6 tháng, giấy phép, chạy headless trên Actions, so kết quả với Data API → ghi file kết luận; dùng được thì gắn làm công cụ (không thì thôi).
- [ ] **Step 2: Test** `outliers` (median kênh 10k, video 40k → outlier, 25k → không); Grok route giả.
- [ ] **Step 3–5:** FAIL → implement → PASS → commit `feat(crew): Research theo dõi đối thủ + đề tài`.

