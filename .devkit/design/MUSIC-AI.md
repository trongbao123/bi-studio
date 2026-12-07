# Design Brief — MUSIC-AI

- branch: feat-MUSIC-AI
- created_at: 2026-12-07T16:40:00Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

actor: hệ thống tự động (`daily` trên GitHub Actions) sinh nhạc; chủ kênh nghe duyệt trong Studio; render chọn nhạc.

QUYẾT ĐỊNH 8/12/2026 (chủ kênh): đổi model từ MusicGen sang **ACE-Step** — trọng số MusicGen (Meta) giấy phép CC-BY-NC 4.0 cấm dùng thương mại, kênh nhắm bật kiếm tiền; ACE-Step giấy phép Apache 2.0 (thương mại không giới hạn). Mọi chỗ ghi "MusicGen" dưới đây hiểu là model sinh nhạc ACE-Step.

ĐÃ XÁC NHẬN (spec `docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md` mục 7 Đợt 3 + mục 10 điểm 5; chủ kênh chốt 7/12/2026): MusicGen trên Kaggle GPU, chủ kênh tự nghe duyệt một lần cho mỗi mood, bài duyệt vào thư viện dùng lại mãi; thiếu bài duyệt thì dùng kho Kevin MacLeod hiện có. Ưu tiên GPU: giọng đọc > ảnh > SFX > nhạc.

behavior HIỆN CÓ giữ nguyên: chuyện đời chọn bài theo mood trong `LIFE_TRACKS` (`pipeline/life-score.ts:7`, mood calm/tension/elegy/hope); lịch sử chọn theo mood trong `HISTORY_MUSIC_MOODS` (`src/lib/crew/history-defaults.ts:10`, calm/march/battle/elegy) rồi xoay vòng theo thứ tự đoạn (`pipeline/history-audio.ts:pickHistoryTrack`); ghi công CC BY (`render.ts:musicCredit`, `lifeMusicCredit`); khuôn SFX AI (`pipeline/sfx-library.ts`, `pipeline/sfx-release.ts`, `kaggle/audioldm/run.py`).

- AC-1: Given mood M của kênh K có < 3 bài đã duyệt và < 3 bài chờ duyệt, When `daily` chạy với `AI_MUSIC=1` và GPU tuần dùng < 70%, Then sinh tối đa 3 bài mới cho M (gom mood thiếu vào MỘT kernel, tối đa 6 bài mỗi lượt, mood thiếu nhiều nhất trước), hậu kỳ, đẩy lên Release `music-library`, ghi trạng thái `pending`.
- AC-2: Given bài vừa sinh, When hậu kỳ, Then bài dài ≥ 30 giây, độ ồn tích hợp chuẩn hoá về −18 LUFS (±1), đỉnh thật ≤ −1 dBTP, nối vòng không cộp (đuôi crossfade vào đầu); bài không đạt bị loại, không đưa ra duyệt.
- AC-3: Given mood M đã sinh tổng 12 bài (mọi trạng thái), When `daily` chạy, Then không sinh thêm cho M (chặn đốt GPU khi chủ kênh bỏ liên tục).
- AC-4: Given có bài `pending`, When chủ kênh mở Studio › Nhạc AI, Then thấy bài theo kênh › mood, nghe được ngay trên trang, bấm Duyệt hoặc Bỏ; quyết định lưu ngay và trang cập nhật.
- AC-5: Given mood M có ≥ 1 bài AI đã duyệt, When render chọn nhạc cho đoạn mood M, Then chỉ dùng bài AI đã duyệt của M (xoay vòng như hiện tại); M chưa có bài duyệt thì dùng kho cũ y như trước.
- AC-6: Given video chỉ dùng bài AI, When dựng mô tả, Then không ghi công CC BY cho bài AI; bài CC BY vẫn ghi công như cũ.
- AC-7: Given tải bài AI về runner lỗi (mạng/asset mất), When render, Then mood đó lùi về kho cũ, render không chết.

GIẢ ĐỊNH: trình duyệt phát được asset Release của repo public qua `<audio src>` (GitHub trả `application/octet-stream`; trình duyệt dò được mp3) — phải livetest; không được thì thêm route proxy.
CÒN THIẾU: không có.

## 2. Reuse

grep đã chạy (scout 7/12): `grep -rn "warmSfxRelease|runSfxQueue|pushKernel|gpuQuota|gpuQueueAvailable"`, `grep -rn "LIFE_TRACKS|pickHistoryTrack|musicCredit"`, `grep -rn "<audio"` trong `src/app/studio`.

REUSE: `pipeline/kaggle.ts` (`pushKernel`, `waitKernel`, `kernelOutput`, `recordGpuUsage`, `gpuQuota`, `gpuQueueAvailable`) · khuôn hàng đợi + kernel + Release của `pipeline/sfx-library.ts` + `pipeline/sfx-release.ts` (`releaseRepo`, `GPU_WARNING_RATIO`, `gh release upload`) · `kaggle/audioldm/run.py` (khuôn kernel: jobs.json, log `MTS_*`, mã thoát 3/4) · `pipeline/ffmpeg.ts` (`ffmpeg`, `duration`) · `app_settings` JSON theo lối `src/lib/crew/overrides.ts` · Studio: `<audio controls preload="none">` ở `src/app/studio/assets/page.tsx:89`, server action `"use server"` + `isStudioAuthorized()` + `attempt()` (`src/app/actions.ts:31`) · nav `src/lib/studio/navigation.ts`.
EXTEND: `lifeMusicPlan` và `pickHistoryTrack` nhận thêm danh sách bài theo mood (tham số tuỳ chọn, giữ hàm thuần).
TẠO MỚI: kernel ACE-Step, thư viện nhạc (lưu trạng thái + chọn mood thiếu), luồng sinh nhạc, trang Studio duyệt nhạc — chưa có gì tương đương.

## 3. Algorithm & data structure

- Phương án A: một bảng DB mới `music_tracks` (migration drizzle) — truy vấn linh hoạt; nhưng thêm migration cho vài chục bản ghi, và repo chưa có bảng nào cho thư viện tài nguyên.
- Phương án B: `app_settings` khoá `music_library:<kênh>` chứa mảng bài `{id, channel, mood, prompt, asset, url, durationSec, lufs, status, createdAt, decidedAt}`; quyết định duyệt ghi bằng một câu update jsonb theo `id` (không đọc-rồi-ghi-đè cả mảng) để Studio và daily không đè nhau. N ≤ 12 bài × 4 mood × 2 kênh = 96 bản ghi.
Chọn: B — N nhỏ và cố định (trần 12/mood), cùng lối `app_settings` repo đang dùng, không cần migration; 10× vẫn < 1.000 phần tử JSON.
Evidence: src/lib/crew/overrides.ts:15 · src/lib/retention-store.ts:retentionKey · https://github.com/ace-step/ACE-Step 2025-05-06 (ACE-Step v1 3.5B, Apache 2.0, sinh nhạc theo mô tả văn bản — builder xác minh lại giấy phép + API trên trang chính thức khi viết kernel)

## 4. Architecture & pattern

- Phương án A: nhét sinh nhạc vào `pipeline/sfx-library.ts` + `sfx-release.ts` (thêm loại "music") — ít file; nhưng trộn hai nghiệp vụ khác nhau (SFX không duyệt, nhạc có duyệt + hậu kỳ loudness/loop), file SFX đã đủ dài.
- Phương án B: tách đúng theo khuôn SFX thành các module riêng: `src/lib/music-library.ts` (lưu/đọc/duyệt, hàm thuần chọn mood thiếu — dùng được cả ở Studio lẫn pipeline), `pipeline/music-generate.ts` (hàng đợi → kernel → hậu kỳ → Release → ghi pending), `kaggle/acestep/run.py`, `pipeline/music-tracks.ts` (tải bài đã duyệt về cache cho render, trả bảng mood → file), trang `src/app/studio/music/`. Thêm 1 mood = sửa bảng prompt + bảng mood sẵn có.
Chọn: B — cùng lối tách `history-dispatch.ts`/`sfx-release.ts` của repo; Studio (server, Vercel) chỉ import `src/lib/music-library.ts`, không kéo code pipeline/ffmpeg.
Evidence: pipeline/sfx-release.ts:warmSfxRelease exemplar đã vet · pipeline/history-dispatch.ts:dispatchHistoryAuto exemplar tách module
Symbol mới: `MusicTrack`/`MusicTrackStatus` (kiểu bài trong thư viện — src/lib/music-library.ts) · `musicLibraryKey` (khoá app_settings theo kênh — cùng file) · `readMusicLibrary`/`addPendingTracks`/`decideMusicTrack` (đọc/thêm/duyệt — cùng file) · `moodsNeedingTracks` (thuần: mood nào cần sinh, theo trần 3 duyệt/3 chờ/12 tổng — cùng file) · `MUSIC_PROMPTS` (mô tả nhạc theo kênh › mood — cùng file) · `warmMusicLibrary` (producer chạy trong daily — pipeline/music-generate.ts) · `masterMusicTrack` (hậu kỳ ffmpeg loudness + loop, trả số đo — cùng file) · `musicTrackPasses` (thuần: số đo có đạt AC-2 — cùng file) · `approvedTracksByMood` (tải bài duyệt về cache, trả mood → file[] — pipeline/music-tracks.ts) · `decideMusicTrackAction` (server action — src/app/studio/music/actions.ts) · `aiTracksByMood` truyền xuyên `AssembleFileInput` (pipeline/history-revision.ts — nơi trộn nhạc thật của kênh lịch sử) · trang `MusicLibraryPage`. Chiều phụ thuộc: pipeline → src/lib; src/app → src/lib; src/lib không import pipeline.

## 5. Performance & scale

Kernel ACE-Step: một kernel/lượt daily, tối đa 6 bài/lượt (mood thiếu nhiều nhất trước; thư viện đầy dần qua các ngày), hạn cứng 40 phút gồm xếp hàng, kernel tự dừng nhận bài mới sau 25 phút và ghi từng bài ngay khi xong nên quá hạn vẫn lấy được phần đã sinh; chỉ chạy khi GPU tuần < 70% và `gpuQueueAvailable()`, đặt SAU `warmSfxRelease` (giọng/ảnh/SFX trước). Render: tải tối đa vài bài đã duyệt/mood, cache theo tên asset trong `.cache/music`, không tải lại. Studio đọc 2 khoá `app_settings`, không gọi GitHub lúc mở trang.

## 6. Scope

- src/lib/music-library.ts
- src/lib/music-library.test.ts
- pipeline/music-generate.ts
- pipeline/music-generate.test.ts
- pipeline/music-tracks.ts
- pipeline/music-tracks.test.ts
- kaggle/acestep/run.py
- pipeline/daily.ts
- pipeline/life-score.ts
- pipeline/life-score.test.ts
- pipeline/history-audio.ts
- pipeline/history-audio.test.ts
- pipeline/history-transitions.ts
- pipeline/render.ts
- pipeline/history-render.ts
- src/app/studio/music/page.tsx
- src/app/studio/music/actions.ts
- src/app/studio/music/decide-form.tsx
- pipeline/history-revision.ts
- pipeline/manual-history-render.ts
- pipeline/manual-history-render.test.ts
- pipeline/manual-life-render.ts
- pipeline/manual-life-render.test.ts
- pipeline/manual-render.ts
- pipeline/release-gate.ts
- pipeline/sfx-release.ts
- src/app/studio/music/music.test.ts
- src/lib/studio/navigation.ts
- src/lib/studio/navigation.test.ts
- .github/workflows/daily.yml
- docs/superpowers/plans/2026-12-07-music-ai.md
- .devkit/design/MUSIC-AI.md
- .devkit/edge-cases/MUSIC-AI.md
- .devkit/reviews/MUSIC-AI.md
- .devkit/red/MUSIC-AI.log
- .devkit/red/MUSIC-AI-F1.log
- .devkit/rca/MUSIC-AI-1.md
- .devkit/rca/MUSIC-AI-5.md
- .devkit/rca/MUSIC-AI-2.md
- .devkit/rca/MUSIC-AI-3.md
- .devkit/rca/MUSIC-AI-4.md
- .devkit/rca/MUSIC-AI-6.md
- .devkit/rca/MUSIC-AI-7.md
- .devkit/rca/MUSIC-AI-8.md
- .devkit/rca/MUSIC-AI-9.md
- .devkit/red/MUSIC-AI-F9.log
- .devkit/red/MUSIC-AI-F6.log
- .devkit/red/MUSIC-AI-F7.log
- .devkit/red/MUSIC-AI-F8.log
- kaggle/acestep/test_run.py
- .devkit/red/MUSIC-AI-F2.log
- .devkit/red/MUSIC-AI-F3.log
- .devkit/red/MUSIC-AI-F4.log
- .devkit/red/MUSIC-AI-F5.log
- src/lib/ai/gemini-video.test.ts
- .devkit/failures/MUSIC-AI.log
- .devkit/metrics/events.jsonl

File mới:
- .devkit/rca/MUSIC-AI-5.md — RCA lần verify đỏ F2 (MATON_AGY_BIN máy dev lọt vào test gemini-video có sẵn); không gộp vào .devkit/rca/MUSIC-AI-1.md vì rca.py đánh số một file mỗi lần fail
- .devkit/red/MUSIC-AI-F1.log — red log test hồi quy lỗi build trang Nhạc AI; không gộp vào .devkit/red/MUSIC-AI.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/rca/MUSIC-AI-1.md — RCA lỗi build /studio/music (thiếu connection trước khi đọc DB); không gộp vào .devkit/design/MUSIC-AI.md vì rca.py kiểm đúng đường dẫn này
- .devkit/rca/MUSIC-AI-2.md — RCA mẻ nhạc quá lớn (trần 6 bài, lấy phần đã sinh); không gộp vào .devkit/rca/MUSIC-AI-1.md vì rca.py đòi một RCA riêng mỗi lần sửa
- .devkit/rca/MUSIC-AI-3.md — RCA dựng tay mất nhạc AI; không gộp vào .devkit/rca/MUSIC-AI-2.md vì gốc ở file khác
- .devkit/rca/MUSIC-AI-4.md — RCA nhận diện bài AI theo thư mục làm việc; không gộp vào .devkit/rca/MUSIC-AI-3.md vì gốc ở file khác
- .devkit/rca/MUSIC-AI-6.md — RCA url thư viện không phải chuỗi; không gộp vào .devkit/rca/MUSIC-AI-5.md vì gốc ở file khác
- .devkit/rca/MUSIC-AI-7.md — RCA hạn chờ kernel ngắn hơn hàng chờ + hạn chạy; không gộp vào .devkit/rca/MUSIC-AI-6.md vì gốc ở file khác
- .devkit/rca/MUSIC-AI-8.md — RCA kernel ACE-Step không ghim commit/không kiểm file ra; không gộp vào .devkit/rca/MUSIC-AI-7.md vì gốc ở file khác
- .devkit/rca/MUSIC-AI-9.md — RCA mốc hạn chờ kernel và xoá kernel quá hạn (dk-debugger, strike 2/3); không gộp vào .devkit/rca/MUSIC-AI-7.md vì rca.py đòi một RCA riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F9.log — red log test hạn chờ đồng hồ giả; không gộp vào .devkit/red/MUSIC-AI-F8.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F6.log — red log test url không phải chuỗi; không gộp vào .devkit/red/MUSIC-AI-F5.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F7.log — red log test hạn chờ kernel và ghi giờ GPU lỗi; không gộp vào .devkit/red/MUSIC-AI-F6.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F8.log — red log test kernel ACE-Step; không gộp vào .devkit/red/MUSIC-AI-F7.log vì rca.py đòi một log riêng mỗi lần sửa
- kaggle/acestep/test_run.py — test kernel bằng pipeline giả (ghim commit, save_path là file, thiếu file thì log ok=0); không gộp vào pipeline/music-generate.test.ts vì đây là Python chạy trên Kaggle, test bằng unittest
- .devkit/red/MUSIC-AI-F2.log — red log tiền điều kiện cô lập Antigravity của test QC; không gộp vào .devkit/red/MUSIC-AI-F1.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F3.log — red log test nhận bài AI theo tên file; không gộp vào .devkit/red/MUSIC-AI-F2.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F4.log — red log test dựng tay giữ bài AI; không gộp vào .devkit/red/MUSIC-AI-F3.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/red/MUSIC-AI-F5.log — red log test mẻ nhạc nhỏ và kết quả một phần; không gộp vào .devkit/red/MUSIC-AI-F4.log vì rca.py đòi một log riêng mỗi lần sửa
- .devkit/failures/MUSIC-AI.log — nhật ký verify đỏ; không gộp vào .devkit/rca/MUSIC-AI-1.md vì verify.sh tự ghi đúng đường dẫn này
- .devkit/metrics/events.jsonl — bằng chứng đã giao dk-debugger (chép nguyên văn từ repo chính); không gộp vào .devkit/rca/MUSIC-AI-1.md vì rca.py đọc đúng đường dẫn này
- src/lib/music-library.ts — lưu/đọc/duyệt bài nhạc AI và chọn mood cần sinh; không gộp vào pipeline/sfx-library.ts vì Studio (Vercel) phải import được mà không kéo ffmpeg/Kaggle
- src/lib/music-library.test.ts — kiểm AC-1, AC-3, duyệt/bỏ; không gộp vào src/lib/retention-store.test.ts vì repo đặt test cạnh code của chính module
- pipeline/music-generate.ts — producer sinh nhạc: hàng đợi → kernel ACE-Step → hậu kỳ → Release → pending; không gộp vào pipeline/sfx-release.ts vì nhạc có duyệt + hậu kỳ loudness/loop, SFX thì không
- pipeline/music-generate.test.ts — kiểm AC-2 (musicTrackPasses) và điều kiện chạy producer; không gộp vào pipeline/sfx-release.test.ts vì repo đặt test cạnh code của chính module
- pipeline/music-tracks.ts — tải bài đã duyệt về cache cho render, lỗi thì lùi kho cũ; không gộp vào pipeline/music-generate.ts vì render không được kéo theo code sinh nhạc/Kaggle
- pipeline/music-tracks.test.ts — kiểm AC-5, AC-6, AC-7; không gộp vào pipeline/music-generate.test.ts vì render không kéo theo code sinh nhạc
- pipeline/release-gate.ts — ngưỡng GPU tuần và điều kiện chạy trên Actions có token dùng chung cho producer SFX và nhạc; không gộp vào pipeline/kaggle.ts vì đó là về Release GitHub, không phải Kaggle
- kaggle/acestep/run.py — kernel Kaggle sinh nhạc ACE-Step theo jobs.json; không gộp vào kaggle/audioldm/run.py vì khác model và tham số
- src/app/studio/music/page.tsx — trang Studio duyệt nhạc; không gộp vào src/app/studio/assets/page.tsx vì Kho tài nguyên đọc theo video, thư viện nhạc không gắn video
- src/app/studio/music/actions.ts — server action duyệt/bỏ; không gộp vào src/app/studio/actions.ts vì file đó đã lớn và action này chỉ thuộc trang nhạc
- src/app/studio/music/decide-form.tsx — form Duyệt/Bỏ qua dùng useActionState (client); không gộp vào page.tsx vì page là server component
- src/app/studio/music/music.test.ts — kiểm trang/action render đúng trạng thái; không gộp vào src/lib/music-library.test.ts vì phần UI/action là lớp khác
- docs/superpowers/plans/2026-12-07-music-ai.md — plan thực thi đợt 3; không gộp vào spec vì spec phủ cả 3 đợt
- .devkit/design/MUSIC-AI.md — design brief; không gộp vào docs/superpowers/plans/2026-12-07-music-ai.md vì gate máy đọc đúng đường dẫn này
- .devkit/edge-cases/MUSIC-AI.md — edge case P1/P2; không gộp vào .devkit/design/MUSIC-AI.md vì verify.sh đọc file riêng
- .devkit/reviews/MUSIC-AI.md — review evidence; không gộp vào .devkit/design/MUSIC-AI.md vì verify.sh đọc file riêng
- .devkit/red/MUSIC-AI.log — red log test-first; không gộp vào .devkit/design/MUSIC-AI.md vì test-first.sh ghi đúng đường dẫn này

Non-goals: nhạc có lời; đổi cách Film Editor gắn mood; thay hệ thống ducking/mix; sinh nhạc trên Vercel; xoá kho Kevin MacLeod.

## 7. Risk & verification

invariant: chỉ bài `approved` mới vào video (AC-5); render không bao giờ chết vì nhạc AI (AC-7); không sinh vượt trần 12/mood (AC-3); nhạc không đè ưu tiên GPU của giọng/ảnh/SFX.

trust boundary: Studio action phải `isStudioAuthorized()`; `id` bài từ client chỉ dùng để tra trong thư viện, không ghép vào đường dẫn/lệnh; URL asset do pipeline ghi, Studio chỉ hiển thị. Không lộ `GH_TOKEN`.

failure mode: kernel lỗi/quá giờ/không GPU → không ghi gì, lượt sau thử lại; upload Release lỗi giữa chừng → chỉ ghi pending cho bài upload thành công; hai lượt daily chồng nhau → trần pending chặn sinh trùng; duyệt đồng thời từ hai tab → update jsonb theo id, lần sau thắng, không mất bài khác; tải bài lỗi khi render → lùi kho cũ (AC-7).

test strategy: hàm thuần bảng giá trị biên (`moodsNeedingTracks` quanh 3/3/12, `musicTrackPasses` quanh 30 giây, −18±1 LUFS, −1 dBTP); `lifeMusicPlan`/`pickHistoryTrack` có/không có bài AI; `approvedTracksByMood` tải lỗi → lùi; action duyệt với id lạ → lỗi, chưa đăng nhập → từ chối. Map: AC-1/3→music-library.test, AC-2→music-generate.test, AC-4→music.test, AC-5/7→music-tracks.test + life-score.test + history-audio.test, AC-6→music-tracks.test (credit).

UX states: chưa có bài nào → "Chưa có bài nào chờ duyệt — nhạc được sinh tự động mỗi ngày"; đang lưu quyết định → nút disabled + `aria-busy`; lỗi → thông báo `role="alert"`; trình nghe `preload="none"` để trang nhẹ; dùng được trên điện thoại.

vận hành: bật bằng biến repo `AI_MUSIC=1` (tắt = không sinh, render vẫn dùng bài đã duyệt); log tiếng Việt mỗi lượt sinh (bao nhiêu bài, mood nào, bao nhiêu bị loại vì hậu kỳ); rollback: bỏ duyệt bài trong Studio hoặc đặt `AI_MUSIC=0`.
