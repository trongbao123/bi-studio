# Design Brief — HISTORY-FEWER-IMAGES

- branch: feat-HISTORY-FEWER-IMAGES
- created_at: 2026-12-06
- brief_version: 1
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Video lịch sử ~62 phút đang có 835 cảnh (SCENE_MAX_SECONDS=6 cắt mọi cảnh dài), cảnh tranh nào cũng tìm/vẽ ảnh RIÊNG (thư mục mỗi cảnh) → ~333 ảnh AI/video, 152,6s/cảnh tranh (run 47528017403), 8 ngày đốt 2.203 gpt-image + 805 Grok. Chủ kênh chốt 6/12/2026: **"ít ảnh, ảnh đẹp"** — mỗi ảnh đứng 20–40 giây, chuyển động chậm, ~120–200 ảnh/video.

- Actor: `buildHistoryVideo` (pipeline/history-render.ts) chạy trong job `historyauto`.
- AC-1 Given nhiều cảnh tranh có cùng nội dung tranh (artQuery+artPrompt giống nhau — gồm các phần do `splitLong` chia từ một cảnh dài), When dựng, Then `findArt`/`drawArt` chỉ được gọi MỘT lần cho mỗi nội dung (kể cả khi các cảnh chạy song song trong `pool`), các cảnh dùng chung file ảnh.
- AC-2 (đổi 6/12/2026 lúc build, chủ kênh chê zoom/rung nghiệp dư — bỏ xoay vòng push/pan; đổi tiếp ở review vòng 1: bỏ luôn "giữ pan", ép Ở ĐÚNG EDL không chỉ ở `splitLong`) Given một cảnh tranh dài bị `splitLong` chia thành nhiều phần (hoặc nhiều shot khác nhau cùng khoá `artCacheKey`, liền nhau), When dựng, Then MỌI phần dùng CÙNG camera "hold" đứng yên (không zoom/pan, kể cả khi đạo diễn chọn "push"/"pan" cho cảnh gốc hoặc Film Editor AI chọn riêng cho từng shot) VÀ chuyển cảnh GIỮA các phần cùng khoá bị ép cắt thẳng (không ink/smoke/dip_black) — ép lại ở `pipeline/history-art-cache.ts:lockStillArtGroups` trên chính `Edl` dùng để dựng (sau Film Editor, trước khi render), vì `styleOverrideFor` (scene-grade.ts) luôn lấy camera cảnh "art" từ EDL, không từ `shot.camera`.
- AC-3 Given prompt đạo diễn (`src/lib/story/storyboard.ts`), When sinh storyboard, Then cảnh "art" phủ 4–8 câu (~20–40 giây); cảnh map/terrain/card giữ quy tắc cũ (1–3 câu).
- AC-4 Given dựng xong, When log ⏱, Then in thêm số ảnh tranh DUY NHẤT của video (vd `tranh duy nhất: 142`).
- AC-5 Given ghi công CC BY (`artCredits`) và scene-store cache (`scene.json`), When dùng chung ảnh, Then ghi công vẫn đủ, không trùng lặp sai; cache nhiều lượt (HISTORY-MULTIPASS) vẫn hoạt động (file ảnh nằm trong `.render/history-<id>/` nên được cache cùng); cache theo khoá (AC-1, qua nhiều lượt/process) KHÔNG được làm mất cờ `transientFailure` khi Commons lỗi tạm thời — sidecar của `findArt` (Commons) và `drawArt` (AI) phải TÁCH RIÊNG theo nguồn (review vòng 2), không dùng chung một sidecar.
- Behavior giữ nguyên: kênh chuyện đời không đổi; thứ tự/thời lượng cảnh không đổi; chuỗi lùi cấp (tư liệu → AI vẽ → thẻ chữ) không đổi.

## 2. Reuse

Lệnh: grep `memoizeAsync`, `splitLong`, `drawArt`, `findArt`, `cameraFromShot`, `sceneFingerprint`.
- Reuse: `memoizeAsync` (đã dùng cho `infantrySprite` trong `realRenderers`) — mẫu "vẽ một lần cho cả video"; `splitLong`/`mergeShort` (storyboard.ts); `cameraFromShot` (scene-art.ts).
- Extend: `realRenderers` (bọc findArt/drawArt bằng cache theo khoá nội dung); `splitLong` (xoay camera cho phần ≥1); prompt `directorRequest`/system trong storyboard.ts.
- Tạo mới: `pipeline/history-art-cache.ts` — khoá nội dung tranh + memo theo khoá (in-flight promise dùng chung).

## 3. Algorithm & data structure

- Phương án A (chọn): **cache theo khoá nội dung** — khoá = sha1(artQuery + "\n" + artPrompt) rút gọn; thư mục `<dir video>/art/<khoá>/`; `Map<khoá, Promise<kết quả>>` để hai cảnh song song cùng khoá chờ chung một lần gọi; lỗi thì xoá khỏi map (lần sau thử lại). O(1) mỗi cảnh.
- Phương án B: gộp shot ở storyboard (một shot dài 30s, ffmpeg tự đổi camera trong shot). Đụng EDL/film editor/QC theo shot — rủi ro lớn.
Chọn: A — sửa cục bộ, không đổi cấu trúc shot/EDL; kết hợp AC-3 để đạo diễn tự sinh ít nội dung tranh hơn.
Evidence: pipeline/history-render.ts:realRenderers (infantrySprite memoizeAsync) · src/lib/story/storyboard.ts:splitLong

## 4. Architecture & pattern

- Phương án A (chọn): module thuần nhỏ `history-art-cache.ts` (`artCacheKey(shot)`, `memoByKey(fn)`), `realRenderers` chỉ gọi. Test được không cần ffmpeg.
- Phương án B: nhét Map + hash thẳng vào `realRenderers`. Ngắn nhưng khó test, file đã dài.
Chọn: A.
Evidence: pipeline/history-scene-store.ts (module thuần tách khỏi history-render.ts)

## 5. Performance & scale

- Kỳ vọng: số ảnh duy nhất ~333 → ≤200 (AC-3 + AC-1); thời gian dựng giảm tương ứng (~85% thời gian là cảnh tranh).
- Khoá sha1 + Map: không đáng kể.

## 6. Scope

- pipeline/history-art-cache.ts
- pipeline/history-art-cache.test.ts
- pipeline/history-art-sidecar.ts (thêm ở review vòng 1; sửa tiếp ở vòng 2 — 2 sidecar riêng theo nguồn)
- pipeline/history-art-sidecar.test.ts (thêm ở review vòng 1; sửa tiếp ở vòng 2)
- pipeline/history-render.ts
- pipeline/history-render.test.ts
- pipeline/history-revision.ts (thêm ở review vòng 2 — wire `lockStillArt` cho vòng sửa QC lịch sử tự động)
- pipeline/crew/revision.ts (thêm ở review vòng 2 — dep `lockStillArt`, áp lại sau mỗi `patchEdl`)
- pipeline/crew/revision.test.ts (thêm ở review vòng 2)
- pipeline/history-scene-store.ts (chỉ sửa comment, không đổi logic)
- src/lib/crew/edl.ts (thêm ở review vòng 1 — export `CAMERA_ZOOM_HOLD`)
- src/lib/story/storyboard.ts
- src/lib/story/storyboard.test.ts

File mới:
- pipeline/history-art-cache.ts — khoá nội dung tranh, memo theo khoá để nhiều cảnh dùng chung một ảnh, và (review vòng 1) `lockStillArtGroups` ép camera/chuyển cảnh Ở ĐÚNG EDL cho các phần render cùng một tranh; không gộp vào history-render.ts vì file đó đã sát ngưỡng 400 dòng và phần này phải test được không cần ffmpeg
- pipeline/history-art-cache.test.ts — test khoá, memo dùng chung/thử lại khi lỗi, `lockStillArtGroups` kiểm ở mức filter ffmpeg thật (`cameraFilter`); không gộp vào history-render.test.ts vì test theo module được test
- pipeline/history-art-sidecar.ts (review vòng 1, major C3; vòng 2 tách 2 sidecar `art-found.json`/`art-drawn.json` theo nguồn — major mới: dùng chung 1 sidecar làm mất cờ transientFailure khi Commons lỗi tạm) — đọc/ghi sidecar JSON tranh đã tìm/vẽ theo khoá + NGUỒN, sống qua nhiều LƯỢT dựng (process khác nhau, `memoByKey` chỉ nhớ trong 1 process); không gộp vào history-art-cache.ts vì đây là phần CÓ I/O đĩa còn history-art-cache.ts là module thuần (test không cần fs thật); không gộp vào history-scene-store.ts vì khác đối tượng cache (scene.json theo CẢNH, art-*.json theo KHOÁ NỘI DUNG — khác vòng đời: nhiều cảnh trỏ chung một sidecar)
- pipeline/history-art-sidecar.test.ts — test đọc/ghi/hỏng/thiếu file bằng thư mục tmp thật + (vòng 2) hai sidecar độc lập không lộ sang nhau; không gộp vào history-art-cache.test.ts vì khác module được test
- .devkit/design/HISTORY-FEWER-IMAGES.md — design brief của task này; không gộp vào file nào vì mỗi task một brief
- .devkit/reports/history-fewer-images.md — báo cáo build (file đã sửa, test/clean-scan, ước lượng số ảnh, việc còn nợ) — review vòng 1 bổ sung diff + mục sửa vòng 1; không gộp vào brief vì brief là hợp đồng trước khi code, báo cáo là bằng chứng sau khi code

Non-goals: song song hoá vẽ ảnh; chuyển sang Z-Image Kaggle (task riêng); kênh chuyện đời; đổi QC; giảm `maxZoom`/zoom chung cho MỌI cảnh tranh (review vòng 1 gợi ý "nếu có chỗ hợp lý" — đã đánh giá đụng sâu 2 kênh + nhiều test, ghi báo cáo, không làm trong vòng sửa này).

## 7. Risk & verification

- Invariant: thời lượng video = giọng đọc ± 2s; thứ tự cảnh không đổi; mỗi ảnh tư liệu CC BY vẫn có ghi công.
- Failure mode: lần gọi chung bị lỗi → mọi cảnh đang chờ cùng nhận lỗi (lùi thẻ chữ như cũ), khoá bị xoá để lượt/cảnh sau thử lại; không cache lỗi vĩnh viễn.
- Test strategy: AC-1 memo — 3 lời gọi song song cùng khoá → fn chạy 1 lần; khoá khác → chạy riêng; lỗi → lần sau gọi lại. AC-2 test `splitLong` camera xoay. AC-3 test prompt có quy tắc 4–8 câu cho art. AC-4 log.
- Vận hành: rollback = revert commit; không có cờ.
