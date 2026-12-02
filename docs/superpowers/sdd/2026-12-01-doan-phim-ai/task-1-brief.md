### Task 1: Sổ nhân sự + chuỗi AI theo vai

**Files:**
- Create: `src/lib/crew/roster.ts`, `src/lib/crew/roster.test.ts`, `src/lib/crew/overrides.ts`, `src/lib/crew/overrides.test.ts`
- Modify: `src/lib/ai/types.ts` (TextRequest), `src/lib/ai/index.ts` (RouterProvider.run)

**Interfaces:**
- Produces: `type CrewRoleId` (28 id theo bảng §5.2 spec: `producer, researcher, story-architect, writer, critic, script-editor, fact-checker, director, character, archivist, image-artist, video-artist, voice, post-supervisor, film-editor, motion, colorist, sound, music, audio-engineer, subtitles, graphic, qc, retention, seo, channel-manager, analyst, gpu-engineer`); `type Department`; `type CrewRole` (đúng trường §5.1 spec); `ROSTER: CrewRole[]`; `roleById(id: CrewRoleId): CrewRole`; `type CrewOverrides = Partial<Record<CrewRoleId, { models?: Route[]; enabled?: boolean }>>`; `loadCrewOverrides(): Promise<CrewOverrides>` (key `crew_overrides`, cache 60 s); `crewRoutes(id, overrides): Route[]`; `roleEnabled(id, overrides): boolean`. `TextRequest.routes?: Route[]` — có thì RouterProvider dùng chuỗi này thay `task`.

- [ ] **Step 1: Test** `roster.test.ts`: `ROSTER` có đúng 28 vai, id duy nhất; mọi vai có đủ 10 trường không rỗng (responsibilities/skills/tools/permissions length ≥ 1); `roleById("video-artist").optional === true`; `film-editor`, `qc`, `critic` có `models[0]`; `critic.models[0].provider !== writer.models[0].provider`; `qc.models[0].provider === "gemini-cli"` và `qc.models[1].provider === "gemini"`; `video-artist` không có route Grok.
- [ ] **Step 2: Test** `overrides.test.ts`: `crewRoutes("film-editor", {})` = mặc định; ghi đè `{ "film-editor": { models: [{provider:"gemini",model:""}] } }` thắng; ghi đè models rỗng → mặc định; `roleEnabled("video-artist", {})===false`, `roleEnabled("qc", {})===true`, ghi đè `enabled:true` bật video-artist.
- [ ] **Step 3: Test** trong `src/lib/ai/index.test.ts` (tạo nếu chưa có): RouterProvider với `routes:[A,B]`, A ném lỗi thường → gọi B, `lastModel` = model của B; A ném `QuotaExhaustedError` và B cũng → ném `QuotaExhaustedError`; không có `routes` → hành vi cũ theo `task`.
- [ ] **Step 4: Run** `pnpm exec vitest run src/lib/crew src/lib/ai/index.test.ts` → FAIL.
- [ ] **Step 5: Implement** roster (mỗi vai copy trách nhiệm/AI/công cụ/chuẩn nghiệm thu/dự phòng từ §5.2 + §7–9 spec), overrides, `routes` trong RouterProvider (lọc route có key như hiện tại).
- [ ] **Step 6: Run** lại → PASS; `pnpm exec tsc --noEmit` không lỗi mới.
- [ ] **Step 7: Commit** `feat(crew): sổ nhân sự 28 vai + chuỗi AI theo vai`.

