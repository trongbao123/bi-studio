# BI Studio Web Artist

Extension Chrome vẽ ảnh cho video "chờ vẽ" bằng ChatGPT trên trình duyệt, rồi gửi ảnh về Studio. Chạy được trên Windows và Mac.

## Cài trên Windows
1. Mở `chrome://extensions`, bật Developer mode, bấm Load unpacked, chọn thư mục `extension\web-artist` trong repo (ví dụ `C:\Users\<tên bạn>\ma-ton-studio\extension\web-artist`).
2. Đăng nhập Studio (trên cùng Chrome) và đăng nhập `chatgpt.com`.
3. Mở popup extension, bấm Bắt đầu. Tiến độ x/N hiện trên popup và huy hiệu.
4. URL Studio mặc định `https://bistudio.vercel.app`; đổi ở trang tuỳ chọn.

## Cài trên Mac
1. Mở `chrome://extensions`, bật Developer mode ở góc trên bên phải, bấm Load unpacked (Tải tiện ích đã giải nén).
2. Trong hộp chọn thư mục của Finder, bấm Cmd+Shift+G rồi gõ đường dẫn tới thư mục repo, ví dụ `~/ma-ton-studio/extension/web-artist` (đổi theo nơi bạn đã clone repo), bấm Go rồi Open.
3. Cho phép thông báo: System Settings > Notifications > Google Chrome, bật Allow Notifications. Extension dùng thông báo để báo khi dừng vì lỗi hoặc hết hạn mức.
4. Đăng nhập Studio và `chatgpt.com` trên cùng Chrome, mở popup extension, bấm Bắt đầu.

## Khi đang chạy
- Extension tự mở một cửa sổ Chrome nhỏ cho `chatgpt.com`. Đừng thu nhỏ (minimize) hay đóng cửa sổ đó: Chrome bóp timer của trang bị ẩn xuống khoảng 1 lần mỗi phút nên việc chờ ảnh dễ hết hạn giả. Cứ để cửa sổ ở nền, che bớt bằng cửa sổ khác thì được, chỉ không thu nhỏ.
- Tắt Memory Saver cho `chatgpt.com`: Chrome > Settings > Performance > Memory Saver > "Always keep these sites active" > Add > `chatgpt.com`. (Extension đã đặt tab không bị discard nhưng nên thêm ngoại lệ cho chắc.)
- Trên Mac, nếu máy hay ngủ thì tắt App Nap/ngủ màn hình trong lúc vẽ (System Settings > Battery hoặc Lock Screen), hoặc chạy `caffeinate -d` trong Terminal.
- Extension tự dừng khi hết việc, hết hạn mức ChatGPT, hoặc 3 lỗi liên tiếp. Còn ảnh đang được giữ chỗ (ví dụ vừa lỗi một lần) thì extension chờ rồi hỏi lại, không báo "Hết việc". Hôm sau bấm Bắt đầu tiếp. Đăng xuất Studio thì popup báo "Đăng nhập Studio trước".

## Cập nhật sau khi `git pull`
Mở `chrome://extensions`, tìm "BI Studio Web Artist", bấm biểu tượng Reload (mũi tên tròn) trên thẻ extension. Chrome không tự nạp lại code của extension tải thủ công. Nếu đang vẽ dở, extension tiếp tục đúng việc đó sau khi nạp lại (việc dở được lưu trong storage).

## Kiểm thử
`node --test extension/web-artist/lib.test.mjs` (hàm thuần: dựng prompt, đọc trả lời `/next`, việc vẽ dở, host ảnh, đo ổn định theo thời gian thực). Vitest của repo không quét thư mục này.
