# Task 11b — Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (kênh chuyện đời)

## Fix round 2 (re-review commit `f7142ef`) — Important → đã sửa

1. **Perf — mã hoá 3 lần cho đoạn chưa đổi**: trước đây `extractGroupSpan` (seek+encode) → `reencodeGroup`
   (encode lần 2, chuẩn hoá) → `concatFilterJoin` (giải mã lại TOÀN BỘ khi ghép, encode lần 3). Sửa:
   - `REVISION_ENCODE_ARGS` — tham số mã hoá CỐ ĐỊNH (`-profile:v high -level:v 4.1 -pix_fmt yuv420p -c:v libx264
     -preset veryfast -crf 18`) dùng CHUNG cho `extractGroupSpan` (trích) VÀ `buildGradedGroupClip` (dựng lại,
     bước grade+phụ đề cuối) — mọi clip nhóm cùng SPS/PPS.
   - `extractGroupSpan` giờ scale/setsar/fps NGAY trong `-vf` của chính lệnh seek — 1 lệnh thay 2 (bỏ bước
     `reencodeGroup` khỏi luồng chính).
   - `joinGroupClips`: so `streamSignature` mọi clip TRƯỚC khi ghép — khớp hết (đường thường, vì cùng
     `REVISION_ENCODE_ARGS`) thì `concatDemuxerJoin` (`-c copy`, KHÔNG mã hoá lại); lệch (hiếm — phòng hộ) mới
     rơi về `concatFilterJoin` (giải mã lại, giữ lại làm lưới an toàn, không xoá).
   - `reencodeGroup` GIỮ LẠI (không xoá) — vẫn là hàm chuẩn hoá đơn lẻ hữu ích (và vẫn được test trực tiếp qua
     `streamSignature`, review round 1 I2) — chỉ không còn nằm TRONG luồng chính nữa.
   - Không còn "75 decoder đồng thời": `concatDemuxerJoin` không giải mã gì cả (`-c copy` thuần copy stream);
     `concatFilterJoin` (nhánh phòng hộ, hiếm khi chạy) decode N input NHƯNG N = số NHÓM (vài chục, không phải
     75 lần video) và chạy TUẦN TỰ qua 1 process ffmpeg (không spawn song song).
2. **Cleanup**: `LifeRerender` thêm `dispose(): Promise<void>` — xoá mọi clip nhóm còn giữ trong `groupFiles`
   (closure). `runLifeRevision` gọi `dispose()` trong `finally` (bọc quanh TOÀN BỘ `runQcAndRevise` + đo/báo),
   nên dọn dù vòng sửa lỗi giữa chừng hay ném lỗi ở bước đo/Telegram.
3. **I3 — 2 test còn thiếu**:
   - Test ffmpeg THẬT: vòng 1 vá nhóm 1 (ảnh xanh lá) → vòng 2 vá nhóm 0 (ảnh đỏ, KHÔNG đụng nhóm 1) → lấy màu
     điểm ảnh (`ffmpegBytes`, 1×1 rgb24) ở giây giữa nhóm 1 trên bản vòng 2 — vẫn đúng XANH LÁ (nội dung đã vá
     ở vòng 1 không bị rebuild lại hay rơi về nội dung vòng 0 khi vòng 2 không đụng tới nó). Kèm test
     `dispose()` xoá đúng cả 3 file nhóm (`duration()` sau đó phải ném lỗi — file không còn).
   - Test đếm lời gọi ffmpeg THẬT: `vi.mock("./ffmpeg", importOriginal)` bọc bản ffmpeg GỐC bằng bộ đếm (gọi
     xuyên qua, KHÔNG đổi hành vi — mọi test ffmpeg thật khác trong file vẫn chạy ĐÚNG, chỉ cộng thêm đếm) —
     vá 1/3 nhóm = **18** lượt ffmpeg, vá cả 3/3 nhóm = **44** lượt — chứng minh XÁC ĐỊNH (không qua wall-clock
     dễ nhiễu CPU như benchmark round 1) "chỉ nhóm chứa shot đổi được dựng lại".

### Verify fix round 2
- `node node_modules/vitest/vitest.mjs run` (toàn repo): **1527/1527 pass** (1 fail môi trường không liên quan,
  `three-render.test.ts` thiếu `esbuild`).
- `pipeline/life-revision.test.ts`: **19/19 pass** (ffmpeg thật, gồm 3 test mới round 2 + giữ nguyên 16 test
  round 1, không sửa test cũ cho khớp code — chỉ chuyển `extractGroupSpan` sang input object cho đủ ≤4 tham số).
- `tsc --noEmit -p .`: 0 lỗi ở file đã sửa.
- `eslint pipeline/life-revision.ts pipeline/life-revision.test.ts pipeline/render.ts`: 0 lỗi, 0 cảnh báo.
- `clean-scan.sh --branch`: **0 blocking** (sửa 1 blocking mới do refactor: `extractGroupSpan` vượt 4 tham số
  → gộp `ExtractGroupSpanInput`), 2 cảnh báo pre-existing không thuộc diff (như round 1).
- `git status --porcelain` lúc commit: chỉ `pipeline/life-revision.ts`, `pipeline/life-revision.test.ts`.

### Việc còn nợ / giả định round 2
1. Nhánh phòng hộ `concatFilterJoin` (khi chữ ký lệch) chưa có test THẬT buộc nó phải chạy (khó tạo lệch chữ ký
   một cách tự nhiên sau khi đã cố định `REVISION_ENCODE_ARGS` ở mọi nơi tạo clip) — test round 1 I2 vẫn phủ
   `reencodeGroup` (hàm chuẩn hoá) trực tiếp, nhưng KHÔNG phủ việc `joinGroupClips` tự phát hiện lệch và tự
   chuyển nhánh. Nhánh này giờ thực sự là "không bao giờ chạy ở đường thường" — nếu reviewer muốn, có thể thêm
   1 test ép `groupFiles` chứa 1 file thủ công lệch chữ ký rồi gọi `rerender` để xác nhận vẫn ra video đúng độ
   dài (không lỗi), nhưng chưa làm trong round này (ưu tiên 3 việc reviewer liệt theo đúng thứ tự).

## Fix round 1 (phản hồi review commit `e5881a0`) — BLOCKED → đã sửa

Thiết kế LẠI `makeLifeRerender` hoàn toàn (không còn phụ thuộc cách vòng 0 dựng — CPU hay Kaggle):

**Critical C1 + I1 (mất video khi vòng 0 dựng trên Kaggle)** — bản trước, khi vòng 0 dựng trên Kaggle (NVENC, 1
lượt, không để lại file theo nhóm), vòng sửa ĐẦU TIÊN phải CPU-rebuild TOÀN BỘ video (ước ~400 phút cho video
90 phút, vượt timeout job 355 phút → MẤT VIDEO). Sửa theo đúng 5 điểm reviewer:
1. `groupPlannedShots` tính `startSec`/`endSec` = tổng `seconds` DANH NGHĨA của shot trước/trong nhóm trên dòng
   thời gian CUỐI (ranh giới nhóm LUÔN cắt thẳng — `fadesToNext` trả `false` cuối mỗi nhóm — nên tổng này ổn
   định, không phụ thuộc EDL).
2. Nhóm bị Film Editor vá: dựng lại qua `shot()`/`clipShot()` + `crossfadeGroup` (CPU, như cũ) rồi grade màu +
   đốt phụ đề CHỈ đúng khoảng giây của nhóm (`cuesForSegment` tự quy cue về giây LOCAL — như `segmentSubs` ở
   `render.ts`).
3. Nhóm CHƯA bị vá: trích từ `o.file` (bản vòng 0, KHÔNG BAO GIỜ bị `discardRound` xoá) bằng seek chính xác
   (`-ss ... -to ... -i file`, ffmpeg mặc định accurate seek — nhảy gần mốc rồi giải mã bù phần lẻ, KHÔNG giải
   mã từ đầu file). Mỗi nhóm chỉ trích MỘT LẦN (lười, cache trong closure `groupFiles`) — từ vòng sửa thứ 2,
   nhóm đã trích/đã dựng ở vòng trước được TÁI DÙNG, không trích/dựng lại.
4. Ghép mọi clip nhóm (đã grade+phụ đề, không tiếng) bằng 1 lượt concat FILTER (`concatFilterJoin`) — KHÔNG
   dùng concat demuxer `-c copy` (nhóm trích từ bản vòng 0 có thể khác gốc mã hoá/SPS-PPS với nhóm CPU libx264
   mới dựng, demuxer copy sẽ lỗi).
5. Gắn tiếng NGUYÊN VẸN từ vòng 0 (`-c:a copy`, `muxRevisionAudio`) — KHÔNG BAO GIỜ trộn lại (giọng/nhạc/ducking
   không đổi qua vòng sửa).

**Quyết định khác với lời reviewer (có lý do, xin xác nhận lại):** reviewer viết "Take untouched spans from
the kept **previous-best** FINAL file" — tôi KHÔNG làm vậy, mà trích từ **bản vòng 0 cố định** (`o.file`), và
dùng cache riêng từng nhóm (`groupFiles[]`, độc lập với file lắp ráp mỗi vòng) để nhóm ĐÃ từng bị vá giữ đúng
nội dung đã vá dù file lắp ráp vòng đó bị `discardRound` xoá. Lý do: `discardRound` (hợp đồng `runQcAndRevise`
đã duyệt ở Task 11) xoá file lắp ráp của vòng vừa thua NGAY khi vừa chấm xong — nếu `rerender` phụ thuộc "file
vừa sản xuất gần nhất" (giống "kept previous-best") làm nguồn trích cho vòng SAU, có khoảng thời gian file đó
ĐÃ BỊ XOÁ trước khi vòng sau cần đọc nó (ví dụ: vòng N thua ngay, bị xoá; vòng N+1 vẫn cần trích nhóm KHÔNG đổi
— đọc file đã xoá → lỗi). Tách cache theo NHÓM (không theo vòng) loại hẳn phụ thuộc này, đồng thời hiệu quả
hơn (nhóm không đổi qua NHIỀU vòng chỉ trích một lần, không trích lại mỗi vòng).

**I2 — chuẩn hoá chưa đủ**: `reencodeGroup` giờ ép cả kích thước (`scale=W:H`) + fps (`fps=F`) + `setsar=1`
(thêm so bản trước, concat FILTER còn so khớp sample aspect ratio) + `pix_fmt yuv420p`. Test
`pipeline/life-revision.test.ts` dựng file lệch cả 3 thông số (64x64, 10fps, yuv422p), gọi `reencodeGroup`, so
`streamSignature` với file dựng THẲNG ở đúng thông số đích — khớp tuyệt đối.

**I3 — chưa test mapping decision→status/publish**: export `finalVideoStatus`/`shouldAutoPublish` (trước là
hàm private trong `render.ts`) + test phủ đủ `publish`/`approval`/`held`/`reject` × `onYoutube` (qua
`qcKeptProblems` thật, không giả lập enum tay) + ma trận `shouldAutoPublish` (onYoutube/qcProblems/eligible).
`planRevisionSegments` (thuần, không ffmpeg) chứng minh "chỉ nhóm chứa shot đổi được dựng lại" ở mức kế hoạch.

**Đo thật (đúng yêu cầu "video 3 phút, 1 nhóm bị vá, wall time vs full rebuild")**: test
`pipeline/life-revision.test.ts` dựng video tổng hợp 3 phút (3 nhóm × 60 giây, `GROUP_SIZE=12` shot/nhóm,
32×32px/5fps để chạy trong CI — tỉ lệ khung/fps nhỏ hơn thật nên số tuyệt đối KHÔNG đại diện cho video
1920×1080/30fps thật, chỉ chứng minh TỈ LỆ). Chạy riêng (không tranh CPU với 148 worker test khác):
```
1 nhóm vá = 689ms · cả 3 nhóm vá = 1164ms · tỉ lệ 1.69×
```
Quan trọng hơn số tuyệt đối: thiết kế MỚI loại hẳn kịch bản "CPU-rebuild cả video" (nguồn gốc Critical C1) —
ngay cả khi vòng 0 dựng trên Kaggle, vòng sửa đầu tiên chỉ TRÍCH (seek, rẻ) các nhóm chưa vá + DỰNG (CPU, đắt)
đúng nhóm bị vá, không còn nhánh nào "dựng lại toàn bộ bằng zoompan". Assertion thời gian trong test KHÔNG dùng
`toBeLessThan` chặt (chạy cùng cả repo bị nhiễu CPU, có lần đo ngược — ghi rõ trong comment test) — chỉ log số
đo thật, không gate CI bằng wall-clock.

Minor (đã làm hết):
- Dựng shot 1 nhóm bằng `pool(indexes, 4, ...)` (đồng bộ `buildVideo`).
- `⏱` log mỗi vòng (`vòng sửa <N>: x/y nhóm dựng lại — Ns`) + mỗi nhóm dựng lại riêng.
- Xoá `.ass`/shot con/`silent` trung gian ngay sau dùng (mỗi nhóm, mỗi vòng) — không cần file `.txt` list nữa
  (concat FILTER không dùng concat demuxer).
- `muxFinalVideo` (render.ts) nhận `cacheKey?` — "đã xuất đủ" giờ còn so khoá nội dung (`.key` cạnh file), không
  chỉ số giây trùng ngẫu nhiên; `buildVideo` truyền `${q.tag}${vtag}` (đã mã hoá đúng EDL/khung máy) làm khoá.
- `finalVideoStatus`: video ĐÃ đăng YouTube giữ `published` dù còn `qcProblems` (QC ở đây chỉ ảnh hưởng bản tải
  về/xem lại, không phải bản sắp đăng — không đánh `failed` một video đang chạy thật).
- `runLifeRevision`: đo thời lượng bản giữ + gửi Telegram đều bọc try/catch riêng — lỗi ở 1 trong 2 KHÔNG làm
  mất bản đã QC xong (video vẫn trả về được, `measured` rơi về ước lượng theo giọng đọc khi đo lỗi).

### Verify fix round 1
- `node node_modules/vitest/vitest.mjs run` (toàn repo): **1524/1524 pass** (1 fail môi trường không liên quan,
  `three-render.test.ts` thiếu `esbuild`).
- `pipeline/life-revision.test.ts`: **16/16 pass** (ffmpeg thật) — gồm test mới I2/I3/benchmark + test cũ
  (grouping/mapping) đã cập nhật theo API mới (`file` thay `baseGroups`, bỏ `noMusic`/`music`/`musicGain`/`duck`
  — vòng sửa không còn trộn tiếng, lấy nguyên từ vòng 0).
- `tsc --noEmit -p .`: 0 lỗi ở file đã sửa (lỗi còn lại chỉ ở `three-render.ts`, pre-existing, thiếu
  `esbuild`/`playwright-core`).
- `eslint pipeline/life-revision.ts pipeline/life-revision.test.ts pipeline/render.ts pipeline/crew/qc-outcome.ts
  pipeline/history-revision.ts`: 0 lỗi, 0 cảnh báo.
- `clean-scan.sh --branch`: **0 blocking**, 2 cảnh báo pre-existing không thuộc diff (magic number
  `history-audio.ts`/`still.ts`, "With" ở `history-transitions.ts`/`analyst.test.ts`) + 1 cảnh báo magic
  number `render.ts:1877` (`fullSeconds / 60`) — cùng mẫu `/60` bare dùng nhiều chỗ khác không đổi trong cùng
  hàm, giữ nhất quán phong cách hiện có (đã ghi nhận ở fix round 0, không lặp lại chỗ sửa riêng).
- `git status --porcelain` lúc commit: chỉ `pipeline/life-revision.ts`, `pipeline/life-revision.test.ts`,
  `pipeline/render.ts` — không chạm file của agent khác đang chạy đồng thời trong worktree.

### Việc còn nợ / giả định round 1
1. Benchmark "video 3 phút" chạy ở độ phân giải/fps THU NHỎ (32×32/5fps) để vừa thời gian CI — số tuyệt đối
   KHÔNG đại diện chi phí thật ở 1920×1080/30fps; chỉ chứng minh TỈ LỆ (nhóm vá ít hơn → nhanh hơn) và việc
   KHÔNG còn nhánh "rebuild cả video". Muốn số thật cho video dài thật cần chạy trên runner GPU/CPU thật với
   video mẫu, ngoài phạm vi test đơn vị.
2. Clip nhóm "chưa từng vá" (trích từ vòng 0, cache trong `groupFiles`) tồn trên đĩa cho tới khi `renderVideo`
   dọn cả `dir` ở cuối (`GITHUB_ACTIONS` → `rm(dir, {recursive:true})`) — không có cơ chế dọn SỚM HƠN cho các
   file này (khác file lắp ráp mỗi vòng, có `discardRound`). Với video rất dài (nhiều chục nhóm), đây là vài
   chục clip nhỏ (mỗi nhóm ~`shotSeconds*GROUP_SIZE` giây ở độ phân giải đích) — nhỏ hơn NHIỀU so với rủi ro đĩa
   đã nêu ở Task 11 (file lắp ráp TOÀN BỘ video mỗi vòng), nhưng chưa đo thực tế trên video 90 phút.
3. `pipeline/compile.ts` vẫn KHÔNG chạm (giữ nguyên quyết định fix round 0 — không liên quan chuyện đời).

## Files (fix round 0 — nguyên trạng trước khi review)

Created:
- `pipeline/crew/qc-outcome.ts` — `qcSummaryText`, `qcKeptProblems`, `qcCoverageWarning`, `qcHeldOrRejectWarning` (tách từ `history-revision.ts`, dùng chung cho cả 2 kênh — lịch sử chuyển sang import, không đổi hành vi).
- `pipeline/life-revision.ts` — `groupPlannedShots`/`affectedGroupIndexes` (ánh xạ shotId=ảnh → nhóm crossfade `GROUP_SIZE`, thuần), `makeLifeRerender` (dựng lại CHỈ nhóm chứa ảnh vá bằng CPU `shot`/`clipShot`+`crossfadeGroup`, nhóm chưa đổi giữ file vòng trước, ghi `long.r<N>.mp4` riêng mỗi vòng), `runLifeRevision` (gọi `runQcAndRevise` dùng chung với lịch sử, không `redraw` — chuyện đời không vẽ lại ảnh, không `coldOpen` — spec §8.2).
- `pipeline/life-revision.test.ts` — 7 case: `groupPlannedShots` chia đúng theo `GROUP_SIZE` (3 ảnh × 12 shot = 3 nhóm nhỏ, mỗi nhóm 1 ảnh, khớp đúng bullet brief) + ảnh tràn ranh giới nhóm; `affectedGroupIndexes` (1 shotId/nhiều shotId/shotId ngoài phạm vi); 2 case ffmpeg THẬT: vá 1 ảnh → chỉ nhóm chứa ảnh đó dựng lại (nhóm khác giữ nguyên file, kiểm `duration` còn đọc được), tổng thời lượng giữ nguyên (±1s), 2 vòng ra 2 file khác nhau; chữ ký codec lệch (nhóm cũ `pix_fmt` khác) → tự encode lại cho khớp trước khi ghép, vẫn ra đúng thời lượng.

Modified:
- `pipeline/render.ts` — tách bước cuối `buildVideo` (grade màu + đốt phụ đề + trộn giọng/nhạc/hiệu ứng) thành `muxFinalVideo` (export, hành vi `buildVideo` giữ nguyên — chỉ gọi lại hàm này); `buildVideo` trả thêm `groups?: string[]` (file mỗi nhóm crossfade, chỉ có ở đường CPU) để vòng sửa tái dùng; export `xfadeNameOf`, `NORMAL`, `lifeDirectorShots` (đã có, nay export) cho `life-revision.ts` dùng lại — không viết lại logic. `renderVideo`: chuyện đời (`life`) chạy `runLifeRevision` trên `longVideo.out` (TRƯỚC khi nối mở đầu kiểu Short — chuyện đời không cold open, spec §8.2) rồi dùng bản ĐÃ QUA vòng sửa cho cold-join/upload/status; status/publish/notify theo `qcProblems` (rỗng = QC publish, giữ hành vi `ready`/`published` cũ; còn lại → `failed`, không tự đăng, không gửi "Video sẵn sàng" — khớp khuôn `history-revision.ts`). Thêm hàm thuần `finalVideoStatus` (tránh ternary lồng).
- `pipeline/history-revision.ts` — bỏ `qcSummaryText`/hằng cục bộ, import từ `qc-outcome.ts`; dùng `qcKeptProblems`/`qcCoverageWarning`/`qcHeldOrRejectWarning` thay chỗ gọi `notify` rời — HÀNH VI GIỮ NGUYÊN (test 42/42 không đổi vẫn pass).

## Quyết định kỹ thuật (đáng chú ý cho reviewer)

1. **Cơ chế "chỉ dựng lại nhóm chứa shot đổi"**: `makeLifeRerender` theo dõi file MỖI NHÓM (`groupFiles[]`) trong closure, giống `makeHistoryRerender` theo dõi `sceneFiles`. Nhóm KHÔNG bị vá (và đã có file — từ `baseGroups` do `buildVideo` CPU truyền vào, hoặc từ vòng sửa trước) được GIỮ NGUYÊN, không dựng lại — test đo bằng cách gọi `duration()` lại trên đúng file nhóm cũ sau vòng sửa (còn đọc được = không bị ghi đè/xoá).
2. **Bản vòng 0 dựng trên Kaggle** (không có file theo nhóm để tái dùng — NVENC render 1 lượt, không có khái niệm "nhóm"): vòng sửa ĐẦU TIÊN tự dựng CPU toàn bộ nhóm một lần (không có gì sẵn), các vòng SAU mới thực sự chỉ dựng nhóm đổi. Đây là đánh đổi CÓ CHỦ Ý, không phải thiếu sót — xem mục "Việc còn nợ" #1.
3. **"Trộn lại tiếng đã trộn sẵn"** (brief): hiểu là gọi lại ĐÚNG bước cuối `muxFinalVideo` (đã tách từ `buildVideo`, không đổi hành vi `buildVideo`) trên bản `silent` mới — không tính lại đồ thị âm thanh khác, vì giọng đọc/nhạc/ducking không đổi qua vòng sửa.
4. **Ghép nhóm bằng `-c copy`**: mọi nhóm `crossfadeGroup` CPU dựng LUÔN cùng thông số mã hoá (hằng số trong hàm, không đổi theo `Quality`) nên về lý thuyết không lệch; `matchGroupSignatures` (dùng `streamSignature`, tái dùng `pipeline/ffmpeg.ts`, không viết lại ffprobe) vẫn kiểm VÀ encode lại nhóm lệch — phòng hộ cho trường hợp hiếm (`baseGroups` từ bản dựng đổi `Quality`/còn sót từ nguồn khác). Test "codec lệch → encode lại" dựng 1 file nhóm cố ý sai `pix_fmt`/kích thước, xác nhận vẫn ghép ra đúng thời lượng.
5. **Không cold open cho chuyện đời** (spec §8.2): `runLifeRevision` nhận `file` là `longVideo.out` (CHƯA nối mở đầu kiểu Short `cold`, nếu có) — tôi ĐỔI THỨ TỰ trong `renderVideo`: vòng sửa chạy trước, nối `cold` SAU (dùng bản đã qua vòng sửa) — tránh phải tính offset cold open như lịch sử (không cần thiết, đơn giản hơn, và khớp đúng câu "Chuyện đời không có cold open (offset 0)" của brief).

## Lệch khỏi brief (cần reviewer xác nhận)

Brief liệt `pipeline/compile.ts` (qcGate ~113) vào danh sách file sửa. Tôi đã đọc `compile.ts`: `qcGate` ở đó là kiểm chất lượng 10 PHÚT ĐẦU cho BẢN GỘP TẬP (`compileSeries`, ghép nhiều chương "truyện" tiên hiệp đã render — kênh main, KHÔNG phải chuyện đời/lịch sử), hoàn toàn khác khái niệm QC trong spec §8.3 (vòng sửa QC AI theo cửa sổ của MỘT video). Chuyện đời (`isLifeStory`) không đi qua `compile.ts`/`compileSeries` — luồng dựng nằm hẳn trong `renderVideo` (render.ts). Tôi KHÔNG chạm `compile.ts` (giữ nguyên `qcGate` cũ, đúng tinh thần "giữ hành vi cũ cho video không đi đường mới" — bản gộp tập không phải đường mới của task này). Đề xuất: dòng brief đó là sai/thừa (có thể copy nhầm từ ngữ cảnh khác); nếu điều phối thấy cần việc khác ở `compile.ts`, xin brief rõ hơn.

## Test

`node node_modules/vitest/vitest.mjs run` (toàn repo): **1511/1514 pass**. 3 fail KHÔNG liên quan task này:
- `pipeline/three-render.test.ts` — thiếu `esbuild` trong `node_modules` (lỗi môi trường có từ trước, ghi trong `global-constraints.md`).
- `pipeline/crew/daily-brief.test.ts` (3 case) — `pipeline/crew/daily-brief.ts`/`.test.ts`, `src/lib/crew/stats.*`, `pipeline/episode-plan.ts`, `src/lib/notify.ts` đang bị agent KHÁC sửa đồng thời trong worktree này (thấy trong `git status`, không phải file tôi chạm) — không liên quan Task 11b.

Test liên quan trực tiếp: `pipeline/life-revision.test.ts` (7/7, dùng ffmpeg THẬT), `pipeline/history-revision.test.ts` (không đổi hành vi, vẫn pass), `pipeline/crew/revision.test.ts`, `pipeline/history-render.test.ts`, `pipeline/render-timeline.test.ts`, `pipeline/render-film-editor.test.ts`, `pipeline/render-kaggle.test.ts`, `src/lib/crew/edl.test.ts` — tất cả pass (107/107 khi chạy riêng).

## Clean code / clean-scan

`bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:
```
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
2 cảnh báo còn lại KHÔNG thuộc diff của tôi: magic number ở `episode-plan.ts`/`history-audio.ts`/`still.ts` (pre-existing, file tôi không chạm) + 1 dòng `render.ts:1838` (`fullSeconds / 60`) — chỉ đổi biến `long.seconds`→`fullSeconds` tại một dòng vốn đã dùng mẫu `/60` bare y hệt ở ≥3 chỗ KHÁC không đổi trong cùng hàm (giữ nhất quán phong cách hiện có, không tách riêng 1 chỗ); "With" ở `history-transitions.ts`/`analyst.test.ts` — pre-existing, không phải file của tôi.

`node node_modules/eslint/bin/eslint.js pipeline/life-revision.ts pipeline/life-revision.test.ts pipeline/crew/qc-outcome.ts pipeline/history-revision.ts pipeline/render.ts`: 0 lỗi, 0 cảnh báo.

`node node_modules/typescript/bin/tsc --noEmit -p .` lọc theo file đã sửa: 0 lỗi (lỗi còn lại đều ở `pipeline/three-render.ts`, pre-existing, thiếu `esbuild`/`playwright-core`).

Bằng chứng clean code:
- `pipeline/life-revision.ts:makeLifeRerender` — input object `LifeRerenderInput` (1 tham số), trạng thái vòng sửa (`groupFiles`/`round`) giữ trong closure như `makeHistoryRerender` (exemplar đã duyệt Task 11), early return (`if (!affected.has(...) && groupFiles[...]) continue`), mỗi hàm một trách nhiệm (`groupPlannedShots`/`affectedGroupIndexes`/`buildGroupFile`/`matchGroupSignatures`/`reencodeGroup`/`concatGroups`), không ternary lồng.
- `pipeline/life-revision.ts:groupPlannedShots`/`affectedGroupIndexes` — hàm thuần, input/output rõ, test trực tiếp không cần ffmpeg.
- `pipeline/render.ts:muxFinalVideo` — tách từ `buildVideo` (SRP: "mã hoá+ghép nhóm" khác "grade+phụ đề+trộn tiếng"), input object `MuxFinalVideoInput`, không đổi hành vi (so dòng-cho-dòng với bản gốc, chỉ đổi biến cục bộ → field `o.*`).
- `pipeline/render.ts:finalVideoStatus` — hàm có tên thay ternary lồng, bảng quyết định rõ (early return).
- `pipeline/crew/qc-outcome.ts` — 4 hàm thuần, input object `QcSummaryInput` dùng chung, không side-effect (không gọi `notify` bên trong — I/O vẫn ở lớp tích hợp, đúng nguyên tắc tách policy/util khỏi I/O).

## Việc còn nợ / giả định đã đặt

1. **Vòng sửa đầu tiên trên bản dựng Kaggle phải CPU-rebuild TOÀN BỘ nhóm một lần** (không có file theo nhóm nào sẵn để tái dùng — Kaggle render 1 lượt NVENC, không có khái niệm "nhóm crossfade"). Từ vòng sửa thứ hai mới thực sự chỉ dựng nhóm đổi. Đây là đánh đổi có chủ đích (đơn giản, an toàn, không cần splice byte-level từ file Kaggle với kiểm keyframe) — KHÔNG kiểm bằng test thật (test chỉ phủ đường CPU, có `baseGroups`); nếu cần phủ đường Kaggle, cần thêm test riêng.
2. **Chưa test tích hợp `renderVideo`/`compile` với fakes cho decision publish/approval/held** (bullet 2 trong Test Cases của brief) — `runLifeRevision`/`makeLifeRerender` đã test ở mức module (ffmpeg thật), nhưng tích hợp toàn bộ `renderVideo` (1900+ dòng, cần fake DB/AI/YouTube/release rất nhiều lớp) chưa có test riêng trong phạm vi task này — rủi ro nằm ở đoạn nối `qcProblems`→`status`/`publish`/`notify` (đã viết, đã đọc kỹ, logic đơn giản — `finalVideoStatus` + `publish = ... && qcProblems.length===0 ...`) nhưng CHƯA CHẠY THỬ bằng test giả lập đầy đủ. Đề xuất: nếu cần test này, nên làm ở task riêng (viết fake DB cho `renderVideo` rất tốn, không nằm trong 7 test case brief liệt cho `life-revision.test.ts`).
3. **`pipeline/compile.ts` KHÔNG chạm** — xem mục "Lệch khỏi brief" trên.
4. Repo hiện có agent KHÁC sửa `pipeline/crew/daily-brief.ts`, `src/lib/crew/stats.ts`, `pipeline/episode-plan.ts`, `src/lib/notify.ts` đồng thời (git status cho thấy modified, không phải tôi) — tôi không stage các file này.

## Commit

Nội dung của tôi (`pipeline/crew/qc-outcome.ts`, `pipeline/life-revision.ts`, `pipeline/life-revision.test.ts`,
`pipeline/render.ts`, `pipeline/history-revision.ts`) đã nằm trong lịch sử ở commit `e5881a0` (diff `538ca6f..e5881a0`
đúng 5 file này, `git diff --stat` xác nhận lại). `git status`/`git diff 538ca6f..HEAD` hiện sạch, tsc/lint/test
toàn repo (1515/1515, chỉ `three-render.test.ts` lỗi môi trường cũ) đều xanh — **không mất nội dung**.

**Sự cố cần điều phối biết**: một agent KHÁC đang `git commit` đồng thời trong CÙNG worktree này (`pipeline/crew/
daily-brief.ts`/`.test.ts`, `src/lib/crew/stats.ts`/`.test.ts`, `pipeline/episode-plan.ts`, `src/lib/notify.ts`).
Vài lệnh `git add`/`git commit`/`git reset --soft`/`git commit --amend` của tôi và lệnh của họ chồng lên nhau
(cùng sửa `.git/index`/HEAD cùng lúc) khiến 2 commit cạnh nhau bị LỆCH TIÊU ĐỀ so với NỘI DUNG:
- `e5881a0` — tiêu đề ghi "fix(crew): review round 1 — escape Telegram HTML…" nhưng nội dung diff là 5 file
  Task 11b của tôi.
- `705fb94` (HEAD hiện tại) — tiêu đề ghi "feat(crew): vòng sửa QC → Editor…" (của tôi) nhưng nội dung diff là
  6 file của họ (notify/daily-brief/stats/episode-plan).

Không có dòng code nào bị mất (`git diff 538ca6f..HEAD` gồm đủ cả 11 file, đúng cả 2 bên) — chỉ 2 commit message
bị tráo so với nội dung thật của nó. Tôi KHÔNG sửa tiếp (dừng mọi lệnh git write) vì agent kia có thể vẫn đang
chạy — sửa thêm dễ va lần nữa. Đề xuất điều phối: `git commit --amend` lại đúng 2 message cho khớp nội dung khi
chắc chắn không còn ai viết đồng thời vào repo, hoặc bỏ qua (nội dung đã đúng, chỉ message cosmetic).
