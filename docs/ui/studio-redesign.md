# Studio redesign — chuẩn chung (12/12/2026)

Chủ kênh (một người, dùng iPhone là chính) chê: "cả web khó dùng kinh khủng, xấu, bố cục ngu, tool không đầy đủ".
Trang chủ "Hôm nay" (`src/app/page.tsx`, commit a781f05) là mẫu đầu tiên đúng hướng. Mọi trang làm theo chuẩn dưới đây.

## 1. Điều hướng

- **Mobile (< lg): thanh tab cố định đáy** 5 mục, icon + chữ, cao ≥ 56px, có safe-area:
  `Hôm nay` (/) · `Video` (/videos) · `Truyện` (/series) · `Kênh` (/studio/analytics) · `Thêm` (trang danh mục mọi thứ còn lại).
  Bỏ nút "☰ Menu" ở đầu trang trên mobile.
- **Desktop (≥ lg):** sidebar trái cùng 5 nhóm, mục con hiện dưới nhóm.
- Trang `Thêm` (/studio): lưới thẻ lớn tới các trang phụ — Quy trình, Đoàn phim AI, Kiểm kịch bản, Nhạc, Thư viện ảnh, GPU, Kinh nghiệm AI, Xu hướng, Chi phí AI, Cài đặt. Mỗi thẻ: icon, tên, 1 dòng mô tả, 1 con số trạng thái nếu có.
- Route chỉ để redirect giữ nguyên (đừng xoá link cũ).

## 2. Khuôn trang

Mọi trang con có **thanh đầu trang**: nút ← quay lại (khi không phải tab gốc), tiêu đề 1 dòng (cắt …), tối đa 1 hành động chính bên phải.
Nội dung là các **thẻ section** (`glass rounded-2xl p-4`, tiêu đề section `text-xl font-bold`), xếp 1 cột trên mobile, lưới 2–3 cột trên desktop.
Mỗi trang **một trọng tâm**: điều chủ kênh cần làm/biết nhất nằm trên cùng. Thông tin phụ thu vào `<details>` hoặc trang con.
Hành động chính của trang (Duyệt, Chạy lại, Lưu…) là **nút to cố định đáy** trên mobile (trên thanh tab), nút thường trên desktop.

## 3. Thành phần & chữ

- Cỡ chữ tối thiểu 14px (phụ), nội dung 16px, đọc truyện 17px. Không dùng `text-[10px]/[11px]`.
- Vùng chạm ≥ 44px. Ô nhập 16px (iPhone không zoom).
- Trạng thái luôn có **màu + chữ** (chip): xanh = ổn/đạt, vàng = chờ/cần xem, đỏ = lỗi/thiếu, xám = bỏ qua.
- Điểm Script Doctor hiện dạng `85/100` + chip; ngưỡng đạt `LIFE_DOCTOR_PASS_SCORE` (95). Subquery điểm critic phải ghi rõ bảng: `"crew_jobs"."chapter_id" = "videos"."chapter_id"`.
- Trạng thái rỗng / đang tải / lỗi: luôn có câu tiếng Việt rõ + việc nên làm tiếp. Không in lỗi thô ra màn hình chính (để trong `<details>`).
- Không chữ tiếng Anh lẫn trong giao diện (trừ tên riêng model/dịch vụ).

## 4. Công cụ còn thiếu (nút chạy lệnh từ web)

Hiện nhiều việc chỉ chạy được bằng `gh workflow run render.yml -f video_id=<lệnh>`. Đưa thành nút (server action gọi `dispatchCommand` trong `src/lib/story/videos.ts`, có xác nhận trước khi chạy, báo "đã gửi lệnh" + link run), đặt đúng chỗ:

| Lệnh | Đặt ở | Nút |
|---|---|---|
| `doctorscore:<chapterId>` | trang chương, tờ duyệt video | "Chấm lại kịch bản" |
| `liferewrite:!<videoId>` | — | Hoãn sang task REWRITE-STATE (cần tín hiệu "đang có lượt viết lại chạy" ở pipeline); chưa có nút trên web |
| `requc:<videoId>` | tờ duyệt video (awaiting_approval/held) | "Chấm QC lại" |
| `rerender:<videoId>` | tờ duyệt, trang chi tiết video | "Dựng lại" (đã có — giữ) |
| `lifethumbs:<videoId>` | trang chi tiết video | "Làm lại thumbnail" |
| `retitle:<videoId>` | trang chi tiết video | "Đặt lại tiêu đề" |
| `architectdry:<chapterId>` | trang chương | "Chạy thử Story Architect" |

Video bị khoá hàng (`meta.slimRewriting`) chỉ đọc: hiện rõ "Đang chờ viết lại — chưa dựng", không có nút nào (kể cả Render lại); nút "Bỏ khoá" và "Dọn ảnh cũ" hoãn sang task REWRITE-STATE.

## 5. Tự kiểm

Mỗi trang sửa phải chụp 390×844 (fullPage) và 1280×800 bằng `C:/Users/admin/ui-shots/shoot.cjs` (dev server riêng của worktree, ADMIN_USER=local ADMIN_PASSWORD=localpass, chạy với `MSYS_NO_PATHCONV=1`), tự mở PNG xem, không tràn ngang, rồi mới báo xong.
