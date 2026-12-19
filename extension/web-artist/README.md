# BI Studio Web Artist

Extension Chrome vẽ ảnh cho video "chờ vẽ" bằng ChatGPT trên trình duyệt, rồi gửi ảnh về Studio.

## Cài
1. Mở `chrome://extensions`, bật Developer mode, bấm Load unpacked, chọn thư mục `extension/web-artist`.
2. Đăng nhập Studio (trên cùng Chrome) và đăng nhập `chatgpt.com`.
3. Mở popup extension, bấm Bắt đầu. Tiến độ x/N hiện trên popup và huy hiệu.
4. URL Studio mặc định `https://bistudio.vercel.app`; đổi ở trang tuỳ chọn.

Extension tự dừng khi hết việc, hết hạn mức ChatGPT, hoặc 3 lỗi liên tiếp. Hôm sau bấm Bắt đầu tiếp. Đăng xuất Studio thì popup báo "Đăng nhập Studio trước".

## Kiểm thử
`node --test extension/web-artist/lib.test.mjs` (hàm thuần: chọn ảnh lớn nhất, dựng prompt, nhận câu hạn mức). Vitest của repo không quét thư mục này.
