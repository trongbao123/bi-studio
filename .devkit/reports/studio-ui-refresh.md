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

## Ảnh trước/sau

Chưa chụp được. Lý do: cần dựng `next dev` + đăng nhập hợp lệ trong môi trường dev, và trong vòng này build bị chặn bởi hạn chế junction `node_modules` (xem phần Verify). Đề xuất vòng sau: cài `node_modules` thật trong worktree (hoặc build ở repo chính sau khi merge) rồi chụp bằng `playwright-core` ở 1440px và 390px cho cả 3 trang.

## Verify

- `npx next typegen` — sinh `.next/types` còn thiếu trong worktree mới, cần trước khi `tsc` chạy đúng.
- `npx tsc --noEmit -p .` — 0 lỗi mới.
- `npx eslint` trên các file đã sửa — 0 lỗi; 1 warning `no-img-element` có sẵn từ trước (không do đổi lần này).
- `node node_modules/vitest/vitest.mjs run src/` — 1029 passed, 2 skipped (loại `src/lib/ai/gemini-video.test.ts` đã biết lỗi sẵn + 1 skip khác có sẵn), 0 fail.
- `bash .../devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch` (chạy trong worktree) — **0 blocking**, 2 cảnh báo MAGIC-NUMBER (`*100` khi đổi tỷ lệ sang phần trăm hiển thị — không phải hằng cấu hình cần đặt tên).
- `npx next build` — **lỗi**, không phải do code: Turbopack không resolve `next/package.json` vì `node_modules` trong worktree là **junction** trỏ ra `C:\Users\admin\ma-ton-studio\node_modules` (ngoài workspace root), Turbopack không compile file ngoài workspace root. Main build sẽ chạy đúng sau khi merge vào repo chính (có `node_modules` thật, không qua junction).

## Chưa làm / đề xuất vòng sau

1. Chụp ảnh trước/sau bằng Playwright ở 1440px + 390px cho `/studio`, `/videos`, `/studio/analytics` (cần `node_modules` thật + phiên đăng nhập dev).
2. Chưa chạm `/studio/pipeline`, `/studio/tasks`, `/studio/approvals`, `/studio/inbox`, `/studio/monitor` — các trang này dùng chung token nhưng chưa được rà theo yêu cầu "nhìn vào biết ngay việc đang kẹt ở đâu"; nên làm tiếp nếu chủ kênh còn thấy rối ở đó.
3. Chưa chạy devkit review đối kháng (`dk-reviewer`) hay ghi review evidence — vòng này tự chấm bằng mechanical checks (tsc/eslint/vitest/clean-scan) ở trên, chưa có review riêng.
4. `daily-views.tsx` và `reach-control.tsx` giữ nguyên — đã đúng token sẵn, không cần sửa trong phạm vi này.
