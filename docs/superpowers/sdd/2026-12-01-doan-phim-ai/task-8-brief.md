### Task 8: QC máy gộp

**Files:** Create: `pipeline/qc-machine.ts`, `pipeline/qc-machine.test.ts`, `pipeline/fixtures/qc/*.txt` (log ffmpeg mẫu). Modify: `pipeline/qc.ts`, `pipeline/history-render.ts` (`historyQc` gọi qua đây).

**Interfaces:** Produces `type MachineQc = { pass: boolean; technicalScore: number; problems: { at?: number; kind: "duration"|"black"|"freeze"|"silence"|"clipping"|"loudness"|"subtitle_drift"|"license"; note: string }[] }`; `machineQc(o: { file: string; expectedSeconds: number; cues?: Cue[]; alignedCues?: Cue[]; images?: ArtImage[] }): Promise<MachineQc>`; parser thuần `parseFreeze(log)`, `parseSilence(log, minSeconds = 3)`, `parseTruePeak(log)`; `technicalScore` = 100 − 25/lỗi nặng − 5/lỗi nhẹ, sàn 0.

- [ ] **Step 1: Test** parser với fixture: freeze 2 đoạn → 2 vấn đề có `at`; silence 4.2 s giữa video → 1 vấn đề, silence 2 s → không; true peak −0.3 dBTP → clipping; lệch phụ đề > 0.5 s trung bình → `subtitle_drift`; `historyQc` cũ vẫn ra cùng danh sách lỗi như trước (test cũ xanh).
- [ ] **Step 2–4:** FAIL → implement (ffmpeg `freezedetect=n=-60dB:d=2`, `silencedetect=n=-45dB:d=3`, `ebur128=peak=true`) → PASS.
- [ ] **Step 5: Commit** `feat(qc): QC máy gộp — đứng hình, mất tiếng, rè, lệch phụ đề`.

