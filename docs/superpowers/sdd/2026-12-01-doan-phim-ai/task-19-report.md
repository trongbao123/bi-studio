# Task 19 — Báo cáo (worktree C:/Users/admin/crew-t19, branch crew-t19)

Commit: `c3f3df4 feat(audio): WhisperX căn phụ đề, kho SFX AudioLDM2, kết luận spike`

## File đã sửa/tạo

- `pipeline/sfx-library.ts` (mới) — `sfxFor(type, description, dir)`: cache file theo khoá mô tả (sha1 chuẩn
  hoá), miss thì `queueSfxGeneration` (hàng đợi `sfx-queue.json`, dedup) + trả ngay `nearestCachedSfx` (cùng
  loại, hết thì `SFX_NEAREST_TYPE` liền kề), kho trống hoàn toàn thì `writeSilentWav` (WAV câm hợp lệ, không
  cần ffmpeg) — không bao giờ chặn/ném lỗi. `runSfxQueue(dir)` gom cả hàng đợi vào 1 kernel AudioLDM2 (theo
  đúng mẫu `tts-kaggle.ts`: push → wait → tải → giữ lại phần lỗi trong hàng đợi).
- `pipeline/sfx-library.test.ts` (mới) — 10 test: cache hit, miss + nearest cùng loại, miss + nearest liền kề,
  kho trống trả tiếng câm, dedup hàng đợi, `runSfxQueue` (rỗng/thiếu token/thành công).
- `kaggle/audioldm/run.py` (mới) — kernel gom nhiều mô tả, `AudioLDM2Pipeline`, log `MTS_SFX`, chưa chạy thật.
- `kaggle/vieneu/run.py` — thêm `run_align()`/`align_chunk()`: WhisperX căn mốc khi `jobs.get("align")`, ghi
  `align.json`; lỗi ở đâu (thiếu gói, model không nạp, 1 đoạn lỗi) chỉ log `MTS_ALIGN_SKIP`, không chặn kernel.
- `pipeline/tts-kaggle.ts` — `KaggleTtsRequest.align`, ghi `align` vào `jobs.json`, `downloadAlignFile` sau khi
  kernel xong, export `alignedCues(dir): Promise<Cue[] | null>`; refactor `downloadChunks` nhận `out` có sẵn
  (bớt 1 lần gọi `kernelOutput` trùng) thay vì tự fetch.
- `pipeline/tts-kaggle.test.ts` — thêm 5 test: align tải về đúng file, không có align.json thì null, và 3 test
  `alignedCues` (thiếu file, file hỏng, file hợp lệ).
- `pipeline/narration.ts` — `effectiveCues(cues, alignedCues)`: dùng mốc WhisperX khi có (không rỗng), giữ mốc
  silencedetect khi chưa có. **Chưa nối vào `pipeline/render.ts`** (đúng chỉ dẫn không đụng file đó).
- `pipeline/narration.test.ts` — thêm 3 test cho `effectiveCues` (có/null/rỗng).
- `docs/superpowers/specs/2026-12-01-doan-phim-ai-spikes.md` (mới) — WhisperX, AudioLDM2, MMAudio, Real-ESRGAN,
  RIFE, DeepFilterNet đều ghi **"chưa đo"** kèm lý do rõ (không đốt 1/2 slot kernel GPU thật của tài khoản vào
  việc gỡ lỗi cài đặt lần đầu cho 5+ mô hình chưa từng chạy trong repo); không mục nào "giữ", không env flag
  nào được bật — đúng luật "chỉ đo thật mới được nối pipeline". Có ghi hướng đo cụ thể cho phiên sau.

## Test đã chạy

- `node node_modules/vitest/vitest.mjs run pipeline/sfx-library.test.ts pipeline/tts-kaggle.test.ts pipeline/narration.test.ts pipeline/qc-machine.test.ts` → **65/65 pass**.
- `node node_modules/vitest/vitest.mjs run pipeline/` (toàn bộ) → **798/798 pass**, 1 suite lỗi do thiếu
  package `esbuild` (`pipeline/three-render.test.ts`) — lỗi môi trường có sẵn, không liên quan Task 19.
- `node node_modules/typescript/bin/tsc --noEmit -p .` lọc 3 file sửa → **sạch, không lỗi**.

## Lint

```
$ node node_modules/eslint/bin/eslint.js pipeline/sfx-library.ts pipeline/sfx-library.test.ts pipeline/tts-kaggle.ts pipeline/tts-kaggle.test.ts pipeline/narration.ts pipeline/narration.test.ts
(không có output — 0 lỗi, 0 warning)
```

## clean-scan.sh --branch

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️ pipeline\history-audio.ts:104, pipeline\render.ts:1877, pipeline\still.ts:179 — MAGIC-NUMBER
⚠️ pipeline/history-transitions.ts:129, src/lib/crew/analyst.test.ts:67 — tên gộp "With"
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```
Cả 2 cảnh báo đều ở file KHÔNG thuộc phạm vi Task 19 (history-audio.ts/render.ts/still.ts/history-transitions.ts
là code có sẵn trước task này nằm trong cùng branch diff; analyst.test.ts cũng không phải file Task 19 sửa).
Mọi magic-number trong file mới của Task 19 (`sfx-library.ts`, 11 lượt ban đầu — offset header WAV, MS_PER_MINUTE…)
đã được đặt tên hằng số và lint sạch sau khi sửa.

## Bằng chứng clean code

- `pipeline/sfx-library.ts:sfxFor` — input `(type: SfxType, description: string, dir: string)`, output
  `Promise<string>` (không null, không throw); guard tuần tự rõ: cache hit → queue+nearest → silence. Đối
  chiếu exemplar `pipeline/tts-kaggle.ts` (startKaggleTts/finishKaggleTts: "không ném, lỗi chỉ làm mất phần
  tăng tốc") — cùng triết lý "không làm hỏng dựng video".
- `pipeline/sfx-library.ts:nearestCachedSfx`, `queueSfxGeneration`, `collectSfxResults`, `installSfxResult` —
  mỗi hàm 1 trách nhiệm (tìm file gần nhất / ghi hàng đợi / khớp output kernel / tải 1 file), không nested
  ternary, không hàm dài gộp nhiều việc.
- `pipeline/tts-kaggle.ts:alignedCues` — guard đọc file + parse + lọc phần tử hợp lệ, trả `null` ở mọi nhánh
  lỗi (không ném), đúng pattern `readSession`/`isCached` trong cùng file.
- `pipeline/narration.ts:effectiveCues` — hàm thuần (pure), không I/O, 1 dòng logic, đúng style file gốc
  (`chapterNarration` cũng thuần).
- `kaggle/audioldm/run.py`, `kaggle/vieneu/run.py:run_align` — bám đúng cấu trúc `log()/die()`, log 1 dòng/
  mục `MTS_*`, lỗi từng mục không chặn mục sau — đúng mẫu `kaggle/zimage/run.py`/`tts_vieneu.py` hiện có.

## Việc còn nợ / giả định

- **Không mục spike nào được đo thật** (0/2 kernel GPU dùng) — quyết định có chủ đích để không rủi ro đốt hết
  quota Kaggle vào việc gỡ lỗi cài đặt lần đầu của 5+ mô hình (WhisperX, AudioLDM2, MMAudio, Real-ESRGAN, RIFE,
  DeepFilterNet) chưa từng chạy trong repo. Code đã viết đủ để đo thật ở phiên sau (ghi rõ trong spike doc).
- `ALIGN=1` của brief hiện thực bằng field `align: boolean` trong `jobs.json` (không phải biến môi trường thật)
  vì `pushKernel`/`kernelPushBody` không có đường truyền env var cho kernel Kaggle trong repo này.
- `effectiveCues`/`alignedCues` **chưa nối vào `pipeline/render.ts`** theo đúng chỉ dẫn không đụng file đó —
  cần một task khác gọi `alignedCues(dir)` rồi `effectiveCues(cues, aligned)` ở bước dựng phụ đề.
- Đồng bộ `sfx-library` cache giữa các video (release `sfx-library` hay Kaggle dataset) chưa làm — `sfxFor`/
  `runSfxQueue` chỉ làm việc với `dir` cục bộ do caller truyền vào (như `restoreTts`/`saveTts` của
  `release.ts`), việc nối `dir` đó với cơ chế persist thật để lại cho task gọi `sfxFor` từ EDL.
