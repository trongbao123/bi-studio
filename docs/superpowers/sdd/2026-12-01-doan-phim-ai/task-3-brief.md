### Task 3: Gắn các vai đang có vào `crew_jobs` (không đổi hành vi)

**Files:** Modify: `pipeline/history-render.ts`, `pipeline/history-script.ts`, `pipeline/render.ts`, `pipeline/compile.ts`, `src/lib/story/editor.ts`, `src/lib/story/storyboard.ts` (trả model), `pipeline/images.ts` (trả model đã vẽ — đã có), `pipeline/youtube.ts`.

**Interfaces:** Consumes `CrewRecorder` (Task 2). Vai gắn: writer, fact-checker, script-editor (mở đầu), director, archivist, image-artist, character, voice, post-supervisor (khung dựng hiện tại), graphic (thumbnail), seo (agent meta), channel-manager (đăng). Summary mẫu: director `"Chia 412 cảnh: 180 bản đồ, 150 tranh, 78 thẻ, 4 3D"`; image-artist `"Vẽ 37 tranh (Grok 31, GPT 6), 113 tranh Commons"`.

- [ ] **Step 1: Test** `pipeline/history-render.test.ts` thêm: với renderers giả + recorder giả, `buildHistoryVideo` gọi `start("voice")…done`, `start("director")…done` với summary chứa số cảnh, `image-artist` summary đếm theo AI; lỗi ở dựng cảnh → job đang chạy `fail`.
- [ ] **Step 2–4:** FAIL → gắn → PASS (các test cũ vẫn xanh).
- [ ] **Step 5: Commit** `feat(crew): ghi việc các vai đang có`.

