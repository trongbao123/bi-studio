### Task 17: Critic + Script Editor toàn kịch bản

**Files:** Modify: `src/lib/story/editor.ts` (+test).

**Interfaces:** `critiqueScript(o: { text; channel; rules; routes }): Promise<{ score: number; issues: { para: number; kind: "logic"|"pacing"|"emotion"|"hook"|"clarity"; note: string }[] }>`; `reviseScript(o: { text; issues; channel; routes }): Promise<string>` (Script Editor, chỉ sửa đoạn có issue, giữ nguyên dữ kiện lịch sử — lịch sử chạy lại fact-check trên đoạn sửa); vòng tối đa 1 lần sau mở đầu; Critic dùng chuỗi `critic` (Codex trước).

- [ ] **Step 1: Test**: chỉ đoạn có issue bị thay; số đoạn giữ nguyên; lịch sử → gọi fact-check cho đoạn sửa; provider quota → trả nguyên văn + warning.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): Critic + Script Editor toàn kịch bản`.

