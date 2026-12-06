# Báo cáo — làm mới giao diện Studio (STUDIO-UI-REFRESH)

- Brief: [.devkit/design/STUDIO-UI-REFRESH.md](../design/STUDIO-UI-REFRESH.md)
- Worktree: `C:/Users/admin/ma-ton-studio-feat-STUDIO-UI-REFRESH`, branch `feat-STUDIO-UI-REFRESH`

## Hướng thiết kế đã chọn

App đã có một hệ thẩm mỹ chủ đích gọi là "Studio Noir v3" trong `globals.css` (nền tối điện ảnh, violet `--accent` + cyan `--accent-2`, thẻ kính `.card`/`.glass`, chip phát sáng theo ngữ nghĩa `.chip-run/.chip-ok/.chip-warn/.chip-bad`, chữ tiêu đề gradient `.display`) — và `/videos` đã dùng đúng hệ đó. Vấn đề không phải là thiếu gu, mà là **không nhất quán**: trang `/studio` (trang mở ra đầu tiên) dùng một bộ CSS riêng hoàn toàn khác (`dashboard.css`, tiền tố `studio-dashboard-*`, bảng màu `--desk-*` riêng, bảng HTML dày đặc) — nhìn như một app khác ghép vào. Trang `/studio/analytics` thì ở cực ngược lại: gần như không có style, số liệu quan trọng (view, CTR, điểm rơi giữ chân) chữ thường lẫn vào đoạn văn. Hướng đã chọn: **xoá hệ CSS riêng của `/studio`, đưa cả 3 trang về một hệ token/thành phần chung duy nhất**, và với trang phân tích, nâng số liệu chính lên chữ lớn/màu nhấn để nhìn là thấy ngay.

## Thay đổi chính theo trang

**`/studio` (Điều phối sản xuất)** — viết lại hoàn toàn bằng Tailwind + token chung, xoá `dashboard.css`:
- Dùng `PageHeader` chung (eyebrow + tiêu đề gradient + mô tả 1 câu) thay tiêu đề trần.
- 4 ô số liệu tổng quan thành thẻ `.card` có `lift` hover, số lớn đậm màu theo ngữ nghĩa (cyan = đang chạy, vàng = chờ duyệt, đỏ = cần xử lý).
- Bảng "Dây chuyền sản xuất" và "Hàng cần xử lý" chuyển từ `<table>`/CSS riêng sang danh sách thẻ dùng `.chip-run/.chip-warn/.chip-bad` — cùng ngôn ngữ chip với thẻ video ở nơi khác trong app.
- Panel hạn mức GPU/AI, nút thắt 7 ngày: cùng khung `.card` với viền/khoảng cách thống nhất.

**`/videos`** — thêm `PageHeader` (eyebrow "Thư viện", mô tả ngắn) thay header trần; phần còn lại (bộ lọc, danh sách, phân trang) đã đúng token từ trước, giữ nguyên.

**`/studio/analytics`** — thêm `PageHeader`; khối "Kênh YouTube" và "Facebook Reels" chuyển sang `.card`; trạng thái "cần kết nối" dùng `chip chip-warn` thay link chữ thường. Bảng danh sách bản đăng (`publication-analytics.tsx`) bọc trong `.card`, cột Lượt xem in đậm cỡ lớn + thanh tiến độ phát sáng cyan. Trang chi tiết một bản đăng (`publication-insights.tsx`): CTR hiện bằng số cỡ lớn màu cyan, 3 số liệu ngày (lượt xem/giờ xem/đăng ký ròng) nâng cỡ chữ, cảnh báo điểm rơi giữ chân bọc khung đỏ nhạt để nổi lên khỏi đoạn văn, thanh chọn khoảng thời gian (7/28/toàn bộ) đổi sang `.seg`/`.seg-item` giống tab ở nơi khác.

## Không đụng

`src/components/crew/*`, `src/components/flow/*`, `src/components/three/*`, pipeline/, mọi server action và truy vấn dữ liệu — chỉ đổi `className`/markup trình bày.

## Ảnh trước/sau (vòng 1)

Chưa chụp được ở vòng 1 vì `node_modules` còn là junction. Đã chụp ở **vòng 2** — xem bên dưới.

## Verify (vòng 1)

- `npx next typegen` — sinh `.next/types` còn thiếu trong worktree mới, cần trước khi `tsc` chạy đúng.
- `npx tsc --noEmit -p .` — 0 lỗi mới.
- `npx eslint` trên các file đã sửa — 0 lỗi; 1 warning `no-img-element` có sẵn từ trước (không do đổi lần này).
- `node node_modules/vitest/vitest.mjs run src/` — 1029 passed, 2 skipped (loại `src/lib/ai/gemini-video.test.ts` đã biết lỗi sẵn + 1 skip khác có sẵn), 0 fail.
- `bash .../devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch` (chạy trong worktree) — **0 blocking**, 2 cảnh báo MAGIC-NUMBER (`*100` khi đổi tỷ lệ sang phần trăm hiển thị — không phải hằng cấu hình cần đặt tên).
- `npx next build` — **lỗi**, không phải do code: Turbopack không resolve `next/package.json` vì `node_modules` trong worktree là **junction** trỏ ra `C:\Users\admin\ma-ton-studio\node_modules` (ngoài workspace root). Đã khắc phục ở vòng 2 (node_modules cài thật).

---

# Vòng 2 — UX: menu một mối, Video một danh sách, Phân tích kiểu YouTube Studio

Chẩn đoán điều phối đưa ra là đúng ở TRIỆU CHỨNG (2 bộ dữ liệu điều hướng trùng việc, 28 trang nhiều trang trùng việc, `/studio/analytics` chỉ là bảng view) nhưng sai ở NGUYÊN NHÂN cấu trúc: chỉ có MỘT component vẽ menu (`StudioNavigation` trong `src/components/crew/studio-nav.tsx`, không được đụng) — "2 hệ menu" thực chất là 2 NGUỒN DỮ LIỆU trùng lặp cấp cho nó và cho ⌘K (`WORKSPACE_GROUPS` ở `src/lib/studio/navigation.ts` và `NAV` ở `src/lib/nav.ts`). Sửa bằng cách gộp lại đúng 2 file dữ liệu đó (không đụng component crew/*), xem chi tiết quyết định ở brief mục 4.

## Sơ đồ điều hướng mới

Một menu duy nhất, 5 mục phẳng + 1 mục gộp:

```
Tổng quan (/)        — trang chủ: việc cần làm, video đáng chú ý, truyện/video gần đây
Video (/videos)       — MỘT danh sách, lọc theo trạng thái
Truyện (/series)
Phân tích (/studio/analytics) — tổng quan kênh + bảng + chi tiết từng video
Cài đặt (/settings/ai)
Nâng cao ▸            — gộp mọi trang chuyên sâu của đoàn phim AI (không xoá trang nào):
  Điều phối sản xuất (/studio), Luồng đoàn phim, Hộp thư điều hành, Dây chuyền,
  Công việc, Kiểm duyệt, Xưởng dựng phim, Kho tài nguyên, Xu hướng,
  Live Monitor, Chi phí & hạn mức, Hạ tầng, Quy trình và cấu hình, Kinh nghiệm AI
```

Trước đó: `NAV` có 7 mục rời (Xưởng truyện/Truyện/Video/Đoàn phim/Xu hướng/Hạn mức AI/Cài đặt AI) chỉ dùng cho ⌘K, còn sidebar thật hiện 3 mục phẳng + 4 nhóm (Sản xuất/Nội dung/Tăng trưởng/Hệ thống) — nhóm "Nội dung" lặp lại Video/Truyện đã có ở `NAV`, khiến ⌘K và sidebar không khớp nhau.

## Mô tả từng trang (vòng 2)

**Trang chủ (`/`)** — giữ nguyên Hero (số liệu + đường ống 5 trạm) và "Việc cần làm" (đã tốt từ trước), thêm khối **"Video đáng chú ý"**: video kéo kênh lên nhiều nhất và video yếu nhất trong 30 tập đã đăng gần nhất (so bằng view đã đồng bộ sẵn, không gọi thêm API) — trả lời trực tiếp "video nào kéo/giết kênh". Mốc kiếm tiền (giờ xem 12 tháng) **CHƯA làm** — xem phần Chưa làm.

**`/videos`** — đổi từ 8 tab trộn trạng thái+loại thành **2 trục lọc độc lập**: tab trạng thái kiểu issue-list (Tất cả/Chờ duyệt/Kẹt·Lỗi/Đang làm/Chờ đăng/Đã đăng) + tab loại phụ bên dưới (Mọi loại/Tập/Short/Chương nội bộ). Mỗi dòng (`video-row.tsx`, file mới) hiện: tên, kênh (`channel` mới thêm vào `VideoCard`), chip công đoạn, lý do kẹt/lỗi (rút từ `video.error`), số liệu YouTube nếu đã đăng, và **một nút hành động** — "Duyệt" trỏ `/studio/approvals`, "Xem & sửa" trỏ `/videos/{id}` (cả hai đều route đã có, không server action mới).

**`/studio/analytics`** — thêm **tổng quan kênh**: tổng lượt xem + video kéo kênh lên nhiều nhất + video yếu nhất (tính từ dữ liệu đã tải, không gọi thêm API). Bảng danh sách video giờ **sắp xếp được** theo Lượt xem/Ngày đăng/Đồng bộ (bấm tiêu đề cột). Trang chi tiết 1 video: biểu đồ giữ chân giờ có **chấm đỏ + đường kẻ đứt đánh dấu đúng điểm rơi mạnh nhất** trên đường cong (trước chỉ ghi bằng chữ bên dưới). CTR/%xem/giữ chân theo khoảng (30s/1 phút) **không đưa vào bảng tổng quan** — quyết định có chủ ý để tránh gọi YouTube Analytics API theo từng video × 50 tập (N+1), xem lý do đầy đủ ở brief mục 5; vẫn xem được đầy đủ khi bấm vào 1 video.

## Không đụng

`src/components/crew/*` (trừ 1 dòng số liệu kỳ vọng trong `studio-nav.test.ts`, lý do ở brief mục 4), `src/components/flow/*`, `src/components/three/*` (**giữ nguyên nền sao/không gian** theo đính chính của chủ kênh — không tắt), pipeline/, mọi server action.

## Ảnh trước/sau (vòng 2)

Chụp bằng `playwright-core` + Chrome hệ thống, desktop 1440×900 và mobile 390×844, qua `next dev` với `ADMIN_PASSWORD` đặt tạm bằng biến môi trường của phiên chạy (không ghi vào file) + header `Authorization: Basic` gửi trong Playwright. "Trước" chụp sau khi `git stash` tạm về đúng commit `72bdd7d` (vòng 1), "sau" chụp ở code hiện tại; đã `git stash pop` phục hồi và chạy lại `tsc`/vitest xác nhận xanh. Lưu ngoài git tại `C:/Users/admin/AppData/Local/Temp/ui-shots-v2/`:
- `before/` và `after/`, mỗi thư mục: `desktop-*`/`mobile-*` cho `home`, `videos-all`, `videos-review`, `videos-failed`, `videos-running`, `videos-ready`, `videos-published`, `analytics-overview`, `analytics-detail`.

## Verify (vòng 2)

- `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi.
- `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước).
- `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1030 passed, 2 skipped, 0 fail** (gồm cả test crew/* đã cập nhật số liệu điều hướng).
- `npx next build` — **thành công** (node_modules vòng này là bản cài thật, không còn qua junction).
- `clean-scan.sh --branch` trong worktree — **0 blocking**, cảnh báo MAGIC-NUMBER (toạ độ SVG/cỡ icon/`*100` hiển thị phần trăm — cùng kiểu warning đã có sẵn trong code cũ, không chặn).

## Chưa làm / đề xuất vòng sau (vòng 2, đã giải quyết ở vòng 3)

1. ~~Mốc kiếm tiền (giờ xem 12 tháng)~~ — **đã làm ở vòng 3**, xem bên dưới.
2. ~~CTR/%xem/giữ chân 30s-1 phút trong bảng tổng quan~~ — **đã làm ở vòng 3**, xem bên dưới.
3. Chưa rà `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` theo mẫu "issue list" — vẫn đúng token nhưng ngoài phạm vi UX vòng này (giờ nằm trong "Nâng cao").
4. Chưa chạy devkit review đối kháng (`dk-reviewer`) — cả 3 vòng mới tự chấm bằng mechanical checks.
5. `daily-views.tsx` và `reach-control.tsx` giữ nguyên — đã đúng token, không cần sửa.

---

# Vòng 3 — gom lỗi dễ hiểu, khử trùng phân tích, tiến độ giờ xem

Điều phối xem ảnh vòng 2 (`ui-shots-v2/after`), chưa gửi chủ kênh, chỉ ra đúng 3 điểm cụ thể. Sửa cả 3, không mở rộng thêm.

## 1. Gom lỗi dễ hiểu (`/videos` tab Kẹt/Lỗi)

File mới `src/app/videos/video-error.ts`: bảng regex → `{id, label, fix}` (Codex hết phiên đăng nhập, ảnh bị chặn kiểm duyệt, hết hạn mức AI, kết nối YouTube lỗi, lỗi TTS, lỗi ffmpeg, lỗi hạ tầng Kaggle/GPU, lỗi vẽ ảnh cảnh), chưa khớp mẫu nào → "Lỗi khác". Mỗi dòng danh sách giờ chỉ hiện 1 dòng nhãn tiếng Việt (chuỗi gốc vẫn xem qua tooltip `title`). Banner mới phía trên danh sách gom theo nguyên nhân: "N video lỗi vì `<nhãn>` — `<cách sửa>`", tính trên TOÀN BỘ tab (query riêng, chặn trần 300 dòng), không chỉ trang đang xem. 9 test (`video-error.test.ts`).

## 2. Khử trùng bảng Phân tích

File mới `src/app/studio/analytics/dedupe.ts`: `dedupePublicationsByVideoId` — gom theo `youtubeVideoId`, giữ dòng có `episodeId` lớn nhất (bản mới nhất), giữ thứ tự xuất hiện lần đầu. Áp dụng 1 chỗ duy nhất (ngay sau khi build mảng `publications` ở `page.tsx`) nên cả bảng lẫn 3 thẻ tổng quan đều hết đếm đôi. Kết quả đo được trong ảnh: tổng view 10.660 → **7.272** (đúng), 15 dòng → **9 dòng** đo được. 4 test (`dedupe.test.ts`).

## 3. Hai thứ còn thiếu của vòng 2

**Tiến độ giờ xem tới mốc kiếm tiền** — thêm `channelWatchMinutes(channel, days)` trong `youtube-analytics.ts` (1 lượt `fetchReport` cấp kênh, `metrics=estimatedMinutesWatched`, không filter video, không lặp theo video). `src/lib/monetization.ts` (mới): hằng `MONETIZATION_GOAL_HOURS=4000` (ghi chú YouTube có thể nâng lên 8.000), hàm thuần `monetizationProgress` (test không cần mạng), và `cachedMonetizationProgress` dùng `"use cache"` + `cacheLife` (mẫu `cachedLimits`) — cache 6 giờ/kênh. Trang chủ có khối "Tiến độ kiếm tiền" mới, 1 thẻ/kênh, thanh tiến độ + số giờ còn thiếu; thiếu quyền/lỗi → hiện trạng thái rõ + link kết nối lại (ĐÃ xác nhận trong dev: hiện "Thiếu SECRETS_KEY — không mã hoá/giải mã key lưu trên web", đúng như lưu ý của coordinator, không sửa nhánh đó).

**CTR · % xem TB · giữ chân 30s/1p trong bảng** — KHÔNG gọi API lúc mở trang:
- CTR + % xem TB: đọc thẳng từ `readVidiqStats()` (`appSettings.vidiq_stats`) — số liệu NÀY ĐÃ ĐỒNG BỘ SẴN qua cron `/api/cron/daily` có từ trước, không cần thêm job.
- Giữ chân 30s/1p: file mới `src/lib/retention-snapshot.ts` — `syncRetentionSnapshot()` gọi `retentionCurve` (hàm đã có) cho tối đa 30 video đăng gần nhất, tính % xem còn lại tại giây 30 và giây 60 (so tỉ lệ `giây/durationSec`, lấy điểm đo gần nhất, không nội suy), lưu vào `appSettings.yt_retention_snapshot`. Wired vào CÙNG cron `/api/cron/daily` (`route.ts` thêm 2 dòng gọi `syncRetentionSnapshot()`), không thêm cron mới (gói Hobby chỉ có 2 cron).
- Bảng `publication-analytics.tsx`: thêm 4 cột (CTR, % xem TB, Giữ chân 30s, Giữ chân 1p), sắp xếp được từng cột; thiếu số → "—", LUÔN xếp cuối bất kể tăng/giảm (sentinel `-1`, lọc nhóm "có đo" riêng khỏi nhóm "chưa đo" trước khi đảo chiều). 3 test (`retention-snapshot.test.ts` cho hàm tính mốc giữ chân thuần).

## Sự cố trong lúc làm (đã tự sửa)

Một thao tác sửa file dùng nhầm đường dẫn VIẾT HOA khiến `src/lib/youtube-analytics.ts` bị đổi tên thành `YOUTUBE-ANALYTICS.TS` trên đĩa (Windows không phân biệt hoa/thường khi ĐỌC nhưng NTFS vẫn lưu đúng hoa/thường đã ghi). `tsc`/vitest vẫn xanh (cũng không phân biệt hoa/thường) nhưng `next build` (Turbopack) vỡ với "Module not found" vì so khớp đúng hoa/thường. Phát hiện ở bước build, đã đổi tên file lại đúng, xác nhận `git status` sạch (không có dòng "rename"), build lại thành công. Bài học ghi vào brief mục 7: luôn chạy `next build` thật trước khi báo xong, `tsc` không đủ.

## Verify (vòng 3)

- `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi.
- `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước).
- `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1049 passed, 2 skipped, 0 fail** (thêm 19 test: phân loại lỗi 9, khử trùng 4, mốc kiếm tiền 3, giữ chân thuần 3).
- `npx next build` — **thành công**.
- `clean-scan.sh --branch` — **0 blocking**, cảnh báo MAGIC-NUMBER cùng kiểu đã có (toạ độ SVG, cỡ icon, hệ số hiển thị phần trăm).

## Ảnh after (vòng 3)

`C:/Users/admin/AppData/Local/Temp/ui-shots-v3/after/` — desktop (1440×900) + mobile (390×844) cho `videos-failed` (banner gom lỗi + 1 dòng/lỗi) và `analytics-overview` (tổng view hết đếm đôi + 4 cột mới). Kèm 1 ảnh kiểm tra nhanh `desktop-home-check.png` xác nhận khối "Tiến độ kiếm tiền" không vỡ trang trong môi trường dev thiếu `SECRETS_KEY`.

## Chưa làm / đề xuất vòng sau (vòng 3)

1. "Việc cần làm" ở trang chủ vẫn hiện chuỗi lỗi gốc tiếng Anh — coordinator chỉ nêu tab Kẹt/Lỗi của `/videos` lần này; nên dùng lại `classifyVideoError` ở đó cho nhất quán nếu cần.
2. `syncRetentionSnapshot` giới hạn 30 video/lượt cron (chưa phủ hết 50 tập `RECENT_PUBLISHED_EPISODES_PER_CHANNEL`) — nâng giới hạn hoặc chia nhiều lượt nếu cần phủ rộng hơn.
3. Banner gom lỗi gộp theo kênh đang xem, chưa tách theo từng kênh khi xem "Tất cả kênh".
4. Vẫn chưa chạy devkit review đối kháng (`dk-reviewer`) — **đã chạy ở vòng 4, xem bên dưới**.

---

# Vòng 4 — sửa theo review `dk-reviewer` (verdict vòng 1: blocked)

Review evidence: [`.devkit/reviews/STUDIO-UI-REFRESH.md`](../reviews/STUDIO-UI-REFRESH.md) (chấm commit `fdb1d68`). Diff đầy đủ: [`.devkit/reports/review-ui-fix1.diff`](review-ui-fix1.diff).

## 3 major + các minor đã sửa

1. **`channelWatchMinutes` tính cả Shorts** (`youtube-analytics.ts:322`) — thêm `filters: creatorContentType==VIDEO_ON_DEMAND,LIVE_STREAM` (cú pháp OR-trong-dimension của YouTube Analytics API). Test xác nhận đúng tham số gửi đi + ca thiếu quyền trả `null`.
2. **`"use cache"` không giữ qua request trên serverless** (`monetization.ts:27`) — bỏ hẳn, chuyển sang cron: file mới `monetization-snapshot.ts` tính 1 lần/ngày trong `/api/cron/daily`, lưu `app_settings`, trang chủ chỉ đọc snapshot (kèm "Cập nhật lúc …"). Lỗi giờ CHỈ 2 câu tiếng Việt cố định, không còn lộ `error.message`/"Thiếu SECRETS_KEY" ra UI.
3. **CTR/%xem chỉ có cho kênh "main" đã dừng** (`page.tsx:74`, `vidiq-stats.ts:108`) — `retention-snapshot.ts` đổi tên thành `video-insights-snapshot.ts`, giờ gọi thêm `videoStats()` (đã có sẵn) cho đúng 2 kênh `lich-su`/`chuyen-doi`, vidIQ chỉ còn dự phòng. Cột bảng ghi rõ cửa sổ: "CTR (28 ngày)", "% xem TB (28 ngày)" — cùng 1 cửa sổ cho cả 2 (1 lượt gọi `videoStats`/video).
4. **Phân loại lỗi sai nguồn** (`video-error.ts:17,29`) — viết lại theo nguyên tắc: nhận diện wrapper `"<kind> (gói) …"` (đã có tên nguồn THẬT trong chuỗi, từ `src/lib/ai/cli.ts`) trước khi khớp nội dung. YouTube quota tách khỏi AI quota; Kaggle kiểm trước TTS; thêm nhãn cho `YoutubeAuthError`. 5 test case mới khớp đúng 4 ca review tái hiện + ca cũ.
5. **"Yếu nhất" so cả Short lẫn video 0 giờ tuổi** — cả trang chủ và `/studio/analytics` giờ chỉ so Video dài, loại video đăng <3 ngày khỏi vai "yếu nhất".
6. **`titleOf` trùng 3 nơi** — xoá 2 bản, dùng chung `videoTitle` export từ `studio-cards.tsx`.
7. **`VideoLibraryRow` export chết** — xoá cùng `LIBRARY_VIDEO_TYPES`/`videoType`.
8. **Lưu dần + timeout cron** — `video-insights-snapshot.ts` lưu sau MỖI video; `FETCH_TIMEOUT_MS=15s` áp cho mọi lượt gọi HTTP trong `youtube-analytics.ts`.
9. **Mobile 11 cột** — cột phụ ẩn dưới `sm:`, mobile còn 3 cột; phát hiện thêm khi chụp ảnh: bảng DESKTOP cũng bị bóp cột tên (auto table layout + nhiều cột mới) → thêm `min-w-56 max-w-xs line-clamp-2` cho cột tên.
10. **Banner bỏ qua bộ lọc loại/tìm kiếm** — nhận thêm `kind`/`q`, số trên banner khớp đúng danh sách đang lọc.
11. **12 cảnh báo MAGIC-NUMBER** — đặt tên hết, `clean-scan.sh --branch` giờ **0 blocking · 0 cảnh báo**.

## Sự cố trong lúc làm (đã tự sửa)

Lặp lại đúng loại sự cố vòng 3: một lệnh `sed`/edit gõ nhầm khiến `youtube-analytics.ts` bị đổi tên ký tự hoa trên đĩa — `tsc`/vitest vẫn xanh (không phân biệt hoa/thường) nhưng `next build` (Turbopack) báo "Module not found". Phát hiện ở bước build, sửa ngay, xác nhận `git status` sạch.

## Verify (vòng 4)

- `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi.
- `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước).
- `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1058 passed, 2 skipped, 0 fail**.
- `npx next build` — **thành công**.
- `clean-scan.sh --branch` — **0 blocking · 0 cảnh báo**.

## Ảnh after (vòng 4)

`C:/Users/admin/AppData/Local/Temp/ui-shots-v4/` — desktop (1440×900) + mobile (390×844) cho `videos-failed`, `analytics-overview`, `home`. Xác nhận trực quan: tổng view 7.276 (không đếm đôi, khớp vòng 3), "Yếu nhất" = video có view thật thấp (không phải video 0 view mới đăng), cột CTR/%xem có nhãn cửa sổ thời gian, bảng mobile 2 cột chính dễ đọc, bảng desktop cột tên không còn bị bóp 1 từ/dòng, khối "Tiến độ kiếm tiền" ở trang chủ hiện đúng trạng thái lỗi tiếng Việt gọn (không lộ "Thiếu SECRETS_KEY").

## Chưa làm / đề xuất vòng sau (vòng 4)

1. "Việc cần làm" ở trang chủ vẫn hiện lỗi gốc tiếng Anh — **đã sửa ở vòng 5**, xem bên dưới.
2. `video-insights-snapshot` vẫn giới hạn 30/50 video — đủ cho mục đích hiện tại, có thể mở rộng nếu cần.
3. Banner lỗi chưa tách theo từng kênh con khi xem "Tất cả kênh".
4. Chưa có lượt chạy cron THẬT trên Vercel để xác nhận `syncVideoInsightsSnapshot`/`syncMonetizationSnapshot` — dev thiếu `SECRETS_KEY` nên luôn ở nhánh lỗi (đúng như lưu ý của coordinator, không phải bug).

---

# Vòng 5 — sửa theo re-check vòng 2 của `dk-reviewer` (verdict: blocked)

Review evidence: [`.devkit/reviews/STUDIO-UI-REFRESH.md`](../reviews/STUDIO-UI-REFRESH.md) (mục "Findings vòng 2", chấm commit `531da16`). Diff: [`.devkit/reports/review-ui-fix2.diff`](review-ui-fix2.diff).

## 2 major + minor + yêu cầu thêm đã sửa

1. **Cron: vòng insights có thể chiếm hết thời gian, monetization không bao giờ chạy** (`route.ts:41`) — đảo thứ tự: `syncMonetizationSnapshot` (2 lượt gọi rẻ) chạy TRƯỚC `syncVideoInsightsSnapshot`. `syncVideoInsightsSnapshot` nhận `deadlineAt?: number`, kiểm tra TRƯỚC mỗi video, hết hạn thì dừng êm + log "đã cập nhật X/Y — dừng sớm, còn Z video chưa làm". `route.ts` đặt `VIDEO_INSIGHTS_DEADLINE_MS = 200_000` tính từ lúc route bắt đầu (không phải lúc gọi hàm insights).
2. **Filter `creatorContentType==A,B` chưa xác nhận trên API thật** (`youtube-analytics.ts:328`) — đổi cách tiếp cận: `dimensions=creatorContentType` (không filter — cú pháp CHẮC CHẮN có, đã dùng cho `ageGroup,gender` trong cùng file), API trả nhiều dòng theo loại nội dung, cộng tay mọi dòng khác "SHORTS". Test dựng report giả nhiều dòng xác nhận tổng đúng.
3. **`monetization-snapshot.ts` nuốt lỗi im lặng** — `readChannel` giờ trả thêm `logReason` (lý do lỗi thật), `syncMonetizationSnapshot` in ra `console.warn` TRƯỚC khi lưu snapshot (snapshot vẫn chỉ chứa câu tiếng Việt cố định cho UI, không đổi hợp đồng). File test mới `monetization-snapshot.test.ts` xác nhận cả log lẫn snapshot.
4. **Thông điệp quota YouTube thật chưa khớp mẫu** (`video-error.ts:39`) — thêm `exceeded your…quota` / `exceeded the number of videos` vào rule `youtube-quota` (khớp đúng chuỗi `pipeline/youtube.ts:62` sinh ra, có thẻ `<a>` chèn giữa). Thêm rule `image-quota` đứng TRƯỚC `image` để "Gemini vẽ ảnh lỗi: 429" giữ nhãn "Hết hạn mức vẽ ảnh" thay vì nhãn chung chung mất thông tin.
5. **"Kéo kênh/Yếu nhất" lệch quy tắc giữa trang chủ và `/studio/analytics`** — tách ra file mới `src/lib/video-highlights.ts` (`pickBestVideo`/`pickWorstVideo`), dùng chung ở cả 2 nơi; `/studio/analytics` giờ cũng loại Short khỏi "Kéo kênh lên nhiều nhất" (trước đó không loại).
6. **THÊM — chủ kênh thấy trên ảnh v4**: "Việc cần làm" ở trang chủ giờ dùng `shortReason` (cùng bộ phân loại `video-error.ts` với tab Kẹt/Lỗi) thay vì in nguyên lỗi Codex tiếng Anh thô.

## Verify (vòng 5)

- `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi.
- `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước).
- `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1073 passed, 2 skipped, 0 fail** (thêm 15 test mới).
- `npx next build` — **thành công**.
- `clean-scan.sh --branch` — **0 blocking · 0 cảnh báo**.

## Ảnh after (vòng 5)

`C:/Users/admin/AppData/Local/Temp/ui-shots-v5/` — desktop (1440×900) + mobile (390×844), chỉ trang chủ theo yêu cầu. Xác nhận: "Việc cần làm" hiện "Codex hết phiên đăng nhập" (không còn lỗi gốc tiếng Anh); "Tiến độ kiếm tiền" hiện "Chưa có số liệu — chờ lượt đồng bộ đầu tiên" (dev chưa từng chạy cron, đúng như kỳ vọng, không lộ lỗi kỹ thuật).

## Chưa làm / đề xuất vòng sau (vòng 5)

1. Chưa có lượt chạy cron THẬT trên Vercel để xác nhận `dimensions=creatorContentType` trả đúng dữ liệu thật ngoài dev.
2. `video-insights-snapshot` vẫn giới hạn 30/50 video.
3. Banner lỗi chưa tách theo từng kênh con.
4. Chưa chạy lại `dk-reviewer` lần 3.
