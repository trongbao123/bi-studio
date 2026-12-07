# Review Evidence — VIEW-ENGINE-2

- review_version: 2
- branch: feat-VIEW-ENGINE-2
- commit_reviewed: 53265ba0d907c46cb9c09375a9a6c449c0e6527f
- created_at: 2026-12-07T17:24:44Z
- reviewer: dk-reviewer (Claude Opus, agent review độc lập)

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
| Correctness | 2 major, 3 minor | release.ts: restoreImages/packPlanCache/unpackPlanCache/savePlanCache/restorePlanCache; render.ts: choosePacingVersion/planLifeScenes/matchImagesToPlan + luồng renderVideo 1597–1660, 1807–1816, 1832–1855; life-director.ts: lifePlanTag/lifePacingVersion/denseImageCount/lifeImageCap/pacingRegions/densifyOpening/lifeScenesFromDirection; daily.ts: renderQueuedVideo/renderQueue; caller renderVideo: redo-episode.ts:37, render.ts:404/2103/2147. Đo thật bằng vitest tạm (đã xoá): 3600 s v1=57 ảnh đuôi TB 75 s/max 110 s → v2=48 ảnh đuôi TB 176 s/max 224 s |
| Security | 1 minor | unpackPlanCache lọc tên phẳng đúng (tuyệt đối/../thư mục con bị loại, tên bắt đầu '-' không lọt vì regex có tiền tố); KHÔNG kiểm loại member → symlink/hardlink tên long-plan.tag lọt. Nguồn tar = release của chính repo nên rủi ro thấp |
| Performance | sạch | thêm 1 tar vài KB/lượt + 1 lần gh download; densify O(slot×bậc); denseImageCount reduce 2 bậc |
| Clean Code | 1 minor | đã soi 14 symbol mới/sửa (liệt kê ở Correctness); tên qua test 3 câu hỏi trừ densifyOpening (v2 làm dày tới phút 10, không còn là 'opening') |
| Dependency | n/a — không thêm package; dùng tar/gh có sẵn trên runner | — |
| Pattern vetting | sạch | khuôn saveTts/restoreTts (release.ts:146–173) đã chạy thật; bản mới còn chặt hơn (lọc member, cwd) |
| Engineering judgment | 1 major | bảng nhịp theo phiên bản hợp lý; nhưng mốc 'trần hiện tại = n' trong brief sai (trần cũ thật = LIFE_MAX_IMAGES 80, số ảnh thật ≈ n + ~9) → xem finding life-director.ts:77 |
| Distributed architecture | 1 major | 2 workflow (daily.yml, render.yml) + GitHub Release + cache Actions dùng chung trạng thái video: thứ tự savePlanCache trước khi ảnh trên release được thay → finding render.ts:1816 |
| Kiến trúc DI & control flow | sạch | không ternary lồng (render.ts:1810/1815 ternary đơn); lifePacingVersion/lifePlanTag/lifeImageCap thuần, input object; choosePacingVersion I/O ở render.ts gọi policy thuần; renderQueuedVideo nhận renderLocally qua tham số mặc định (repo không NestJS) |
| Tuân bảng quy tắc (rule id) | clean-scan 0 blocking/0 cảnh báo | clean-scan --branch: 'Kết quả: 0 blocking · 0 cảnh báo'. RV-POLICY-IN-ADAPTER: OK (quyết định nhịp ở life-director.ts:51). RV-POLICY-SHAPE: OK. RV-REUSE: OK (khuôn tar tái dùng; regex long-img lặp ở render.ts:369 — minor không tính). RV-OVERENGINEER: OK. RV-NAME-MEANING: src/lib/story/life-director.ts:219 densifyOpening (minor). RV-TEST-QUALITY: pipeline/life-image-plan.test.ts:84 test khoá hành vi -k sai giả định; src/lib/story/life-director.test.ts:180 chỉ kiểm ≤ cap, không kiểm đuôi. RV-SECURITY: pipeline/release.ts:208 (minor symlink). RV-PERF: OK. RV-EDGE-CASES: .devkit/edge-cases/VIEW-ENGINE-2.md:13 bảng trống |
| Tests | thiếu | có: AC-1/2/5 bằng tar thật trong thư mục tạm, biên 119/120/121, 599/600/601, AC-6 3 case. Thiếu: release fresh=false giữ ảnh cũ, đuôi video 60 phút, -k với nhãn cũ |
| Live | chưa chạy — major | không có lượt render.yml/daily thật nào chứng minh khôi phục qua máy khác; chỉ test vitest. Cần: gh workflow run render.yml --ref feat-VIEW-ENGINE-2 -f video_id=<video chuyện đời test> 2 lần, xoá cache render-<id>-* giữa 2 lượt, log phải có 'Khôi phục kế hoạch cảnh từ release' và KHÔNG có 'Đổi cách chia cảnh' |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

- .devkit/edge-cases/VIEW-ENGINE-2.md: bảng Cases TRỐNG (chỉ có template) → không có gì để đối chiếu; reviewer tự dựng từ taxonomy:
  - State transition: release fresh=false (video đã lên YouTube, render lại) + đổi tag giữa chừng → KHÔNG xử lý (finding major render.ts:1816).
  - Boundary: thời lượng 3600 s (biến thể 60 phút, một nửa số video) → đuôi 176 s/ảnh, KHÔNG test (finding major life-director.ts:77).
  - Stale state: thư mục local có nhãn nhưng không có ảnh + release có ảnh theo nhãn khác → -k giữ nhãn cũ (minor).
  - Legacy data: release cũ không có plan-cache.tar → xoá + vẽ lại như trước (brief chấp nhận; ghi nhận).
  - Untrusted input: member tar là symlink → không lọc (minor).

<!-- có .devkit/edge-cases/VIEW-ENGINE-2.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/VIEW-ENGINE-2.md (người duyệt rồi mới add). -->
- [major] pipeline/render.ts:1816 — video đã lên YouTube (ensureRelease fresh=false, render.ts:1609, release cũ GIỮ long-img-0..N) được render lại sau khi sửa truyện: editTag đổi → matchImagesToPlan xoá ảnh local, rồi savePlanCache đẩy nhãn MỚI lên release trước khi vẽ ảnh nào; job dừng ở ảnh k (hết quota/ngân sách), cache mất → restoreImages (release.ts:130–132) tải ảnh mới 0..k + ảnh CŨ k+1..N + nhãn mới → matchImagesToPlan thấy nhãn khớp, giữ hết → ảnh k+1..N là cảnh của truyện cũ, lên video im lặng. Trước bản sửa: thiếu nhãn → xoá hết → đúng (dù tốn). Sửa: khi matchImagesToPlan xoá vì đổi nhãn thì xoá cả long-img-* trên release (asset id trong videos.assets) trước savePlanCache, hoặc gói kèm danh sách ảnh hợp lệ trong plan-cache.tar — ghi chú: 6d82370: purgeStalePlanAssets trước upload nhãn ở lượt đổi kế hoạch; lỗ còn lại ở nhánh xoá lỗi → finding mới release.ts:250 — status: fixed
- [major] src/lib/story/life-director.ts:77 — lifeImageCap v2 lấy round(giây/75) làm trần, nhưng trần cũ thật là LIFE_MAX_IMAGES (80) và số ảnh thật ≈ n + ảnh dày mở đầu. Đo (cảnh đạo diễn đều, n cảnh): 3600 s (biến thể 60 phút, lifeLengthVariant) v1 = 57 ảnh, đuôi sau phút 10 TB 75 s/ảnh, max 110 s; v2 = 48 ảnh, đuôi TB 176 s, max 224 s — 50 phút cuối thưa gấp 2,3 lần, vỡ bất biến LIFE_SCENE_MAX_SECONDS = 120; 1500 s: v2 còn 1 ảnh phủ ~900 s. AC-4 'không tăng' bị hiểu thành 'giảm 16% và dồn hết về 10 phút đầu' — chưa ai quyết. Sửa: trần v2 = số ảnh v1 thật của cùng kế hoạch (hoặc max(round(giây/75) + số ảnh dày thêm, …) ≤ 80) + test đuôi ≤ LIFE_SCENE_MAX_SECONDS cho 3600/5400 s; hoặc chủ kênh chốt đánh đổi và brief ghi rõ — ghi chú: fee319d: lifeSceneTarget + trần 80; đo lại cảnh đều 3600 s đuôi TB 75 s/max 79 s, 5760 s TB 110 s/max 116 s; số ảnh tăng → finding minor mới — status: fixed
- [major] .devkit/edge-cases/VIEW-ENGINE-2.md:13 — bảng Cases của task DEEP để trống (chỉ template) nên hai ca major trên không ai liệt kê/test; điền ít nhất: fresh=false + đổi nhãn, thời lượng 3600/5400 s, nhãn local cũ + ảnh release, release không có tar, member symlink — ghi chú: 8fa7a95 + 411c8d6: 16 hàng, có fresh=false, xoá lỗi, nhãn cũ, symlink, 1500/3600/5760 s — status: fixed
- [major] .devkit/reviews/VIEW-ENGINE-2.md:1 — Live: không có bằng chứng chạy thật trên Actions/Release (chỉ vitest). Cần một cặp lượt render.yml thật trên nhánh với cache bị xoá ở giữa, dán log — ghi chú: Live thật: render.yml ref feat-VIEW-ENGINE-2, video 7. Lượt 1 run 47889728835 đẩy plan-cache.tar + 8 ảnh rồi huỷ, không lưu cache render-7-*. Lượt 2 run 47911805383 (máy mới, không cache) — reviewer tự chạy `gh run view 47911805383 --log | grep -E "Lấy lại|Khôi phục kế hoạch|Đổi cách chia|Đã lưu kế hoạch"`: 'Khôi phục kế hoạch cảnh từ release', 'Lấy lại 8 ảnh có sẵn từ release — không vẽ lại', 'Lấy lại 1206 file giọng đã đọc từ release', 'Đã lưu kế hoạch cảnh vào release'; KHÔNG có 'Đổi cách chia cảnh'. Cả 2 run headBranch=feat-VIEW-ENGINE-2, conclusion=cancelled (huỷ chủ động) — status: fixed
- [minor] pipeline/release.ts:208 — `-k` giữ nhãn local cũ dù restorePlanCache chỉ chạy khi local KHÔNG có ảnh (render.ts:1599): cache daily có content.tag/long-plan.tag của truyện C1 (chưa vẽ ảnh) còn release có ảnh + tar của C2 (render.yml vẽ sau khi sửa truyện) → giữ nhãn C1 → khối 'truyện đã sửa' xoá life-director/hook-line/voice-script vừa khôi phục, long-plan.tag C1 ≠ nhãn mới → xoá toàn bộ ảnh vừa tải. Test life-image-plan.test.ts:84 khoá giả định 'cache Actions mới hơn' — sai ở nhánh này. Sửa: ghi đè (bỏ -k) cho long-plan.tag/content.tag khi khôi phục cùng ảnh — ghi chú: 6d82370: bỏ -k, test đổi kỳ vọng ghi đè — status: fixed
- [minor] pipeline/release.ts:184 — bộ lọc chỉ xét tên; member symlink/hardlink tên `long-plan.tag` vẫn được giải, sau đó writeFile (render.ts:387) ghi theo symlink ra ngoài dir. Nguồn tar là release của chính repo → hardening: `tar -tvf` loại dòng không bắt đầu bằng '-' hoặc lstat sau giải nén — ghi chú: 6d82370: regularMembers đọc tar -tvf, chỉ dòng '-' — status: fixed
- [minor] src/lib/story/life-director.ts:219 — densifyOpening với LIFE_IMAGE_PACING[2] làm dày tới giây 600, không còn là 'opening'; đổi tên `densifyByPacing` (giữ alias nếu cần). Gộp: plan-cache.tar không chứa long-scenes-*.json (nhánh split khi đạo diễn lỗi) → prompt cảnh chưa vẽ bị AI viết lại sau khi mất cache (ảnh đã vẽ vẫn giữ vì nhãn không đổi, chỉ lệch phong cách); lượt daily đầu sau merge không có cache render-daily-* → video dở có release không tar (tạo trước bản sửa) dựng tại chỗ vẫn xoá+vẽ lại như cũ (brief chấp nhận) — ghi chú: 22d9cbd đổi tên densifyByPacing; 6d82370 gói long-scenes-*.json; ý daily đầu sau merge giữ nguyên — brief chấp nhận — status: fixed

- [major] pipeline/release.ts:250 — lỗ của bản sửa: purgeStalePlanAssets chỉ chạy ở lượt mà matchImagesToPlan trả planChanged=true. Lượt 1: đổi nhãn → DELETE asset lỗi (500) → savePlanCache ném, render.ts:1819 chỉ cảnh báo và đi tiếp → vẽ ảnh 0..k (upload thay cùng tên), release còn nhãn CŨ + ảnh mới 0..k + ảnh cũ k+1..N (tới đây vẫn an toàn vì nhãn cũ ≠ nhãn mới). Lượt 2 CÒN cache: long-plan.tag local = nhãn mới → planChanged=false → KHÔNG purge → upload nhãn MỚI → release: nhãn mới + ảnh cũ k+1..N. Lượt 3 mất cache (máy khác/daily↔render.yml) → khôi phục → nhãn khớp → ảnh k+1..N truyện cũ lên video im lặng — đúng kịch bản major cũ; edge case 12 ghi 'render tiếp bằng cache' nhưng không ai kiểm lượt 2. Docstring release.ts:219 ('nhãn mới không được lên release khi release còn ảnh của kế hoạch cũ') bị vỡ. Sửa gợi ý: xoá lỗi thì ghi dấu chờ dọn bền (vd file `plan-purge.pending` trong dir, xoá khi purge xong; savePlanCache purge khi planChanged HOẶC có dấu), hoặc quyết định purge theo trạng thái release (nhãn trong plan-cache.tar trên release ≠ nhãn local) thay vì cờ của riêng lượt này; thêm test 2 lượt (xoá lỗi rồi lượt sau có cache) — ghi chú: 9e2cb48: quyết định dọn dựa trên nhãn trong plan-cache.tar trên release so với nhãn local, mỗi lượt; xoá lỗi/tải gói lỗi → ném, không đẩy nhãn; test hai lượt release.test.ts:90 — status: fixed
- [minor] pipeline/release.ts:235 — purgeStalePlanAssets đọc assets rồi ghi đè TOÀN BỘ `videos.assets` bằng bản lọc từ ảnh chụp lúc đọc; asset nào được uploadAsset (ghép `||` nguyên tử) ghi vào giữa hai lệnh sẽ mất khỏi DB (lần upload sau cùng tên không DELETE được bản cũ → asset trùng tên trên release). Hiện trong một lượt không có upload song song ở điểm gọi, nên chỉ hardening: dùng `assets - ARRAY[...]::text[]` trong SQL — ghi chú: 9e2cb48: `assets - ARRAY[...]::text[]` — status: fixed
- [minor] src/lib/story/life-director.ts:80 — v2 làm tăng tổng ảnh đáng kể ở biến thể 60 phút: đo cảnh đều 3600 s v1 = 56 ảnh → v2 = 70 (+14, ~+25% lượt gpt-image/video), cảnh không đều 55 → 73; 5400/5760 s không tăng (chạm trần 80). Brief AC-4/§5/§7 (design:23,54,91) vẫn ghi 'tổng ảnh không tăng / ≤ n' — mâu thuẫn với code. Chủ chấp nhận 'tăng vài ảnh'; +14/video không phải 'vài' → agent chính xác nhận con số với chủ và sửa AC-4 cho khớp. Kèm: đuôi ≤ 120 s chỉ đúng với cảnh đều; cảnh dài/ngắn xen kẽ 5400 s đuôi max 132 s, 5760 s max 165 s (v1 cùng ca 118/145 s) — test edge case 8 chỉ dùng fixture đều — lý do: chủ kênh giữ nhịp v2; brief AC-4/Performance ghi số đo thật 60 phút 56→70, 90 phút chạm trần 80 — 1dc142c — status: wontfix(chủ kênh giữ nhịp v2, brief AC-4 ghi số đo thật)

- [minor] pipeline/release.ts:269 — còn lại (dk-debugger cũng nêu): quyết định dọn chỉ thấy asset có trong `videos.assets`. Asset có trên Release mà DB không biết (upload thành công rồi ghi DB lỗi; uploadAsset sau đó POST trùng tên bị 422 nên ảnh cũ ở lại) sẽ không được dọn, rồi bị restoreImages tải về dưới nhãn mới → sai cảnh. Xác suất thấp (cần lỗi DB đúng sau upload), không chặn; nếu xảy ra thật thì ghi danh sách ảnh hợp lệ vào plan-cache.tar thay vì vá tiếp. Kèm: release cũ không có gói nhưng có ảnh (video dở trước merge, fresh=false) bị dọn hết ở lượt đầu rồi upload lại dần trong vòng vẽ (hook image gọi cả với ảnh có sẵn, render.ts:787/1036) — job chết giữa đó + mất cache thì vẽ lại; an toàn về đúng cảnh — status: open

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-07T17:48:09Z (5ae35acf72ddc3584bb302487e22627223b27292..030c474a7f61af8a0a303f529240a816fa1d4248)

File đổi:
- pipeline/life-image-plan.test.ts
- pipeline/release.test.ts
- pipeline/release.ts
- pipeline/render.ts
- src/lib/story/life-director.test.ts
- src/lib/story/life-director.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/release.ts — purge/ghi đè/regularMembers/long-scenes đúng ở lượt đổi nhãn; còn major lỗ purge lỗi + lượt sau có cache (release.ts:250), minor ghi đè assets không nguyên tử (release.ts:235)
- reviewed: pipeline/render.ts — matchImagesToPlan trả planChanged, targetScenes = lifeSceneTarget, trần LIFE_MAX_IMAGES; catch cảnh báo ở :1819 là chỗ mở ra lỗ purge (xem finding release.ts:250)
- reviewed: src/lib/story/life-director.ts — lifeSceneTarget v1 = công thức n cũ (video dở không đổi số cảnh), v2 đuôi ~75 s; đo lại 1500/3600/5400/5760 s; minor tăng ảnh 60 phút + AC-4 lệch
- reviewed: pipeline/release.test.ts — phủ purge trước upload, không xoá long.mp4/tts, xoá lỗi không đẩy nhãn; THIẾU ca lượt sau có cache sau khi xoá lỗi
- reviewed: pipeline/life-image-plan.test.ts — kỳ vọng ghi đè đúng, member hardlink/symlink bị bỏ, long-scenes trong gói
- reviewed: src/lib/story/life-director.test.ts — biên 1500/3600/5760 s với cảnh đều; chưa có cảnh không đều
- Phép đo vòng 2: vitest tạm (đã xoá) với cảnh đều / dài-ngắn xen kẽ / đạo diễn chia dư: 1500 s v1 28 → v2 44 ảnh; 3600 s 56 → 70, đuôi TB 75 s max 79–115 s; 5400 s 80 → 76–80, đuôi max 109–145 s; 5760 s 80 → 78–80, đuôi max 116–165 s; 0–600 s v2 ≤ 25 s ở mọi ca
- Live: NOT RUN — agent chính chạy render.yml thật trên nhánh sau khi hết major (finding Live vẫn open)

## Re-check 2026-12-07T18:14:34Z (030c474a7f61af8a0a303f529240a816fa1d4248..45932bb3fad22127d7a88efdf59e7d6f803696b6)

File đổi:
- pipeline/release.test.ts
- pipeline/release.ts
- pipeline/render.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/release.ts — savePlanCache mỗi lượt so nhãn release (readReleasePlanTag, tải gói vào mkdtemp, -xO chỉ đọc long-plan.tag) với nhãn local; khác/không có nhãn → purge rồi mới upload; tải lỗi/xoá lỗi → ném trước upload. Đã thử lại kịch bản vòng 2: lượt 1 xoá 500 → ném, release giữ nhãn cũ; lượt 2 còn cache → nhãn release cũ ≠ local → dọn lại → đóng. Thêm: purge xoá một phần rồi lỗi → DB còn id đã xoá → lượt sau DELETE 404 được chấp nhận (ok); release fresh=true → assets {} → bỏ qua (ok); ảnh mới 0..k bị dọn cùng ở lượt retry nhưng được upload lại trong vòng vẽ (ok, chỉ tốn upload). Gỡ khoá SQL nguyên tử đúng. Còn minor DB/Release lệch (release.ts:269)
- reviewed: pipeline/render.ts — chỉ bỏ cờ planChanged ở :1818–1819; catch cảnh báo giờ an toàn vì nhãn không lên khi dọn lỗi và lượt sau tự so lại
- reviewed: pipeline/release.test.ts — 6 ca: khác nhãn dọn trước upload, không xoá long.mp4/tts, xoá lỗi không đẩy, hai lượt lỗi→còn cache, release chưa có gói, trùng nhãn không đụng ảnh, SQL `- ARRAY[`; phủ đủ kịch bản vòng 2
- Live: NOT RUN — chờ merge gate (agent chính chạy render.yml thật trên nhánh trước merge)

## Re-check 2026-12-07T21:00:34Z (45932bb3fad22127d7a88efdf59e7d6f803696b6..53265ba0d907c46cb9c09375a9a6c449c0e6527f)

File đổi:
- kaggle/acestep/run.py
- kaggle/acestep/test_run.py
- pipeline/crew/analyst-job.test.ts
- pipeline/crew/analyst-job.ts
- pipeline/daily.ts
- pipeline/history-audio.test.ts
- pipeline/history-audio.ts
- pipeline/history-render.ts
- pipeline/history-revision.ts
- pipeline/history-transitions.ts
- pipeline/kaggle.ts
- pipeline/life-score.test.ts
- pipeline/life-score.ts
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
- pipeline/render.ts
- pipeline/render-liveness.test.ts
- pipeline/render-liveness.ts
- pipeline/sfx-release.ts
- src/app/studio/analytics/analyst-report.test.ts
- src/app/studio/analytics/analyst-report.ts
- src/app/studio/music/actions.ts
- src/app/studio/music/decide-form.tsx
- src/app/studio/music/music.test.ts
- src/app/studio/music/page.tsx
- src/app/studio/shell.test.ts
- src/lib/ai/gemini-video.test.ts
- src/lib/crew/analyst.test.ts
- src/lib/crew/analyst.ts
- src/lib/music-library.test.ts
- src/lib/music-library.ts
- src/lib/story/editor.ts
- src/lib/story/paragraphs.ts
- src/lib/studio/navigation.test.ts
- src/lib/studio/navigation.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: kaggle/acestep/run.py — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- kaggle/acestep/run.py` rỗng
- reviewed: kaggle/acestep/test_run.py — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- kaggle/acestep/test_run.py` rỗng
- reviewed: pipeline/crew/analyst-job.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/crew/analyst-job.test.ts` rỗng
- reviewed: pipeline/crew/analyst-job.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/crew/analyst-job.ts` rỗng
- reviewed: pipeline/history-audio.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/history-audio.test.ts` rỗng
- reviewed: pipeline/history-audio.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/history-audio.ts` rỗng
- reviewed: pipeline/history-render.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/history-render.ts` rỗng
- reviewed: pipeline/history-revision.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/history-revision.ts` rỗng
- reviewed: pipeline/history-transitions.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/history-transitions.ts` rỗng
- reviewed: pipeline/kaggle.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/kaggle.ts` rỗng
- reviewed: pipeline/life-score.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/life-score.test.ts` rỗng
- reviewed: pipeline/life-score.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/life-score.ts` rỗng
- reviewed: pipeline/manual-history-render.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/manual-history-render.test.ts` rỗng
- reviewed: pipeline/manual-history-render.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/manual-history-render.ts` rỗng
- reviewed: pipeline/manual-life-render.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/manual-life-render.test.ts` rỗng
- reviewed: pipeline/manual-life-render.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/manual-life-render.ts` rỗng
- reviewed: pipeline/manual-render.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/manual-render.ts` rỗng
- reviewed: pipeline/music-generate.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/music-generate.test.ts` rỗng
- reviewed: pipeline/music-generate.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/music-generate.ts` rỗng
- reviewed: pipeline/music-tracks.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/music-tracks.test.ts` rỗng
- reviewed: pipeline/music-tracks.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/music-tracks.ts` rỗng
- reviewed: pipeline/release-gate.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/release-gate.ts` rỗng
- reviewed: pipeline/render-liveness.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/render-liveness.test.ts` rỗng
- reviewed: pipeline/render-liveness.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/render-liveness.ts` rỗng
- reviewed: pipeline/sfx-release.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- pipeline/sfx-release.ts` rỗng
- reviewed: src/app/studio/analytics/analyst-report.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/analytics/analyst-report.test.ts` rỗng
- reviewed: src/app/studio/analytics/analyst-report.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/analytics/analyst-report.ts` rỗng
- reviewed: src/app/studio/music/actions.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/music/actions.ts` rỗng
- reviewed: src/app/studio/music/decide-form.tsx — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/music/decide-form.tsx` rỗng
- reviewed: src/app/studio/music/music.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/music/music.test.ts` rỗng
- reviewed: src/app/studio/music/page.tsx — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/music/page.tsx` rỗng
- reviewed: src/app/studio/shell.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/app/studio/shell.test.ts` rỗng
- reviewed: src/lib/ai/gemini-video.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/ai/gemini-video.test.ts` rỗng
- reviewed: src/lib/crew/analyst.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/crew/analyst.test.ts` rỗng
- reviewed: src/lib/crew/analyst.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/crew/analyst.ts` rỗng
- reviewed: src/lib/music-library.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/music-library.test.ts` rỗng
- reviewed: src/lib/music-library.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/music-library.ts` rỗng
- reviewed: src/lib/story/editor.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/story/editor.ts` rỗng
- reviewed: src/lib/story/paragraphs.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/story/paragraphs.ts` rỗng
- reviewed: src/lib/studio/navigation.test.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/studio/navigation.test.ts` rỗng
- reviewed: src/lib/studio/navigation.ts — chỉ đến từ main (ANALYST-LEARN/MUSIC-AI, đã có reviewer khác approved); `git diff main 53265ba -- src/lib/studio/navigation.ts` rỗng
- reviewed: pipeline/render.ts — hai bên cùng sửa, git tự gộp: `git diff main 53265ba` trùng khớp tập dòng +/- với diff gốc của nhánh (373ac80..45932bb, so md5 sorted) ⇒ không mất dòng nào của main (music AI: approvedTracksByMood/renderLifeScore/lifeMusicCredit) và nhánh còn nguyên (choosePacingVersion, lifeSceneTarget, savePlanCache, LIFE_CLAIM_DEFERRED); hai phần không chạm cùng luồng
- reviewed: pipeline/daily.ts — như trên: còn warmMusicLibrary (main) + renderQueuedVideo/LIFE_CLAIM_DEFERRED (nhánh); không giao nhau
- reviewed: .github/workflows/daily.yml — còn AI_MUSIC (main) + khoá render-daily-* (nhánh)
- Đã chạy: pnpm exec vitest run pipeline/daily.test.ts pipeline/render-dispatch.test.ts pipeline/life-budget.test.ts pipeline/release.test.ts pipeline/life-image-plan.test.ts pipeline/music-tracks.test.ts pipeline/life-score.test.ts → 7 file, 131 test passed
- Định dạng finding: chuyển ghi chú sau status vào đoạn kịch bản, status đứng cuối dòng; `review_findings.py check-findings` rc=0

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
