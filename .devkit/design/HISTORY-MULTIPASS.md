# Design Brief — HISTORY-MULTIPASS

- branch: feat-HISTORY-MULTIPASS
- created_at: 2026-12-06
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Kênh lịch sử CHƯA BAO GIỜ đăng được video nào. Mỗi video ~62 phút cần dựng 835 cảnh; lượt dựng gần nhất (run 47528017403) mất 337,7 phút rồi chạm trần job 355 phút và bị huỷ — cảnh đã dựng mất trắng vì cache 4,4 GB không kịp lưu. Chủ kênh chốt 6/12/2026: **tách thành nhiều lượt job**, mỗi lượt làm được tới đâu thì cất tới đó, lượt sau dựng tiếp.

- Actor: job `render.yml` chạy `historyauto:<seriesId>` trên máy GitHub (trần 355 phút, đã hạ bước dựng xuống 300 phút).
- AC-1 Given lượt dựng chạm ngân sách thời gian, When còn cảnh chưa dựng, Then dừng SẠCH (exit 0), giữ video ở `queued`, log rõ còn bao nhiêu cảnh, và đẩy lượt kế tiếp.
- AC-2 Given lượt sau khôi phục `.render` từ cache, When dựng lại, Then cảnh đã có file mp4 hợp lệ KHÔNG dựng lại; chỉ dựng cảnh còn thiếu.
- AC-3 Given cảnh được bỏ qua, When ghi công ảnh (`artCredits`) và QC giấy phép, Then vẫn có đủ thông tin ảnh của cảnh đó (đọc từ metadata đã cất), không mất ghi công CC BY.
- AC-4 Given mọi cảnh đã dựng xong trong một lượt, When tiếp tục, Then chạy nốt ghép/phụ đề/nhạc/cold open/QC/vòng sửa như hiện nay — hành vi không đổi.
- AC-5 Given hai video lịch sử khác nhau cùng dựng dở, When khôi phục cache, Then mỗi video lấy đúng cache của mình (không lẫn).
- Behavior giữ nguyên: kênh chuyện đời không đổi; video dựng xong trong một lượt chạy y như cũ.
- Giả định: cache GitHub Actions ≤10 GB/repo; `.render/history-<id>` cho 835 cảnh ≈ 1,5–3 GB.

## 2. Reuse

Lệnh: grep `pool(shots`, `checkpointDirector`, `actions/cache`, `dispatchHistoryAuto`, `pickHistoryVideoToRebuild`.
- Reuse: `pool()` (pipeline/ffmpeg.ts) giữ nguyên thứ tự; `checkpointDirector` (pipeline/director-checkpoint.ts) — MẪU đã vet cho việc cất/đọc lại kết quả bước đắt tiền; `validImage` (pipeline/images.ts) — mẫu kiểm file hợp lệ; `dispatchHistoryAuto` (pipeline/daily.ts) — đã có đường đẩy job mới; bước `actions/cache/save@v4 if: always()` trong render.yml.
- Extend: vòng `pool(shots, SCENE_PARALLEL, …)` trong `buildHistoryVideo`; khoá cache trong render.yml.
- Tạo mới: `pipeline/history-scene-store.ts` — đọc/ghi metadata cảnh đã dựng (kind + images) và kiểm cảnh còn dùng được.

## 3. Algorithm & data structure

- Phương án A (chọn): **ngân sách thời gian + bỏ qua cảnh đã dựng**. Mỗi cảnh ghi `scene-NNN/scene.mp4` + `scene-NNN/scene.json` (`{kind, images}`). Trước khi dựng một cảnh, nếu mp4 hợp lệ và json đọc được thì dùng lại. Vòng `pool` kiểm ngân sách trước MỖI cảnh; hết ngân sách thì các cảnh còn lại trả `undefined` và dừng. O(n) theo số cảnh, không tải thêm gì.
- Phương án B: tách cứng 2 job (job 1 vẽ hết ảnh, job 2 dựng). Phải tách `pickSceneRenderer` thành 2 pha, đổi nhiều đường gọi, và vẫn chết nếu một pha quá 300 phút với video dài hơn.
Chọn: A — tự co giãn theo mọi độ dài video, sửa ít, và lượt nào cũng tiến thêm được. B cứng nhắc, vẫn có thể quá giờ.
Evidence: pipeline/director-checkpoint.ts:checkpointDirector (exemplar cất kết quả bước đắt đã vet trong repo) · pipeline/ffmpeg.ts:pool

## 4. Architecture & pattern

- Phương án A (chọn): một module thuần nhỏ `history-scene-store.ts` giữ hợp đồng "cảnh đã dựng" (đường dẫn, đọc/ghi metadata, kiểm dùng lại được), `history-render.ts` chỉ gọi. Thêm một biến ngân sách thuần `scenePassBudget()` để test được không cần đồng hồ thật.
- Phương án B: nhét thẳng fs + thời gian vào `buildHistoryVideo`. Ngắn hơn nhưng không test được và làm hàm vốn đã dài phình thêm.
Chọn: A — tách được phần thuần để test, `history-render.ts` không dài thêm nhiều.
Evidence: pipeline/director-checkpoint.ts:checkpointDirector · pipeline/qc-machine.ts:machineQc
Symbol mới: `sceneArtifactPaths(dir, index)` (đường dẫn mp4/json của cảnh) · `readSceneResult(paths)` (metadata cảnh đã dựng, `null` nếu thiếu/hỏng) · `writeSceneResult(paths, result)` · `outOfBudget(startedAt, budgetMs, now)` (thuần) — đều ở `pipeline/history-scene-store.ts`, `history-render.ts` phụ thuộc một chiều vào nó.

## 5. Performance & scale

- Ngân sách mặc định `HISTORY_SCENE_BUDGET_MINUTES = 230` (đo thật: 835 cảnh/337 phút; chừa thời gian cho ghép + phụ đề + nhạc + QC + lưu cache trong trần 300 phút của bước dựng).
- Kiểm cảnh dùng lại được: 1 lần `stat` + đọc json nhỏ mỗi cảnh (835 lần) — không đáng kể so với 150s/cảnh.
- Cache: đổi khoá sang `render-<video_id>-<run_id>` + `restore-keys: render-<video_id>-` để hai video không lấy nhầm cache của nhau (AC-5). Giữ nguyên `path: .render`.
- Mỗi lượt dựng thêm ≥1 cảnh thì luôn tiến; không có vòng lặp vô hạn.

## 6. Scope

- pipeline/history-scene-store.ts
- pipeline/history-scene-store.test.ts
- pipeline/history-render.ts
- pipeline/history-render.test.ts
- pipeline/history-script.ts
- .github/workflows/render.yml
- pipeline/history-dispatch.ts
- pipeline/history-dispatch.test.ts
- pipeline/history-scene.ts
- pipeline/history-meta.ts
- pipeline/history-revision.ts
- pipeline/history-script.test.ts
- pipeline/daily.ts
- pipeline/scene-art.ts
- pipeline/scene-art.test.ts
- pipeline/crew/director-shots.ts
- pipeline/crew/pre-render.ts
- src/lib/story/geocode.ts
- src/lib/story/geocode.test.ts

File mới:
- pipeline/history-scene-store.ts — hợp đồng "cảnh đã dựng" (đường dẫn, metadata, kiểm dùng lại, ngân sách thời gian); không gộp vào history-render.ts vì file đó đã dài và phần này phải test được không cần ffmpeg
- pipeline/history-scene-store.test.ts — test hợp đồng cảnh đã dựng và ngân sách thời gian; không gộp vào history-render.test.ts vì module store test được không cần ffmpeg
- pipeline/history-dispatch.ts — đẩy lượt dựng kế tiếp (dispatchHistoryAuto) thành module nhẹ; không gộp vào history-render.ts vì daily.ts/history-script.ts không được kéo cả graph render nặng (review vòng 2)
- pipeline/history-dispatch.test.ts — test đẩy lượt kế; không gộp vào daily.test.ts vì test theo module được test
- .devkit/design/HISTORY-MULTIPASS.md — design brief của task này; không gộp vào file nào vì mỗi task một brief
- .devkit/reports/history-multipass.md — báo cáo builder từng vòng sửa; không gộp vào brief vì brief là hợp đồng, report là nhật ký
- .devkit/reports/review-multipass.diff — diff gửi review vòng 0; không gộp vào report vì reviewer đọc diff nguyên bản
- .devkit/reports/review-multipass-fix1.diff — diff sửa vòng 1 gửi re-review; không gộp vào report vì reviewer đọc diff nguyên bản
- .devkit/reports/review-multipass-fix2.diff — diff sửa vòng 2 gửi re-review; không gộp vào report vì reviewer đọc diff nguyên bản
- .devkit/reports/review-multipass-fix3.diff — diff sửa vòng 3 gửi re-review; không gộp vào report vì reviewer đọc diff nguyên bản
- .devkit/failures/HISTORY-MULTIPASS.log — nhật ký lần verify fail do verify.sh tự ghi; không gộp vào report vì do công cụ sinh

Ngoài scope ban đầu (do review vòng 1-2 yêu cầu): tách module nhẹ để daily không kéo graph render; geocode phân biệt lỗi tạm thời; history-meta tải lại ảnh Commons cho thumbnail khi job hoàn tất khác job đã dựng.

Non-goals: kênh chuyện đời; đổi cách vẽ ảnh (Z-Image/Grok/Codex); đổi số cảnh của đạo diễn; đổi QC hay vòng sửa.

## 7. Risk & verification

- Invariant: tổng thời lượng video = giọng đọc ± 2 giây; thứ tự cảnh không đổi (pool trả theo thứ tự đầu vào); ghi công ảnh CC BY không được mất khi cảnh bị bỏ qua.
- Trust boundary: `scene.json` là file trên đĩa runner do chính pipeline ghi — vẫn phải parse phòng thủ (hỏng → dựng lại cảnh đó, không ném).
- Failure mode: hết ngân sách giữa chừng → exit 0, video `queued`, đẩy lượt kế; cache không khôi phục được → dựng lại từ đầu (như hôm nay, không tệ hơn); cảnh mp4 còn dở (job bị kill) → `validVideo` phải loại (kiểm kích thước + ffprobe đọc được thời lượng), không được dùng file hỏng.
- Test strategy: AC-1 `outOfBudget` thuần; AC-2 + AC-3 test `buildHistoryVideo` với renderers giả — cảnh đã có mp4+json thì renderer KHÔNG được gọi, và `images` ghi công vẫn đủ; AC-5 kiểm chuỗi khoá cache trong render.yml.
- Risk scan `fetch(direct)` ở history-meta.ts: URL lấy từ `thumburl` của API Wikimedia Commons (tên file do pipeline ghi công), không phải input người dùng → không phải SSRF; giữ tier medium.
- Vận hành: log `⏱ Lượt này dựng X/Y cảnh, còn Z cảnh — đẩy lượt kế tiếp`; rollback = đặt `HISTORY_SCENE_BUDGET_MINUTES` rất lớn (quay về hành vi một lượt).
