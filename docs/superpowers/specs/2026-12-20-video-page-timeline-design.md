# Trang video kiểu dòng thời gian — thiết kế (20/12/2026)

## Vì sao
Chủ kênh mở `/videos/10100` và nói: "quả ui này tao chịu ấy éo hiểu luôn". Trang hiện là sơ đồ nút nối dây "Xưởng phim" (`src/components/flow/flow-studio.tsx`) chiếm gần hết màn hình; việc thật (duyệt, trả về, lịch, xem video) dồn thành dải nhỏ. Chủ kênh muốn giao diện đẹp, dễ dùng, theo những sản phẩm đã được kiểm chứng.

Điều chủ kênh cần khi mở trang một video (nguyên văn): "coi từng đoạn video ra tới đâu từng khung hình đoạn ra sao truyện viết như nào tiến độ ra sao đang chạy ở bước nào".

## Mục tiêu
1. Mở trang là thấy ngay video đang ở **bước nào** (Viết truyện → Vẽ ảnh → Đọc giọng → Ghép video → Kiểm tra → Duyệt & đăng) và tiến độ bước đó ("đoạn 168/272 · còn ~38 phút"), tự cập nhật không cần tải lại.
2. **Trình phát to ở giữa** phát bản đã dựng (khi có).
3. **Dải đoạn ngang theo thời gian** (kiểu CapCut): mỗi đoạn một ô, đã xong hiện khung hình thật, đang làm viền tím, chưa tới sọc xám; có thước thời gian.
4. **Bấm một đoạn** → khung hình to + mốc giờ + **chữ truyện của đoạn đó** + nút "Phát đoạn này" (trình phát nhảy tới mốc).
5. **Ghi chú theo đoạn rồi Trả về**: chủ kênh gõ ghi chú cho đoạn đang chọn; Trả về gửi kèm mốc giờ của đoạn để máy làm lại đúng chỗ.
6. Nút **Duyệt đăng** (chỉ bấm được khi đã dựng xong) và **Trả về** ở đầu trang.

## Không làm (non-goals)
- Không sửa tại chỗ (không "vẽ lại ảnh đoạn này", không "sửa câu đọc lại") — chủ kênh chọn "ghi chú trả về".
- Không đổi luật nghiệp vụ duyệt/trả về/đăng; không đổi pipeline ngoài phần sinh khung hình đoạn.
- Không làm lại trình dựng `/videos/[id]/edit` hay các trang khác.

## Anti-goals (coi là thất bại dù chạy được)
- Lại thành bảng điều khiển dày đặc nút/sơ đồ mà chủ kênh phải đoán.
- Trang 72 phút mở chậm vì tải cả video để cắt hình trong trình duyệt.
- Trạng thái "đang chạy" đứng im, phải F5 mới thấy.

## Ràng buộc
- Next.js bản trong repo (đọc `node_modules/next/dist/docs/` trước khi code), Tailwind/token sẵn có của Studio ("Bàn làm việc" UI-FLOW: `--panel`, `--btn`, chữ 26/16/14). Studio dùng máy tính là chính (~1680px), vẫn không vỡ ở 390px.
- Dữ liệu sẵn có: `videos.progress` (`VideoProgress`: `steps[NodeId].state/long{done,total}/log`, `scenes.long[{start,end,text}]` cho video không radio), `meta.radioTimeline.segments[{start,end,scene,clipId,portraitFile}]` cho video radio, `videos.assets["long.mp4"]` (asset release), `returnVideo(videoId, note, reviewedAssetId)` ở `src/app/studio/actions.ts` tạo `QcIssue` đang luôn `at:0, until:0`.
- Video chuyện đời hiện dựng kiểu RADIO (ít ảnh: 1 người dẫn + nền stock thay đổi theo đoạn); video lịch sử có đường dựng riêng.

## Các cách đã cân nhắc
1. **(Chọn) Lúc ghép video, cắt mỗi đoạn một khung hình, ghép thành một ảnh lưới (sprite) duy nhất + một file chỉ mục (mốc giờ, ô trong lưới, chữ truyện) đẩy lên release cùng video.** Giống "storyboard" YouTube dùng khi kéo thanh thời gian. Trang chỉ tải 1 ảnh + 1 JSON nhỏ → nhanh. Đổi lại: khung hình chỉ có sau bước Ghép; trước đó dải đoạn hiện chữ + trạng thái, ô sọc.
2. Trình duyệt tự cắt khung hình từ `long.mp4` khi mở trang — không đụng pipeline nhưng video 72 phút mở chậm, chưa ghép thì không có gì. Loại vì anti-goal "mở chậm".
3. Giữ trang cũ, sơn lại — vẫn là sơ đồ nút chủ kênh chê. Loại.

Chủ kênh chọn bố cục **B "Dòng thời gian (kiểu CapCut)"** trong 3 phác thảo (A bảng theo đoạn kiểu Descript, B dòng thời gian, C nhật ký dựng kiểu Vercel); cách làm kỹ thuật chủ kênh giao, chọn cách 1.

## Đã chốt
- Bố cục B (mockup: `.superpowers/brainstorm/1527-1797774100/content/trang-video-b-chi-tiet.html`).
- Trang chỉ xem + Duyệt/Trả về; bấm đoạn chỉ xem; lỗi đoạn → ghi chú rồi Trả về.
- Sơ đồ "Xưởng phim" không còn ở trang chính video (có thể giữ ở tab "Nâng cao" nếu còn chỗ dùng — xem phần để builder).

## Thiết kế
**Đoạn (segment)** là đơn vị chung của dải: `{ i, start, end, text, state: "done"|"run"|"wait", frame?: { sprite, col, row } }`.
- Nguồn mốc + chữ: video radio — ghép `radioTimeline.segments` với chữ lời đọc theo mốc (cue phụ đề/narration có thời gian, builder tìm nguồn sẵn có); video không radio — `progress.scenes.long`. Trước khi ghép xong (chưa có mốc thật) dùng danh sách đoạn đọc giọng (TTS i/total) làm ô ước lượng.
- `state` suy từ bước đang chạy + chỉ số tiến độ (vd đọc giọng đoạn 168/272 → đoạn ≤167 done, 168 run, còn lại wait).

**Pipeline (sau bước Ghép video, cả radio lẫn không radio):** ffmpeg lấy 1 khung giữa mỗi đoạn → ghép lưới (vd 10 cột, ô 320×180 JPEG) → `storyboard.jpg` + `storyboard.json` (mốc, ô, chữ, assetId video nguồn) → `uploadAsset` lên release `video-<id>` như các asset khác, ghi vào `videos.assets`. Gắn với `assetId` của `long.mp4` để không lệch khi dựng lại.

**Trang `/videos/[id]`:**
- Đầu trang: tên chương, bộ, lịch đăng; Trả về + Duyệt đăng (khoá khi chưa dựng xong, có lý do dưới nút).
- Dải 6 bước + dòng tiến độ của bước đang chạy (từ `progress.steps`), tự làm mới (poll vài giây khi có bước `run`; dừng khi không).
- Trình phát `long.mp4` (proxy/QC player sẵn có nếu hợp).
- Thước thời gian + dải ô đoạn (cuộn ngang khi nhiều đoạn); ô done hiện khung từ sprite (CSS background-position).
- Khối đoạn đang chọn: khung to, mốc, chữ truyện, "Phát đoạn này", ô ghi chú cho đoạn.
- Trả về: gom ghi chú các đoạn (mỗi ghi chú kèm mốc) → `returnVideo` mở rộng nhận danh sách `{at, until, note}` → mỗi ghi chú thành một `QcIssue` đúng mốc (thay vì `at:0`); vẫn bắt buộc có ít nhất một ghi chú.

## Chốt thêm sau khi kiểm (điều phối tự quyết, chủ kênh xem lại)
- **Mốc giờ tới được máy làm lại:** các luồng làm lại (`runOwnerReturn`/`ownerNote` ở `pipeline/manual-render.ts`, `returnNote`→`runLifeRevision` ở `pipeline/render.ts`, `history-*`) chỉ đọc `meta.qcReturn.note`. Vì vậy Trả về ghép các ghi chú đoạn thành một chuỗi, mỗi dòng có mốc: `[41:10–41:32] ảnh lệch, câu đọc sai…`, ghi vào `qcReturn.note` như cũ — không sửa pipeline làm lại. Đồng thời mỗi ghi chú vẫn thành một `QcIssue` đúng `at/until`. Giới hạn 2000 ký tự (`MAX_RETURN_NOTE_CHARS`) áp cho tổng chuỗi; trang đếm ký tự và chặn trước khi gửi.
- **Nơi sinh storyboard:** một hàm dùng chung `buildStoryboard(longMp4, segments)` gọi ở mọi đường tạo `long.mp4` của video chuyện đời (render chính radio/không radio trong `pipeline/render.ts`, xuất RADIO `src/lib/radio-editor/export.ts`, `manual-render` sau trả về). Video lịch sử và bản gộp (`history-render`, `compile`) chưa làm trong đợt này → trang hiện ô sọc + chữ. Storyboard gắn `assetId` của `long.mp4`; lệch assetId thì coi như chưa có.
- **Video đã có (gồm #10100):** thêm lệnh bù `storyboard:<id>` chạy trên máy GitHub (render.yml, như `lifethumbs:<id>`), tải `long.mp4` từ release, sinh storyboard, đẩy lên. Chạy cho #10100 sau merge để nghiệm thu.
- **Ô trước khi ghép:** ô ước lượng theo đoạn đọc giọng chỉ để thấy tiến độ; sau khi ghép xong số ô đổi theo mốc thật là chấp nhận được, không cần đồng bộ.
- **Sơ đồ Xưởng phim:** `flow-studio.tsx` còn dùng ở `/studio/workflow` và `/studio/crew` (`crew-workflow.tsx`) → giữ component; trên trang video chỉ còn ở tab "Nâng cao" (`video-advanced.tsx`), không nằm ở trang chính.

## Để builder tự quyết
- Nguồn chữ theo mốc cho radio (cue nào có sẵn), kích thước lưới/ô, chu kỳ poll, có giữ sơ đồ ở tab "Nâng cao" không (giữ nếu trang khác/ai đó còn dùng), cách hiển thị khi video lịch sử (cùng dải đoạn nếu có `scenes`), bố cục mobile.
- Video cũ chưa có storyboard: dải đoạn hiện chữ + trạng thái, ô sọc; có thể sinh storyboard bù khi dựng lại.
