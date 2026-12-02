### Task 2: Bảng `crew_jobs`, `crew_lessons` + bộ ghi việc

**Files:**
- Modify: `src/db/schema.ts`; Create: `drizzle/0012_crew.sql` (+ `drizzle/meta/_journal.json`)
- Create: `pipeline/crew.ts`, `pipeline/crew.test.ts`

**Interfaces:**
- Consumes: `CrewRoleId` (Task 1).
- Produces: bảng `crewJobs` (cột như §6 spec; `status` text union `queued|running|done|returned|failed|skipped`; index `(video_id)`, `(role, started_at)`), bảng `crewLessons` (cột như §9 spec; `status` `trial|active|retired`; `trialVideoIds int[]`, `metricBefore/After jsonb`, `reason text`). `type CrewJobCtx = { videoId?: number; chapterId?: number; seriesId?: number; runUrl?: string }`; `class CrewRecorder { start(role, ctx, attempt?): Promise<CrewJobHandle> }`; `CrewJobHandle.done({ summary, output?, score?, model? })`, `.returned(reason)`, `.fail(err)`, `.skip(reason)`; `capOutput(output: unknown, maxBytes = 200_000): unknown` (quá → `{ truncated: true, bytes }`); `crewJobsFor(videoId): Promise<CrewJob[]>`.

- [ ] **Step 1: Test** `crew.test.ts` (DB tiêm bằng fake insert/update): `start` ghi `running` + `started_at`; `done` ghi `finished_at`, summary cắt ≤ 300 ký tự, `model`; DB ném lỗi → `start/done` không ném (chỉ `console.warn`), trả handle no-op; `capOutput` object 300 KB → `{truncated:true}`, object nhỏ giữ nguyên.
- [ ] **Step 2: Run** → FAIL. **Step 3:** schema + migration + `crew.ts`. **Step 4:** PASS; chạy `node scripts/migrate.mjs` trên DB Supabase (`.env.local` DB_URL) → bảng tồn tại (`select count(*) from crew_jobs`).
- [ ] **Step 5: Commit** `feat(crew): bảng crew_jobs/crew_lessons + CrewRecorder`.

