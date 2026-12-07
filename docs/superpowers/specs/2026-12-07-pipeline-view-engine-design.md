# Thiết kế: pipeline chỉn chu để lấy view và người đăng ký

Ngày 7/12/2026 · nhánh `feat-VIEW-ENGINE` · tier large (3 đợt)

## 1. Vì sao làm

Chủ kênh: *"làm kỹ để pipeline ổn định ra video và mượt mà tiết kiệm token nữa, nội dung chỉn chu
âm thanh phải hay nhạc thì cũng có AI làm nhạc mà video phải thật hay và cuốn hút"* — và
*"cần sự chỉn chu để lấy view và người đăng ký"*.

Số thật đọc từ YouTube Analytics ngày 7/12/2026 (đã loại các video chỉ có vài lượt xem, vì đó là
chủ kênh tự xem lại — chủ kênh xác nhận):

| Video | Dài | YouTube hiện cho | Bấm vào | CTR | Xem trung bình |
|---|---|---|---|---|---|
| Chồng Vừa Mất (25/11) | 78p | 36.867 | 1.620 | 2,77% | 9p50 (12,7%) |
| Con trai im lặng (21/11) | 67p | 16.668 | 850 | 3,34% | 9p05 (13,6%) |
| Đám cưới con gái (29/11) | 90p | 8.850 | 508 | 3,56% | 5p45 (6,4%) |
| Sau 20 Năm (18/11) | 60p | 8.077 | 306 | 2,33% | 7p40 (12,9%) |

Kênh chuyện đời: 18 người đăng ký, 496,8/4.000 giờ xem (12,4%). Kênh lịch sử: 1 người đăng ký, 0 giờ.

Ba sự thật rút ra:

1. **YouTube vẫn đẩy** (36.867 lượt hiện cho video mới nhất đủ mẫu) — không phải "không ai thấy".
2. **97/100 người thấy thumbnail không bấm.** CTR 2,3–3,6%; kênh kể chuyện làm tốt thường 5–8%.
3. **Ai bấm vào cũng rời quanh phút 6–10.** Đây là nơi mất giờ xem, và là lý do YouTube ngừng đẩy.

Và pipeline đang **không nhìn thấy gì trong số này**: đường cong giữ chân được gọi mỗi ngày rồi bị bỏ
(mục 5.2), nên mọi chỉnh sửa nội dung tới nay đều là đoán.

## 2. Mục tiêu

Đo được, kiểm bằng số sau 3 tuần kể từ khi đợt 2 lên:

- **G1 — Ra video đều:** mỗi lượt `daily` kết thúc có ít nhất 1 video đi hết pipeline; không còn video
  treo `rendering` sau khi job chết. Hiện: 6 video treo, video cuối hoàn thành 2/12.
- **G2 — Giữ chân 10 phút đầu:** `sec30` ≥ 70%, giữ chân phút 10 ≥ 35%. Hiện: không đo được (null).
- **G3 — CTR:** ≥ 4,5% trên video mới (hiện 2,3–3,6%).
- **G4 — Tiết kiệm:** số lượt ảnh/video giảm ≥ 30% (hiện 80 ảnh/video, 851 lượt gpt-image ngày 5/12)
  và bỏ hẳn lượt Opus đoán điểm rơi giữ chân.
- **G5 — Chủ kênh theo dõi được:** một trang Studio hiện đường cong giữ chân từng video, CTR, và
  video đang dựng tới bước nào.

## 3. Không làm (non-goals)

- Không đổi độ dài video chuyện đời. Chủ kênh đã chốt 7/12: **giữ 60–90 phút, dồn lực vào 10 phút đầu**.
- Không đổi đề tài/giọng kể, không đổi kênh mẫu.
- Không làm lại Studio UI; chỉ thêm vào trang Phân tích đang có.
- Không bỏ Kaggle để chuyển sang dịch vụ trả tiền.

## 4. Thất bại dù chạy đúng (anti-goals)

- Ra video đều nhưng vẫn rơi ở phút 8 → chỉ là đốt máy nhanh hơn.
- Thêm biểu đồ mà pipeline vẫn không dùng số đó để tự sửa → vẫn đoán, chỉ đẹp hơn.
- Nhạc AI nghe lạ/ồn hơn nhạc Kevin MacLeod hiện tại.
- Tiết kiệm token bằng cách hạ chất lượng 10 phút đầu — ngược mục tiêu.

## 5. Hiện trạng: 7 chỗ đã truy ra, kèm file:line

### 5.1 Pipeline chết giữa đường
- **Token Codex bị khoá.** 8 video chuyện đời (`10002, 10004–10007, 10009–10011`) chết ở bước ảnh +
  ghép: `codex_login::auth::manager: Failed to refresh token: refresh token was already used`.
  `RENDER_PARALLEL=3` nên 3 luồng xoay cùng một `CODEX_AUTH_JSON`. Đã hạ xuống 1 (biến repo, 7/12)
  như biện pháp chặn tạm.
- **`RENDER_FALLBACK=queued`** nên lỗi là video quay về hàng đợi, không dựng CPU → hàng đợi 21 video.
- **Không làm tiếp video dở.** `pipeline/daily.ts:121` `STUCK_MINUTES = 30`, và `requeueStuck` chỉ chạy
  một lần ở đầu lượt: lượt mới khởi động ngay sau khi lượt cũ chết (nhịp tim còn mới) → bốc 3 video
  khác làm lại từ TTS. Video 7, 8, 9 treo `rendering` từ 10:34 ngày 7/12.
- **Chuyện đời không có checkpoint đẩy lượt kế** như kênh lịch sử (`pipeline/history-dispatch.ts`):
  hết 6h là mất phần chưa nằm trong cache `.render`.

### 5.2 Mù về giữ chân
- `src/lib/video-insights-snapshot.ts:75` gọi `retentionCurve` (trả **100 điểm**/video, có
  `audienceWatchRatio` và `relativeRetentionPerformance`) nhưng chỉ chắt ra `sec30`/`sec60` rồi bỏ cả
  đường cong.
- Cùng dòng đó: `video.durationSec ? ... : null`. Mỗi video YouTube đang có **2 bản ghi** trong `videos`
  (bản cũ id 1–6, 21… `duration_sec` null) → rơi vào bản null là không gọi curve. Kết quả:
  `sec30`/`sec60` **null trên mọi video** trong `yt_video_insights`.
- `pipeline/reach-sync.ts:16` lấy được curve rồi chỉ `console.log` số điểm.
- `pipeline/crew/retention-editor.ts:18` trả tiền Opus (`tier: "quality"`) để **đoán** điểm rơi trên
  kịch bản 17.000 từ + EDL 80 cảnh — đoán đúng thứ YouTube cho không.
- `chapters.opening_gate` **null trên 12/12 chương gần nhất**: cổng kiểm mở đầu (LIFE-OPENING-GATE,
  `src/lib/story/editor.ts:153`) đã merge nhưng chưa chương nào đi qua.

### 5.3 Âm thanh
- `pipeline/render.ts:1159` `pickMusic` = `files[seed % files.length]` trên 9 file Kevin MacLeod
  trong `pipeline/music` → mọi video dùng lại cùng vài bài, nghe là biết video AI.
- Đã có khuôn sinh âm thanh trên Kaggle GPU miễn phí: `kaggle/audioldm/run.py` + `pipeline/sfx-library.ts`
  + `pipeline/sfx-release.ts` (gom hàng đợi vào 1 kernel, cache vào GitHub Release, kiểm quota trước).
  Tuần này mới dùng ~104 phút GPU / 30 giờ mỗi tuần → còn rất nhiều chỗ.

## 6. Các cách đã cân nhắc

**A — Sửa nền trước, chất lượng sau.** Ổn định ra video → đo → sửa nội dung. An toàn nhưng 2 tuần nữa
video mới khác đi, trong khi chủ kênh đang sốt vì video ra chậm.

**B — Đo trước, rồi sửa đúng chỗ.** Lưu đường cong + UI + sửa bug `duration_sec` trước. Biết chắc,
nhưng trong lúc đo vẫn chưa video nào ra lò.

**C — Gộp đợt 1: nền + đo cùng lúc; chất lượng ngay đợt 2.** Hai phần không chạm nhau (`daily.ts` +
workflow vs `video-insights-snapshot.ts` + trang Studio).

**Chọn C** (chủ kênh chốt 7/12). Lý do: phần đo rất rẻ (một khoá JSON trong `app_settings` + một biểu
đồ) mà không có nó thì đợt sửa nội dung lại thành đoán — đúng cái bệnh đang làm video dở; còn phần nền
là chặn, không có video thì không có gì để hay.

## 7. Thiết kế

### Đợt 1 — Nền + đo (ra video đều, và nhìn thấy sự thật)

**1.1 Khoá làm mới token Codex dùng chung cho mọi job.**
Hàng rào chống đua **đã có** (`pipeline/images.ts:146`, thêm sau sự cố #20/#21 ngày 29/11) nhưng là biến
trong **một tiến trình**: ngày 7/12 `daily` (04:34–10:34) và `render` (01:43) chạy chồng nhau trên hai máy
khác nhau nên gate không với tới, hai job cùng refresh → OpenAI khoá phiên. Hạ `RENDER_PARALLEL` xuống 1
(đã làm 7/12) chỉ chặn đua trong một job, không chặn đua giữa các job.

Thiết kế: khoá đặt trong DB (`app_settings`, khoá `codex_refresh_lease`, có hạn tự hết) — job nào giữ
lease thì refresh, job khác chờ rồi **đọc lại auth mới từ DB** thay vì dùng bản env đã cũ. Phần ghi lại
token mới đã có sẵn (`saveSecret("CODEX_AUTH_JSON", fresh)` tại `pipeline/images.ts:165`), chỉ thiếu
đường đọc lại và khoá dùng chung. Áp cho cả `daily.yml`, `render.yml`, `ai-check.yml` vì ba workflow
dùng một lần đăng nhập.
*Chủ kênh phải đăng nhập lại Codex một lần và dán `auth.json` mới — phiên hiện tại đã bị khoá.*

**1.2 Làm tiếp video dở, không bốc video mới.** Thay ngưỡng "im lặng 30 phút" bằng sự thật kiểm được:
video `rendering` mà `run_url` trỏ tới run GitHub đã kết thúc (`completed`) thì chết chắc → trả về hàng
đợi ngay. Và hàng đợi ưu tiên video **đã làm được nhiều nhất** (đọc `progress`) trước video mới.

**1.3 Mỗi video một job riêng, thay vì 3 video chung một job 6 tiếng.**
Repo là **public** nên phút Actions miễn phí, không giới hạn — ràng buộc 2.000 phút/tháng không áp dụng
(chỉ còn trần 6 giờ/job và số job song song). Nên `daily` thôi tự dựng, chuyển sang điều phối: với mỗi
video tới lượt, dispatch một job `render.yml` riêng (workflow này đã nhận `video_id` và có
`concurrency: render-<video_id>`). Mỗi video được trọn 6 giờ máy riêng thay vì chia ba — đây mới là cách
gỡ trần 6 tiếng, `RENDER_PARALLEL` chỉ là băng dán.

Kèm checkpoint cho chuyện đời theo đúng khuôn `pipeline/history-dispatch.ts`: hết ngân sách phút thì lưu
tiến độ, ghi lý do vào `videos.error`, tự đẩy lượt kế cho **chính video đó**, tối đa 3 lượt/video rồi
chuyển `failed` + nhắc qua Telegram (chống lặp vô hạn trên video lỗi tất định).

**1.4 Lưu cả đường cong giữ chân.** `app_settings` khoá `yt_retention:<channel>:<youtubeId>`: 100 điểm
`{ratio, watch, relative}` + ngày đo. Sửa luôn chỗ `duration_sec` null: lấy thời lượng từ bản ghi có số
cho cùng `youtube_video_id` (nhiều bản ghi/1 video là chuyện có thật, không coi là dữ liệu bẩn).

**1.5 UI theo dõi** (thêm vào `src/app/studio/analytics`): mỗi video một đường cong giữ chân theo phút,
có vạch mốc 30 giây / 1 / 5 / 10 phút và đường so sánh `relativeRetentionPerformance`; bảng CTR hiện có
giữ nguyên **cùng cột `sec30`/`sec60`** — sau khi sửa bug thời lượng, hai cột này có số thật. Thêm một dải "đang dựng": video nào, bước nào, bao lâu chưa nhích.

### Đợt 2 — 10 phút đầu (nơi 90% người rời)

**2.1 Bỏ lượt Opus đoán điểm rơi.** `retention-editor` nhận **số thật**: đường cong của 3–5 video gần
nhất quy về mốc phút, đưa vào `crew_lessons` dạng "khán giả rời ở phút X khi cảnh làm Y". Director và
writer đọc bài học đó. Tiết kiệm 1 lượt Opus/video và chính xác hơn hẳn.

**2.2 Cổng mở đầu phải chạy thật.** Chương `pending` (viết trên web, chưa chấm vì giới hạn 300s) phải
được chấm bù trong lượt `daily` kế tiếp trước khi dựng — hiện `opening_gate` null nên không ai chấm bù.

**2.3 Dồn hình vào 10 phút đầu.** Ngân sách ảnh chia lại: 10 phút đầu dày hơn (ảnh đẹp, nhịp chặt),
phần sau giãn ra. Tổng số ảnh/video giảm ≥30% mà phần người ta thực sự xem lại được nhiều hơn.

### Đợt 3 — Âm thanh

**3.1 Nhạc AI theo khuôn SFX đã có.** `kaggle/musicgen/run.py` + `pipeline/music-library.ts` sinh nhạc
theo mood từng đoạn (MusicGen trên Kaggle GPU, gom cả hàng đợi vào 1 kernel, cache vào GitHub Release
tag `music-library`, kiểm quota trước khi đặt). `pickMusic` đổi từ `seed % 9 file` sang chọn theo mood
đoạn; thiếu/lỗi thì vẫn lùi về thư viện Kevin MacLeod như hiện nay.

## 8. Ràng buộc

- Trần job GitHub Actions 6 giờ (`timeout-minutes: 355` + ~5 phút lưu cache 2–4 GB).
- Repo **public** → phút Actions miễn phí, không giới hạn; giới hạn thật là 6 giờ/job và số job song song.
- Kaggle GPU free 30 giờ/tuần (`_kaggle_gpu` trong `ai_usage` tính theo **phút**).
- Trang web Vercel: 300 giây/lượt → việc chấm/viết lại không chạy trên web (`shouldPolishOpening`).
- Mọi AI dùng gói (Claude Code, Codex, Antigravity), không dùng credit API.
- Chỉ 2 kênh: `lich-su`, `chuyen-doi`. Kênh `main` đã dừng.

## 9. Để builder tự quyết

- Dạng biểu đồ giữ chân (SVG tự vẽ hay thư viện đã có trong repo) — miễn đọc được trên điện thoại.
- Cấu trúc khoá/lock cho phiên Codex (file lock hay thư mục), miễn một lúc chỉ một tiến trình refresh.
- Số điểm đường cong lưu lại (giữ cả 100 hay nén còn 50) — miễn còn đủ phân giải ở 10 phút đầu.
- Mood nhạc và prompt MusicGen cụ thể, theo đúng khuôn `SFX_CATALOG`.

## 10. Trả lời builder check (7/12) — các quyết định tôi tự chốt

Một builder độc lập đã đọc bản nháp và nêu 6 nhóm câu hỏi. Chốt như sau:

1. **Token Codex sống qua nhiều lượt** — xem 7.1 đã viết lại: khoá lease trong DB + đọc lại auth từ DB.
   Cơ chế ghi lại token mới đã có, không phải làm từ đầu.
2. **Giới hạn tự đẩy lượt kế** — 3 lượt/video, hết thì `failed` + nhắc Telegram. Phút Actions không còn
   là ràng buộc (repo public), nên giới hạn này chỉ để chặn video lỗi tất định lặp vô hạn.
3. **Thế nào là "run đã chết"** — `videos.run_url` trỏ tới run Actions có `status == "completed"` mà
   video vẫn `rendering`. Dùng `GH_TOKEN` đã có trong env `daily`. Video dựng ở máy nhà hoặc bắn tay
   (`run_url` rỗng/không phải Actions) thì **giữ nguyên ngưỡng im lặng 30 phút** làm đường lui. Chỉ trả
   về hàng đợi khi run không thành công. "Ưu tiên video làm được nhiều nhất" = đếm số bước `done` trong
   `videos.progress`, xếp sau `renderRank` và thứ tự kênh của `renderQueueOrder` hiện có.
4. **Ngân sách ảnh** — đặt ở `src/lib/story/life.ts:307` (`LIFE_IMAGE_SECONDS = 75`,
   `LIFE_MAX_IMAGES = 80`). Chia hai vùng: 10 phút đầu 1 ảnh/~20 giây (**sàn 24 ảnh**, không được cắt
   xuống dưới — chống anti-goal 4), phần còn lại 1 ảnh/~150 giây. Tổng ≈ 57 ảnh (giảm ~29%). Đo bằng
   **số ảnh trong EDL**, không đo số lượt gọi (lượt gọi gồm cả thử lại). Chỉ áp cho `chuyen-doi`; kênh
   `lich-su` đã có đợt "ít ảnh, ảnh đẹp" riêng.
5. **Ai chấm nhạc AI** — chủ kênh chốt 7/12: **chủ kênh tự nghe duyệt một lần cho mỗi mood.** Pipeline
   sinh 6–8 bài theo mood (buồn, căng, ấm, cao trào…), để trạng thái *chờ duyệt* trong Studio có nút
   nghe; chỉ bài được duyệt mới vào thư viện và dùng lại mãi. Máy vẫn kiểm phần đo đếm trước khi đưa ra
   duyệt (độ dài, độ ồn/LUFS, nối vòng không cộp) để chủ kênh không phải nghe bài lỗi.
   → Thêm vào đợt 3: một bảng duyệt nhạc trong Studio (danh sách bài theo mood, nút nghe, duyệt/bỏ).
   Lần đầu thư viện trống: vẫn dùng nhạc Kevin MacLeod, nhạc AI sinh nền và chỉ dùng từ video sau.
   Nhạc chia quota `_kaggle_gpu` với SFX và kernel ảnh; thứ tự ưu tiên: giọng đọc > ảnh > SFX > nhạc.
6. **Đợt 2 lấy đường cong từ đâu** — backfill 4 video đã đủ mẫu trước, rồi cộng dần video mới. Khoá
   `yt_retention:<channel>:<youtubeId>` theo **id YouTube** nên các bản ghi `videos` trùng tự gộp. Chấm
   bù chương `pending` áp cho cả hai kênh; chấm lỗi/quá giờ thì **không chặn dựng**, chỉ giữ trạng thái
   `pending` và ghi vào báo cáo để lượt sau chấm lại.
