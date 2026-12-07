# Review Evidence — MUSIC-AI

- review_version: 2
- branch: feat-MUSIC-AI
- commit_reviewed: fb4f6d64141a11bfc26b199fbfbc5c0dcea94d35
- created_at: 2026-12-07T17:25:10Z
- reviewer: dk-reviewer (Claude, review đối kháng — không phải tác giả commit)

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | 2 major | music-library.ts 6 hàm, music-generate.ts 14 hàm, music-tracks.ts 4 hàm, run.py 6 hàm; caller: render.ts:1843/1933, history-render.ts:508/519, history-revision.ts:127/251/284/325, history-script.ts:329/339, manual-render.ts:123/126, manual-life-render.ts:98, manual-history-render.ts:75. Tái hiện credit sai bằng vitest tạm (đã xoá). |
| Security | sạch (1 minor) | action: isStudioAuthorized trước parse, parseDecision kiểm channel/id/status ở biên; id chỉ vào tham số SQL bound; asset qua path.basename (thử '..' → path = .cache, rename thất bại → null, không ghi ngoài thư mục); <audio src> lấy URL DB không kiểm prefix (minor). |
| Performance | 1 major (GPU budget) | N ≤ 96 phần tử jsonb, Promise.all tải bài duyệt, cache theo asset — sạch; kernel 24 job/lượt + timeout bỏ cả mẻ — major. |
| Clean Code | sạch | Đã soi từng hàm: musicTrackPasses, measureMaster, readLoudnorm, crossfadeSeconds, masterMusicTrack, releaseRepo, gpuHasHeadroom, planMusicJobs, runMusicKernel, ensureRelease, publishTrack, recordPending, warmMusicLibrary; musicLibraryKey, countByStatus, shortageOfMood, moodsNeedingTracks, readMusicLibrary, addPendingTracks, decideMusicTrack; isAiMusicFile, isCached, cachedTrackFile, approvedTracksByMood; lifeTracksForMood, lifeMusicPlan, pickHistoryTrack; parseDecision, decideMusicTrackAction, DecideForm, TrackPlayer, MoodSection, ChannelSection, MusicLibraryPage. Tên qua test 3 câu hỏi; TSDoc nói hợp đồng (không echo). |
| Dependency | n/a — không thêm package npm | Kernel dùng transformers/scipy có sẵn trên ảnh Kaggle; model facebook/musicgen-medium/small (CC-BY-NC 4.0 trọng số — chủ kênh nên biết, output nhạc dùng thương mại cần tự cân nhắc; ghi chú, không chặn). |
| Pattern vetting | sạch | Exemplar sfx-release.ts:warmSfxRelease (đã vet trong brief) — khuôn releaseRepo/GPU_WARNING_RATIO/gh release bám đúng; kế thừa luôn điểm yếu timeout bỏ cả mẻ của sfx-library.ts:181 (xem finding GPU). |
| Engineering judgment | 1 major | app_settings jsonb + update nguyên tử theo id có căn cứ (N nhỏ); crossfade body+head cho vòng liền (đã kiểm: đầu ra bắt đầu ở src[fade], kết thúc bằng head→src[fade]) đúng; mẻ kernel không trần thời gian — major. |
| Distributed architecture | 1 major | Chạm GitHub Actions (daily) + Kaggle + GitHub Release + Postgres + Vercel Studio: idempotency addPendingTracks theo id OK, daily concurrency group serial OK; dữ liệu historyCredits.musicFiles là đường dẫn tuyệt đối phụ thuộc cwd máy chạy → hiểu sai ở lượt hoàn tất trên máy khác (major). |
| Kiến trúc DI & control flow | sạch | Không ternary lồng (page.tsx, decide-form.tsx, music-generate.ts:60 ternary đơn); repo không phải NestJS — hàm rời pipeline theo convention repo (sfx-release.ts); policy thuần musicTrackPasses/moodsNeedingTracks/pickHistoryTrack/lifeMusicPlan không await I/O; type params có tên (MasterRequest, KernelRun, TrackPublish, ChannelTracks). |
| Tuân bảng quy tắc (rule id) | sạch máy + RV ghi dưới | clean-scan --branch: 0 blocking · 1 cảnh báo (DUP-SYMBOL `metadata` page.tsx:7 — export chuẩn Next, false positive). RV-POLICY-IN-ADAPTER: OK · RV-POLICY-SHAPE: OK · RV-REUSE: OK (lặp nhẹ GPU_WARNING_RATIO/releaseRepo với sfx-release.ts:17 — minor) · RV-OVERENGINEER: OK · RV-NAME-MEANING: OK · RV-TEST-QUALITY: pipeline/music-generate.test.ts:220 (thiếu ca upload lỗi/mẻ một phần; seam mp3 chưa test) · RV-SECURITY: OK (src/app/studio/music/page.tsx:20 minor) · RV-PERF: pipeline/music-generate.ts:117 · RV-EDGE-CASES: pipeline/music-tracks.ts:16, pipeline/manual-history-render.ts:75, src/app/studio/music/page.tsx:49 |
| Tests | thiếu ca | Đếm ~70 case mới; AC-1..AC-7 có test; thiếu: credit với đường dẫn lưu từ máy khác, manual re-render giữ bài AI, upload lỗi giữa mẻ, timeout có output một phần, asset thiếu trường. |
| Live | một phần | LIVE (agent chính, Postgres thật, khoá music_library:livetest, đã dọn): addPendingTracks/decideMusicTrack 9/9 × 3 lượt. Reviewer: vitest tạm tái hiện lifeMusicCredit(['/home/runner/_work/bi-studio/bi-studio/.cache/music/lich-su-calm-1a2b3c4d.mp3']) → 'Nhạc nền: "lich-su-calm-1a2b3c4d" – Kevin MacLeod…'. NOT RUN: kernel MusicGen trên Kaggle (model/fp16/40 s/thời gian mẻ), <audio> phát asset Release thật trên trình duyệt, render thật có bài AI. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/MUSIC-AI.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Case 1–14 trong .devkit/edge-cases/MUSIC-AI.md: đều có test ở file khai (đã đối chiếu tên test).
- THIẾU (state/external): dữ liệu lưu dùng lại ở tiến trình khác (historyCredits.musicFiles) → finding credit.
- THIẾU (state): đường dựng tay/trả lại (manual-*) với mood đã có bài AI duyệt → finding AC-5.
- THIẾU (external/time): kernel quá hạn khi mẻ lớn, hoặc output một phần → finding GPU.
- THIẾU (state transition): approved → bỏ duyệt (rollback brief §7) → finding Studio.
- THIẾU (invalid data): phần tử thư viện thiếu `asset`/`url` → minor.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/MUSIC-AI.md (người duyệt rồi mới add). -->
- [major] pipeline/music-tracks.ts:16 — isAiMusicFile so thư mục với path.resolve(".cache/music") theo cwd TIẾN TRÌNH HIỆN TẠI, nhưng history-revision.ts:325 lưu đường dẫn tuyệt đối vào videos.meta.historyCredits.musicFiles và history-script.ts:330/339 dựng lại mô tả ở lượt hoàn tất khác (historyFinishPending). Workspace khác (RUNNER_LABEL=local container vs ubuntu-latest, đổi tên repo đổi /home/runner/work/<repo>/<repo>) → bài AI bị ghi công CC BY "lich-su-calm-1a2b3c4d – Kevin MacLeod" (đã tái hiện). Vi phạm AC-6 trên dữ liệu đã lưu. Đề xuất: nhận diện theo đoạn cuối đường dẫn (thư mục cha `music` dưới `.cache`) hoặc lưu cờ/tên asset thay vì đường tuyệt đối, + test với đường dẫn máy khác — status: fixed
- [major] pipeline/manual-history-render.ts:75 — makeHistoryRerender không nhận aiTracksByMood (cùng manual-render.ts:123/126, manual-life-render.ts:98): video lịch sử đã dựng với bài AI calm, chủ kênh sửa tay một shot → assembleHistoryFile trộn lại nhạc từ EDL bằng kho Kevin MacLeod, nhạc cả video âm thầm đổi khác bản đã duyệt QC; trái AC-5 ("mood có bài AI duyệt → chỉ dùng bài AI"). Brief không loại trừ đường dựng tay. Đề xuất: gọi approvedTracksByMood(kênh) trong manual-history-render/manual-life-render (manualMusic=true) và truyền xuống, credits manual-render.ts:123/126 dùng cùng bảng; hoặc chủ kênh chốt loại trừ rõ trong brief AC-5 → wontfix — status: fixed
- [major] pipeline/music-generate.ts:117 — planMusicJobs gom tới 24 job × 40 s vào MỘT kernel, deadline runMusicKernel (dòng 142) tính từ trước push (gồm cả thời gian xếp hàng) = 60 phút, và nhánh timeout (dòng 149) trả bảng rỗng bỏ cả mẻ. Chính brief §5 ước 24 × 1–2 phút = 24–48 phút + nạp model + hàng chờ → lượt đầu (thư viện trống) dễ vượt 60 phút: GPU bị ghi giờ, 0 bài, lượt sau đẩy lại đúng 24 job → lặp tới khi chạm 70% tuần, ăn phần GPU của giọng/ảnh; đồng thời daily.ts:491 chờ ~60 phút trước chainNextRun (daily.ts:493) mỗi lượt. Đề xuất: trần job/kernel theo ngân sách thời gian (vd 1 bài/mood/lượt = 8 job) hoặc trần thời gian trong run.py (dừng sinh khi gần hạn, ghi output đã có) + test mẻ một phần — status: fixed
- [major] src/app/studio/music/page.tsx:49 — danh sách "Đã duyệt" chỉ có trình nghe, không có nút bỏ duyệt; brief §7 hứa rollback "bỏ duyệt bài trong Studio", còn AI_MUSIC=0 KHÔNG ngăn render dùng bài đã duyệt. Chủ kênh lỡ duyệt bài có tiếng rè → mọi video mood đó dùng bài này mãi, chỉ sửa được bằng SQL tay. Đề xuất: DecideForm biến thể "Bỏ duyệt" (status rejected) trong mục Đã duyệt + test — status: fixed
- [minor] pipeline/music-tracks.ts:27 — gộp các minor: (a) phần tử thư viện thiếu `asset` (ghi tay) → path.basename(undefined) ném trong Promise.all (dòng 41) → approvedTracksByMood ném → renderVideo (render.ts:1843) chết, trái TSDoc "không ném"/AC-7; mkdir dòng 40 cũng lọt lỗi. (b) src/app/studio/music/page.tsx:20 `<audio>` không có tên truy cập (aria-label "<mood> bài N"), src không kiểm prefix https://github.com/. (c) pipeline/music-generate.test.ts:220 thiếu ca upload lỗi giữa mẻ/wav một phần; seam vòng lặp chỉ kiểm ở WAV sine, chưa kiểm mp3 qua -stream_loop (encoder delay có thể gây hở). (d) kaggle/musicgen/run.py:23 MAX_SECONDS=60 ngoài vùng huấn luyện 30 s, fp16 + 40 s chưa từng chạy. (e) RV-REUSE: GPU_WARNING_RATIO/releaseRepo lặp sfx-release.ts:17. (f) RCA MUSIC-AI-1: sự kiện dispatch dk-debugger chép nguyên văn (khớp dòng 160 events.jsonl repo chính, nhãn task 'neon-auto-merge') vào .devkit/metrics/events.jsonl bị .git/info/exclude:8 loại khỏi git — đã khai minh bạch trong comment RCA, nhưng bằng chứng không đi theo nhánh và gate rca chấp nhận dispatch của task khác — status: wontfix(re-check: a, b, e đã sửa; c sửa phần upload lỗi/mẻ một phần, còn seam mp3 chưa test; d thay bằng ACE-Step; f ghi nhận minh bạch, không chặn)

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-07T18:37:25Z (442fa2052f07ae0be00e00950b96134ea08bb55a..1492f9b7800646672035b644e3e23c313a6acfba)

File đổi:
- kaggle/acestep/run.py
- kaggle/musicgen/run.py
- pipeline/manual-history-render.test.ts
- pipeline/manual-history-render.ts
- pipeline/manual-life-render.test.ts
- pipeline/manual-life-render.ts
- pipeline/manual-render.ts
- pipeline/music-generate.test.ts
- pipeline/music-generate.ts
- pipeline/music-tracks.test.ts
- pipeline/music-tracks.ts
- pipeline/release-gate.ts
- pipeline/sfx-release.ts
- src/app/studio/music/decide-form.tsx
- src/app/studio/music/music.test.ts
- src/app/studio/music/page.tsx
- src/lib/ai/gemini-video.test.ts
- src/lib/music-library.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: kaggle/acestep/run.py — đúng khuôn jobs.json/MTS_*/mã 3-4, ghi wav ngay mỗi bài, ngân sách kiểm trước mỗi bài; chữ ký pipe(save_path, manual_seeds) và cài `git+...ACE-Step.git` không ghim commit chưa chạy thật → minor
- reviewed: kaggle/musicgen/run.py — đã xoá, không còn tham chiếu (grep ACESTEP_SCRIPT thay MUSICGEN_SCRIPT)
- reviewed: pipeline/manual-history-render.ts — approvedTracksByMood("lich-su") một lần, truyền makeHistoryRerender + trả lên persist; MAJOR 2 fixed
- reviewed: pipeline/manual-history-render.test.ts — kiểm tải một lần, truyền vào rerender và trả về; đạt
- reviewed: pipeline/manual-life-render.ts — chỉ tải khi manualMusic, truyền applyLifeMix; credit life chỉ nối thêm (không xoá credit Kevin cũ) nên không mất ghi công khi không trộn lại; đạt
- reviewed: pipeline/manual-life-render.test.ts — kiểm nhạc EDL dùng bài AI; đạt
- reviewed: pipeline/manual-render.ts — musicPlanFromEdl/lifeMusicPlan dùng rendered.aiTracksByMood, khớp bản trộn; không có test trực tiếp (builder khai) — chấp nhận vì cùng bảng truyền qua kiểu
- reviewed: pipeline/music-generate.ts — trần 6 bài/lượt ưu tiên mood thiếu nhiều, kernel 40 phút + ngân sách 25 phút, quá hạn vẫn gom output; asset tiền tố ai-music-; MAJOR 3 fixed; còn minor hạn chờ dòng 173
- reviewed: pipeline/music-generate.test.ts — 5 ca mới (trần 6, ưu tiên, mẻ một phần, upload lỗi giữa mẻ, quá hạn không output); đạt
- reviewed: pipeline/music-tracks.ts — nhận diện theo tiền tố tên file tách / và \, bỏ phần tử thiếu asset/url, mkdir không ném; MAJOR 1 + minor (a) fixed
- reviewed: pipeline/music-tracks.test.ts — đường dẫn máy khác, chuỗi rỗng, phần tử hỏng; đạt
- reviewed: pipeline/release-gate.ts — GPU_WARNING_RATIO + releaseRepoFor dùng chung, thuần; đạt
- reviewed: pipeline/sfx-release.ts — chỉ đổi sang release-gate, hành vi AUDIOLDM_SFX giữ nguyên; đạt
- reviewed: src/app/studio/music/decide-form.tsx — mode pending/approved, Bỏ duyệt gửi rejected qua cùng action đã authz; MAJOR 4 fixed
- reviewed: src/app/studio/music/page.tsx — TrackList dùng chung, aria-label kênh·mood·thứ tự, URL không phải github.com không render <audio>; đạt
- reviewed: src/app/studio/music/music.test.ts — 3 ca mới (Bỏ duyệt, aria-label, URL lạ); đạt
- reviewed: src/lib/ai/gemini-video.test.ts — gỡ MATON_AGY_BIN, env khôi phục ở afterEach (savedEnv dòng 6-8), có khẳng định tiền điều kiện; đạt
- reviewed: src/lib/music-library.ts — đổi chữ ACE-Step + isPlayableMusicUrl; url không phải chuỗi (dữ liệu ghi tay) sẽ ném ở startsWith → minor

Finding mới (re-check):
- [minor] pipeline/music-generate.ts:173 — hạn chờ = stamp + 40 phút gồm cả hàng chờ (tối đa 15 phút) + ngân sách 25 phút + đuôi bài cuối + cài/nạp model; chờ hàng 14 phút thì waiter dừng trước khi kernel xong → collectKernelWavs gọi lúc kernel còn chạy → 0 bài lượt đó (lượt sau thử lại 6 bài, không còn lặp 24 bài). Đề xuất: deadline = queue limit + MUSIC_KERNEL_TIMEOUT_MINUTES — status: fixed
- [minor] kaggle/acestep/run.py:23 — cài ACE-Step từ git HEAD không ghim commit (tái lập/supply-chain, có thể kéo đổi torch của ảnh Kaggle); save_path được hiểu là file hay thư mục chưa xác nhận — nếu là thư mục, tên file không khớp `music-<key>.wav` và mọi bài bị coi là thiếu (im lặng). Phải chạy kernel thật trước khi bật AI_MUSIC=1 — status: fixed
- [minor] src/lib/music-library.ts:63 — isPlayableMusicUrl gọi startsWith trên url không kiểm kiểu; phần tử thư viện ghi tay có url null → trang /studio/music lỗi. Đề xuất `typeof url === "string" &&` — status: fixed

Kết luận re-check: 4 major vòng 1 đã sửa đúng gốc và có test; clean-scan --branch 0 blocking (1 cảnh báo `metadata` báo nhầm). Live: SQL thật 9/9 × 3 (agent chính); NOT RUN: kernel ACE-Step trên Kaggle, <audio> phát asset Release thật — tính năng sau cờ AI_MUSIC (mặc định tắt, thư viện rỗng → render không đổi), livetest kernel bắt buộc trước khi bật cờ.

## Re-check 2026-12-07T20:18:02Z (1492f9b7800646672035b644e3e23c313a6acfba..f489678130bac679a5ca0e219bfe51e20b241e54)

File đổi:
- kaggle/acestep/run.py
- kaggle/acestep/test_run.py
- pipeline/kaggle.ts
- pipeline/music-generate.test.ts
- pipeline/music-generate.ts
- src/app/studio/music/music.test.ts
- src/lib/music-library.test.ts
- src/lib/music-library.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: kaggle/acestep/run.py — ghim commit 1bee4c9f; reviewer tự đối chiếu mã nguồn ở commit đó: save_wav_file ghi đúng save_path khi không phải thư mục (pipeline_ace_step.py:1400-1406), __call__ có format/audio_duration/prompt/lyrics/infer_step/guidance_scale/manual_seeds/save_path (dòng 1447-1482), set_seeds nhận chuỗi số (dòng 393-397), requirements không ghim torch, ghim transformers==4.50.0; run_item kiểm file có thật + không rỗng, log lý do; đạt
- reviewed: kaggle/acestep/test_run.py — unittest giả pipeline: file thiếu/rỗng → ok=0 kèm reason, có file → ok=1; đạt
- reviewed: pipeline/kaggle.ts — chỉ export deleteTimedOutKernel + TSDoc, thân hàm không đổi; đạt
- reviewed: pipeline/music-generate.ts — hạn chờ lấy SAU pushKernel = queueTimeoutMinutes() + 40 + 2 phút; timeout → xoá kernel; recordGpuUsage lỗi không làm mất bài; minor vòng 2 fixed. Còn minor mới dòng 180 (comment hứa lấy output sau khi đã xoá kernel)
- reviewed: pipeline/music-generate.test.ts — kiểm deadline ≥ hàng chờ + hạn kernel, kịch bản dataset 5' + push 2' + chờ 14,9' + chạy 40' không timeout oan, không xoá kernel khi xong đúng hạn; đạt
- reviewed: src/app/studio/music/music.test.ts — url null hiện "Không nghe thử được", không render <audio>; đạt
- reviewed: src/lib/music-library.ts — isPlayableMusicUrl(unknown) kiểm typeof string; minor vòng 2 fixed
- reviewed: src/lib/music-library.test.ts — null/số/undefined/URL lạ → false, github.com → true; đạt

Finding mới (re-check vòng 3):
- [minor] pipeline/music-generate.ts:180 — nhánh phase "timeout": deleteTimedOutKernel chạy TRƯỚC collectKernelWavs, mà kernel đang chạy chưa có output và kernel đã xoá thì kernelOutput trả lỗi → luôn 0 bài, comment "phần kernel đã kịp ghi vẫn được lấy" sai sự thật. Không gây mất dữ liệu (Kaggle tự dừng kernel ở 40 phút trước hạn chờ 57 phút, nên nhánh này hiếm). Đề xuất: sửa comment cho đúng, hoặc bỏ lấy output ở nhánh timeout — status: open

Kết luận re-check vòng 3: 3 minor vòng 2 đã sửa, có test. Không còn blocker/major. Ghi nhận: daily giờ có thể chờ nhạc tối đa ~57 phút trước chainNextRun (chặn trên, trong ngân sách job 355 phút). Live: SQL thư viện 9/9 × 3 (Postgres thật). NOT RUN: kernel ACE-Step — 3 lần đẩy thật (mts-music-run-mxdml6na 15,4', mxdn5t8a 40,7', mxdp4r4i 15,6') đều kẹt `queued`, Kaggle không cấp GPU dù quota còn, nên chưa có bằng chứng sinh nhạc thật; <audio> phát asset Release thật cũng chưa chạy. Tính năng sau cờ AI_MUSIC (mặc định tắt) — bắt buộc có một lượt kernel chạy xong trước khi bật cờ.

## Re-check 2026-12-07T20:37:58Z (f489678130bac679a5ca0e219bfe51e20b241e54..fb4f6d64141a11bfc26b199fbfbc5c0dcea94d35)

File đổi:
- pipeline/crew/analyst-job.test.ts
- pipeline/crew/analyst-job.ts
- pipeline/render-liveness.test.ts
- pipeline/render-liveness.ts
- src/app/studio/analytics/analyst-report.test.ts
- src/app/studio/analytics/analyst-report.ts
- src/app/studio/shell.test.ts
- src/lib/ai/gemini-video.test.ts
- src/lib/crew/analyst.test.ts
- src/lib/crew/analyst.ts
- src/lib/story/editor.ts
- src/lib/story/paragraphs.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/crew/analyst-job.test.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: pipeline/crew/analyst-job.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: pipeline/render-liveness.test.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: pipeline/render-liveness.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/app/studio/analytics/analyst-report.test.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/app/studio/analytics/analyst-report.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/app/studio/shell.test.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/lib/crew/analyst.test.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/lib/crew/analyst.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/lib/story/editor.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/lib/story/paragraphs.ts — git diff main 51f05a3 rỗng (y hệt main, đến từ ANALYST-LEARN d70a5d5 đã được reviewer khác approved); không có thay đổi của MUSIC-AI
- reviewed: src/lib/ai/gemini-video.test.ts — bản gộp khác main đúng phần của MUSIC-AI (import geminiCliConfigured + assert cô lập); giữ đủ assert hai bên (main: delete MATON_AGY_BIN; nhánh: expect(geminiCliConfigured()).toBe(false)); có lặp `delete process.env.MATON_AGY_BIN` hai lần (dòng 108 và 112) kèm comment thừa — vô hại, minor cosmetic; vitest xanh

Finding mới (re-check sau merge):
- [minor] src/lib/ai/gemini-video.test.ts:112 — merge để lại dòng `delete process.env.MATON_AGY_BIN` thứ hai (đã có ở dòng 108 từ main) cùng comment giải thích; không đổi hành vi, chỉ thừa. Đề xuất: bỏ dòng 111-112 và giữ assert cô lập — status: open

Kết luận re-check sau merge: 11/12 file y hệt main; file gộp không mất assert nào. Chạy `pnpm exec vitest run src/lib/ai/gemini-video.test.ts pipeline/music-generate.test.ts src/app/studio/music pipeline/music-tracks.test.ts src/lib/music-library.test.ts` → 5 file, 141 test xanh. main là tổ tiên của HEAD (fast-forward được). Phần nhạc không bị merge làm hỏng. Live không đổi so với vòng 3 (kernel ACE-Step NOT RUN vì Kaggle không cấp GPU; tính năng sau cờ AI_MUSIC).

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
