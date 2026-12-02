# Spike Task 19 — WhisperX, AudioLDM2, MMAudio, Real-ESRGAN, RIFE, DeepFilterNet (2/12/2026, cập nhật sau khi đo thật)

Ghi theo yêu cầu devkit: số đo thật hoặc "chưa đo" + lý do, không suy diễn.

**Đã đo thật (dùng cả 2/2 kernel GPU được phép cho spike này):** WhisperX — 2 lần chạy kernel thật trên Kaggle
(T4), cả hai lỗi ở bước nạp mô hình do xung đột phiên bản `torch`/`torchvision`/`transformers` trên image Kaggle
hiện tại, KHÔNG lấy được số |Δ| (chi tiết §1). **Đã thử cài thật (CPU, venv `C:/Users/admin/spike-venv` ngoài
worktree):** DeepFilterNet và Real-ESRGAN — cả hai lỗi thật ở bước `pip install` (chi tiết §4, §6), không chạy
được nên không có số SNR/Laplacian. MMAudio, RIFE: chưa thử (lý do riêng ở §3, §5).

**Kết luận chung: mọi mục đều giữ nguyên trạng — KHÔNG mục nào được nối vào pipeline chạy thật (không mục nào
"giữ"). Không có env flag nào được bật vì không có mục nào đo được lợi ích thật.**

## 1. WhisperX (căn phụ đề theo giọng thật, chạy chung kernel TTS)

- **Trạng thái: đã thử đo thật 2/2 lượt kernel được phép — cả hai lỗi, chưa có số |Δ|.**
- **Thiết lập đo:** tải 5 phút tiếng Việt thật từ `https://github.com/trongbao123/ma-ton-studio/releases/download/video-10000/long.mp4`
  (ffmpeg cắt giây 60→360, `-ar 24000 -ac 1`), đẩy 1 kernel GPU (T4) chạy `whisperx.load_model("medium", "cuda", language="vi")`
  rồi transcribe + `whisperx.align(...)` trên audio đó.
- **Kiểm trước khi chạy (đúng yêu cầu an toàn Kaggle):** `GET /api/v1/kernels/quota` lúc đo: GPU đã dùng
  3723 s / 108000 s (3,4 % tuần, dưới xa ngưỡng cảnh báo 70 %); `kernels/list` + `kernels/status` kernel gần
  nhất nhất (`mts-spike-run-mx4z86wh`) trả `"status":"complete"` → không có kernel nào đang chạy. Đủ điều kiện
  chạy an toàn.
- **Lượt 1** (`mts-spike-align-run-mx5ets6z`, 311 s GPU): `pip install -q whisperx` xong, nhưng `import whisperx`
  ném `ModuleNotFoundError: Could not import module 'Pipeline' ... from transformers` — `transformers` cài sẵn
  trên image Kaggle không khớp whisperx mới nhất (whisperx 3.x cần `transformers` bản cụ thể, pip không tự nâng
  vì ràng buộc version lỏng "coi như thoả").
- **Lượt 2** (`mts-spike-align-run-mx5f2038`, 355 s GPU): sửa bằng `pip install -q -U --upgrade-strategy eager
  whisperx` để ép pip nâng `transformers` theo đúng ràng buộc whisperx khai — nâng `transformers` xong lại kéo
  theo `torchvision` lệch bản với `torch` đã cài sẵn trên image: `RuntimeError: operator torchvision::nms does
  not exist` ngay khi `transformers` import `torchvision.transforms`, cùng chuỗi lỗi `Pipeline` như lượt 1.
- **Tổng GPU đã dùng cho spike này: 666 s (~11 phút)** — ghi nhận qua `kernels/quota` (không ảnh hưởng ngưỡng
  cảnh báo tuần). Dataset/kernel tạm đã xoá sau mỗi lượt (`deleteDataset`).
- **Kết luận: KHÔNG có số mean |Δ|** — cả 2 lượt được phép đều dừng ở lỗi môi trường trước khi tới bước align,
  không phải lỗi logic `run_align()`/`alignedCues()` đã viết trong Task 19 (code đó chưa được thực thi tới nơi
  trong lượt đo nào). Hướng sửa cho phiên sau (không cần thêm kernel để xác nhận hướng, chỉ cần thử lại):
  pin cứng một bộ `torch`/`torchvision`/`transformers`/`whisperx` tương thích đã biết hoạt động (vd cài theo
  `requirements.txt` chính thức của whisperx bằng `pip install --no-deps` cho từng gói theo đúng thứ tự, hoặc
  dùng image Docker riêng không phải base image Kaggle mới nhất), thay vì để pip tự giải quyết ràng buộc.
- Đã làm trong Task 19 (code sẵn sàng, chỉ chưa đo được số thật vì kẹt ở bước cài môi trường trên):
  - `kaggle/vieneu/run.py`: thêm `run_align()` — chạy sau khi đọc xong mọi đoạn, chỉ khi `jobs.get("align")`
    đúng (gói qua `pipeline/tts-kaggle.ts`, không phải biến môi trường `ALIGN=1` thật như brief gốc viết, vì
    `pushKernel`/`kernelPushBody` hiện không có đường truyền env var cho kernel — xem "Giả định" dưới cuối file).
    Dùng `whisperx.load_align_model(language_code="vi")` + `whisperx.align()` theo đúng text đã đọc (không cần
    transcribe lại — ta đã biết chính xác lời đọc). Lỗi ở bất cứ đâu (thiếu `whisperx`, model không nạp được,
    1 đoạn căn lỗi) chỉ log `MTS_ALIGN_SKIP` và bỏ qua, không chặn kernel TTS.
  - `pipeline/tts-kaggle.ts`: `KaggleTtsRequest.align`, ghi `align` vào `jobs.json`, tải `align.json` về
    `dir/align.json` sau khi kernel xong (`downloadAlignFile`), export `alignedCues(dir): Promise<Cue[] | null>`
    đọc + kiểm hợp lệ file đó.
  - `pipeline/narration.ts`: `effectiveCues(cues, alignedCues)` — dùng `alignedCues` khi có (không rỗng), không
    thì giữ `cues` (silencedetect) như cũ. **Chưa nối vào `pipeline/render.ts`** (ngoài phạm vi Task 19 — agent
    khác đang giữ file đó); `render.ts` cần tự gọi `alignedCues()` + `effectiveCues()` ở bước dựng phụ đề khi
    muốn dùng.
- Việc cần làm ở phiên đo thật: chạy 1 chương thật qua `tts-kaggle.ts` với `align: true`, lấy `align.json`,
  tính `mean(|cue.start − alignedCue.start|)` theo từng câu khớp gần nhất (hàm `matchedSubtitleDrifts` trong
  `pipeline/qc-machine.ts` đã có sẵn logic khớp cửa sổ — dùng lại được), rồi quyết định bật `effectiveCues` thật
  trong `render.ts`.

## 2. AudioLDM2 (kho SFX sinh một lần, cache mãi)

- **Trạng thái: chưa đo** (chưa chạy kernel AudioLDM2 thật, chưa nghe thử kết quả).
- Đã làm: `kaggle/audioldm/run.py` (kernel gom nhiều mô tả — đọc `jobs.json {items:[{key,type,description}]}`,
  sinh `sfx-<key>.wav` bằng `AudioLDM2Pipeline`, log `MTS_SFX key=... ok=... sec=...`); `pipeline/sfx-library.ts`
  — `sfxFor(type, description, dir)` (cache theo khoá mô tả, miss thì xếp hàng `queueSfxGeneration` + trả tạm
  tiếng có sẵn gần nhất cùng loại/`SFX_NEAREST_TYPE`, kho trống hoàn toàn thì trả 1 tiếng câm hợp lệ — không bao
  giờ chặn/ném lỗi) và `runSfxQueue(dir)` (gom cả hàng đợi vào 1 kernel, theo đúng mẫu `tts-kaggle.ts`).
- Vì "sinh một lần + cache vĩnh viễn" (§7.2, §13), đây là việc AN TOÀN để chạy thật bất cứ lúc nào có 1 kernel
  rảnh — không lặp lại mỗi video — nên có thể dùng 1 trong 2 slot kernel được phép cho việc này ở phiên sau mà
  không cần gấp trong phiên build.
- **Đồng bộ kho `sfx-library` giữa các video (release/Kaggle dataset) CHƯA làm trong Task 19** — phạm vi brief
  chỉ nói "release `sfx-library` hoặc Kaggle dataset" như một lựa chọn cơ chế, không bắt buộc chọn ngay; builder
  để `sfxFor`/`runSfxQueue` làm việc với một `dir` cục bộ (đã đồng bộ từ đâu là việc của caller, giống đúng mẫu
  `restoreTts`/`saveTts` trong `pipeline/release.ts` — tách khỏi logic cache). Việc nối `dir` đó với release
  thật (`ensureRelease`/`uploadAsset`/`gh release download` tag `sfx-library`) để lại cho task gọi `sfxFor` từ
  EDL thật.

## 3. MMAudio (âm thanh theo hình)

- **Trạng thái: chưa đo.** Chưa cài, chưa chạy, chưa nghe thử so với kho SFX hiện có (`sfx.ts` lavfi +
  `sfx-library.ts` AudioLDM2).
- Kết luận tạm: KHÔNG đưa vào pipeline (giữ nguyên §7.2: "chỉ giữ nếu nghe thử hơn kho hiện có"). Không có cơ
  sở đo để nói "hơn" — không bật.

## 4. Real-ESRGAN (nâng cấp ảnh tư liệu Commons độ phân giải thấp)

- **Trạng thái: đã thử cài thật trên CPU — lỗi thật ở `pip install`, chưa chạy được nên chưa có số Laplacian.**
- **Thiết lập:** venv CPU riêng `C:/Users/admin/spike-venv` (NGOÀI worktree, không đụng `node_modules`/python
  của repo) — `python3 -m venv`, cài `torch==2.15.0+cpu` (bản CPU chính thức từ `download.pytorch.org/whl/cpu`,
  thành công), `numpy`/`opencv-python-headless`/`pillow` (thành công).
- **Lỗi thật khi cài `basicsr`** (phụ thuộc bắt buộc của gói `realesrgan` trên PyPI): `pip install basicsr` (cả
  có và không `--no-build-isolation`) ném `KeyError: '__version__'` khi build metadata (`setup.py` dòng
  `get_version()`), vì `basicsr` (không còn maintain) đọc version qua cơ chế dựa vào module `distutils` —
  **`distutils` đã bị gỡ khỏi Python chuẩn từ 3.12** (máy build đang chạy Python 3.13.1). Thử gói thay thế không
  phụ thuộc `basicsr` (`realesrgan-ncnn-py`, chạy bằng ncnn/Vulkan) — PyPI không có bản cho Windows
  (`ERROR: Could not find a version that satisfies the requirement`).
- **Kết luận: KHÔNG đưa vào pipeline, chưa có số đo.** Hướng sửa cho phiên sau: dựng venv Python ≤ 3.11 riêng
  (basicsr cần `distutils`), hoặc chạy Real-ESRGAN trên Kaggle (image có Python cũ hơn + GPU, không cần sửa gì
  cục bộ) — đáng dùng 1 slot kernel cho việc này vì ảnh hưởng tới pipeline ảnh thật nếu đo có lợi.

## 5. RIFE (nội suy khung hình)

- **Trạng thái: chưa đo**, nhưng kết luận gần như chắc theo lý luận từ spec (§7.2): "RIFE gần như không có chỗ
  dùng với video tĩnh/bản đồ" — render hiện tại dựng từ ảnh tĩnh + Ken Burns + clip i2v ngắn (không phải video
  tốc độ khung hình thấp cần nội suy mượt). Không có cảnh nào trong 2 kênh hiện tại là candidate hợp lý để đo.
- Kết luận: KHÔNG đưa vào pipeline — không đo vì không có use case rõ để đo (không phải "đo rồi thấy không lợi",
  mà là "chưa có cảnh nào đáng đo"); ghi lại trung thực, không tự suy ra số liệu giả.

## 6. DeepFilterNet (khử nhiễu giọng VieNeu)

- **Trạng thái: đã thử cài thật trên CPU — lỗi thật ở `pip install`, chưa chạy được nên chưa có số SNR.**
- **Thiết lập:** đã cắt sẵn 3 đoạn 10 giây từ audio thật (`clip-0/1/2.wav`, cùng nguồn 5 phút tải ở §1) để làm
  mẫu đo SNR trước/sau — nhưng không tới được bước đo vì cài thất bại.
- **Lỗi thật khi cài** (cùng venv CPU `C:/Users/admin/spike-venv` ở §4): `pip install deepfilternet` (và gói lõi
  `deepfilterlib` nó phụ thuộc) ném `Cargo, the Rust package manager, is not installed or is not on PATH` —
  `deepfilterlib` không có wheel dựng sẵn cho Windows/Python 3.13 trên PyPI, phải tự biên dịch bằng
  Rust/`maturin`, máy build không có toolchain Rust (không cài thêm compiler hệ thống chỉ để chạy 1 spike).
- **Kết luận: KHÔNG bật, chưa có số đo.** Theo kinh nghiệm đã ghi trong `tts-kaggle.ts` (giọng VieNeu-TTS qua
  kernel GPU/CPU, không có ghi nhận user than nhiễu/rè — khác với trường hợp sfx "xèo xèo" đã sửa ở `sfx.ts`),
  vẫn ưu tiên thấp hơn WhisperX/AudioLDM2/Real-ESRGAN. Hướng sửa cho phiên sau: cài Rust (`rustup`) trước khi
  cài `deepfilternet`, hoặc chạy trên Kaggle (image Linux có thể có `cargo` sẵn/cài nhanh hơn qua `apt`).

## Giả định đã đặt (builder tự quyết theo mục 12 của spec)

- `ALIGN=1` trong brief được đọc là "có cờ bật WhisperX", hiện thực bằng field `align: boolean` trong
  `jobs.json` của kernel TTS (không phải biến môi trường thật) — `pushKernel`/Kaggle API trong repo này không
  có đường truyền biến môi trường cho kernel, chỉ có nội dung script + dataset đính kèm.
- `alignedCues(dir)` khai kiểu `Promise<Cue[] | null>` (brief viết `Cue[] | null` không có `Promise` — nhưng đọc
  file từ đĩa bắt buộc phải async, giống mọi hàm đọc cache khác trong `pipeline/*-kaggle.ts`/`tts-cache.ts`).
- `sfxFor` nhận thêm tham số `dir` (brief chỉ viết `sfxFor(type, description)`) vì thư mục cache phải do caller
  chỉ định (không có hằng số thư mục toàn cục trong repo này — mọi cache khác, `tts-cache.ts`/`release.ts`, đều
  nhận `dir` từ caller).

## Nối `effectiveCues` vào đường dựng (cập nhật theo yêu cầu điều phối viên, sau khi spike xong)

- **Kênh lịch sử (`pipeline/history-render.ts`): đã nối.** `withAlignedCues(narration, dir)` (export mới) gọi
  `alignedCues(dir)` + `effectiveCues()` ngay sau `narrate()` trong `narrateHistory()` — cả 2 nhánh (VieNeu/ivoi
  và Gemini dự phòng). Vì `narration.cues` được thay NGAY TẠI NGUỒN, mọi nơi đọc lại `narration.cues` ở hạ
  nguồn (`history-revision.ts:toAss` để đốt phụ đề, `history-revision.ts` → `runQcAndRevise({cues: narration.cues})`
  → `pipeline/crew/revision.ts:qcRound` gọi `machineQc({cues: cuesInFileTime(o.cues, ...)})`) tự động dùng đúng
  mốc WhisperX khi `dir/align.json` có — **không cần sửa `history-revision.ts`/`crew/revision.ts`** (đã kiểm
  tra: 2 file đó chỉ ĐỌC LẠI `narration.cues`/`o.cues` đã có, không tự tính cues riêng từ silencedetect).
  Có test (`pipeline/history-render.test.ts`): `withAlignedCues` (3 case: chưa có align.json / có align.json
  hợp lệ / align.json hỏng) + 1 test end-to-end qua `buildHistoryVideo` xác nhận `runQcAndRevise` nhận đúng mốc
  đã thay khi `dir` có `align.json`.
- **Kênh chuyện đời (`pipeline/life-revision.ts`/`pipeline/render.ts`): CHƯA nối — để lại follow-up**, theo
  đúng chỉ dẫn không đụng 2 file đó (agent khác đang giữ). Việc cần làm sau: thêm `withAlignedCues`-tương-tự
  (hoặc tái dùng thẳng `history-render.ts:withAlignedCues`, đã export) ngay sau bước đọc giọng trong luồng
  chuyện đời, trước khi `narration.cues` được dùng để đốt phụ đề/đưa vào QC máy.
- `effectiveCues`/`withAlignedCues` không đổi hành vi hiện tại khi chưa có `align.json` nào được sinh (vì chưa
  đo WhisperX thành công, §1) — cues vẫn là silencedetect như trước, chỉ "nối sẵn đường ống" để khi WhisperX đo
  xong và chạy thật ở phiên sau, mốc mới tự động chảy vào phụ đề + QC máy kênh lịch sử mà không cần sửa code lại.
