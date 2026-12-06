# Design Brief — STUDIO-UI-REFRESH

- branch: feat-STUDIO-UI-REFRESH
- created_at: 2026-12-06T17:20:36Z
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

AC-1 Given chủ kênh mở `/studio`, trang hiện ngay 4 số liệu tổng quan (phim đang sản xuất, đang dựng, chờ duyệt, cần xử lý), danh sách phim trong dây chuyền và hàng cần xử lý, dùng cùng hệ màu/chip/thẻ với phần còn lại của app. AC-2 Given chủ kênh mở `/videos`, trang có đầu trang (PageHeader) nhất quán thay vì tiêu đề trần. AC-3 Given chủ kênh mở `/studio/analytics` hoặc trang phân tích một video, các số liệu chính (lượt xem, CTR, điểm rơi giữ chân) hiện bằng chữ lớn, màu nhấn — không còn chữ thường lẫn vào đoạn văn. AC-4 Không đổi truy vấn dữ liệu, server action hay logic nghiệp vụ ở 3 trang này.

## 2. Reuse

Soát `src/app/globals.css` (hệ "Studio Noir" v3: `--accent`/`--accent-2`/`--jade`/`--gold`/`--danger`, `.card`, `.chip-*`, `.seg`, `.display`, `.eyebrow`), `src/components/page-header.tsx`, `src/components/status-badge.tsx`, `src/components/studio-cards.tsx`. Phát hiện `/studio` là trang DUY NHẤT còn dùng bộ class BEM riêng (`dashboard.css`, tiền tố `studio-dashboard-*`, bảng màu `--desk-*` riêng) — không chạm hệ token chung, đây là nguồn gây lệch giao diện rõ nhất ("nhìn như cứt" so với các trang khác). `/videos` và `/studio/analytics` đã dùng đúng token nhưng thiếu PageHeader và không nhấn số liệu quan trọng.

## 3. Algorithm & data structure

Không áp dụng — vòng này chỉ đổi trình bày (className/markup), không đổi cấu trúc dữ liệu hay hàm tính toán. `studioProduction`, `studioBottleneck`, `loadLimits`, `videoCards`, `publicationTraffic`… giữ nguyên nguyên vẹn.

## 4. Architecture & pattern

- Phương án A: Viết lại `/studio` bằng một bộ CSS module mới (như `dashboard.css` cũ) nhưng theo đúng màu Studio Noir.
- Phương án B: Bỏ hẳn `dashboard.css`, chuyển `/studio` sang className Tailwind + token chung (`.card`, `.chip-*`, `PageHeader`) — giống cách `/videos` đã làm.
Chọn: B — một hệ trình bày cho mọi trang Studio, không nhân đôi stylesheet riêng từng trang; dễ bảo trì, đúng yêu cầu "nhất quán".
Evidence: src/app/studio/page.tsx (viết lại), src/app/studio/dashboard.css (xoá), src/app/studio/dashboard-styles.test.ts (cập nhật assertion theo hướng mới).

## 5. Performance & scale

Không thêm truy vấn hay request. Bỏ 1 file CSS riêng trang (`dashboard.css`) giảm 1 network/parse cost; không ảnh hưởng ngân sách animation (giữ nguyên quy tắc `prefers-reduced-motion` đã có trong `globals.css`).

## 6. Scope

- src/app/studio/page.tsx
- src/app/studio/dashboard-styles.test.ts
- src/app/videos/page.tsx
- src/app/studio/analytics/page.tsx
- src/app/studio/analytics/publication-analytics.tsx
- src/app/studio/analytics/publication-insights.tsx

File mới: (không có — vòng này chỉ sửa file hiện có)

File xoá:
- src/app/studio/dashboard.css — bộ class BEM riêng trang, thay bằng token Tailwind dùng chung; không còn nơi nào import.

Non-goals: Không đổi `src/components/crew/*`, `src/components/flow/*`, `src/components/three/*`, pipeline/, không đổi server action hay truy vấn DB, không đổi route `/studio/analytics/reach-control.tsx` và `daily-views.tsx` (đã dùng đúng token, không cần sửa), không làm `/studio/pipeline`, `/studio/tasks`, `/studio/approvals` (ngoài phạm vi vòng này).

## 7. Risk & verification

Rủi ro chính: đổi `dashboard.css` → test cũ `dashboard-styles.test.ts` assert đúng file đó tồn tại — đã cập nhật test theo hướng mới (assert dùng PageHeader + chip, không còn `dashboard.css`) vì test đó kiểm tra *cách trình bày*, không phải logic nghiệp vụ. Verify đã chạy: `npx next typegen` (sinh lại `.next/types` bị thiếu trong worktree mới) rồi `npx tsc --noEmit -p .` — 0 lỗi; `npx eslint` trên các file đã sửa — 0 lỗi (1 warning `no-img-element` có sẵn từ trước, không phải do đổi); `node node_modules/vitest/vitest.mjs run src/` — 1029 passed, 2 skipped (loại `gemini-video.test.ts` đã biết lỗi sẵn), 0 fail; `clean-scan.sh --branch` trong worktree — 0 blocking, 2 warning MAGIC-NUMBER (`*100` khi tính phần trăm hiển thị, không phải cấu hình cần đặt hằng). CHƯA verify: `npx next build` lỗi vì Turbopack không resolve được `next/package.json` qua **junction** `node_modules` trỏ ra ngoài worktree (thông báo rõ: "files outside of the workspace root are not compiled" / workspace root detection) — đây là hạn chế của cách gắn `node_modules` bằng junction trong worktree phụ, không phải lỗi code; build thật sẽ chạy sau khi merge vào repo chính (có `node_modules` thật). CHƯA chụp ảnh trước/sau bằng Playwright (cần dựng server dev + đăng nhập hợp lệ) — để lại cho vòng sau hoặc làm thủ công qua trình duyệt thật.
