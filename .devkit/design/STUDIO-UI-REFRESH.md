# Design Brief — STUDIO-UI-REFRESH

- branch: feat-STUDIO-UI-REFRESH
- created_at: 2026-12-06T17:20:36Z
- updated_at: 2026-12-07T02:50:00Z
- brief_version: 5
- review evidence: .devkit/reviews/STUDIO-UI-REFRESH.md (dk-reviewer, verdict vòng 1 + vòng 2: blocked) · diff vòng 1: .devkit/reports/review-ui-fix1.diff · diff vòng 2: .devkit/reports/review-ui-fix2.diff
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

AC-1 Given chủ kênh mở `/studio`, trang hiện ngay 4 số liệu tổng quan (phim đang sản xuất, đang dựng, chờ duyệt, cần xử lý), danh sách phim trong dây chuyền và hàng cần xử lý, dùng cùng hệ màu/chip/thẻ với phần còn lại của app. AC-2 Given chủ kênh mở `/videos`, trang có đầu trang (PageHeader) nhất quán thay vì tiêu đề trần. AC-3 Given chủ kênh mở `/studio/analytics` hoặc trang phân tích một video, các số liệu chính (lượt xem, CTR, điểm rơi giữ chân) hiện bằng chữ lớn, màu nhấn — không còn chữ thường lẫn vào đoạn văn. AC-4 Không đổi truy vấn dữ liệu, server action hay logic nghiệp vụ ở 3 trang này.

### Vòng 2 (UX) — bổ sung

AC-5 Given chủ kênh mở bất kỳ trang nào, chỉ có MỘT menu (không còn 2 bộ dữ liệu điều hướng trùng việc) — 5 mục phẳng (Tổng quan/Video/Truyện/Phân tích/Cài đặt) + 1 mục "Nâng cao" gộp toàn bộ trang chuyên sâu của đoàn phim AI, không trang/route nào bị xoá. AC-6 Given chủ kênh mở `/videos`, danh sách là MỘT nguồn duy nhất, lọc theo trạng thái cần làm (Chờ duyệt/Kẹt·Lỗi/Đang làm/Chờ đăng/Đã đăng) thay vì trộn loại nội dung với trạng thái; mỗi dòng có lý do kẹt (nếu có) và MỘT nút hành động trỏ tới nơi đã có sẵn thao tác đó. AC-7 Given chủ kênh mở `/studio/analytics`, trang có tổng quan kênh (tổng view, video kéo kênh lên nhiều nhất, video yếu nhất) + bảng video sắp xếp được (view/ngày đăng/đồng bộ) + bấm vào 1 video ra biểu đồ giữ chân có đánh dấu điểm rơi mạnh nhất trên chính đường cong (không chỉ ghi bằng chữ). AC-8 Given chủ kênh mở trang chủ, có khối "Video đáng chú ý" trả lời "video nào đang kéo/giết kênh" bằng số liệu đã có sẵn (không gọi thêm API). AC-9 Nền three.js (`src/components/three/*`) giữ nguyên ở mọi trang — không tắt, không thay bằng nền tĩnh; chỉ đảm bảo thẻ/bảng đủ đặc để đọc được.

### Vòng 3 (sửa 3 điểm điều phối chỉ ra sau khi xem ảnh) — bổ sung

AC-10 Given tab Kẹt/Lỗi của `/videos` có video lỗi, mỗi dòng hiện ĐÚNG 1 dòng lý do tiếng Việt ngắn (nhãn phân loại, không phải chuỗi lỗi gốc tiếng Anh); chuỗi gốc vẫn xem được qua `title` (tooltip khi rê chuột) — không mất thông tin, chỉ không còn tràn 6–7 dòng. AC-11 Given ≥2 video lỗi cùng nguyên nhân, phía trên danh sách hiện 1 banner/nguyên nhân dạng "N video lỗi vì <nhãn> — <cách sửa>", sắp theo số lượng giảm dần, tính trên TOÀN BỘ tab (không chỉ trang đang xem). AC-12 Given bảng `/studio/analytics` có 2 dòng DB cùng `youtubeVideoId` (dữ liệu cũ+mới), bảng và 3 thẻ tổng quan chỉ đếm bản MỚI NHẤT — không đếm đôi view. AC-13 Given chủ kênh mở trang chủ, có thanh tiến độ giờ xem 12 tháng/kênh tới mốc 4.000 giờ, đọc từ 1 lượt gọi Analytics cấp kênh đã cache nhiều giờ (không gọi theo từng video, không gọi lại ở mỗi lần tải trang). AC-14 Given bảng `/studio/analytics`, có thêm cột CTR/% xem TB/giữ chân 30s/giữ chân 1p đọc từ snapshot đã đồng bộ sẵn (vidIQ + cron riêng) — KHÔNG gọi YouTube Analytics lúc mở trang; thiếu số → "—", luôn xếp cuối khi sắp xếp bất kể tăng/giảm.

## 2. Reuse

Soát `src/app/globals.css` (hệ "Studio Noir" v3: `--accent`/`--accent-2`/`--jade`/`--gold`/`--danger`, `.card`, `.chip-*`, `.seg`, `.display`, `.eyebrow`), `src/components/page-header.tsx`, `src/components/status-badge.tsx`, `src/components/studio-cards.tsx`. Phát hiện `/studio` là trang DUY NHẤT còn dùng bộ class BEM riêng (`dashboard.css`, tiền tố `studio-dashboard-*`, bảng màu `--desk-*` riêng) — không chạm hệ token chung, đây là nguồn gây lệch giao diện rõ nhất ("nhìn như cứt" so với các trang khác). `/videos` và `/studio/analytics` đã dùng đúng token nhưng thiếu PageHeader và không nhấn số liệu quan trọng.

### Vòng 2 (UX)

Dò lại kiến trúc điều hướng: chỉ có MỘT nav thật sự hiện trên màn hình — `StudioNavigation`/`StudioSidebar` (`src/components/crew/studio-nav.tsx`, `studio-sidebar.tsx` — KHÔNG được đụng) — render từ dữ liệu `WORKSPACE_PRIMARY`/`WORKSPACE_GROUPS` ở `src/lib/studio/navigation.ts`. `src/lib/nav.ts` (`NAV`) KHÔNG tự vẽ menu nào — chỉ cấp danh sách cho ⌘K ("Đi tới") và breadcrumb. "2 hệ menu chồng nhau" vì vậy nằm ở DỮ LIỆU: `NAV` (7 mục) và `WORKSPACE_GROUPS` (4 nhóm, trong đó nhóm "Nội dung" lặp lại Video/Truyện đã có ở `NAV`) — không phải 2 component khác nhau. Sửa bằng cách gộp LẠI dữ liệu ở `lib/studio/navigation.ts` + `lib/nav.ts` (cả hai đều KHÔNG nằm trong `crew/*`), giữ nguyên component render. Dùng dữ liệu/hàm sẵn có cho trang Phân tích: `videoStats`, `retentionCurve`, `publicationDailyMetrics`, `publishedThumbnailReach` (đã dùng từ vòng 1, nay thêm đánh dấu điểm rơi lên SVG thay vì chỉ ghi chữ) — KHÔNG thêm hàm Analytics mới. Tái dùng `YtStats`, `channelName`, mẫu `ActionCard`/`PipelineLane` ở trang chủ.

## 3. Algorithm & data structure

Vòng 1: không áp dụng (chỉ đổi trình bày). Vòng 2: `/videos` đổi `loc` từ 1 danh sách 8 bộ lọc trộn trạng thái+loại thành 2 trục độc lập (`loc` = trạng thái, `kind` = loại) — bảng tra tĩnh (`STATUS_TABS`/`KIND_TABS`), không query mới ngoài một cột `channel`/`publishAt` được SELECT thêm (đã có sẵn trên `series`/`videos`, chỉ thêm vào mệnh đề `select`, không đổi `WHERE`/join). `/studio/analytics`: tổng quan kênh và "video đáng chú ý" ở trang chủ là hàm thuần `reduce` trên dữ liệu ĐÃ fetch sẵn (`stats.videos`, `videoCards`) — không gọi thêm YouTube Analytics API (tránh N+1 — xem mục 5). Điểm rơi giữ chân: tính lại tỉ lệ (`peakDrop.at / duration`) rồi tra điểm gần nhất trong `points` đã có, vẽ thêm 1 `<circle>`+`<line>` lên SVG hiện có.

### Vòng 3

- **Phân loại lỗi**: bảng `RULES: {id, label, fix, match: RegExp}[]` duyệt tuần tự (mẫu cụ thể trước — "Codex token" trước "Lỗi khác"), hàm thuần `classifyVideoError`/`shortReason`/`groupVideoErrors` không phụ thuộc DB/mạng → test chỉ cần chuỗi mẫu. `groupVideoErrors` dùng `Map<id, {…,count}>` rồi sắp giảm dần theo `count` — O(n), không cần sort nhiều lần.
- **Khử trùng phân tích**: `dedupePublicationsByVideoId` dùng `Map<youtubeVideoId, bản mới nhất>` (so `episodeId` — id tăng dần theo thời gian tạo dòng video, không phụ thuộc thứ tự mảng đầu vào) + giữ thứ tự xuất hiện lần đầu bằng mảng `order` riêng — 2 lượt duyệt O(n), không đổi độ phức tạp so với trước.
- **Giờ xem 12 tháng**: 1 lượt `fetchReport` KHÔNG filter video (`metrics=estimatedMinutesWatched`, 365 ngày) — khác hẳn `videoStats`/`retentionCurve` (luôn có `filters: video==ID`) nên phải thêm hàm mới `channelWatchMinutes`, không tái dùng được hàm cũ. Cache bằng `"use cache"` + `cacheLife` (mẫu `cachedLimits`) — 1 lần/kênh/nhiều giờ, không phải 1 lần/video.
- **Giữ chân 30s/1p vào snapshot**: tái dùng ĐÚNG `retentionCurve` đã có (không thêm hàm Analytics mới), chỉ thêm lớp lưu kết quả: với mỗi video, đổi mốc GIÂY tuyệt đối → tỉ lệ (`giây/durationSec`) rồi tìm điểm gần nhất trong đường cong trả về — không nội suy (an toàn hơn khi đường cong thưa điểm). Chạy trong cron hiện có (`/api/cron/daily`, cùng chỗ với `syncVidiqStats`), không lặp theo từng lượt tải trang.
- **CTR/% xem TB**: không xây gì mới — đọc thẳng `readVidiqStats().videos[id]` (đã đồng bộ sẵn qua vidIQ trong CÙNG cron, có từ trước khi vòng này bắt đầu).
- **Sắp xếp "chưa đo luôn ở cuối"**: giá trị thiếu quy về sentinel `-1` (không hợp lệ cho mọi cột đang có, vốn ≥0), tách lọc 2 nhóm (có số đo / không) rồi mới đảo chiều nhóm có số đo khi người dùng đổi hướng — tránh NaN khi trừ 2 giá trị `null`.

## 4. Architecture & pattern

- Phương án A: Viết lại `/studio` bằng một bộ CSS module mới (như `dashboard.css` cũ) nhưng theo đúng màu Studio Noir.
- Phương án B: Bỏ hẳn `dashboard.css`, chuyển `/studio` sang className Tailwind + token chung (`.card`, `.chip-*`, `PageHeader`) — giống cách `/videos` đã làm.
Chọn: B — một hệ trình bày cho mọi trang Studio, không nhân đôi stylesheet riêng từng trang; dễ bảo trì, đúng yêu cầu "nhất quán".
Evidence: src/app/studio/page.tsx (viết lại), src/app/studio/dashboard.css (xoá), src/app/studio/dashboard-styles.test.ts (cập nhật assertion theo hướng mới).

### Vòng 2 — quyết định kiến trúc

- **Gộp menu**: Phương án A — viết lại component `StudioNavigation` để tự suy ra 1 cấu trúc mới. Phương án B — CHỈ sửa dữ liệu (`WORKSPACE_PRIMARY`/`WORKSPACE_GROUPS` ở `lib/studio/navigation.ts`, `NAV` ở `lib/nav.ts`), giữ nguyên component. Chọn B — bắt buộc vì `src/components/crew/*` nằm ngoài phạm vi được sửa; cũng là thay đổi nhỏ nhất đạt được "một menu". Hệ quả: 1 test ở `src/components/crew/studio-nav.test.ts` gắn chặt với SỐ NHÓM MỞ theo cấu trúc CŨ phải cập nhật theo cấu trúc MỚI — đây là ngoại lệ DUY NHẤT chạm `crew/*` trong vòng này, chỉ sửa số liệu mong đợi trong 1 test điều hướng, không sửa component hay hành vi crew. Evidence: src/lib/studio/navigation.ts, src/lib/nav.ts, src/components/crew/studio-nav.test.ts (chỉ đổi bảng kỳ vọng `openGroups`).
- **Hành động trên danh sách Video**: không thêm server action mới. Nút "Duyệt" trỏ `/studio/approvals` (trang duyệt đã có, dùng `approveVideo`/`returnVideo` có sẵn); nút "Xem & sửa" trỏ `/videos/{id}` (màn flow đã có). Không nhúng `ApprovalRow` (crew/*) trực tiếp vào `/videos` vì khác shape dữ liệu (`VideoWithQc` vs `VideoCard`) — ghép sẽ cần query mới, vi phạm "không viết logic mới".
- **Cột `channel` trên `VideoCard`**: thêm 1 field đọc từ cột `series.channel` ĐÃ JOIN sẵn trong `videoCards` — không phải trường mới trong DB, không đổi hành vi lọc, chỉ để hiện nhãn kênh trên mỗi dòng khi xem "Tất cả kênh".
Evidence: src/lib/studio.ts (VideoCard.channel), src/app/videos/video-row.tsx (file mới), src/app/videos/page.tsx.

## 5. Performance & scale

Không thêm truy vấn hay request. Bỏ 1 file CSS riêng trang (`dashboard.css`) giảm 1 network/parse cost; không ảnh hưởng ngân sách animation (giữ nguyên quy tắc `prefers-reduced-motion` đã có trong `globals.css`).

### Vòng 3

Cả 2 tính năng còn thiếu từ vòng 2 đều cố tình đưa về lịch chạy NỀN thay vì gọi lúc mở trang: (1) `channelWatchMinutes` — 1 lượt/kênh, cache `"use cache"` 6 giờ (`stale:3600, revalidate:6h, expire:24h`) nên chủ kênh mở trang chủ nhiều lần/ngày vẫn chỉ tốn quota Analytics ~4 lần/ngày/kênh; (2) `syncRetentionSnapshot` chạy trong cron `/api/cron/daily` đã có sẵn (Vercel Hobby chỉ 2 cron — không thêm cron mới), giới hạn `SYNCED_VIDEO_COUNT=30` mỗi lượt chạy để không vượt `maxDuration=300`. Banner gom lỗi (`FailedErrorBanner`) đọc thêm 1 truy vấn `videoCards({statuses:["failed"], limit:300})` — bị chặn trần rõ ràng (300), chỉ chạy khi đang ở tab Kẹt/Lỗi (không chạy ở tab khác), không gọi YouTube.

### Vòng 2

Quyết định CÓ CHỦ Ý không đưa CTR/%xem/giữ chân vào bảng tổng quan `/studio/analytics` dù coordinator có đề cập — mỗi cột đó cần gọi YouTube Analytics/Reporting API theo TỪNG video (`videoStats`/`publishedThumbnailReach`), với tới 50 tập gần nhất sẽ là N+1 lệnh gọi ngoại trong 1 lần tải trang (chậm, tốn quota YouTube API, rủi ro RV-PERF). Giữ nguyên kiến trúc đã có: danh sách = số liệu RẺ (view từ snapshot đã cache), bấm vào 1 video mới gọi Analytics sâu (đúng mẫu YouTube Studio: overview nhẹ → chi tiết nặng khi cần). "Video đáng chú ý" ở trang chủ và tổng quan kênh ở `/studio/analytics` đều là `reduce` thuần trên dữ liệu đã tải, không thêm round-trip. Mốc kiếm tiền (giờ xem 12 tháng, ngưỡng 4.000/8.000 giờ) ĐƯỢC ĐỀ XUẤT bởi coordinator nhưng KHÔNG có hàm tổng hợp watch-time cấp kênh sẵn có trong `youtube-analytics.ts` — xây mới đòi hỏi gọi API tổng hợp 12 tháng (ngoài phạm vi "không viết logic mới" + không có trong 7 hàm liệt kê sẵn) → hoãn sang vòng sau, ghi rõ trong mục 7.

## 6. Scope

- src/app/studio/page.tsx
- src/app/studio/dashboard-styles.test.ts
- src/app/videos/page.tsx
- src/app/studio/analytics/page.tsx
- src/app/studio/analytics/publication-analytics.tsx
- src/app/studio/analytics/publication-insights.tsx
- src/app/page.tsx (vòng 2)
- src/lib/nav.ts, src/lib/nav.test.ts (vòng 2)
- src/lib/studio/navigation.ts (vòng 2 — dữ liệu nav, không phải component crew/*)
- src/lib/studio.ts, src/lib/studio-cover.test.ts (vòng 2 — thêm field `channel` vào `VideoCard`)
- src/components/crew/studio-nav.test.ts (vòng 2 — NGOẠI LỆ DUY NHẤT trong crew/*: chỉ cập nhật bảng kỳ vọng `openGroups` cho khớp cấu trúc nav mới, không sửa component)
- src/app/videos/video-row.tsx, src/app/page.tsx, src/app/studio/analytics/page.tsx, src/app/studio/analytics/publication-analytics.tsx, src/lib/youtube-analytics.ts, src/app/api/cron/daily/route.ts (vòng 3)

File mới:
- src/app/videos/video-row.tsx — dòng danh sách video hợp nhất (chip trạng thái, lý do, 1 nút hành động, số liệu YouTube); không gộp vào `src/components/studio-cards.tsx` vì đó là component dùng chung nhiều trang (trang chủ, thẻ bìa truyện) ngoài phạm vi vòng này, tách riêng để đổi logic hiển thị trạng thái/hành động của `/videos` mà không ảnh hưởng nơi khác đang dùng `studio-cards.tsx`.
- src/app/videos/video-error.ts (vòng 3) — bảng regex→nhãn/cách sửa + gom nhóm, hàm thuần có test; không gộp vào `video-row.tsx` vì banner ở `page.tsx` cũng cần cùng bộ phân loại (1 nguồn sự thật cho cả dòng lẫn banner).
- src/app/studio/analytics/dedupe.ts (vòng 3) — khử trùng theo `youtubeVideoId`, hàm thuần có test; không gộp vào `page.tsx` vì cần test độc lập không cần mock DB.
- src/lib/monetization.ts (vòng 3) — hằng ngưỡng + tính phần trăm thuần (test không cần mạng) + bản đọc có cache `"use cache"`; không gộp vào `youtube-analytics.ts` vì đó là lớp gọi API thuần, không cache/ngưỡng nghiệp vụ.
- src/lib/retention-snapshot.ts (vòng 3) — đồng bộ giữ chân 30s/1p vào snapshot, chạy trong cron sẵn có; không gộp vào `vidiq-stats.ts` vì nguồn dữ liệu khác (YouTube Analytics trực tiếp, không qua vidIQ) và lý do thất bại cần phân biệt riêng.

File xoá:
- src/app/studio/dashboard.css — bộ class BEM riêng trang, thay bằng token Tailwind dùng chung; không còn nơi nào import.

Non-goals: Không đổi `src/components/crew/*` (trừ 1 dòng số liệu test nêu trên), `src/components/flow/*`, `src/components/three/*` (giữ nguyên nền three.js theo yêu cầu đính chính), pipeline/, không đổi server action hay truy vấn DB (trừ thêm cột SELECT `channel`/`publishAt` đã JOIN sẵn), không đổi route `/studio/analytics/reach-control.tsx` và `daily-views.tsx` (đã dùng đúng token, không cần sửa), không làm `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` (ngoài phạm vi UX vòng này — vẫn còn trong menu "Nâng cao"). Vòng 3 không sửa chuỗi lỗi gốc hiển thị ở "Việc cần làm" (trang chủ) — coordinator chỉ nêu tab Kẹt/Lỗi của `/videos`; nên làm tiếp nếu muốn nhất quán (xem mục 7).

## 7. Risk & verification

**Vòng 1** — Rủi ro chính: đổi `dashboard.css` → test cũ `dashboard-styles.test.ts` assert đúng file đó tồn tại — đã cập nhật test theo hướng mới vì test đó kiểm tra *cách trình bày*, không phải logic nghiệp vụ.

**Vòng 2** — Rủi ro: (1) regroup dữ liệu nav làm vỡ `src/components/crew/studio-nav.test.ts` (test crew/* đo SỐ NHÓM MỞ theo cấu trúc cũ) — đã sửa 1 bảng kỳ vọng trong test đó, lý do ở mục 4; (2) đổi `loc` filter ở `/videos` có thể vỡ các deep-link `loc=running/ready/failed/published` đã hardcode ở `command-palette.tsx` và trang chủ — GIỮ NGUYÊN 4 id đó, chỉ THÊM `review` (mới) và tách `kind` sang param riêng, không xoá id cũ; (3) breadcrumb đổi nhãn "Đoàn phim" → "Nâng cao" làm vỡ `src/lib/nav.test.ts` — đã cập nhật chuỗi kỳ vọng.

Verify đã chạy (cả 2 vòng, trạng thái cuối): `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên mọi file đã sửa — 0 lỗi (1 warning `no-img-element` có sẵn từ trước); `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — 1030 passed, 2 skipped, 0 fail; `npx next build` — THÀNH CÔNG (vòng 2 chạy với `node_modules` cài thật, không còn qua junction như vòng 1); `clean-scan.sh --branch` trong worktree — 0 blocking, warning MAGIC-NUMBER (toạ độ SVG, cỡ icon, hệ số `*100` khi hiển thị phần trăm — không phải cấu hình cần đặt hằng, cùng kiểu warning đã có trong code cũ). Ảnh trước/sau: chụp bằng `playwright-core` + Chrome hệ thống, `next dev` với `ADMIN_PASSWORD` tạm (chỉ đặt qua biến môi trường của phiên chạy, không ghi vào file) + header `Authorization: Basic` để qua `proxy.ts`; "trước" = `git stash` tạm thời về đúng trạng thái đã commit ở 72bdd7d (vòng 1) rồi phục hồi bằng `git stash pop` — đã xác nhận `git status`/`tsc`/test lại xanh sau khi phục hồi. Ảnh lưu ngoài git tại `C:/Users/admin/AppData/Local/Temp/ui-shots-v2/{before,after}`.

**Đã hoãn sang vòng sau (ghi rõ, không âm thầm bỏ qua)**: rà soát UX của `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` (vẫn dùng đúng token, chưa áp mẫu "issue list"); chưa chạy `dk-reviewer` đối kháng — chỉ tự chấm bằng mechanical checks. **Vòng 3 đã giải quyết cả 2 mục hoãn của vòng 2** (mốc kiếm tiền + CTR/%xem/giữ chân trong bảng) — xem mục dưới.

## Vòng 3 — sửa 3 điểm điều phối chỉ ra sau khi xem ảnh

**Rủi ro/quyết định**: (1) Lỗi chưa khớp mẫu regex nào → "Lỗi khác" + nút "Xem chi tiết lỗi gốc", KHÔNG bịa nguyên nhân — test có ca cụ thể cho việc này. (2) `dedupePublicationsByVideoId` cần hoạt động ĐÚNG bất kể `episodes` tới theo thứ tự nào (không giả định `orderBy(desc(videos.id))` luôn đúng) — so trực tiếp `episodeId`, có test đảo thứ tự đầu vào xác nhận. (3) `channelWatchMinutes`/`syncRetentionSnapshot` là ĐỌC dữ liệu (không phải logic nghiệp vụ mới) nên được phép thêm hàm — đúng tiền lệ đã dùng cho `videoStats`/`retentionCurve`. (4) `src/lib/youtube-analytics.ts` vô tình bị đổi hoa toàn bộ tên file (`YOUTUBE-ANALYTICS.TS`) khi sửa qua một thao tác có đường dẫn viết hoa — Turbopack phân biệt hoa/thường nên build vỡ ("Module not found") dù `tsc`/test vẫn xanh (chạy trên Windows, không phân biệt hoa/thường ở tầng đọc file); phát hiện ở bước `next build`, đã đổi lại tên file đúng (`youtube-analytics.ts`) và xác nhận `git status` không có "rename" — bài học: LUÔN kiểm `next build` thật trước khi báo xong, không chỉ `tsc`.

Verify đã chạy (trạng thái cuối, vòng 3): `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước); `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1049 passed, 2 skipped, 0 fail** (thêm 19 test mới: phân loại lỗi, khử trùng, tiến độ kiếm tiền, mốc giữ chân); `npx next build` — **thành công** (sau khi sửa lỗi tên file ở trên); `clean-scan.sh --branch` — 0 blocking, cảnh báo MAGIC-NUMBER cùng kiểu đã có. Ảnh after lưu `C:/Users/admin/AppData/Local/Temp/ui-shots-v3/after/` (desktop+mobile, `videos-failed` + `analytics-overview`); đã chụp thêm 1 ảnh kiểm tra nhanh trang chủ xác nhận khối "Tiến độ kiếm tiền" hiện đúng trạng thái "Thiếu SECRETS_KEY" trong môi trường dev (đúng như lưu ý của coordinator — KHÔNG phải lỗi, không sửa nhánh đó).

**Chưa làm / đề xuất vòng sau (trước review)**: (1) "Việc cần làm" ở trang chủ vẫn hiện chuỗi lỗi gốc tiếng Anh (không nằm trong 3 điểm coordinator nêu lần này, nhưng cùng vấn đề) — nên dùng lại `classifyVideoError`/`shortReason` ở đó cho nhất quán. (2) `syncRetentionSnapshot` giới hạn 30 video/lượt cron — đủ cho "video đáng chú ý gần đây" nhưng chưa phủ hết 50 tập của `RECENT_PUBLISHED_EPISODES_PER_CHANNEL`; có thể nâng giới hạn hoặc chia nhiều lượt nếu cần. (3) Banner gom lỗi hiện gộp theo TOÀN KÊNH đang xem (không tách theo từng kênh con khi xem "Tất cả kênh") — nếu chủ kênh thấy cần tách riêng theo kênh, làm tiếp.

## Vòng 4 — sửa theo `dk-reviewer` (verdict vòng 1: blocked)

`dk-reviewer` soi commit `fdb1d68` (vòng 3), thấy 3 major + nhiều minor — chi tiết đầy đủ ở `.devkit/reviews/STUDIO-UI-REFRESH.md`. Tóm tắt quyết định sửa:

### 2. Reuse / quyết định kiến trúc (vòng 4)

- **channelWatchMinutes gộp Shorts** (major #1): thêm `filters: creatorContentType==VIDEO_ON_DEMAND,LIVE_STREAM` vào `fetchReport` — cú pháp OR-trong-1-dimension của YouTube Analytics API (giống cách `filters: video==ID` đã dùng, chỉ đổi dimension và liệt kê nhiều giá trị cách nhau dấu phẩy). Test xác nhận filter đúng tham số gửi đi.
- **"use cache" không giữ qua request trên serverless** (major #2): bỏ hẳn `cachedMonetizationProgress` — chuyển tính toán vào cron `/api/cron/daily` (file mới `monetization-snapshot.ts`, CÙNG MẪU với `video-insights-snapshot.ts`/`vidiq-stats.ts`: tính 1 lần/ngày, lưu `app_settings`, trang chỉ đọc). Lỗi (kể cả thiếu `SECRETS_KEY` trong dev) giờ trả 1 trong 2 câu tiếng Việt cố định ("Cần quyền YouTube Analytics — kết nối lại kênh." / "Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau."), không lộ `error.message` gốc.
- **CTR/%xem chỉ có cho kênh "main" đã dừng** (major #3): đổi nguồn — `video-insights-snapshot.ts` (đổi tên từ `retention-snapshot.ts`, giữ đúng mẫu snapshot) giờ CŨNG gọi `videoStats()` (đã có sẵn trong `youtube-analytics.ts`, trả `avgViewPercentage`/`impressionsCtr` cùng lúc) cho 2 kênh `lich-su`/`chuyen-doi` — không phải kênh "main". Trang Phân tích ưu tiên nguồn mới này, vidIQ chỉ còn là dự phòng (cho trường hợp "main" được bật lại). Cột bảng ghi rõ cửa sổ `CTR (28 ngày)`/`% xem TB (28 ngày)` — CÙNG 1 cửa sổ cho cả 2 cột (gọi `videoStats` 1 lần/video, không như vidIQ trộn CTR 28 ngày với %xem 90 ngày).
- **Phân loại lỗi sai nguồn** (major #4): viết lại `video-error.ts` theo NGUYÊN TẮC MỚI — nhận diện qua định dạng wrapper `"<kind> (gói) …"` do chính `src/lib/ai/cli.ts` sinh ra (đã có `kind` thật trong chuỗi, không cần đoán), KHÔNG còn 1 regex quota/token dùng chung cho mọi nguồn. YouTube quota tách riêng khỏi AI quota (chỉ khớp khi có "upload youtube lỗi"/"kết nối youtube" đứng cạnh). Kaggle kiểm TRƯỚC TTS (tên kernel Kaggle có thể chứa "vieneu"). Thêm nhãn `youtube-auth` cho đúng câu `YoutubeAuthError`.
- **"Yếu nhất" so cả Short lẫn video 0 giờ tuổi** (minor): cả `page.tsx` (trang chủ) và `studio/analytics/page.tsx` giờ chỉ so **Video dài** với nhau và loại video đăng chưa đủ 3 ngày khỏi vai "yếu nhất" (vẫn tính cho "mạnh nhất" — view cao sớm là tín hiệu TỐT, không cần loại).
- **titleOf trùng 3 nơi** (minor, RV-REUSE): xoá 2 bản trùng (`page.tsx`, `video-row.tsx`), export `videoTitle` từ `studio-cards.tsx` (bản đầy đủ nhất, có khoảng chương) làm nguồn DUY NHẤT.
- **VideoLibraryRow export chết** (minor): xoá cùng `LIBRARY_VIDEO_TYPES`/`videoType` (chỉ dùng trong đó); giữ `SeriesLibraryRow` và các hằng `LIBRARY_*` nó còn dùng.
- **Lưu dần + timeout cron** (minor): `video-insights-snapshot.ts` giờ `save()` SAU MỖI video (không đợi hết lô); thêm `FETCH_TIMEOUT_MS=15s` dùng chung cho mọi lượt gọi HTTP trong `youtube-analytics.ts` (bọc cả 4 chỗ gọi `fetch` — report Analytics, Reporting API jobs/list, tạo job, tải CSV).
- **Mobile 11 cột** (minor): thêm `SECONDARY_COL = "hidden sm:table-cell"` — điện thoại chỉ còn 3 cột (Dự án/tập, Lượt xem, Phân tích), Định dạng + CTR rút gọn hiện kèm dưới tên video; bàn phát hiện thêm trong lúc chụp ảnh: bảng desktop với 9 cột auto-layout bóp cột tên xuống 1 từ/dòng — thêm `min-w-56 max-w-xs` + `line-clamp-2` cho cột tên, `whitespace-nowrap` cho các cột phụ.
- **Banner bỏ qua bộ lọc loại/tìm kiếm** (minor): `FailedErrorBanner` nhận thêm `kind`/`q`, truyền đúng vào `videoCards()` — số trên banner giờ khớp danh sách đang lọc.
- **12 cảnh báo MAGIC-NUMBER**: đặt tên hết — `MS_PER_DAY`/`DAYS_BEFORE_COUNTING_AS_WEAK` (tuổi video), `SECTION_ICON_SIZE`/`ACTION_ICON_SIZE`/`REASON_ICON_SIZE` (cỡ icon), `THUMBNAIL_WIDTH/HEIGHT`, `RETENTION_VIEWBOX_*`/`RETENTION_HOVER_WIDTH` (toạ độ SVG biểu đồ giữ chân), `PERCENT_SCALE` (×100 khi hiển thị phần trăm).

### 3. Algorithm & data structure (vòng 4)

Bộ lọc `creatorContentType` dùng cú pháp OR-trong-dimension của YouTube Analytics API (`dimension==v1,v2`) — xác minh bằng test kiểm tra đúng `URLSearchParams` gửi đi, không dựa vào suy đoán tài liệu. Phân loại lỗi đổi từ "1 bảng regex phẳng" sang "khớp định dạng wrapper trước (có `kind` thật) rồi mới khớp nội dung" — giảm độ mơ hồ vì quyết định dựa trên CẤU TRÚC chuỗi (nguồn) thay vì chỉ nội dung (dễ trùng giữa các nguồn khác nhau, đúng lỗi review vòng 3 chỉ ra).

### 5. Performance & scale (vòng 4)

`FETCH_TIMEOUT_MS=15s` áp cho MỌI lượt gọi HTTP trong `youtube-analytics.ts` — cron gọi tuần tự tới 30 video × 2 hàm (retentionCurve + videoStats) vẫn có trần thời gian rõ cho từng lượt, không phụ thuộc toàn bộ `maxDuration=300s` của route. Lưu dần (`save()` sau mỗi video) nghĩa là cron chạm trần giữa chừng vẫn giữ được phần đã đọc — đánh đổi: nhiều lượt ghi DB hơn (tối đa 30 lượt UPDATE/ngày, chấp nhận được).

## 6. Scope (bổ sung vòng 4)

- src/lib/youtube-analytics.ts, src/lib/youtube-analytics.test.ts (filter Shorts + timeout)
- src/lib/monetization.ts (bỏ "use cache", chỉ còn hàm thuần)
- src/lib/monetization-snapshot.ts — file mới, thay thế vai trò của `cachedMonetizationProgress`; không gộp vào `monetization.ts` vì đó là lớp đọc/ghi DB + cron, còn `monetization.ts` chỉ còn toán thuần (test không cần DB).
- src/lib/retention-snapshot.ts → đổi tên `src/lib/video-insights-snapshot.ts` (+ test đổi tên theo) — phạm vi rộng hơn "retention" (giờ gồm CTR/%xem), tên cũ gây hiểu nhầm.
- src/app/api/cron/daily/route.ts (gọi thêm `syncMonetizationSnapshot`, đổi tên gọi `syncVideoInsightsSnapshot`)
- src/app/videos/video-error.ts, .test.ts (viết lại theo nguyên tắc nguồn-trước-nội dung)
- src/app/videos/page.tsx, video-row.tsx (banner nhận kind/q; dùng `videoTitle` chung; hằng tên cho magic number)
- src/app/studio/analytics/page.tsx, publication-analytics.tsx, publication-insights.tsx (nguồn CTR mới, nhãn cửa sổ, mobile responsive, "yếu nhất" lọc Short/video mới, hằng tên)
- src/app/page.tsx (đọc snapshot thay vì "use cache", "yếu nhất" lọc Short/video mới, dùng `videoTitle` chung, hằng tên)
- src/components/studio-cards.tsx (export `videoTitle`, xoá `VideoLibraryRow` chết)

Non-goals (vòng 4): không đổi `vidiq-stats.ts` (vẫn giữ nguyên, chỉ thành nguồn DỰ PHÒNG); không mở rộng `syncRetentionSnapshot`/`video-insights-snapshot` phủ hết 50 video (vẫn 30, nằm ngoài 4 điểm chính review yêu cầu); không tách banner gom lỗi theo từng kênh con.

## 7. Risk & verification (vòng 4, bổ sung)

Rủi ro đã xử lý: đổi tên file `retention-snapshot.ts` → `video-insights-snapshot.ts` qua `git mv` (giữ lịch sử, không tạo file mới trùng nội dung) — xác nhận `git status` hiện đúng dạng `R` (rename), không phải xoá+thêm. Trong lúc sửa, một thao tác sed vô tình gõ nhầm đường dẫn VIẾT HOA khiến `youtube-analytics.ts` bị đổi tên ký tự hoa trên đĩa (NTFS case-preserving) — phát hiện lại ở bước `next build` (giống sự cố vòng 3, đã rút kinh nghiệm chạy build thật mỗi vòng), sửa ngay.

Verify đã chạy (trạng thái cuối, vòng 4): `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước); `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1058 passed, 2 skipped, 0 fail**; `npx next build` — **thành công**; `clean-scan.sh --branch` — **0 blocking · 0 cảnh báo** (dọn hết 12 MAGIC-NUMBER review vòng 3 để lại + thêm TSDoc cho 2 export thiếu). Ảnh after lưu `C:/Users/admin/AppData/Local/Temp/ui-shots-v4/` (desktop+mobile cho `videos-failed`, `analytics-overview`, `home`) — xác nhận trực quan: tổng view không còn đếm đôi (7.276, khớp số vòng 3), "Yếu nhất" không còn là video 0 view mới đăng, cột CTR/%xem có nhãn cửa sổ thời gian, bảng mobile chỉ còn 2 cột chính, bảng desktop không còn bóp cột tên xuống 1 từ/dòng.

**Chưa làm / đề xuất vòng sau (trước re-check vòng 2)**: "Việc cần làm" ở trang chủ vẫn hiện lỗi gốc tiếng Anh (ngoài phạm vi 4 điểm review vòng 1 — **đã sửa ở vòng 5**); chưa phủ hết 50 video trong `video-insights-snapshot`; banner lỗi chưa tách theo kênh con; chưa có lượt chạy cron THẬT trên Vercel (**re-check vòng 2 phát hiện 2 major mới liên quan đúng chỗ này** — xem mục dưới).

## Vòng 5 — sửa theo re-check vòng 2 của `dk-reviewer` (verdict: blocked)

Re-check soi commit `531da16` (vòng 4), phát hiện 2 major MỚI (không phải finding cũ tái diễn) + 1 minor + 1 điểm chủ kênh tự thấy trên ảnh. Review evidence: cùng file `.devkit/reviews/STUDIO-UI-REFRESH.md` (mục "Findings vòng 2"). Diff: `.devkit/reports/review-ui-fix2.diff`.

### 2. Reuse / quyết định kiến trúc (vòng 5)

- **Thứ tự + hạn chót cron** (major): `syncMonetizationSnapshot` (2 lượt gọi/kênh, rẻ, không phụ thuộc số video) chuyển lên TRƯỚC `syncVideoInsightsSnapshot` (lâu, không lường trước — tới 30 video × (retentionCurve + videoStats + listAllReports) mỗi lượt trần 15s). `syncVideoInsightsSnapshot` nhận thêm tham số `deadlineAt?: number` — vòng lặp kiểm tra TRƯỚC khi xử lý mỗi video, hết hạn thì `break` êm (không xử lý dở dang 1 video), log rõ "đã cập nhật X/Y — dừng sớm, còn Z video chưa làm". `route.ts` tính `deadlineAt = startedAt + VIDEO_INSIGHTS_DEADLINE_MS` (200s, hằng có tên) từ lúc route BẮT ĐẦU chạy (không phải từ lúc gọi hàm insights), để dự phòng cả thời gian dispatch GitHub + vidIQ + monetization đã tiêu trước đó.
- **Cú pháp filter creatorContentType chưa live** (major): đổi hẳn cách tiếp cận — bỏ `filters` (chưa ai xác nhận YouTube Analytics API chấp nhận OR nhiều giá trị cho 1 dimension), dùng `dimensions=creatorContentType` (chắc chắn có, đã dùng cho `ageGroup,gender` ở `viewerDemographics` cùng file) để API tự trả về NHIỀU DÒNG theo loại nội dung, rồi cộng tay mọi dòng khác `SHORTS`. Không cần "Live 1 lượt thật" nữa vì cách này không còn phụ thuộc cú pháp chưa kiểm chứng — chỉ còn phụ thuộc vào cú pháp `dimensions=X` đã CHẮC CHẮN hoạt động (đang dùng ở 2 hàm khác trong cùng file).
- **Nuốt lỗi im lặng** (gộp cùng major trên): `readChannel` (monetization-snapshot.ts) giờ trả thêm `logReason` (lý do lỗi THẬT, không phải câu tiếng Việt cố định) — `syncMonetizationSnapshot` in `logReason` bằng `console.warn` TRƯỚC khi lưu snapshot (snapshot vẫn chỉ chứa câu tiếng Việt cố định, không đổi hợp đồng với UI).
- **Phân loại lỗi — thông điệp quota YouTube thật** (minor): thêm `exceeded your…quota` / `exceeded the number of videos` vào `youtube-quota` (khớp đúng chuỗi `pipeline/youtube.ts:62` sinh ra, có thẻ `<a>` chèn giữa — dùng `[\s\S]{0,160}` thay vì giới hạn ký tự chặt). Thêm rule `image-quota` ĐỨNG TRƯỚC `image` để giữ nhãn "Hết hạn mức vẽ ảnh" khi lỗi vẽ ảnh kèm 429/quotaExceeded, không rơi về nhãn chung chung mất thông tin.
- **"Kéo kênh/Yếu nhất" lệch quy tắc giữa 2 trang** (minor): tách quy tắc ra `src/lib/video-highlights.ts` (file mới) — `pickBestVideo`/`pickWorstVideo` dùng CHUNG ở cả trang chủ và `/studio/analytics`; trang chủ trước đó tự định nghĩa `MS_PER_HOUR`/`MS_PER_DAY`/`MIN_AGE_FOR_WORST_MS` trùng với `/studio/analytics` — giờ chỉ khai 1 chỗ.
- **THÊM (chủ kênh thấy trên ảnh v4)**: "Việc cần làm" ở trang chủ giờ dùng `shortReason` (từ `video-error.ts`, cùng bộ phân loại với tab Kẹt/Lỗi) thay vì in nguyên `video.error`/`video.uploadError`.

### 3. Algorithm & data structure (vòng 5)

`channelWatchMinutes`: thay vì lọc ở tầng API (OR-filter chưa kiểm chứng), lọc ở tầng ỨNG DỤNG sau khi nhận report nhiều dòng — tra cột `creatorContentType` theo TÊN (không theo vị trí, cùng quy ước `columnValue` đã có), cộng dồn mọi dòng khác "SHORTS". Test dựng report giả CÓ NHIỀU DÒNG (VIDEO_ON_DEMAND + LIVE_STREAM + SHORTS) xác nhận đúng tổng, không chỉ khẳng định tham số gửi đi như vòng 4.

`syncVideoInsightsSnapshot(deadlineAt?)`: thêm điều kiện dừng ở ĐẦU mỗi vòng lặp (trước khi gọi bất kỳ API nào cho video đó) — đảm bảo không có video nào bị xử lý "nửa chừng" khi hết hạn chót. Test dùng `setTimeout` thật (không fake timer) để mô phỏng 1 video "chậm" vượt hạn chót trước video kế tiếp — xác nhận dừng đúng chỗ, giữ lại phần đã lưu.

## 6. Scope (bổ sung vòng 5)

- src/app/api/cron/daily/route.ts (đổi thứ tự, thêm hạn chót)
- src/lib/video-insights-snapshot.ts, .test.ts (tham số `deadlineAt`, dừng êm)
- src/lib/youtube-analytics.ts, .test.ts (đổi cách lọc Shorts)
- src/lib/monetization-snapshot.ts, src/lib/monetization-snapshot.test.ts (file test mới — log lý do lỗi thật)
- src/app/videos/video-error.ts, .test.ts (2 mẫu mới: quota YouTube thật, quota vẽ ảnh)
- src/app/page.tsx (dùng `video-highlights.ts` + `shortReason` cho "Việc cần làm")
- src/app/studio/analytics/page.tsx (dùng `video-highlights.ts`)

File mới:
- src/lib/video-highlights.ts, .test.ts — quy tắc chọn "mạnh nhất/yếu nhất" DÙNG CHUNG giữa trang chủ và `/studio/analytics`; tách riêng vì trước đó finding RV-REUSE kiểu "2 nơi tự định nghĩa lệch nhau" đã xảy ra 2 lần (titleOf ở vòng 4, nay tới lượt hằng/hàm chọn highlight) — đặt MỘT nguồn sự thật ngăn tái diễn.
- src/lib/monetization-snapshot.test.ts — chưa có test cho module này trước vòng 5 (reviewer nêu "nuốt lỗi im lặng" một phần vì hành vi logging chưa được test phủ).

## 7. Risk & verification (vòng 5)

Rủi ro đã nghĩ tới: `deadlineAt` dùng `Date.now()` bên trong `syncVideoInsightsSnapshot` (file `.ts` thường, không phải Server Component) — không vướng rule `react-hooks/purity` (rule đó chỉ áp cho component/hook). Test hạn chót giữa chừng dùng `setTimeout` thật 20-30ms (không mock thời gian) — chấp nhận được vì chênh lệch đủ lớn so với độ trễ máy CI, không flaky trong thực tế đo được.

Verify đã chạy (trạng thái cuối, vòng 5): `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên mọi file đã sửa/mới — 0 lỗi (1 warning `no-img-element` có sẵn từ trước); `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — **1073 passed, 2 skipped, 0 fail** (thêm 15 test: hạn chót cron, filter nhiều dòng, log lỗi monetization, 2 mẫu lỗi mới, quy tắc highlight dùng chung); `npx next build` — **thành công**; `clean-scan.sh --branch` — **0 blocking · 0 cảnh báo**. Ảnh after lưu `C:/Users/admin/AppData/Local/Temp/ui-shots-v5/` (desktop+mobile, chỉ trang chủ theo yêu cầu) — xác nhận "Việc cần làm" hiện nhãn tiếng Việt ("Codex hết phiên đăng nhập") thay vì lỗi gốc tiếng Anh; "Tiến độ kiếm tiền" hiện "Chưa có số liệu — chờ lượt đồng bộ đầu tiên" (snapshot cron chưa từng chạy trong dev, đúng như kỳ vọng — không phải lỗi).

**Chưa làm / đề xuất vòng sau**: chưa có lượt chạy cron THẬT trên Vercel để xác nhận `dimensions=creatorContentType` trả đúng dữ liệu thật (dev không có `SECRETS_KEY` nên không gọi API thật được); `video-insights-snapshot` vẫn giới hạn 30/50 video; banner lỗi chưa tách theo kênh con; chưa chạy lại `dk-reviewer` lần 3.
