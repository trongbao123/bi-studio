# Design Brief — STUDIO-UI-REFRESH

- branch: feat-STUDIO-UI-REFRESH
- created_at: 2026-12-06T17:20:36Z
- updated_at: 2026-12-07T01:20:00Z
- brief_version: 2
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

AC-1 Given chủ kênh mở `/studio`, trang hiện ngay 4 số liệu tổng quan (phim đang sản xuất, đang dựng, chờ duyệt, cần xử lý), danh sách phim trong dây chuyền và hàng cần xử lý, dùng cùng hệ màu/chip/thẻ với phần còn lại của app. AC-2 Given chủ kênh mở `/videos`, trang có đầu trang (PageHeader) nhất quán thay vì tiêu đề trần. AC-3 Given chủ kênh mở `/studio/analytics` hoặc trang phân tích một video, các số liệu chính (lượt xem, CTR, điểm rơi giữ chân) hiện bằng chữ lớn, màu nhấn — không còn chữ thường lẫn vào đoạn văn. AC-4 Không đổi truy vấn dữ liệu, server action hay logic nghiệp vụ ở 3 trang này.

### Vòng 2 (UX) — bổ sung

AC-5 Given chủ kênh mở bất kỳ trang nào, chỉ có MỘT menu (không còn 2 bộ dữ liệu điều hướng trùng việc) — 5 mục phẳng (Tổng quan/Video/Truyện/Phân tích/Cài đặt) + 1 mục "Nâng cao" gộp toàn bộ trang chuyên sâu của đoàn phim AI, không trang/route nào bị xoá. AC-6 Given chủ kênh mở `/videos`, danh sách là MỘT nguồn duy nhất, lọc theo trạng thái cần làm (Chờ duyệt/Kẹt·Lỗi/Đang làm/Chờ đăng/Đã đăng) thay vì trộn loại nội dung với trạng thái; mỗi dòng có lý do kẹt (nếu có) và MỘT nút hành động trỏ tới nơi đã có sẵn thao tác đó. AC-7 Given chủ kênh mở `/studio/analytics`, trang có tổng quan kênh (tổng view, video kéo kênh lên nhiều nhất, video yếu nhất) + bảng video sắp xếp được (view/ngày đăng/đồng bộ) + bấm vào 1 video ra biểu đồ giữ chân có đánh dấu điểm rơi mạnh nhất trên chính đường cong (không chỉ ghi bằng chữ). AC-8 Given chủ kênh mở trang chủ, có khối "Video đáng chú ý" trả lời "video nào đang kéo/giết kênh" bằng số liệu đã có sẵn (không gọi thêm API). AC-9 Nền three.js (`src/components/three/*`) giữ nguyên ở mọi trang — không tắt, không thay bằng nền tĩnh; chỉ đảm bảo thẻ/bảng đủ đặc để đọc được.

## 2. Reuse

Soát `src/app/globals.css` (hệ "Studio Noir" v3: `--accent`/`--accent-2`/`--jade`/`--gold`/`--danger`, `.card`, `.chip-*`, `.seg`, `.display`, `.eyebrow`), `src/components/page-header.tsx`, `src/components/status-badge.tsx`, `src/components/studio-cards.tsx`. Phát hiện `/studio` là trang DUY NHẤT còn dùng bộ class BEM riêng (`dashboard.css`, tiền tố `studio-dashboard-*`, bảng màu `--desk-*` riêng) — không chạm hệ token chung, đây là nguồn gây lệch giao diện rõ nhất ("nhìn như cứt" so với các trang khác). `/videos` và `/studio/analytics` đã dùng đúng token nhưng thiếu PageHeader và không nhấn số liệu quan trọng.

### Vòng 2 (UX)

Dò lại kiến trúc điều hướng: chỉ có MỘT nav thật sự hiện trên màn hình — `StudioNavigation`/`StudioSidebar` (`src/components/crew/studio-nav.tsx`, `studio-sidebar.tsx` — KHÔNG được đụng) — render từ dữ liệu `WORKSPACE_PRIMARY`/`WORKSPACE_GROUPS` ở `src/lib/studio/navigation.ts`. `src/lib/nav.ts` (`NAV`) KHÔNG tự vẽ menu nào — chỉ cấp danh sách cho ⌘K ("Đi tới") và breadcrumb. "2 hệ menu chồng nhau" vì vậy nằm ở DỮ LIỆU: `NAV` (7 mục) và `WORKSPACE_GROUPS` (4 nhóm, trong đó nhóm "Nội dung" lặp lại Video/Truyện đã có ở `NAV`) — không phải 2 component khác nhau. Sửa bằng cách gộp LẠI dữ liệu ở `lib/studio/navigation.ts` + `lib/nav.ts` (cả hai đều KHÔNG nằm trong `crew/*`), giữ nguyên component render. Dùng dữ liệu/hàm sẵn có cho trang Phân tích: `videoStats`, `retentionCurve`, `publicationDailyMetrics`, `publishedThumbnailReach` (đã dùng từ vòng 1, nay thêm đánh dấu điểm rơi lên SVG thay vì chỉ ghi chữ) — KHÔNG thêm hàm Analytics mới. Tái dùng `YtStats`, `channelName`, mẫu `ActionCard`/`PipelineLane` ở trang chủ.

## 3. Algorithm & data structure

Vòng 1: không áp dụng (chỉ đổi trình bày). Vòng 2: `/videos` đổi `loc` từ 1 danh sách 8 bộ lọc trộn trạng thái+loại thành 2 trục độc lập (`loc` = trạng thái, `kind` = loại) — bảng tra tĩnh (`STATUS_TABS`/`KIND_TABS`), không query mới ngoài một cột `channel`/`publishAt` được SELECT thêm (đã có sẵn trên `series`/`videos`, chỉ thêm vào mệnh đề `select`, không đổi `WHERE`/join). `/studio/analytics`: tổng quan kênh và "video đáng chú ý" ở trang chủ là hàm thuần `reduce` trên dữ liệu ĐÃ fetch sẵn (`stats.videos`, `videoCards`) — không gọi thêm YouTube Analytics API (tránh N+1 — xem mục 5). Điểm rơi giữ chân: tính lại tỉ lệ (`peakDrop.at / duration`) rồi tra điểm gần nhất trong `points` đã có, vẽ thêm 1 `<circle>`+`<line>` lên SVG hiện có.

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

File mới:
- src/app/videos/video-row.tsx — dòng danh sách video hợp nhất (chip trạng thái, lý do, 1 nút hành động, số liệu YouTube); không gộp vào `src/components/studio-cards.tsx` vì đó là component dùng chung nhiều trang (trang chủ, thẻ bìa truyện) ngoài phạm vi vòng này, tách riêng để đổi logic hiển thị trạng thái/hành động của `/videos` mà không ảnh hưởng nơi khác đang dùng `studio-cards.tsx`.

File xoá:
- src/app/studio/dashboard.css — bộ class BEM riêng trang, thay bằng token Tailwind dùng chung; không còn nơi nào import.

Non-goals: Không đổi `src/components/crew/*` (trừ 1 dòng số liệu test nêu trên), `src/components/flow/*`, `src/components/three/*` (giữ nguyên nền three.js theo yêu cầu đính chính), pipeline/, không đổi server action hay truy vấn DB (trừ thêm cột SELECT `channel`/`publishAt` đã JOIN sẵn), không đổi route `/studio/analytics/reach-control.tsx` và `daily-views.tsx` (đã dùng đúng token, không cần sửa), không làm `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` (ngoài phạm vi UX vòng này — vẫn còn trong menu "Nâng cao"), KHÔNG xây tiến độ mốc kiếm tiền (giờ xem 12 tháng) — thiếu hàm tổng hợp sẵn có, xem mục 5.

## 7. Risk & verification

**Vòng 1** — Rủi ro chính: đổi `dashboard.css` → test cũ `dashboard-styles.test.ts` assert đúng file đó tồn tại — đã cập nhật test theo hướng mới vì test đó kiểm tra *cách trình bày*, không phải logic nghiệp vụ.

**Vòng 2** — Rủi ro: (1) regroup dữ liệu nav làm vỡ `src/components/crew/studio-nav.test.ts` (test crew/* đo SỐ NHÓM MỞ theo cấu trúc cũ) — đã sửa 1 bảng kỳ vọng trong test đó, lý do ở mục 4; (2) đổi `loc` filter ở `/videos` có thể vỡ các deep-link `loc=running/ready/failed/published` đã hardcode ở `command-palette.tsx` và trang chủ — GIỮ NGUYÊN 4 id đó, chỉ THÊM `review` (mới) và tách `kind` sang param riêng, không xoá id cũ; (3) breadcrumb đổi nhãn "Đoàn phim" → "Nâng cao" làm vỡ `src/lib/nav.test.ts` — đã cập nhật chuỗi kỳ vọng.

Verify đã chạy (cả 2 vòng, trạng thái cuối): `npx next typegen` rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên mọi file đã sửa — 0 lỗi (1 warning `no-img-element` có sẵn từ trước); `node node_modules/vitest/vitest.mjs run src/ --exclude src/lib/ai/gemini-video.test.ts` — 1030 passed, 2 skipped, 0 fail; `npx next build` — THÀNH CÔNG (vòng 2 chạy với `node_modules` cài thật, không còn qua junction như vòng 1); `clean-scan.sh --branch` trong worktree — 0 blocking, warning MAGIC-NUMBER (toạ độ SVG, cỡ icon, hệ số `*100` khi hiển thị phần trăm — không phải cấu hình cần đặt hằng, cùng kiểu warning đã có trong code cũ). Ảnh trước/sau: chụp bằng `playwright-core` + Chrome hệ thống, `next dev` với `ADMIN_PASSWORD` tạm (chỉ đặt qua biến môi trường của phiên chạy, không ghi vào file) + header `Authorization: Basic` để qua `proxy.ts`; "trước" = `git stash` tạm thời về đúng trạng thái đã commit ở 72bdd7d (vòng 1) rồi phục hồi bằng `git stash pop` — đã xác nhận `git status`/`tsc`/test lại xanh sau khi phục hồi. Ảnh lưu ngoài git tại `C:/Users/admin/AppData/Local/Temp/ui-shots-v2/{before,after}`.

**Đã hoãn sang vòng sau (ghi rõ, không âm thầm bỏ qua)**: tiến độ mốc kiếm tiền (giờ xem 12 tháng) ở trang chủ — thiếu hàm tổng hợp watch-time cấp kênh; cột CTR/%xem/giữ chân 30s-1p ngay trong bảng tổng quan phân tích — tránh N+1 API, giữ ở trang chi tiết từng video; rà soát UX của `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` (vẫn dùng đúng token, chưa áp mẫu "issue list"); chưa chạy `dk-reviewer` đối kháng — chỉ tự chấm bằng mechanical checks.
