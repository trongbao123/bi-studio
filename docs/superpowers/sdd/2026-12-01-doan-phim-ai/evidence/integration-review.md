# Kiểm chứng tích hợp Đoàn phim AI

Bản kiểm tra độc lập tại `aaa3b04` đối chiếu bốn lỗi major ghi nhận ở `fcaec0d`. Bản sửa kế tiếp `f53b4f2` chỉ chuyển thời điểm tính hạn lease sang lúc đọc dữ liệu cho Studio.

| Tình huống | Kết quả kiểm tra độc lập |
| --- | --- |
| Hai worker cùng hoàn tất Lịch sử và dựng tay | Hai thao tác giữ quyền loại trừ nhau. Khi chốt, worker kiểm asset, run URL và token. Luồng đăng đọc release asset theo ID đã giữ. |
| Duyệt hoặc trả lại sau khi bản xuất bị thay | Cả hai nút truyền ID đã xem. Điều kiện cập nhật dữ liệu từ chối khi ID đổi. |
| Worker dựng tay dừng giữa chừng | Job có lease lấy lại đúng nháp khi hết hạn. Worker cũ bị chặn ghi và mỗi lần thử có tên asset riêng. Trường hợp job cũ thiếu lease cần kiểm riêng. |
| Kaggle thiếu số liệu quota | Giá trị không xác định làm Video Artist dừng trước bước cấp clip. Số 0 hợp lệ được giữ nguyên. |

Truy vấn production chỉ đọc sau review ghi nhận 0 job dựng tay đang chạy, 0 đang xếp hàng và 0 đang chạy thiếu lease. Kết quả phản ánh thời điểm truy vấn. Reviewer chưa chạy workflow thật hoặc kiểm tra đồng thời trên pooler production.

Typecheck, build và 1.717/1.717 test qua trên `f53b4f2`. Test chạy một worker. Lần VERIFY large vẫn dừng ở RCA. Không có video production nào được dispatch từ nhánh này.

Đối chiếu bổ sung tại cbf88cc và 8a50239 đã đóng trường hợp job cũ thiếu lease. Việc lấy lại job đòi đúng bản nguồn và chủ sở hữu, trạng thái GitHub run đã kết thúc, đối chiếu lần nữa trong transaction. Job lỗi thời được xử lý riêng khi nguồn đã thay. Daily và scheduler Lịch sử lọc bản đang dành cho job này ngay ở bước chọn. Reviewer không còn finding mở trong bốn lỗi ban đầu. Đây là kết quả đọc code. Thử nghiệm PostgreSQL cô lập với trạng thái GitHub giả xác nhận worker cũ còn chạy được giữ nguyên và cùng job terminal có thể lấy lại.

Bản tích hợp 563eda4 đã qua typecheck, build production và 1.719/1.719 test trong 169 file, một worker. VERIFY large vẫn dừng ở gate RCA cho F1–F3. Qua Studio và PostgreSQL cô lập với GitHub giả, thao tác dựng lại đã đóng job cũ dùng asset 41, xếp đúng job mới dùng asset 42 và giữ nguyên asset hiện hành 42.
