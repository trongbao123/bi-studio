# Edge Cases — VIEW-ENGINE-2

- branch: feat-VIEW-ENGINE-2
- created_at: 2026-12-07T16:52:36Z
- taxonomy: docs/quality/edge-cases.md (10 class)

## Inputs / Outputs / State transitions / External calls

- Input: thư mục render (ảnh, tag), Release `video-<id>` (ảnh, tts-cache.tar, plan-cache.tar), cache Actions `.render`, thời lượng giọng đọc.
- State: tag kế hoạch v1/v2/không có; có/không ảnh.
- External: GitHub Release, actions/cache.

## Cases

| # | Case (input/state cụ thể) | Hành vi kỳ vọng | Class | Ưu tiên | Đã có test? |
|---|---------------------------|-----------------|-------|---------|-------------|
| 1 | Máy không cache, Release có ảnh + plan-cache.tar, cùng kế hoạch | Giữ 100% ảnh, không vẽ lại | state/restore | P1 | life-image-plan.test |
| 2 | Tag kế hoạch đổi thật (editTag khác) | Vẫn xoá ảnh cũ | state | P1 | life-image-plan.test |
| 3 | Release có ảnh nhưng KHÔNG có plan-cache.tar (video tạo trước bản sửa) | Hành vi như cũ, không ném | backward compat | P1 | life-image-plan.test |
| 4 | plan-cache.tar chứa '../x', đường dẫn tuyệt đối, thư mục con | Bị bỏ qua khi giải nén | trust/path | P1 | release.test / life-image-plan.test |
| 5 | Thư mục đã có tag v1 + ảnh | Giữ nhịp v1, không xoá ảnh | state | P1 | life-director.test / life-image-plan.test |
| 6 | Thư mục trống (video mới) | Nhịp v2 | state | P1 | life-director.test |
| 7 | Thời lượng 119/120/121 và 599/600/601 giây | Ranh giới nhịp ≤15 s → ≤25 s → giãn đúng | boundary | P2 | life-director.test |
| 8 | Video 1500/3600/5760 s (đạo diễn nhắm theo lifeSceneTarget) | Không ảnh nào > 120 s, ≤ 80 ảnh, 0–120 s ≤ 15 s, 120–600 s ≤ 25 s; chạm trần thì giãn đuôi | boundary | P1 | life-director.test |
| 9 | daily khôi phục cache khi có cache render-historyauto:* | Không lấy nhầm (khoá render-daily-*) | external/config | P2 | review tay daily.yml |
| 10 | renderVideo hoãn claim vì ngân sách | renderQueue không cộng run.rendered | state | P2 | daily.test |
| 11 | Video đã đăng (release fresh=false còn long-img-*), đổi kế hoạch thật giữa chừng, job chết ở ảnh k | Xoá ảnh/đoạn kế hoạch cũ khỏi release TRƯỚC khi đẩy nhãn mới; lượt sau không khôi phục ảnh cũ | state transition | P1 | release.test |
| 12 | Xoá asset cũ trên release lỗi (HTTP 500) | Không đẩy nhãn mới lên release (ném, render tiếp bằng cache) | external failure | P1 | release.test |
| 13 | Máy có nhãn local cũ nhưng không có ảnh, release có ảnh + tar của truyện khác | Khôi phục GHI ĐÈ nhãn local | stale state | P1 | life-image-plan.test |
| 14 | plan-cache.tar có member là hardlink/symlink tên đúng loại kế hoạch | Bị bỏ qua, không ghi xuyên ra ngoài thư mục | trust/path | P2 | life-image-plan.test |
| 15 | Đạo diễn chia dư cảnh (77 cảnh/5760 s) | ≤ 80 ảnh, đoạn 0–600 s không giãn | boundary | P1 | life-director.test |
| 16 | Chia đều dự phòng (đạo diễn lỗi) mất cache | long-scenes-*.json nằm trong gói kế hoạch | state | P2 | life-image-plan.test |

<!-- P1 = sai là hỏng data/security/tiền · P2 = bug thấy được · P3 = hiếm, ghi nhận không ép test.
     Mỗi case phải viết được thành test NGAY: "items=[] → 200 với total=0" đạt; "cần handle null" KHÔNG đạt. -->

## Verification plan

Mọi case P1/P2 có test ở file cột cuối (case 9 kiểm tay vì là cấu hình workflow).
