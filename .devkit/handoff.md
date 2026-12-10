# Handoff — VIEW-ENGINE (đợt 1 → 3), cập nhật 8/12/2026

## Đã lên main (origin/main @ aecf496)
- Đợt 1 VIEW-ENGINE (373ac80): khoá token Codex dùng chung, mỗi video một job render.yml (RENDER_MAX_JOBS, mặc định 3), ngân sách phút chuyện đời, lưu đường cong giữ chân, UI theo dõi. Cổng root-cause đợt 1 KHÔNG ĐẠT (gộp test+code chung commit) — ghi công khai.
- ANALYST-LEARN: analyst lấy lời đọc khi thiếu EDL (director → ước lượng từ chapters.content), video đã đăng không nguồn → done một lần, Studio giữ nhận định AI cũ. VERIFY xanh toàn bộ.
- MUSIC-AI: nhạc ACE-Step (Apache 2.0; bỏ MusicGen vì CC-BY-NC cấm thương mại) + Studio /studio/music (duyệt/bỏ duyệt). Sau cờ AI_MUSIC — ĐANG TẮT. VERIFY xanh toàn bộ.
- VIEW-ENGINE-2: plan-cache.tar lên Release (hết xoá-vẽ lại ảnh + giọng khi mất cache), khoá cache daily render-daily-*, nhịp ảnh v2 (≤15 s tới 2', ≤25 s tới 10', đuôi ≤120 s; 60' +~14 ảnh), dọn ảnh cũ trên Release theo tag Release vs local. LIVE THẬT ĐẠT: run 47911805383 "Lấy lại 8 ảnh có sẵn từ release — không vẽ lại", "Lấy lại 1206 file giọng". VERIFY xanh toàn bộ.

## Cập nhật 8/12 sáng (trước lượt daily 08:17 VN)
- Kaggle KHÔNG khoá tài khoản — Kaggle QUÁ TẢI: notebook chạy tay trên web báo "Your position in the queue is 365"; kernel thử CPU-only (không GPU, không internet) cũng nằm Queued > 35'. Quota còn 29h33/30h, không có cảnh báo tài khoản. Kéo dài từ 6/12.
- Đã đặt biến repo `RENDER_FALLBACK=local` (8/12 01:11 UTC): Kaggle không cấp máy (~15' chờ) thì ghép video dài bằng ffmpeg trên máy GitHub thay vì trả video về queued. Comment `pipeline/render-kaggle.ts:38` nói runner 2 vCPU ghép 90' ~400' > timeout, nhưng trước 2/12 video 75–90' (10091/10092/10093) đều ghép trên runner và lên YouTube; repo public dùng runner 4 vCPU. CẦN XEM lượt daily 08:17 8/12 và các job render.yml sau đó: bước ghép có bị cắt 355' không. Bị cắt → xem lại ngân sách thời gian (LIFE_RENDER_BUDGET_MINUTES) cho bước ghép.
- TTS_HOST=kaggle vẫn để nguyên: live test 7/12 cho thấy Kaggle không có máy thì giọng đọc tự đọc trên runner.
- Kernel thử `mts-probe-cpu/gpu-mxdyuowh` và notebook tay trên Kaggle: chủ kênh tự Cancel (API xoá trả 404).
- Muốn bỏ Kaggle hẳn khi nó còn tắc: `gh variable set RENDER_ENGINE --body ""` (luôn ghép trên runner, khỏi chờ 15').

## Cập nhật 8/12 10:00 VN
- Daily 08:17 xong (44'). Render #19 (47964909785) chết sau 75' ở life-score: anullsrc d=2.7e-12 (sai số float giữa 2 đoạn nhạc) — #16 chết cùng lỗi từ 7/12. Fix 13017c7 (bỏ đoạn <1ms, số toFixed(3)), test tái hiện trong life-score.test.ts. Đã dispatch lại #19 (47975390170), #16 (47975396413).
- 10013/10002 đang render bằng code cũ (e4b890b) — nếu fail cùng lỗi thì `gh workflow run render.yml -f video_id=<id>`.
- Kaggle vẫn tắc 8/12: TTS chờ 15' rồi lùi về local mỗi job. Chưa ghép tới bước cuối nên chưa biết có chạm 355' không — xem 2 run mới.

## GPU 8/12
- Kaggle BẬT lại, chờ hàng tối đa 5' (biến KAGGLE_QUEUE_TIMEOUT_MINUTES=5, 0f61d50 truyền vào daily/render) → quá hạn thì cầu dao tắt Kaggle cả job, ghép + đọc giọng trên runner GitHub.
- Modal: KHÔNG dùng — GPU bắt thêm thẻ (lỗi "add a payment method to use T4"), chủ kênh từ chối. Secret MODAL_* trên GitHub/.env.local để thừa, xoá được.

## Cập nhật 8/12 tối — dồn ra 1 video nội dung tốt
- Hết lượt AI chữ: Claude 2 acc (reset 18:30 UTC 8/12), ChatGPT Plus (tuần, 12/12 04:12 UTC), Antigravity (tuần, ~13/12). Codex Pro vẽ còn.
- Hẹn giờ: run delayed-render 48093269151 phát render #10013 (truyện Opus viết lại) lúc 18:35 UTC.
- Đã viết lại (prompt gọn, Opus): 10014 10012 13 15 17 10013 8 9 12 14 18 — backup life_rewrite_backup:<chapterId>.
- Đang GIỮ (meta.slimRewriting, render hoãn) chờ viết lại: 19 20 10002 10004 10007 10009 10010 10011 7 11 10008 10 10005 10003 16 10006.
  Release + cache của 19, 7, 11, 10008, 10, 10005, 10003, 16, 10006 đã xoá (ảnh truyện cũ). Viết lại: `gh workflow run render.yml -f 'video_id=liferewrite:!19'` (mỗi lần 1 job, khi Claude còn lượt).
  Muốn bỏ giữ mà không viết lại: xoá meta.slimRewriting.
- Lệnh mới: liferewrite:<id+!id>, delayed-render.yml (at_utc, video_id). Pass cuối song song (FINAL_PASS_SEGMENTS), easing máy ảo 85% tuyến tính (tag 2e), mỗi kênh 1 video, QC dừng sớm khi hết quota.
- Chưa rõ: vì sao #19 mất 80 ảnh ở run 48073879424 (đã có fix 9ae7bff luôn bù ảnh từ release) — xem log run đó.

## Việc chủ kênh
- Kaggle KHÔNG cấp GPU cho tài khoản từ 6/12 (3 kernel ACE-Step nằm queued 15–40', quota còn 1607/108000 s). Kiểm tài khoản Kaggle. Chưa chạy được kernel thật → CHƯA bật AI_MUSIC. Khi Kaggle ổn: chạy `pnpm exec tsx --tsconfig tsconfig.json C:/Users/admin/view-engine-livetest/acestep-live.mts` (trong worktree nhạc hoặc main), nghe file mẫu, rồi `gh variable set AI_MUSIC --body 1`.
- Merge PR devkit https://github.com/trongbao123/bi-devkit/pull/5 (rca.py bash WSL + review_findings CRLF). Bản cài devkit-global đang đứng ở nhánh fix-rca-windows-bash.

## Hệ quả rollout đã biết
- Video dở từ trước VIEW-ENGINE-2 (Release có ảnh, chưa có plan-cache.tar: 19, 20, 10, 11, 10003, 10008…) bị vẽ lại MỘT lần (~250 ảnh) — cố ý (không biết ảnh cũ có khớp kế hoạch).
- 3 video cũ có điểm rơi lớn (10073/10089/10090) làm ở DB cũ, không còn toàn văn → không ra bài học; bài học sẽ đến từ video mới sau 48 h đăng.
- Khán giả rơi mạnh nhất quanh phút 2 ở 4/4 video đủ mẫu → nhịp v2 nhắm đúng chỗ đó; đo lại bằng Studio › Phân tích.

## Nợ còn mở (minor, có ghi trong review)
- pipeline/release.ts:269 asset có trên Release mà videos.assets không biết thì không được dọn (nếu thành lỗi thật: ghi danh sách ảnh hợp lệ vào plan-cache.tar).
- pipeline/music-generate.ts:180 comment nhánh timeout sai (luôn 0 bài, vô hại).
- src/lib/ai/gemini-video.test.ts:111-112 dòng delete MATON_AGY_BIN lặp sau merge.
- pipeline/sfx-library.ts:177 cùng lỗi hạn chờ stamp + timeout; pipeline/kaggle.ts:262 404 liên tục chờ tới hết hạn; pipeline/kaggle.ts:284 kiểm DATABASE_URL trong khi db() dùng DB_URL ?? DATABASE_URL.
- pipeline/reach-sync.ts: lỗi tải báo cáo Reach của 1 ngày làm fail cả lượt kênh.
- Video bị hoãn claim vẫn cộng run.rendered (chain thừa 1 lượt).
- Worktree ma-ton-studio-feat-ANALYST-LEARN chưa xoá được (Windows khoá file); các worktree feat-* khác giữ lại (--keep-branch).

## Cập nhật 10/12 (tập trung kênh chuyện đời)
- Đã lên main: 297f88d giảm token (usage theo vai `_role:` trong ai_usage) · 261c32b cắt thẳng/crossfade (#10013 hụt 22') · 24a0718 Kaggle áp grade (chưa live-test GPU) · 93e0ebd remaster:<id> + chủ kênh duyệt khi AI QC hết quota · aee5574 lifethumbs:<id> · db39601/629145e sửa 7 finding review (uploadAsset tên tạm→đổi tên, khoá QC sha256, master noMusic) · 643f559 luật tiêu đề/thumbnail/khán giả theo số liệu · 0012010 chốt 60' · dffdf18/705cb4b nhãn AI + giữ embeddable khi đổi lịch, Reach retry+log, hàng render bỏ video slimRewriting · f0f2123 daily thêm cron 18:41 UTC.
- Số liệu kênh (Studio 28 ngày): 85,7% Video đề xuất, 0% quay lại, 18 sub, xem TB 8:36, CTR 3%, nữ 25–34 đứng đầu; impressions ~0 từ ~3/12 → lỗi nội dung + cấp kênh.
- Hàng render: 8→18→13→17→14→12→10014→10012→9→15, rồi các truyện giữ chờ viết lại 10008→10003→10005→16→19→7→10006. #13 (~107') và #17 (~99') cần viết lại 60': `gh workflow run render.yml -f video_id=liferewrite:13` (rồi 17) khi Claude còn lượt, SAU lượt dựng #8.
- Lệnh mới: `remaster:<id>`, `lifethumbs:<id>`, `ailabel` / `ailabel:apply` (đã chạy dry-run 10/12: video chuyện đời embeddable=true; kênh main nhiều video embeddable=false do lỗi cũ; video chuyện đời đang license creativeCommon — chủ kênh chưa quyết).
- Việc chờ: duyệt #8 trên Studio trước 19h 11/12 (AI QC hết quota) · đo 48h #8 tối 13/12 (chụp Thông tin chi tiết) · Reach: xem log lượt tới có `HTTP <status>` để biết gốc tải lỗi.
