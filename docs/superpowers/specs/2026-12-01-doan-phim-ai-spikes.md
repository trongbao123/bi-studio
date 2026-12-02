# Spike Task 19 — WhisperX, AudioLDM2, MMAudio, Real-ESRGAN, RIFE, DeepFilterNet (2/12/2026)

Ghi theo yêu cầu devkit: số đo thật hoặc "chưa đo" + lý do, không suy diễn. Không có mục nào dưới đây được đo
thật trong phiên build Task 19 — lý do chung: tài khoản Kaggle chỉ cho ≤ 2 kernel GPU thật cho CẢ các spike
này (global constraint), và mọi mô hình liệt kê (WhisperX, AudioLDM2, MMAudio, Real-ESRGAN, RIFE, DeepFilterNet)
đều CHƯA được cài/thử trong kernel hoặc máy local của builder trước đây — chạy thật ngay lần đầu có rủi ro cao
tốn hết 1–2 slot kernel còn lại của cả tài khoản vào việc gỡ lỗi cài đặt (thiếu gói, model tải không về, version
Torch/CUDA không khớp…) thay vì vào việc đo. Quyết định: KHÔNG đốt kernel thật trong phiên này; code đã viết đủ
để chạy đo thật ở phiên sau (có người theo dõi kernel trực tiếp, sẵn sàng gỡ lỗi lần đầu).

**Kết luận chung: mọi mục đều giữ nguyên trạng — KHÔNG mục nào được nối vào pipeline chạy thật (không mục nào
"giữ"). Không có env flag nào được bật vì không có mục nào đủ căn cứ để bật.**

## 1. WhisperX (căn phụ đề theo giọng thật, chạy chung kernel TTS)

- **Trạng thái: chưa đo.** Lý do: chưa chạy kernel TTS thật với `align: true` để lấy `align.json` và so lệch
  trung bình |Δ| so với mốc `silencedetect` hiện tại.
- Đã làm trong Task 19 (sẵn sàng đo lần sau, không cần sửa thêm):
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

- **Trạng thái: chưa đo.** Brief yêu cầu đo trên 3 tranh Commons < 1000px bằng SSIM/độ nét Laplacian; chưa chọn
  3 ảnh, chưa cài Real-ESRGAN (cục bộ hay Kaggle), nên chưa có số đo.
- Kết luận tạm: KHÔNG đưa vào pipeline. Ghi chú hướng đo cho phiên sau: đo độ nét Laplacian (`cv2.Laplacian(...).var()`)
  của ảnh gốc vs ảnh đã nâng cấp — biên nên dùng: nâng > ~20% mới coi "có lợi đo được" (ảnh tư liệu lịch sử, zoom
  ≤ 1.12 nên lợi ích thực tế có thể nhỏ).

## 5. RIFE (nội suy khung hình)

- **Trạng thái: chưa đo**, nhưng kết luận gần như chắc theo lý luận từ spec (§7.2): "RIFE gần như không có chỗ
  dùng với video tĩnh/bản đồ" — render hiện tại dựng từ ảnh tĩnh + Ken Burns + clip i2v ngắn (không phải video
  tốc độ khung hình thấp cần nội suy mượt). Không có cảnh nào trong 2 kênh hiện tại là candidate hợp lý để đo.
- Kết luận: KHÔNG đưa vào pipeline — không đo vì không có use case rõ để đo (không phải "đo rồi thấy không lợi",
  mà là "chưa có cảnh nào đáng đo"); ghi lại trung thực, không tự suy ra số liệu giả.

## 6. DeepFilterNet (khử nhiễu giọng VieNeu)

- **Trạng thái: chưa đo.** Brief/spec: "chỉ bật nếu đo VieNeu có nhiễu (spike, mặc định tắt)" — 3 đoạn VieNeu
  cần đo SNR trước/sau chưa được chọn, DeepFilterNet chưa cài.
- Kết luận tạm: KHÔNG bật. Theo kinh nghiệm đã ghi trong `tts-kaggle.ts` (giọng VieNeu-TTS qua kernel GPU/CPU,
  không có ghi nhận user than nhiễu/rè — khác với trường hợp sfx "xèo xèo" đã sửa ở `sfx.ts`), nên ưu tiên thấp
  hơn AudioLDM2/WhisperX khi có slot kernel rảnh ở phiên sau.

## Giả định đã đặt (builder tự quyết theo mục 12 của spec)

- `ALIGN=1` trong brief brief được đọc là "có cờ bật WhisperX", hiện thực bằng field `align: boolean` trong
  `jobs.json` của kernel TTS (không phải biến môi trường thật) — `pushKernel`/Kaggle API trong repo này không
  có đường truyền biến môi trường cho kernel, chỉ có nội dung script + dataset đính kèm.
- `alignedCues(dir)` khai kiểu `Promise<Cue[] | null>` (brief viết `Cue[] | null` không có `Promise` — nhưng đọc
  file từ đĩa bắt buộc phải async, giống mọi hàm đọc cache khác trong `pipeline/*-kaggle.ts`/`tts-cache.ts`).
- `sfxFor` nhận thêm tham số `dir` (brief chỉ viết `sfxFor(type, description)`) vì thư mục cache phải do caller
  chỉ định (không có hằng số thư mục toàn cục trong repo này — mọi cache khác, `tts-cache.ts`/`release.ts`, đều
  nhận `dir` từ caller).
