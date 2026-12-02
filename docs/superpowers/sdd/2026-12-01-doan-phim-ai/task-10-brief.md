### Task 10: Chấm điểm QC + quyết định

**Files:** Create: `src/lib/crew/qc-score.ts`, `src/lib/crew/qc-score.test.ts`

**Interfaces:** Produces `QC_WEIGHTS` (Global Constraints); `type QcThresholds = { pass: 90; light: 80; revise: 60 }` (đọc `app_settings["qc_thresholds"]`, mặc định như vậy); `scoreVideo(windows: (QcWindowVerdict | "skipped")[], machine: MachineQc): { score: number | null; byCriterion; aiCoverage: number }` (điểm tiêu chí = trung bình các cửa sổ có điểm, trọng số chia lại khi `null`; `technical` = `machine.technicalScore`; aiCoverage = tỉ lệ cửa sổ có verdict); `decide(o: { score; aiCoverage; machinePass; round: number; policy: "auto"|"approve"|"hybrid" }): "publish" | "approval" | "light_fix" | "revise" | "held" | "reject"`.

- [ ] **Step 1: Test** bảng quyết định:
  - machinePass=false → `revise` (round < 2) / `held` (round = 2).
  - hybrid, 93, coverage 1 → `publish`; 85, round 0 → `light_fix`; 85, round ≥ 1 → `approval`; 70, round 0/1 → `revise`; 70, round 2 → `held`; 55 → `reject`.
  - coverage < 1 (có cửa sổ skip) và 95 → `approval` (chưa ai xem đủ).
  - score null (Gemini skip hết) → `approval`.
  - policy `auto`, 85 round ≥1 → `publish`; policy `approve`, 95 → `approval`.
  - `scoreVideo`: tiêu chí `characterConsistency` null mọi cửa sổ → trọng số 15% chia đều theo tỉ lệ cho tiêu chí còn lại (tổng vẫn 100).
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(qc): chấm điểm có trọng số + bảng quyết định`.

