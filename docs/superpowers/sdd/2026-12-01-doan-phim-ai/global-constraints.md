## Global Constraints

- Không mua AI mới; chỉ: claude-cli, codex-cli, gemini-cli (gói Google AI Pro), GEMINI_API_KEY, Grok OAuth (`GROK_AUTH_JSON`, chỉ ảnh — KHÔNG Grok video), vidIQ (phụ), YouTube OAuth, Kaggle (1 tài khoản, ≤ 2 kernel GPU đồng thời).
- Không thêm cron Vercel (Hobby đã dùng 2): việc định kỳ chạy trong `daily.yml` / `/api/cron/daily`.
- Editor/QC/Research KHÔNG được sửa lời kể; chỉ Writer + Fact Checker.
- Phong cách: lịch sử chỉ chuyển cảnh `cut|ink|smoke|dip_black`, zoom ≤ 1.12; chuyện đời tĩnh, cảm xúc. EDL lạ/hỏng → hằng số hiện tại, video vẫn ra.
- QC trọng số: visualMatch 20, pacing 20, characterConsistency 15, voice 15, musicSfx 10, retentionRisk 10, subtitles 5, technical 5. Ngưỡng mặc định: ≥90 đạt, 80–89 sửa nhẹ, 60–79 vòng sửa, <60 không nghiệm thu (lưu `app_settings["qc_thresholds"]`).
- Vòng sửa tối đa 2; chuyện đời dựng đoạn sửa bằng CPU tại chỗ (không kernel Kaggle mới).
- Chính sách đăng mặc định `hybrid` cả 2 kênh: ≥90 tự đăng; 80–89 → Chờ duyệt; chưa lên 80 sau vòng sửa → `held`; QC AI bị skip → Chờ duyệt.
- Sổ kinh nghiệm: N = 3 khi kênh < 4 video/2 tuần, 5 khi nhiều hơn; trial > 21 ngày đánh giá với mẫu đang có ("ít mẫu"); mỗi vai tối đa M = 5 quy tắc active.
- Quota Gemini ưu tiên: QC > Analyst > Colorist > Critic dự phòng.
- Mọi vai mới log `⏱ <vai>: <phút>`; lỗi ghi `crew_jobs` chỉ cảnh báo, không làm hỏng render.
- Devkit: mỗi task một commit; `clean-scan.sh --branch` 0 blocking; không RELATIVE-IMPORT ra ngoài thư mục (dùng `@/`), không ternary lồng.

## Review Focus

1. Video dài 90+ phút → Editor/QC chia cửa sổ ~10 phút; EDL ghép lại không trùng/thiếu shot, mốc QC đúng giây tuyệt đối (test ở Task 5 và Task 9).
2. AI trả EDL có `shotId` không tồn tại, trùng, thiếu shot, số NaN/âm → kẹp/bỏ/điền mặc định, không ném (test Task 4).
3. Gemini/CLI hết quota giữa chừng QC → các cửa sổ đã chấm giữ lại, phần thiếu đánh dấu skip, quyết định đi nhánh "Chờ duyệt" (test Task 10).
4. Vòng sửa mà QC lần 2 tệ hơn lần 1 → giữ bản tốt hơn, không đăng bản tệ (test Task 11).
5. Token gói (Claude/Codex/Gemini CLI) chết giữa chừng ở job chạy đêm → vai rơi về AI dự phòng của vai, ghi `crew_jobs.model` đúng AI đã làm (test Task 1).

