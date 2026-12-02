### Task 19: Âm thanh & phụ đề (WhisperX, AudioLDM2) + spike mô hình

**Files:** Modify: `kaggle/vieneu/run.py` (thêm bước WhisperX align khi `ALIGN=1`), `pipeline/tts-kaggle.ts`, `pipeline/narration.ts` (dùng mốc căn khi có); Create: `kaggle/audioldm/run.py`, `pipeline/sfx-library.ts` (+test), `docs/superpowers/specs/2026-12-01-doan-phim-ai-spikes.md`.

**Interfaces:** `alignedCues(dir): Cue[] | null` (đọc `align.json` từ kernel TTS); `sfxFor(type: SfxType, description: string): Promise<string>` → file trong cache `sfx-library` (release `sfx-library` hoặc Kaggle dataset); thiếu → hàng đợi sinh AudioLDM2 (một kernel gom nhiều mô tả), lần này dùng tiếng có sẵn gần nhất.
- [ ] **Step 1:** WhisperX trong kernel TTS: chạy 1 chương thật → `align.json`; đo lệch phụ đề trước/sau (trung bình |Δ|) → ghi spike file.
- [ ] **Step 2: Test** `sfxFor` cache hit/miss (fs giả).
- [ ] **Step 3: Spike** MMAudio, Real-ESRGAN (3 tranh Commons < 1000 px), RIFE, DeepFilterNet (3 đoạn VieNeu): mỗi cái chạy 1 lần trên Kaggle/local, so bằng tai/mắt + số đo (SSIM/độ nét Laplacian, SNR) → kết luận giữ/bỏ trong spike file; chỉ cái "giữ" mới nối vào pipeline sau cờ env mặc định tắt.
- [ ] **Step 4: Commit** `feat(audio): WhisperX căn phụ đề, kho SFX AudioLDM2, kết luận spike`.

