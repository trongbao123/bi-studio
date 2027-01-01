# BI Studio Web

Một extension Chrome làm hai việc cho Studio, trên trình duyệt đã đăng nhập, rồi gửi kết quả về Studio. Chạy được trên Windows và Mac.

- **Vẽ ảnh** cho video "chờ vẽ" bằng ChatGPT.
- **Viết truyện** chuyện đời bằng Gemini (acc phụ), ChatGPT dự phòng: viết theo hồi trong cùng khung chat, Studio gom bản nháp, truyện đủ độ dài thì chờ chủ kênh duyệt (hoặc tự dựng khi `WEB_WRITER_AUTO_APPROVE=1`).

Extension làm MỘT việc tại một thời điểm: hỏi việc viết trước, hết việc viết mới hỏi việc vẽ. Theo dõi việc viết ở Studio, tab Hệ thống > "Viết bằng web".

## Gỡ extension cũ "BI Studio Web Writer"
Extension viết truyện riêng đã bị bỏ, gộp vào đây. Mở `chrome://extensions`, tìm "BI Studio Web Writer" và bấm Remove. Nếu để lại, cả hai cùng nhận chương và tranh cửa sổ Gemini/ChatGPT.

## Cài trên Windows
1. Mở `chrome://extensions`, bật Developer mode, bấm Load unpacked, chọn thư mục `extension\web-artist` trong repo (ví dụ `C:\Users\<tên bạn>\ma-ton-studio\extension\web-artist`).
2. Đăng nhập Studio (trên cùng Chrome), đăng nhập `chatgpt.com` và `gemini.google.com` (acc phụ).
3. Mở popup extension, bấm Bắt đầu. Popup hiện cả "Ảnh x/N" và "Đang viết: <chương> — hồi n trên <web>"; huy hiệu hiện x/N khi vẽ, Hn khi viết.
4. Mở Cài đặt trong popup: URL Studio (mặc định `https://bistudio.vercel.app`), link Gemini (mặc định `https://gemini.google.com/app`, dán link Gem nếu có), model Gemini, link Project ChatGPT, và công tắc "Viết truyện bằng web".

## Cài trên Mac
1. Mở `chrome://extensions`, bật Developer mode ở góc trên bên phải, bấm Load unpacked (Tải tiện ích đã giải nén).
2. Trong hộp chọn thư mục của Finder, bấm Cmd+Shift+G rồi gõ đường dẫn tới thư mục repo, ví dụ `~/ma-ton-studio/extension/web-artist` (đổi theo nơi bạn đã clone repo), bấm Go rồi Open.
3. Cho phép thông báo: System Settings > Notifications > Google Chrome, bật Allow Notifications. Extension dùng thông báo để báo khi dừng vì lỗi hoặc hết hạn mức.
4. Đăng nhập Studio, `chatgpt.com`, `gemini.google.com` trên cùng Chrome, mở popup extension, bấm Bắt đầu.

## Khi đang chạy
- Extension tự mở một cửa sổ gọn (không thanh địa chỉ/tab, 440×660) ở góc phải cửa sổ Chrome đang dùng, dùng chung cho ChatGPT và Gemini. Đừng thu nhỏ (minimize) hay đóng cửa sổ đó: Chrome bóp timer của trang bị ẩn xuống khoảng 1 lần mỗi phút nên việc chờ ảnh hay chờ truyện dễ hết hạn giả. Để cửa sổ lộ ra (không thu nhỏ, không bị cửa sổ khác che kín): Chrome coi cửa sổ bị che kín cũng là ẩn. Tốt nhất đặt nó ở màn hình phụ hoặc một góc màn hình.
- Tắt Memory Saver cho `chatgpt.com` và `gemini.google.com`: Chrome > Settings > Performance > Memory Saver > "Always keep these sites active" > Add. (Extension đã đặt tab không bị discard nhưng nên thêm ngoại lệ cho chắc.)
- Trên Mac, nếu máy hay ngủ thì tắt App Nap/ngủ màn hình trong lúc chạy (System Settings > Battery hoặc Lock Screen), hoặc chạy `caffeinate -d` trong Terminal.
- Viết một chương dài mất vài chục phút (nhiều hồi). Gemini hỏng (không thấy ô nhập, hết lượt, quá 30 phút) thì viết lại từ hồi đầu trên ChatGPT; cả hai hỏng thì bỏ chương (Studio giao lại sau 40 phút) và extension chạy tiếp việc vẽ.
- Extension tự dừng khi hết việc, hết hạn mức (ChatGPT vẽ, hoặc cả Gemini lẫn ChatGPT viết), hoặc 3 lỗi liên tiếp. Còn ảnh đang được giữ chỗ thì extension chờ rồi hỏi lại, không báo "Hết việc". Mỗi 3 phút extension tự hỏi Studio lại khi đang "Hết việc". Hết phiên đăng nhập Studio (30 ngày) thì popup báo "Đăng nhập Studio trước"; đăng nhập lại trên cùng Chrome là trong 3 phút extension tự chạy tiếp, không cần bấm Bắt đầu.

## Tự chạy lại sau lỗi
- Lỗi tạm (Studio trả HTTP 5xx, hoặc mất mạng) thì extension tự chạy lại, giãn dần 3 → 6 → 12 → 24 rồi tối đa 30 phút. Popup ghi giờ sẽ thử lại (có thể lệch vài phút theo nhịp kiểm 3 phút), không cần bấm gì. Studio trả lời được hết việc, hoặc xong một ảnh/truyện/việc chữ, thì đếm lại từ đầu. Chỉ báo thông báo ở lần lỗi đầu.
- Chưa đăng nhập Studio (401) thì cứ 3 phút thử lại một lần, không giãn.
- Lỗi cần người thì đứng yên tới khi bạn bấm Bắt đầu: Studio từ chối (4xx khác 401) hoặc trả trang không đọc được, hết hạn mức ChatGPT, 3 lỗi liên tiếp khi vẽ/viết không phải do máy chủ (giao diện đổi, tab hỏng), không thấy content script.
- Đẩy ảnh lỗi máy chủ chỉ được tự thử lại một chu kỳ, vì mỗi ảnh tốn một lượt ChatGPT: sau 6 ảnh đẩy lỗi thì chờ bạn. Đếm này chỉ về 0 khi đẩy được một ảnh hoặc bạn bấm Bắt đầu.
- Đã bấm Dừng thì không tự chạy, kể cả sau khi mở lại Chrome hay Reload extension. Reload lúc đang chờ người cũng vẫn đứng yên.

## Cập nhật sau khi `git pull`
Mở `chrome://extensions`, tìm "BI Studio Web" (bản cũ tên "BI Studio Web Artist", cùng thư mục nên chỉ cần Reload), bấm biểu tượng Reload (mũi tên tròn) trên thẻ extension. Từ bản 0.3.2, khi số `version` trong `manifest.json` trên đĩa mới hơn bản đang chạy và không có việc dở, extension tự nạp lại trong 3 phút; vì vậy mỗi lần sửa code phải tăng `version`. Bản cũ hơn 0.3.2 phải bấm Reload một lần. Nạp lại extension làm tab đang mở mất kết nối với script cũ: việc dở bị bỏ, tính 1 lần lỗi rồi extension mở chat mới làm lại mục đó. Nên bấm Dừng và đợi việc đang chạy xong trước khi nạp lại.

## Selector Gemini chưa kiểm trên trang thật
Mọi selector DOM của Gemini nằm trong `gemini.js` (hằng `GEMINI`, `MODEL_MENU`, `MODEL_OPTION`); của ChatGPT nằm trong `chatgpt.js` (hằng `SELECTORS`). Kết quả viết không dựa vào khung câu trả lời: extension lấy JSON truyện từ phần chữ MỚI hiện ra sau khi gửi. Gemini đổi giao diện thì chỉ cần sửa `GEMINI`.

## Kiểm thử
`node --test extension/web-artist/*.test.mjs` (hàm thuần: chọn việc viết/vẽ, đọc JSON truyện từ chữ trang, phán quyết lượt viết, tiến độ popup; luồng viết nhiều hồi và tự thử lại sau lỗi với chrome/Studio giả). Vitest của repo không quét thư mục này.

## Việc chữ (tiêu đề, mô tả, thẻ, chữ ảnh bìa)

Bật bằng khoá `web_text_jobs = ["seo"]` trong `app_settings` của Studio (mặc định tắt). Khi bật, extension hỏi việc chữ trước việc viết và vẽ; mỗi lượt mở một chat ChatGPT mới.
Prompt dài được đối chiếu độ dài và đoạn cuối trong ô chat; thiếu thì gửi dạng tệp `.txt`, vẫn không được thì dừng, không gửi bản cụt.
Sau khi cập nhật mã, mở `chrome://extensions` và bấm Tải lại, rồi tải lại tab ChatGPT đang mở.
