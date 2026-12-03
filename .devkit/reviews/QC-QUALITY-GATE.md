# Review Evidence — QC-QUALITY-GATE

- review_version: 2
- branch: fix-QC-QUALITY-GATE
- commit_reviewed: 0acb7b07223904f9246f269ec79ff2c62a04f916
- created_at: 2026-12-03T10:09:27Z
- reviewer: motion_qc (độc lập với tác giả phần dựng/cổng đăng), root (kiểm tra chéo detector, xác thực AI, editorialFloor)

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
| Correctness | Đã kiểm trong phạm vi QC | Quyết định dùng kết quả trên đúng bitstream, điểm thấp nhất từng cửa sổ, đủ coverage và cùng asset ID. Bản gộp không thể bị worker dựng nhầm thành chương cuối. |
| Security | Đạt | Đường duyệt kiểm auth, claim theo asset ID; upload YouTube và Short kiểm lại. fb-test-post chỉ tạo draft. |
| Performance | Đạt có giới hạn | Đọc toàn file, giải mã hình một lượt cho bộ dò; ba chỉ số cadence, black, loop có mốc. revision giới hạn 2 proxy song song. |
| Clean Code | Đối chiếu hàm nghiệp vụ | qc-score:decide và publish-evidence:passesPublicationReview dùng guard; compileSeries đọc asset đã chọn. Mẫu /Users/backup/... vắng mặt, dùng đặc tính contract do chủ repo nêu. |
| Dependency | Không thêm package | Dùng FFmpeg, Drizzle, Gemini CLI, GitHub Release sẵn có. |
| Pattern vetting | Đạt | qc-provenance:bindExportQc chỉ dùng cho file đã QC, hàm trả lại approval không tự điền missing evidence. |
| Engineering judgment | Đạt trong phạm vi | Bộ dò lặp ngắn so độ sáng trên mẫu 4Hz, freeze xử lý khung tĩnh. Nhịp/chuyển cảnh liên quan nội dung được review bởi AI. |
| Distributed architecture | Kiểm release/worker/YouTube | QC lưu id artifact, backfill Short download chính artifact trước khi đăng, lịch sử giữ revision trước. Chi phí review lại khi dữ liệu đã đổi được chấp nhận. |
| Kiến trúc DI & control flow | Đạt | Luồng production xử lý I/O ở pipeline; quyết định QC và publication kiểm bằng policy thuần. Hợp đồng truyền dependency hiện hữu được giữ. |
| Tuân bảng quy tắc (rule id) | 0 blocking, 2 nhóm cảnh báo | clean-scan.sh --branch: 0 blocking, cảnh báo boolean optional, kiểu tham số inline/constant. RV-POLICY-IN-ADAPTER OK, RV-POLICY-SHAPE OK, RV-REUSE OK, RV-OVERENGINEER OK, RV-NAME-MEANING OK, RV-TEST-QUALITY OK, RV-SECURITY OK, RV-PERF OK, RV-EDGE-CASES OK. |
| Tests | Regression theo mô-đun | 71 test revision, score, Gemini ở lượt thêm floor. 63 test QC máy/export/proxy và Gemini ở lượt đầu. tsc --noEmit --incremental false không có lỗi tại 18f2046. Bộ toàn cục do verifier chạy riêng. |
| Live | Đã xử lý MP4 thật | pipeline/qc-machine-export.test.ts tạo MP4 24fps bằng H.264, máy đo phát hiện phát lặp 2–6s và freeze 5.96–8s; mẫu contact sheet #10000 xác nhận khung thẻ đen và các đoạn bản đồ tĩnh. Chưa lấy mẫu đối chứng mô hình thật trên toàn bộ bản dựng mới. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/QC-QUALITY-GATE.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

- Kiểm đổi asset sau duyệt, QC thiếu trường, Gemini không chấm, lỗi kỹ thuật có mốc, bài chấm cao che đoạn pacing kém, bản gộp bị trả lại và terrain hết dữ liệu độ cao.
- Bản gộp chờ cán bộ sản xuất sửa chương nguồn; lệnh render một chương riêng bị chặn. Giới hạn này phải báo khi bàn giao.
- Dự toán thời gian terrain vẫn có thể từ chối cảnh vượt ngân sách; yêu cầu 3D không được hạ xuống 2D và ghi như đã đạt.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/QC-QUALITY-GATE.md (người duyệt rồi mới add). -->

- [major] pipeline/compile.ts:223 — Bản gộp từng tải long.mp4 cố định sau khi chương đã có owner revision; nay dùng downloadReleaseAsset trên id hiện hành — status: fixed
- [major] pipeline/render.ts:1455 — Worker có thể lên bản gộp từ riêng chương cuối; guard giữ đúng membership và trả lý do cần sửa nguồn — status: fixed
- [major] pipeline/crew/revision.ts:267 — Điểm trung bình từng cho phép một cửa sổ dựng yếu qua; round và cổng xuất bản đều kiểm điểm sàn ba tiêu chí theo từng cửa sổ — status: fixed
- [major] pipeline/crew/revision.ts:164 — Review cùng lúc toàn bộ proxy bản dài có thể làm cạn tài nguyên; giới hạn hai cửa sổ và ghi loại lỗi khi bỏ lỡ cửa sổ — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-03T10:18:38Z (95439679563e63996b453f318bcb3c0d87401b96..0acb7b07223904f9246f269ec79ff2c62a04f916)

File đổi:
- pipeline/history-render.ts
- pipeline/scene-terrain.test.ts
- pipeline/scene-terrain.ts
- src/lib/scene3d/terrain/build-scene.ts
- src/lib/scene3d/terrain/entry.ts

Đã soát:

- reviewed: pipeline/history-render.ts — Bộ dựng thật xác minh ngân sách và tọa độ sau geocode, trước khi dựng cảnh.
- reviewed: pipeline/scene-terrain.test.ts — Có phản chứng tắt engine, thiếu geocode và thời lượng vượt ngân sách.
- reviewed: pipeline/scene-terrain.ts — validateTerrainPlan yêu cầu tọa độ thật và ít nhất hai điểm riêng biệt, trả lỗi sớm khi vượt tổng ngân sách. Lỗi giữa lúc dựng tiếp tục chặn cảnh.
- reviewed: src/lib/scene3d/terrain/build-scene.ts — Shader dùng độ cao lấy từ mesh theo đúng đơn vị mét. Renderer SwiftShader đã xuất đường đồng mức trên cảnh Tam Điệp.
- reviewed: src/lib/scene3d/terrain/entry.ts — Caption dùng đầu và cuối route thực, vẽ lên frame sau scene để thấy trong MP4. Đã xem frame trích trực tiếp, đọc được “Tam Điệp → Thăng Long”.

Verifier ghi nhận 1922 test qua và 2 test cấu hình skip. Render Chrome SwiftShader dài 125 frame tại 960×540. Commit 0acb7b0 chỉ thêm design, edge cases và log hồi quy.

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
