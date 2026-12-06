# Review Evidence — HISTORY-FEWER-IMAGES

- review_version: 2
- review_round: 3
- branch: feat-HISTORY-FEWER-IMAGES
- commit_reviewed: c4d96a6a216c3b906542c8d768987b6867b05425
- created_at: 2026-12-06T15:07:42Z
- reviewer: dk-reviewer (Claude Opus, agent review đối kháng)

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
| Correctness | 2 major | memoByKey (in-flight/xoá khoá khi lỗi) đúng; findArt lỗi tạm → khoá bị xoá nên cảnh sau thử lại Commons (đúng); khoá sha1(artQuery\nartPrompt) 12 hex không đụng giữa 2 nội dung khác (dấu \n phân tách, sha1 48 bit/vài trăm khoá). Lỗi: AC-2 không có hiệu lực ở chỗ quyết camera thật (EDL Film Editor) + pan reset mỗi phần; lượt dựng sau vẽ đè art-ai.jpg dùng chung |
| Security | sạch | không input người dùng mới; khoá là hex sha1 nên path.join(dir,'art',key) không path traversal |
| Performance | 1 major (lặp vẽ giữa các lượt) | Map O(1)/cảnh; nhưng mỗi lượt multipass vẽ lại khoá đã vẽ ở lượt trước (memo chỉ sống trong process) |
| Clean Code | sạch (1 minor) | history-art-cache.ts: artCacheKey, KeyedJob, ArtCacheJob, memoByKey, uniqueArtCount — tên đúng nghĩa; storyboard.ts: stillCameraFor, splitLong; realRenderers: findArtCached/drawArtCached/artDirFor. Minor: tham số dir của SceneRenderers.findArt/drawArt giờ bị bỏ qua nhưng contract vẫn đòi |
| Dependency | n/a — không thêm package (node:crypto có sẵn) | — |
| Pattern vetting | sạch | exemplar memoizeAsync (infantrySprite) đã vet: brief giải thích vì sao không dùng (nhớ cả lỗi, 1 khoá) — memoByKey khác đúng chỗ cần |
| Engineering judgment | 1 major | Phương án A (cache theo nội dung) hợp lý; nhưng AC-2 sửa ở splitLong (gợi ý đạo diễn) thay vì ở EDL/styleOverrideFor — nơi thật sự quyết camera cảnh art |
| Distributed architecture | n/a — chỉ 1 service (pipeline job), không thêm ranh giới service | — |
| Kiến trúc DI & control flow | sạch | history-art-cache.ts:memoByKey/artCacheKey/uniqueArtCount thuần, không nhận *Service/await I/O; realRenderers giữ I/O (pickArtwork/drawImage) như cũ; storyboard.ts:stillCameraFor không ternary lồng; không kiểu params inline mới ≥2 tham số |
| Tuân bảng quy tắc (rule id) | clean-scan --branch: 0 blocking · 0 cảnh báo | RV-POLICY-IN-ADAPTER OK; RV-POLICY-SHAPE OK; RV-REUSE OK (memoizeAsync/dedupeArtImages tái dùng đúng); RV-OVERENGINEER OK; RV-NAME-MEANING OK; RV-TEST-QUALITY src/lib/story/storyboard.test.ts:57 (chỉ assert shot.camera, không phủ EDL/pan liên tục); RV-SECURITY OK; RV-PERF pipeline/history-render.ts:174; RV-EDGE-CASES pipeline/history-render.ts:174 (multipass) |
| Tests | 1 major | 122/122 xanh (6 file: history-art-cache, history-render, storyboard, history-scene-store, history-revision, edl). Thiếu: AC-2 qua EDL Film Editor, pan liên tục giữa các phần, lượt 2 không vẽ lại khoá đã có |
| Live | major — chưa chạy | builder tự ghi trong report: không chạy buildHistoryVideo thật; số ảnh 120–200 là ước lượng, không đo; reviewer không chạy được (cần Commons/Grok/TTS thật) |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/HISTORY-FEWER-IMAGES.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Concurrency (2 cảnh cùng khoá song song trong pool): OK — chung promise, test có.
- Partial failure / retry: OK — lỗi xoá khoá; Commons lỗi tạm → cảnh sau thử lại Commons; ảnh AI memo dùng lại nhưng cảnh vẫn transient nên không cất.
- Idempotency qua nhiều lượt (resume): FINDING — lượt sau vẽ đè file dùng chung.
- Empty/missing (artQuery & artPrompt rỗng): OK — artFor chặn trước, artCacheKey({}) ổn định.
- Credits trùng: OK — dedupeArtImages (history-revision.ts:359, history-meta.ts:79) khử theo title|url.
- Regression chuyện đời: OK — splitLong/storyboardPrompt chỉ dùng cho lịch sử; life-director chỉ import numberSentences/sentenceTimes; defaultEdl chuyen-doi không đọc shot.camera.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/HISTORY-FEWER-IMAGES.md (người duyệt rồi mới add). -->
- [major] pipeline/scene-grade.ts:87 — AC-2 không có hiệu lực ở chỗ quyết camera thật: với cảnh art, styleOverrideFor LUÔN lấy camera của EDL Film Editor; Film Editor (prompts/film-editor.ts:102 describeShot không gửi shot.camera) tự chọn hold/push_in/pan_right cho TỪNG shot (lich-su cameraMoves, channel-style.ts:86, zoom tới 1.12). Cảnh tranh 30s chia 5 phần → AI vẫn có thể cho phần 2 push_in, phần 3 pan_right; splitLong (storyboard.ts:155) chỉ đổi baseline defaultEdl, chỉ thắng khi Film Editor hỏng. Chuyển cảnh ink/smoke/dip_black giữa các phần cùng tranh cũng không bị chặn — status: fixed (01f4c82: lockStillArtGroups ép hold cho MỌI phần trong nhóm cùng khoá + cut giữa các phần, áp sau Film Editor/retention, history-render.ts:482)
- [major] src/lib/story/storyboard.ts:144 — giữ "pan" cho mọi phần: pan_right là x='(iw-iw/zoom)*on/frames' (scene-grade.ts:42), on đếm lại từ 0 ở MỖI scene.mp4 → cảnh tranh 30s pan chia 5 phần lia hết bề ngang trong ~6s rồi giật về mép trái 5 lần trên cùng một tranh — đúng thứ "rung/giật" chủ kênh chê, và không "lia rất chậm cùng hướng với phần trước". Cần hold cho phần chia, hoặc offset pan liên tục theo phần (i/parts) — status: fixed (01f4c82: stillCameraFor luôn hold)
- [major] pipeline/history-render.ts:174 — memo chỉ sống trong một process: lượt multipass 1 hết ngân sách giữa nhóm phần của khoá K (rất hay xảy ra vì mỗi khoá giờ 5–7 phần liền nhau) → các phần đã cất trỏ <dir>/art/K/art-ai.jpg; lượt 2 cảnh chưa dựng của K gọi drawArt lại → vẽ ảnh MỚI đè lên cùng file. Hậu quả: tốn thêm một lượt AI, ảnh đổi giữa chừng trong cùng một cảnh (phần 1–3 tranh cũ, 4–5 tranh mới), scene.json cũ ghi model/metadata không còn khớp file, artByScene/crew pre-render đọc file mới cho shot dựng từ ảnh cũ. Tương tự art-0.jpg Commons khi kết quả tìm đổi. Sửa: tái dùng file đã có (sidecar json theo khoá) hoặc tên file không đè — status: fixed (01f4c82: sidecar art.json, ảnh mất/JSON hỏng → null → tìm/vẽ lại; nhưng sinh finding mới về transient, xem dưới)
- [major] .devkit/reports/history-fewer-images.md:86 — không có bằng chứng Live: chưa dựng một video lịch sử thật (hay một đoạn) để đo số "tranh duy nhất" và xem camera các phần chia; mục tiêu 120–200 ảnh là ước lượng — status: wontfix(điều phối chấp nhận hoãn có điều kiện: sau merge chạy 1 video lịch sử thật, dán log "tranh duy nhất: N" và xác nhận camera phần chia đứng yên)
- [minor] pipeline/history-render.ts:356 — gộp minor: (a) artBreakdown vẫn đếm theo cảnh nên crew_jobs image-artist ghi "Vẽ N tranh" thổi phồng so với số lần vẽ thật (nên dùng uniqueArtCount/dedupe); (b) history-revision.ts:263 vòng QC sau cùng ghi chú cho cùng shot → cùng khoá → memo trả ảnh vòng trước, vòng sửa không vẽ lại; (c) storyboard.ts:92 prompt vẫn mời "push" cho cảnh tĩnh dù AC-2 cấm zoom cảnh art; (d) history-scene.ts:16-17 tham số dir của findArt/drawArt giờ bị realRenderers bỏ qua — status: fixed (a,c sửa; b xác minh khoá đổi theo note QC nên vòng sửa vẽ lại thật — chỉ còn trùng y hệt note mới dùng lại; d ghi nhận trong báo cáo)

- [major] pipeline/history-render.ts:175 — sidecar dùng CHUNG một art.json cho findArt và drawArt: Commons lỗi tạm thời ở cảnh A (khoá K) → findArtCached ném, không ghi; drawArtCached vẽ AI rồi writeArtCache(dir,[ảnh AI]) (:192) vào CÙNG art/K/art.json. Cảnh B cùng khoá (cùng lượt, vì memo find đã bị xoá) hoặc lượt sau: findArtCached đọc sidecar → trả [ảnh AI] như thể Commons tìm được → findArtOrTransient báo transientFailure=false → scene.json được CẤT vĩnh viễn với ảnh AI, Commons không bao giờ được thử lại. Phá đúng hợp đồng HISTORY-MULTIPASS round 3 (Commons lỗi tạm → không cất, lượt sau thử Commons trước) — lớp lỗi video #10000; báo cáo builder "lỗi tạm thời không ghi" không đúng cho nhánh này. Sửa: sidecar tách theo nguồn (vd art-found.json chỉ findArt ghi/đọc, art-drawn.json chỉ drawArt) + test: find ném → draw ghi → realRenderers mới find vẫn gọi pickArtwork — status: fixed (c4d96a6: art-found.json/art-drawn.json tách nguồn; test 2 process: pickArtwork gọi lại + transientFailure=true)
- [minor] pipeline/history-art-cache.ts:76 — gộp minor vòng 2: (a) TSDoc lockStillArtGroups nói "Phần ĐẦU giữ máy quay/chuyển cảnh AI" nhưng code ép camera hold cho CẢ phần đầu, chỉ giữ transitionIn — sửa doc thành "phần đầu giữ chuyển cảnh vào, mọi phần đều hold"; (b) pipeline/crew/revision.ts:479 patchEdl ở vòng sửa QC chạy SAU lockStillArtGroups và có thể đặt lại push_in/pan_right cho một phần trong nhóm (styleOverrideFor art luôn lấy camera EDL) — nên áp lại lockStillArtGroups sau mỗi patch — status: fixed (c4d96a6: TSDoc sửa; deps.lockStillArt áp sau mỗi patchEdl trước rerender, wire ở history-revision.ts:309, có test)

- [minor] pipeline/manual-history-render.ts:81 — luồng Xưởng xuất video (chỉnh tay/Trả lại) gọi runQcAndRevise không truyền lockStillArt (mặc định identity) và ownerPatch EDL cũng không qua lockStillArtGroups → vá AI ở luồng này vẫn có thể đặt push_in cho một phần trong nhóm cùng tranh; ít gặp, có chủ kênh duyệt — đề xuất wire cùng cách history-revision.ts ở task sau — status: open

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-06T15:36:13Z (6e26a6bb3d89bc3910ec479fbe707e195c7dd0bf..01f4c82c27aabfd65f5e4b1944030d907b3f9cb1)

File đổi:
- pipeline/history-art-cache.test.ts
- pipeline/history-art-cache.ts
- pipeline/history-art-sidecar.test.ts
- pipeline/history-art-sidecar.ts
- pipeline/history-render.test.ts
- pipeline/history-render.ts
- src/lib/crew/edl.ts
- src/lib/story/storyboard.test.ts
- src/lib/story/storyboard.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/history-art-cache.ts — lockStillArtGroups đúng gốc Major1 (ép ở EDL thật, nhóm theo khoá liền kề, cut giữa phần); uniqueArtImages OK; minor doc phần đầu
- reviewed: pipeline/history-art-cache.test.ts — phủ nhóm 4 phần/cảnh đơn/map; OK
- reviewed: pipeline/history-art-sidecar.ts — đọc/ghi/validate/stat file đúng, JSON hỏng hay ảnh mất → null → tìm/vẽ lại; OK tự thân
- reviewed: pipeline/history-art-sidecar.test.ts — phủ thiếu/hỏng/ảnh mất/rỗng; OK
- reviewed: pipeline/history-render.ts — sidecar đóng Major3 nhưng find/draw dùng chung art.json làm mất cờ transient (major mới :175 đọc / :192 ghi); lock áp đúng chỗ :482; artBreakdown dedupe OK
- reviewed: pipeline/history-render.test.ts — test lượt khác process + đếm image-artist; THIẾU ca Commons lỗi tạm → sidecar AI
- reviewed: src/lib/crew/edl.ts — chỉ export CAMERA_ZOOM_HOLD (hold renderer dùng hằng z=1.02, không zoom); chuyện đời không đổi
- reviewed: src/lib/story/storyboard.ts — stillCameraFor luôn hold, prompt bỏ mời push cho art/card; schema không đổi
- reviewed: src/lib/story/storyboard.test.ts — cập nhật ca pan → hold; OK
- Ghi chú: re-check không chạy bộ test (việc của dk-verifier); clean-scan vòng 1 xanh.

## Re-check 2026-12-06T15:53:13Z (01f4c82c27aabfd65f5e4b1944030d907b3f9cb1..c4d96a6a216c3b906542c8d768987b6867b05425)

File đổi:
- pipeline/crew/revision.test.ts
- pipeline/crew/revision.ts
- pipeline/history-art-cache.ts
- pipeline/history-art-sidecar.test.ts
- pipeline/history-art-sidecar.ts
- pipeline/history-render.test.ts
- pipeline/history-render.ts
- pipeline/history-revision.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/history-art-sidecar.ts — tách sidecar theo nguồn found/drawn, đọc/ghi chỉ đúng nguồn; đóng major transient
- reviewed: pipeline/history-art-sidecar.test.ts — phủ hai nguồn độc lập; OK
- reviewed: pipeline/history-render.ts — find đọc/ghi "found", draw đọc/ghi "drawn"; Commons lỗi tạm → không có found → lượt/cảnh sau gọi lại pickArtwork, transient giữ nguyên; OK
- reviewed: pipeline/history-render.test.ts — ca 2 process Commons lỗi tạm → pickArtwork gọi lại + transientFailure=true; đúng kịch bản tái hiện vòng 2
- reviewed: pipeline/history-art-cache.ts — chỉ sửa TSDoc lockStillArtGroups, giờ khớp code
- reviewed: pipeline/crew/revision.ts — deps.lockStillArt (mặc định identity, gộp qua {...DEFAULT_DEPS,...o.deps}) áp sau patchEdl trước rerender; kênh chuyện đời không đổi
- reviewed: pipeline/crew/revision.test.ts — ca lockStillArt áp trên EDL đã vá trước rerender; OK
- reviewed: pipeline/history-revision.ts — wire lockStillArtGroups với Shot[] render (có artQuery/artPrompt); OK
- Ghi chú: re-check không chạy bộ test (việc của dk-verifier); Live (major 4) wontfix hoãn có điều kiện sau merge.

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
