### Task 14: Analyst + vòng đời quy tắc

**Files:** Create: `src/lib/crew/analyst.ts` (thuần), `src/lib/crew/analyst.test.ts`, `pipeline/crew/analyst-job.ts`. Modify: `pipeline/daily.ts` (hoặc nơi `daily.yml` gọi) thêm bước analyst.

**Interfaces:** `findDrops(curve, seconds, topN = 3): { at: number; drop: number }[]` (độ dốc giảm lớn nhất trên cửa sổ 5 % thời lượng, bỏ 3 % đầu — rơi tự nhiên); `shotAt(edl, shots, at): EdlShot | null`; `trialSize(videosLast14Days: number): 3 | 5`; `evaluateLesson(o: { before: number[]; after: number[]; startedAt: Date; now: Date; n: number }): { status: "trial"|"active"|"retired"; reason: string; fewSamples: boolean }` (metric = retention 30 s trung bình; `active` khi trung bình sau ≥ trước + 2 điểm %; `retired` khi không; chưa đủ n và < 21 ngày → giữ `trial`); `runAnalyst(channel)`: video đăng ≥ 48 h chưa có `crew_jobs(role=analyst)` → retentionCurve → findDrops → map về shot/EDL/đoạn kịch bản → Gemini→Claude viết nhận định + đề xuất ≤ 1 quy tắc/vai có bằng chứng → insert `crew_lessons` (`trial`, ≤ M=5 active/vai) → đánh giá các quy tắc trial.

- [ ] **Step 1: Test**: `findDrops` đường cong có cú rơi 10 % ở 40 % → `at≈0.40*seconds`; cú rơi trong 3 % đầu bị bỏ; `evaluateLesson` before [40,42] after [45,46], n=2 → active; after [40] < n, 10 ngày → trial; 25 ngày, 1 mẫu → đánh giá + `fewSamples:true`; `trialSize(2)=3`, `trialSize(6)=5`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): Analyst + Sổ kinh nghiệm (trial/active/retired)`.

