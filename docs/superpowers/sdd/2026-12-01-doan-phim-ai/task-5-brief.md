### Task 5: Film Editor

**Files:** Create: `pipeline/crew/film-editor.ts`, `pipeline/crew/film-editor.test.ts`, `src/lib/crew/prompts/film-editor.ts`

**Interfaces:**
- Consumes: `crewRoutes`, `clampEdl`, `defaultEdl`, `lessonsFor` (Task 15 — tạm `() => ""` cho tới Task 15, có TODO-free stub: tham số `lessons: string` truyền từ ngoài).
- Produces: `editWindows(shots: DirectorShot[], windowSeconds = 600, context = 30): { from: number; to: number; shotIds: string[] }[]`; `runFilmEditor(o: { shots; cues; channel; seconds; lessons: string; provider: TextProvider; recorder?: CrewJobHandle }): Promise<{ edl: Edl; fixes: string[]; model?: string }>`; `patchEdl(o: { edl; issues: QcIssue[]; shots; cues; channel; seconds; lessons; provider }): Promise<Edl>` (chỉ trả shot bị nêu, gộp vào EDL cũ, kẹp lại).

- [ ] **Step 1: Test**: `editWindows` 5400 s shots 4 s → 9 cửa sổ, mọi shot thuộc đúng 1 cửa sổ (không trùng không thiếu), cửa sổ cuối kết thúc = tổng; `runFilmEditor` với provider giả trả EDL theo cửa sổ → kết quả gộp đủ shot đúng thứ tự, nhạc các cửa sổ nối liền; provider ném ở cửa sổ 3 → cửa sổ 3 dùng `defaultEdl`, `fixes` ghi rõ; provider ném `QuotaExhaustedError` mọi cửa sổ → trả `defaultEdl` toàn bộ, không ném. `patchEdl` chỉ đổi shot trong issues, shot khác giữ nguyên tham chiếu giá trị.
- [ ] **Step 2–4:** FAIL → implement (prompt: phong cách kênh §2 spec, biên `CHANNEL_STYLE`, KHÔNG đổi lời, output JSON đúng `edlSchema`; nhận cues theo câu có mốc) → PASS.
- [ ] **Step 5: Commit** `feat(crew): Film Editor sinh EDL theo cửa sổ`.

