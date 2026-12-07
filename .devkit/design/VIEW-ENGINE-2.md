# Design Brief — VIEW-ENGINE-2

- branch: feat-VIEW-ENGINE-2
- created_at: 2026-12-07T17:20:00Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

actor: render video dài chuyện đời (job `render.yml`/`daily`), chủ kênh xem video.

ĐÃ XÁC NHẬN (dk-debugger 7/12/2026, tái hiện bằng mã thật + log Actions + DB):
- K1: `long-plan.tag` chỉ nằm trong thư mục render, không lên Release. Cache mất → `restoreImages` (`pipeline/release.ts:130`) tải `long-img-*` về → `matchImagesToPlan` (`pipeline/render.ts:363`) đọc tag rỗng → tag chuyện đời luôn có đuôi editTag ≠ "split" → xoá 100% ảnh vừa tải → vẽ lại. Log thật: #7 xoá 28, #8 xoá 29, #10 xoá 59, #11 xoá 21. Ước ~75–80% của ~2.300 lượt gpt-image chuyện đời 28/11–6/12 là vẽ lại.
- K2: `daily.yml:76-77` `restore-keys: render-` khớp cache lịch sử `render-historyauto:*` → thư mục chuyện đời không có trong cache → K1 xảy ra thường xuyên.
- K3 (chưa xác nhận): `life-director<editTag>.json`, `hook-line-*.json` cũng chỉ trong cache; mất thì AI chia cảnh/chọn câu mở đầu lại có thể ra khác.
- Khán giả thật rơi mạnh nhất quanh phút 2 ở cả 4 video đủ mẫu (−18,9% @1:47, −19,8% @2:00, −13,9% @2:20, −10,5% @2:42); nhịp ảnh dày hiện chỉ kéo tới `LIFE_OPENING_DENSE_SECONDS = 120` (`src/lib/story/life-director.ts:20`), sau đó ~75 giây/ảnh (`LIFE_IMAGE_SECONDS`, `src/lib/story/life.ts:308`).

behavior HIỆN CÓ giữ nguyên: đổi cách chia cảnh THẬT (tag khác) vẫn xoá ảnh cũ; short không bị ảnh hưởng; video lịch sử không đổi; tổng số ảnh/video ≤ 80 (biến thể 60 phút tăng ~14 ảnh, chủ kênh chấp nhận — xem AC-4).

- AC-1: Given ảnh `long-img-*` + kế hoạch cảnh đã lưu trên Release `video-<id>`, When lượt render khác máy (không cache) khôi phục, Then tag + file kế hoạch được khôi phục cùng ảnh, cùng kế hoạch → giữ 100% ảnh, không vẽ lại.
- AC-2: Given tag kế hoạch thật sự đổi, When render, Then vẫn xoá ảnh cũ như hiện nay.
- AC-3: Given job `daily` khôi phục cache `.render`, When có cache `render-historyauto:*`, Then không lấy nhầm (khoá cache daily tách biệt).
- AC-4: Given video chuyện đời CHƯA có ảnh, When chia cảnh, Then nhịp ảnh: ≤ 15 giây/ảnh tới giây 120 (như cũ), ≤ 25 giây/ảnh từ 120 tới 600, phần đuôi (sau giây 600) vẫn ≤ 120 giây/ảnh (`LIFE_SCENE_MAX_SECONDS`); tổng ảnh kẹp trần cứng 80 (`LIFE_MAX_IMAGES`) — chạm trần thì giãn đuôi, không bao giờ giãn đoạn 0–600. Chủ kênh chấp nhận tổng ảnh TĂNG so với n cũ = clamp(round(giây/75), 6, 80): đo thật của reviewer, biến thể 60 phút tăng ~14 ảnh (56 → 70, ~+25% lượt gpt-image/video), biến thể 90 phút chạm trần 80 nên không tăng. Lý do giữ: mức tăng nhỏ so với ~75% lượt vẽ lại được chặn (K1), và khán giả rời mạnh nhất quanh phút 2.
- AC-5: Given video ĐÃ có ảnh theo kế hoạch cũ (tag không mang phiên bản nhịp mới), When render tiếp, Then giữ kế hoạch cũ, không xoá ảnh (chỉ video mới dùng nhịp mới).
- AC-6: Given `renderVideo` hoãn claim vì ngân sách tiến trình cạn, When `renderQueue` đếm, Then không cộng vào `run.rendered` (minor review đợt 1, `render.ts:~1529`, `daily.ts:~182`).

GIẢ ĐỊNH: giả thuyết "rơi vì hình đứng yên sau phút 2" chưa chứng minh — đo lại bằng đường cong giữ chân của video mới (Studio › Phân tích).
CÒN THIẾU: không.

## 2. Reuse

grep (dk-debugger + scout 7/12): `restoreImages`, `saveTts`/`restoreTts` (`pipeline/release.ts`, đóng tar `tts-cache.tar`), `matchImagesToPlan`, `densifyByPacing`, `lifeScenesFromDirection`, `ensureRelease`.
REUSE: khuôn tar + upload/restore của `saveTts`/`restoreTts` (`pipeline/release.ts:~148`) cho gói kế hoạch cảnh; `densifyByPacing` mở rộng thay vì viết hàm chia mới.
EXTEND: `restoreImages` khôi phục thêm gói kế hoạch; `matchImagesToPlan` giữ nguyên logic so tag; tag thêm phiên bản nhịp.
TẠO MỚI: hàm thuần chọn phiên bản nhịp theo tag đang có (giữ cũ / dùng mới).

## 3. Algorithm & data structure

- Phương án A: không lưu tag, thay `matchImagesToPlan` bằng so khớp từng ảnh với prompt cảnh (hash prompt) — chính xác từng ảnh; nhưng đổi format cache, phải lưu thêm hash từng ảnh, rộng hơn nhiều so với lỗi.
- Phương án B: đóng gói `long-plan.tag` + `life-director*.json` + `hook-line-*.json` thành `plan-cache.tar` lên Release cạnh ảnh (khuôn `tts-cache.tar`), khôi phục cùng `restoreImages` trước `matchImagesToPlan`. O(1) file thêm/video.
Chọn: B — sửa đúng gốc K1/K3 với một file, cùng khuôn đã chạy ổn cho giọng đọc.
Evidence: pipeline/release.ts:restoreTts exemplar đã vet · pipeline/render.ts:matchImagesToPlan

## 4. Architecture & pattern

- Phương án A: đổi hằng `LIFE_OPENING_DENSE_SECONDS` từ 120 lên 600 cho mọi video — một dòng; nhưng đổi cách chia cảnh của video đang dựng dở cùng tag → ảnh số i lệch cảnh (AC-5 vỡ).
- Phương án B: thêm phiên bản nhịp vào tag kế hoạch (vd `director-v2…`), hàm thuần chọn phiên bản: thư mục đã có tag v1 + ảnh → giữ v1; chưa có ảnh → v2. `densifyByPacing` nhận cấu hình nhịp theo phiên bản (bảng tra 2 phiên bản).
Chọn: B — không phá video đang dở; thêm phiên bản sau = thêm 1 dòng bảng.
Evidence: src/lib/story/life-director.ts:densifyByPacing exemplar · pipeline/render.ts:matchImagesToPlan
Symbol mới: `savePlanCache`/`restorePlanCache` (gói kế hoạch cảnh lên/xuống Release — pipeline/release.ts) · `LIFE_PACING` (bảng nhịp theo phiên bản — src/lib/story/life-director.ts) · `lifePacingVersion` (thuần: chọn phiên bản theo tag đang có + có ảnh không — cùng file) · `densifyByPacing` nhận thêm tham số nhịp (EXTEND). Chiều phụ thuộc: pipeline → src/lib.

## 5. Performance & scale

Thêm 1 file tar vài KB/video trên Release; khôi phục 1 lần/lượt. Số ảnh/video: biến thể 60 phút tăng ~14 ảnh (56 → 70, ~+25% lượt gpt-image/video), biến thể 90 phút không tăng (chạm trần 80) — AC-4 kẹp theo `LIFE_MAX_IMAGES`. Giảm ước tính ~75% lượt gpt-image chuyện đời nhờ hết vẽ lại.

## 6. Scope

- pipeline/release.ts
- pipeline/release.test.ts
- pipeline/render.ts
- pipeline/life-image-plan.test.ts
- pipeline/daily.ts
- pipeline/daily.test.ts
- src/lib/story/life-director.ts
- src/lib/story/life-director.test.ts
- src/lib/story/life.ts
- .github/workflows/daily.yml
- .devkit/design/VIEW-ENGINE-2.md
- .devkit/edge-cases/VIEW-ENGINE-2.md
- .devkit/reviews/VIEW-ENGINE-2.md
- .devkit/red/VIEW-ENGINE-2.log
- .devkit/red/VIEW-ENGINE-2-*.log
- .devkit/rca/VIEW-ENGINE-2-*.md
- .devkit/failures/VIEW-ENGINE-2.log
- .devkit/metrics/events.jsonl

File mới:
- .devkit/metrics/events.jsonl — bằng chứng đã giao dk-debugger thẩm định RCA-4 (chép nguyên văn từ repo chính); không gộp vào .devkit/rca/VIEW-ENGINE-2-4.md vì rca.py đọc đúng đường dẫn này
- pipeline/life-image-plan.test.ts — kiểm AC-1/AC-2/AC-5 (khôi phục ảnh + kế hoạch, đổi tag thật vẫn xoá, video cũ giữ nhịp cũ); không gộp vào pipeline/render.test.ts vì file đó đã lớn và chủ đề khác
- pipeline/release.test.ts — kiểm savePlanCache xoá ảnh kế hoạch cũ khỏi release trước khi đẩy nhãn mới (fetch + DB giả); không gộp vào pipeline/release-tts.test.ts vì file đó chỉ kiểm giọng đọc và cần mock DB riêng
- .devkit/design/VIEW-ENGINE-2.md — design brief; không gộp vào docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md vì gate máy đọc đúng đường dẫn này
- .devkit/edge-cases/VIEW-ENGINE-2.md — edge case; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì verify.sh đọc file riêng
- .devkit/reviews/VIEW-ENGINE-2.md — review evidence; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì verify.sh đọc file riêng
- .devkit/red/VIEW-ENGINE-2.log — red log test-first; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì test-first.sh ghi đúng đường dẫn này
- .devkit/red/VIEW-ENGINE-2-*.log — red log từng lần sửa cho RCA; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì rca.py đòi một log mỗi lần
- .devkit/rca/VIEW-ENGINE-2-*.md — RCA từng commit sửa; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì rca.py đánh số một file mỗi lần
- .devkit/failures/VIEW-ENGINE-2.log — nhật ký verify đỏ; không gộp vào .devkit/design/VIEW-ENGINE-2.md vì verify.sh tự ghi

Non-goals: đổi độ dài video; đổi đạo diễn AI/prompt ảnh; video lịch sử; xoá ảnh trên Release.

## 7. Risk & verification

invariant: cùng kế hoạch cảnh thì không bao giờ xoá ảnh đã vẽ (AC-1); đổi kế hoạch thật thì xoá (AC-2); video đang dựng dở không đổi nhịp (AC-5); tổng ảnh ≤ 80 và đuôi ≤ 120 giây/ảnh (AC-4).
trust boundary: n/a — không có input ngoài; tar chỉ chứa file do pipeline tự ghi, giải nén vào thư mục render của chính video (không theo đường dẫn tuyệt đối/`..`).
failure mode: upload `plan-cache.tar` lỗi → log cảnh báo, render tiếp (lượt sau vẫn có cache Actions); Release thiếu tar (video cũ) → hành vi như hiện nay; `ensureRelease(fresh)` xoá Release trước khi khôi phục → phải khôi phục TRƯỚC bước đó như ảnh.
test strategy: tái hiện K1 bằng thư mục tạm (phép thử B của debugger) → đỏ trước sửa; bảng biên nhịp ảnh 119/120/121, 599/600/601 giây; video 1.500/3.600/5.760 giây: không ảnh nào > 120 giây, ≤ 80 ảnh, 0–600 giây giữ nhịp; `lifePacingVersion` có/không ảnh, tag v1/v2; AC-6 bằng test `renderQueue`/`renderVideo` trả kết quả hoãn.
UX/vận hành: log tiếng Việt "Khôi phục kế hoạch cảnh từ release" / "Giữ nhịp ảnh cũ cho video đang dựng dở"; rollback = revert commit (không đổi DB).
