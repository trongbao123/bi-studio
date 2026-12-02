### Task 11: Vòng sửa

**Files:** Create: `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`. Modify: `pipeline/history-render.ts`, `pipeline/render.ts`/`compile.ts`.

**Interfaces:** Consumes `patchEdl`, `machineQc`, `reviewVideoWindow`, `scoreVideo`, `decide`, `CrewRecorder`. Produces `issuesToShots(issues: QcIssue[], shots: { id: string; start: number; end: number }[], minorToo: boolean): Map<string, QcIssue[]>`; `runQcAndRevise(o: { videoId; channel; file; shots; edl; rerender: (shotIds: string[], edl: Edl) => Promise<string /* file mới */>; redraw?: (shotId, note) => Promise<void>; ... }): Promise<{ file: string; decision; score; rounds: number }>` — mỗi vòng: QC máy toàn bộ + QC AI (vòng 0: mọi cửa sổ; vòng ≥1: chỉ cửa sổ ±15 s quanh shot đã sửa, cửa sổ khác giữ verdict cũ) → `decide` → `revise|light_fix` thì `patchEdl` + `redraw` cho issue `visualMatch` → `rerender` → lặp; giữ **bản có điểm cao nhất**; QC AI bị skip (quota/lỗi) → `notify` Telegram "Video #id chưa được Gemini xem"; ghi `crew_jobs` (`qc` attempt n, `film-editor` returned/attempt n).
- Lịch sử: `rerender` dựng lại file cảnh của shot đổi + `joinWithTransitions` lại. Chuyện đời: `rerender` dựng nhóm timeline chứa shot bằng đường ffmpeg CPU (`buildStillVideo` cho nhóm), cắt thay ở ranh giới nhóm (`-c copy`, cùng codec/pix_fmt/fps với bản Kaggle — kiểm bằng ffprobe trước khi ghép, lệch thì encode lại nhóm đó cho khớp).

- [ ] **Step 1: Test**: `issuesToShots` issue 10–14 s phủ shot 8–12 và 12–16 → cả hai shot; `minor` bị bỏ khi `minorToo=false`; `runQcAndRevise` (mọi phụ thuộc giả): vòng 0 điểm 70 → patch + rerender đúng shot → vòng 1 điểm 92 → `publish`, rounds 1; vòng 1 điểm 65 (< 70 vòng 0) → bản trả về là file vòng 0, sau vòng 2 vẫn < 80 → `held`; QC AI vòng 1 chỉ gọi cho cửa sổ chứa shot sửa (đếm lời gọi).
- [ ] **Step 2–4:** FAIL → implement → PASS. Nối vào `buildHistoryVideo` (thay `historyQc` + keepVideo flow: QC → vòng sửa → keepVideo với decision) và đường compile chuyện đời.
- [ ] **Step 5: Commit** `feat(crew): vòng sửa QC → Editor → dựng lại đoạn lỗi`.

