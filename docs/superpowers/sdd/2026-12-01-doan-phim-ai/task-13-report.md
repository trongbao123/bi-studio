# Task 13: YouTube Analytics — báo cáo

## Files
- `src/lib/youtube.ts` — thêm scope `yt-analytics.readonly` vào `SCOPES`; thêm `isInsufficientScopeError`, `markNeedsReconnect`, `clearNeedsReconnect`, `needsReconnect` (cờ app_settings `youtube_needs_reconnect:<channel>` + cache in-memory, không ép đăng nhập lại ở luồng đăng).
- `src/lib/youtube-analytics.ts` (mới) — `retentionCurve(channel, videoId)` và `videoStats(channel, videoId, days)` gọi YouTube Analytics API v2 `reports`; 403 insufficientPermissions → đánh dấu cần kết nối lại + trả `null`.
- `src/lib/youtube-analytics.test.ts` (mới) — test với fetch giả, mock `./youtube`.
- `HANDOFF.md` — thêm dòng "Cần chủ kênh: Kết nối lại YouTube cho Sử Ký Kể Chuyện + Chuyện Đời Lắng Đọng để cấp quyền YouTube Analytics (đọc giữ chân)".

## Test
`node node_modules/vitest/vitest.mjs run src/lib/youtube-analytics.test.ts` → 7/7 pass:
- đọc đủ 100 điểm đường cong, map theo tên cột (không theo vị trí).
- 403 insufficientPermissions → `null` + `markNeedsReconnect` + `needsReconnect(channel)` trả `true`.
- lỗi khác (500) → ném, không đánh dấu cần kết nối lại.
- `videoStats`: đủ số liệu + CTR; CTR rỗng → `null` nhưng giữ views/pct/duration; CTR lỗi mạng → `null`, không hỏng số khác; thiếu scope ở report chính → `null` ngay, không gọi tiếp report CTR.

## tsc / lint
`node node_modules/typescript/bin/tsc --noEmit -p .` — không có lỗi trên 3 file đã sửa (lỗi tsc có sẵn trong repo ở file khác không liên quan).
`node node_modules/eslint/bin/eslint.js src/lib/youtube.ts src/lib/youtube-analytics.ts src/lib/youtube-analytics.test.ts` — 0 problems.

## clean-scan --branch
```
Kết quả: 0 blocking · 3 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
3 cảnh báo còn lại (`buildHistoryVideo` dup export, 2 magic-number `3` ở `pipeline/history-audio.ts` / `pipeline/still.ts`, `joinWithTransitions` dùng "With") đều ở file không thuộc phạm vi Task 13 (không đụng tới).

Bằng chứng clean code:
- `youtube-analytics.ts:fetchReport` — input `(channel, params)`, output `AnalyticsReport | null`; guard 403 insufficientPermissions tách khỏi lỗi khác, một trách nhiệm (gọi + phân loại lỗi scope); đổi `res` → `reportResponse` theo yêu cầu đặt tên domain (không danh từ chung trong khối dài).
- `youtube-analytics.ts:columnValue` — đọc cột theo TÊN, không theo vị trí (bám quy ước `vidiq-stats.ts:parseAnalytics`, "theo cột tên, không theo vị trí").
- `youtube.ts:needsReconnect/markNeedsReconnect/clearNeedsReconnect` — mẫu giống `parseFacebookAuth`/`channelToken` hiện có: không ternary lồng, early return, I/O bọc `.catch(() => {})` để lỗi ghi phụ không làm hỏng luồng chính.
- Số magic `403` đặt hằng `HTTP_FORBIDDEN` có tên.

## Việc còn nợ / giả định
- `RETENTION_START_DATE = "2015-01-01"` là mốc rộng tạm cho report retention (API không có "từ lúc đăng"); không ảnh hưởng đúng/sai của đường cong vì dimension là `elapsedVideoTimeRatio`.
- Token cũ (trước khi thêm scope) sẽ 403 cho tới khi chủ kênh bấm "Kết nối lại YouTube" (nút này thuộc Task 21/Studio, task này chỉ cung cấp `needsReconnect`/mark/clear).
- Không đụng `src/lib/crew/qc-score.ts` / `pipeline/crew/film-editor.ts` / `pipeline/history-render.ts` (Task 10/11 đang sửa song song).

---

## Fix round 1 (review 69b652d) — 21ce295

### 1. CTR không có ở Analytics API v2 `reports` → chuyển sang Reporting API
Xác minh bằng WebFetch (2026-12-02):
- https://developers.google.com/youtube/analytics/metrics — không có cột `impressions`/`impressionsClickThroughRate` trong bảng metric của `reports` v2 (chỉ có annotation/card impressions, không liên quan).
- https://developers.google.com/youtube/reporting/v1/reports/channel_reports — report `channel_reach_basic_a1`: dimensions `date, channel_id, video_id`; metrics `video_thumbnail_impressions`, `video_thumbnail_impressions_ctr`. Per-video (có `video_id`).
- https://developers.google.com/youtube/reporting/v1/reports — quy trình `jobs.create` (reportTypeId) → `jobs.reports.list` → GET `downloadUrl` (CSV versioned, đọc theo header); "có thể lấy report trong vòng 48 giờ kể từ khi tạo job" (ví dụ job tạo 1/9 thì report ngày 1/9 có vào 3/9).

Đổi `src/lib/youtube-analytics.ts`:
- Bỏ hẳn gọi `impressions,impressionsClickThroughRate` trên `reports` v2.
- Thêm nhóm hàm Reporting API: `ensureReportingJob` (tìm job `channel_reach_basic_a1` đã có qua `getReportingJobId`/`jobs.list`, chưa có thì `jobs.create`, lưu lại qua `saveReportingJobId` — 2 hàm này đặt ở `youtube.ts` vì đó là nơi giữ mọi khoá `app_settings` theo kênh, giữ `youtube-analytics.ts` không đụng DB), `reachCtr` (liệt kê report, tải CSV report gần nhất trong cửa sổ `days`, gộp CTR theo trọng số impressions).
- `videoStats.impressionsCtr` giờ `null` khi: job vừa tạo chưa có report (tối đa 48h), hoặc thiếu scope, hoặc lỗi tải — không làm hỏng `views/avgViewPercentage/avgViewDuration`.

`src/lib/youtube.ts` thêm `getReportingJobId(ch, reportTypeId)` / `saveReportingJobId(ch, reportTypeId, jobId)` (app_settings `yt_reporting_job:<channel>`).

### 2. OAuth callback xoá cờ reconnect + bỏ cache tiến trình
- `src/app/api/youtube/callback/route.ts`: thêm `await clearNeedsReconnect(ch)` ngay sau `saveYoutubeAuth` — token mới luôn xin đủ `SCOPES` hiện tại (prompt=consent) nên hết cảnh thiếu quyền Analytics sau khi kết nối lại.
- `src/lib/youtube.ts`: bỏ `reconnectCache` (Map trong tiến trình) — serverless (Vercel) không đảm bảo 2 lượt gọi liên tiếp cùng instance, cache cũ có thể phục vụ cờ đã lỗi thời. `needsReconnect`/`markNeedsReconnect`/`clearNeedsReconnect` đọc/ghi thẳng DB; `clearNeedsReconnect` đọc `needsReconnect` trước, chỉ `DELETE` khi cờ đang set (đỡ ghi DB mỗi lượt gọi Analytics thành công).

### 3. Khớp lỗi chính xác, test hàm thật
- `isInsufficientScopeError` giờ so khớp đúng tập giá trị `reason`/`status`: `insufficientPermissions`, `ACCESS_TOKEN_SCOPE_INSUFFICIENT` — bỏ `/insufficient/i` trên `message` (test mới chứng minh message chứa "insufficient" nhưng reason khác → `false`).
- `src/lib/youtube.test.ts` (mới) test trực tiếp `isInsufficientScopeError` thật (không mock lại).
- `src/lib/youtube-analytics.test.ts`: mock `./youtube` qua `vi.importActual` + override (`channelToken`, `markNeedsReconnect`, `clearNeedsReconnect`, `getReportingJobId`, `saveReportingJobId`), giữ `isInsufficientScopeError` là bản thật — import và test thêm 1 case trực tiếp trong file test để chắc chắn không dùng bản mock copy.
- `src/app/api/youtube/callback/route.test.ts` (mới): test callback gọi `clearNeedsReconnect(ch)` đúng kênh sau khi kết nối; test thiếu `code`/`state` → không gọi `exchangeCode`/`saveYoutubeAuth`/`clearNeedsReconnect`.

### Test / tsc / lint (sau fix)
`node node_modules/vitest/vitest.mjs run src/lib/youtube-analytics.test.ts src/lib/youtube.test.ts src/app/api/youtube/callback/route.test.ts` → 16/16 pass.
`node node_modules/typescript/bin/tsc --noEmit -p . | grep -E "src/lib/youtube|src/app/api/youtube"` → rỗng.
`node node_modules/eslint/bin/eslint.js src/lib/youtube.ts src/lib/youtube-analytics.ts src/lib/youtube.test.ts src/lib/youtube-analytics.test.ts src/app/api/youtube/callback/route.ts src/app/api/youtube/callback/route.test.ts` → 0 problems.

### clean-scan --branch (sau fix)
```
Kết quả: 1 blocking · 3 cảnh báo
```
1 blocking còn lại là `pipeline/history-render.ts` (vượt 400 dòng) — thuộc Task 11 đang chạy song song, không đụng tới (xác nhận bằng `git diff --cached --stat`: chỉ 6 file của Task 13 được stage/commit — `src/lib/youtube.ts`, `src/lib/youtube.test.ts`, `src/lib/youtube-analytics.ts`, `src/lib/youtube-analytics.test.ts`, `src/app/api/youtube/callback/route.ts`, `route.test.ts`). Naming "res/list" generic bị flag ở `youtube-analytics.ts` đã sửa (`jobResponse`, `csvResponse`, `existingJobs`, `reportsPage`) — 0 blocking trong phạm vi Task 13.

Commit: `21ce295` fix(analytics): CTR qua YouTube Reporting API, OAuth callback xoá cờ reconnect.

---

## Fix round 2 (re-review 21ce295) — 66b05d1

### 3. Gộp CTR theo TẤT CẢ dòng CSV (không giả định 1 dòng/video/ngày) + chuẩn hoá PERCENT
Xác minh lại bằng WebFetch (2026-12-02):
- https://developers.google.com/youtube/reporting/v1/reports/channel_reports — report `channel_reach_basic_a1` CHỈ có đúng 3 dimension `date, channel_id, video_id` (không có `country_code`/`device_type`/`live_or_on_demand`/`subscribed_status`) và 2 metric `video_thumbnail_impressions`, `video_thumbnail_impressions_ctr`. Vậy claim ban đầu của reviewer về nhiều dimension tách dòng không đúng với report này cụ thể — nhưng vẫn cài gộp đa dòng theo đúng yêu cầu, để an toàn nếu Google đổi report/thêm dimension sau này (không đánh đổi gì, không có chi phí).
- https://developers.google.com/youtube/reporting/v1/reports/metrics — `video_thumbnail_impressions_ctr`: docs gọi là "percentage" nhưng công thức là "clicks divided by impressions" (ra 0–1). Theo công thức (rõ ràng hơn tên gọi) nên xử lý giá trị CSV là PHÂN SỐ, nhân `CTR_PERCENT_SCALE = 100` ở `videoStats` để ra percent — có ghi chú giả định này trong code vì docs không nói rõ 100%.

Đổi `src/lib/youtube-analytics.ts`:
- `reachRowsFor` (đổi tên từ `reachRowFor`) gộp TẤT CẢ dòng khớp `video_id` trong 1 CSV (Σ impressions, Σ impressions×ctr), không còn `.find()` lấy 1 dòng.
- `VideoStats` thêm field `impressions: number | null`; `videoStats` trả cả `impressions` lẫn `impressionsCtr` (đã nhân 100).
- `listAllReports` theo hết `nextPageToken` của `jobs.reports.list` (trước chỉ đọc 1 trang).
- `newestPerDay` dedupe report backfill: cùng `startTime` thì giữ bản `createTime` mới nhất.
- `csvByReportId` (Map module-level, theo `report.id`) — nhiều `videoStats` cho video/kênh khác dùng chung report không tải CSV lại.

### 4. route.test.ts mock leak
`beforeEach(() => vi.clearAllMocks())` thêm vào `src/app/api/youtube/callback/route.test.ts` — mock `exchangeCode`/`saveYoutubeAuth`/`clearNeedsReconnect` dùng chung module-scope giữa 2 "it", lịch gọi ("mock.calls") không tự xoá giữa test nên test 2 lẽ ra có thể ăn theo lịch gọi của test 1 nếu thứ tự/điều kiện khác đi; đã thêm `vi.clearAllMocks()` (chỉ xoá lịch gọi, giữ implementation) và chạy lại — kết quả thật dưới đây.

### Test / tsc / lint (sau fix round 2 — output thật)
```
$ node node_modules/vitest/vitest.mjs run src/lib/youtube-analytics.test.ts src/lib/youtube.test.ts src/app/api/youtube/callback/route.test.ts
 Test Files  3 passed (3)
      Tests  19 passed (19)
```
```
$ node node_modules/vitest/vitest.mjs run src/app/api/youtube/callback/route.test.ts
 Test Files  1 passed (1)
      Tests  2 passed (2)
```
```
$ node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "src/lib/youtube|src/app/api/youtube"
(rỗng)
```
```
$ node node_modules/eslint/bin/eslint.js src/lib/youtube.ts src/lib/youtube.test.ts src/lib/youtube-analytics.ts src/lib/youtube-analytics.test.ts src/app/api/youtube/callback/route.ts src/app/api/youtube/callback/route.test.ts
(0 problems)
```

### clean-scan --branch (sau fix round 2 — output thật)
```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
⚠️  buildHistoryVideo đã export ở pipeline/history-script.ts (pipeline/history-render.ts:293 — Task 11, không đụng)
⚠️  MAGIC-NUMBER 3 ở pipeline/history-audio.ts:104, pipeline/still.ts:179 (không thuộc Task 13)
⚠️  "With" ở pipeline/history-transitions.ts:129 (không thuộc Task 13)
Kết quả: 0 blocking · 3 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
`git diff --cached --stat` trước commit chỉ có 3 file: `src/app/api/youtube/callback/route.test.ts`, `src/lib/youtube-analytics.test.ts`, `src/lib/youtube-analytics.ts` — đúng phạm vi Task 13, không đụng `pipeline/*` hay `src/lib/crew/*` (Task 10/11 song song).

Commit: `66b05d1` fix(analytics): gộp CTR theo mọi dòng CSV, phân trang + backfill, cache tải, sửa mock leak.

### Việc còn nợ / giả định (round 2)
- CTR phân số-vs-percent dựa trên công thức docs ("clicks/impressions"), không có ví dụ số thật từ Google xác nhận — nếu sau này thấy số CTR hiển thị sai lệch (vd luôn ra 0,0x% thay vì x%), kiểm tra lại đơn vị thật ở Reporting API trước khi đổi `CTR_PERCENT_SCALE`.
- `csvByReportId` không có TTL/giới hạn kích thước — chấp nhận được vì report content bất biến theo id và tần suất gọi thấp (vài video/lượt), nhưng nếu sau này gọi `videoStats` cho rất nhiều video trên 1 instance sống lâu, nên thêm giới hạn kích thước.
