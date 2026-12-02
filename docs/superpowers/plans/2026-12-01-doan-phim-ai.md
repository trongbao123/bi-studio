# Đoàn phim AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến pipeline thành đoàn phim AI: sổ nhân sự 28 vai, Film Editor sinh EDL, QC máy + Gemini, vòng sửa, chính sách đăng lai, Analyst + Sổ kinh nghiệm, và các phòng trong Studio.

**Architecture:** Điều phối tất định bằng code (không agent tự do). Mỗi vai là một hàm có đầu vào/ra zod, chọn AI theo chuỗi của vai (sổ nhân sự + ghi đè `app_settings`), ghi việc vào bảng `crew_jobs`. Renderer cố định thực thi EDL đã kẹp theo phong cách kênh. UI đọc `crew_jobs`/`crew_lessons`.

**Tech Stack:** Next.js (đọc `node_modules/next/dist/docs/` trước khi viết route/page — AGENTS.md), TypeScript, drizzle + Postgres (Supabase), zod, vitest, ffmpeg, resvg, Kaggle kernels (Python), Gemini CLI / Gemini API, Claude/Codex CLI qua `RouterProvider`.

**Spec:** `docs/superpowers/specs/2026-12-01-doan-phim-ai-design.md`

## Global Constraints

- Không mua AI mới; chỉ: claude-cli, codex-cli, gemini-cli (gói Google AI Pro), GEMINI_API_KEY, Grok OAuth (`GROK_AUTH_JSON`, chỉ ảnh — KHÔNG Grok video), vidIQ (phụ), YouTube OAuth, Kaggle (1 tài khoản, ≤ 2 kernel GPU đồng thời).
- Không thêm cron Vercel (Hobby đã dùng 2): việc định kỳ chạy trong `daily.yml` / `/api/cron/daily`.
- Editor/QC/Research KHÔNG được sửa lời kể; chỉ Writer + Fact Checker.
- Phong cách: lịch sử chỉ chuyển cảnh `cut|ink|smoke|dip_black`, zoom ≤ 1.12; chuyện đời tĩnh, cảm xúc. EDL lạ/hỏng → hằng số hiện tại, video vẫn ra.
- QC trọng số: visualMatch 20, pacing 20, characterConsistency 15, voice 15, musicSfx 10, retentionRisk 10, subtitles 5, technical 5. Ngưỡng mặc định: ≥90 đạt, 80–89 sửa nhẹ, 60–79 vòng sửa, <60 không nghiệm thu (lưu `app_settings["qc_thresholds"]`).
- Vòng sửa tối đa 2; chuyện đời dựng đoạn sửa bằng CPU tại chỗ (không kernel Kaggle mới).
- Chính sách đăng mặc định `hybrid` cả 2 kênh: ≥90 tự đăng; 80–89 → Chờ duyệt; chưa lên 80 sau vòng sửa → `held`; QC AI bị skip → Chờ duyệt.
- Sổ kinh nghiệm: N = 3 khi kênh < 4 video/2 tuần, 5 khi nhiều hơn; trial > 21 ngày đánh giá với mẫu đang có ("ít mẫu"); mỗi vai tối đa M = 5 quy tắc active.
- Quota Gemini ưu tiên: QC > Analyst > Colorist > Critic dự phòng.
- Mọi vai mới log `⏱ <vai>: <phút>`; lỗi ghi `crew_jobs` chỉ cảnh báo, không làm hỏng render.
- Devkit: mỗi task một commit; `clean-scan.sh --branch` 0 blocking; không RELATIVE-IMPORT ra ngoài thư mục (dùng `@/`), không ternary lồng.

## Review Focus

1. Video dài 90+ phút → Editor/QC chia cửa sổ ~10 phút; EDL ghép lại không trùng/thiếu shot, mốc QC đúng giây tuyệt đối (test ở Task 5 và Task 9).
2. AI trả EDL có `shotId` không tồn tại, trùng, thiếu shot, số NaN/âm → kẹp/bỏ/điền mặc định, không ném (test Task 4).
3. Gemini/CLI hết quota giữa chừng QC → các cửa sổ đã chấm giữ lại, phần thiếu đánh dấu skip, quyết định đi nhánh "Chờ duyệt" (test Task 10).
4. Vòng sửa mà QC lần 2 tệ hơn lần 1 → giữ bản tốt hơn, không đăng bản tệ (test Task 11).
5. Token gói (Claude/Codex/Gemini CLI) chết giữa chừng ở job chạy đêm → vai rơi về AI dự phòng của vai, ghi `crew_jobs.model` đúng AI đã làm (test Task 1).

---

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

### Task 3: Gắn các vai đang có vào `crew_jobs` (không đổi hành vi)

**Files:** Modify: `pipeline/history-render.ts`, `pipeline/history-script.ts`, `pipeline/render.ts`, `pipeline/compile.ts`, `src/lib/story/editor.ts`, `src/lib/story/storyboard.ts` (trả model), `pipeline/images.ts` (trả model đã vẽ — đã có), `pipeline/youtube.ts`.

**Interfaces:** Consumes `CrewRecorder` (Task 2). Vai gắn: writer, fact-checker, script-editor (mở đầu), director, archivist, image-artist, character, voice, post-supervisor (khung dựng hiện tại), graphic (thumbnail), seo (agent meta), channel-manager (đăng). Summary mẫu: director `"Chia 412 cảnh: 180 bản đồ, 150 tranh, 78 thẻ, 4 3D"`; image-artist `"Vẽ 37 tranh (Grok 31, GPT 6), 113 tranh Commons"`.

- [ ] **Step 1: Test** `pipeline/history-render.test.ts` thêm: với renderers giả + recorder giả, `buildHistoryVideo` gọi `start("voice")…done`, `start("director")…done` với summary chứa số cảnh, `image-artist` summary đếm theo AI; lỗi ở dựng cảnh → job đang chạy `fail`.
- [ ] **Step 2–4:** FAIL → gắn → PASS (các test cũ vẫn xanh).
- [ ] **Step 5: Commit** `feat(crew): ghi việc các vai đang có`.

### Task 4: EDL schema + kẹp theo kênh

**Files:** Create: `src/lib/crew/edl.ts`, `src/lib/crew/channel-style.ts`, `src/lib/crew/edl.test.ts`

**Interfaces:**
- Produces: `edlSchema` (zod, đúng JSON §7.1 spec, `version: 1`); `type Edl`, `type EdlShot`; `type ChannelStyle = { transitions: TransitionType[]; maxZoom: number; maxNonCutPerMinute: number; paceSeconds: Record<"slow"|"normal"|"fast", [number, number]>; grades: Grade[]; sfx: SfxType[]; coldOpenSeconds: [number, number] }`; `CHANNEL_STYLE: Record<"lich-su"|"chuyen-doi", ChannelStyle>` (lịch sử: transitions `cut, ink, smoke, dip_black`, maxZoom 1.12, coldOpen [30,45]; chuyện đời: `cut, crossfade, dip_black`, maxZoom 1.10); `defaultEdl(shots: DirectorShot[], channel): Edl` (tái tạo hằng số hiện tại: camera theo `shot.camera`, transition `cut`, nhạc theo `moodOfShot` hiện có, sfx hiện có, cold open theo `coldOpenShots`); `clampEdl(raw: unknown, shots: DirectorShot[], channel, seconds: number): { edl: Edl; fixes: string[] }`.

- [ ] **Step 1: Test** `edl.test.ts`:
  - `clampEdl` với `transitionIn.type:"flash"` ở lịch sử → `"cut"`, `fixes` có 1 dòng.
  - `zoomTo: 1.5` → `1.12`; `zoomFrom: NaN` → `1.0`.
  - `shotId` lạ bị bỏ; shot thiếu được điền từ `defaultEdl`; shot trùng giữ cái đầu; thứ tự EDL = thứ tự đạo diễn.
  - Quá `maxNonCutPerMinute` → các chuyển cảnh thừa (sau cùng) thành `cut`.
  - `music[].to > seconds` → cắt về `seconds`; đoạn nhạc chồng nhau → cắt đoạn sau.
  - `sfx.at < 0` hoặc `> seconds` bị bỏ; `gain` kẹp [0, 1.5].
  - `coldOpen.shotIds` lạ bị bỏ; `seconds` kẹp [30,45] (lịch sử).
  - `raw` không phải object → trả `defaultEdl`, `fixes[0]` chứa "EDL hỏng".
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(crew): EDL schema + kẹp theo phong cách kênh`.

### Task 5: Film Editor

**Files:** Create: `pipeline/crew/film-editor.ts`, `pipeline/crew/film-editor.test.ts`, `src/lib/crew/prompts/film-editor.ts`

**Interfaces:**
- Consumes: `crewRoutes`, `clampEdl`, `defaultEdl`, `lessonsFor` (Task 15 — tạm `() => ""` cho tới Task 15, có TODO-free stub: tham số `lessons: string` truyền từ ngoài).
- Produces: `editWindows(shots: DirectorShot[], windowSeconds = 600, context = 30): { from: number; to: number; shotIds: string[] }[]`; `runFilmEditor(o: { shots; cues; channel; seconds; lessons: string; provider: TextProvider; recorder?: CrewJobHandle }): Promise<{ edl: Edl; fixes: string[]; model?: string }>`; `patchEdl(o: { edl; issues: QcIssue[]; shots; cues; channel; seconds; lessons; provider }): Promise<Edl>` (chỉ trả shot bị nêu, gộp vào EDL cũ, kẹp lại).

- [ ] **Step 1: Test**: `editWindows` 5400 s shots 4 s → 9 cửa sổ, mọi shot thuộc đúng 1 cửa sổ (không trùng không thiếu), cửa sổ cuối kết thúc = tổng; `runFilmEditor` với provider giả trả EDL theo cửa sổ → kết quả gộp đủ shot đúng thứ tự, nhạc các cửa sổ nối liền; provider ném ở cửa sổ 3 → cửa sổ 3 dùng `defaultEdl`, `fixes` ghi rõ; provider ném `QuotaExhaustedError` mọi cửa sổ → trả `defaultEdl` toàn bộ, không ném. `patchEdl` chỉ đổi shot trong issues, shot khác giữ nguyên tham chiếu giá trị.
- [ ] **Step 2–4:** FAIL → implement (prompt: phong cách kênh §2 spec, biên `CHANNEL_STYLE`, KHÔNG đổi lời, output JSON đúng `edlSchema`; nhận cues theo câu có mốc) → PASS.
- [ ] **Step 5: Commit** `feat(crew): Film Editor sinh EDL theo cửa sổ`.

### Task 6: Renderer lịch sử thực thi EDL

**Files:** Modify: `pipeline/history-render.ts`, `pipeline/scene-art.ts`, `pipeline/scene-map.ts`, `pipeline/scene-card.ts`, `pipeline/history-audio.ts`, `pipeline/history-coldopen.ts`; Create: `pipeline/history-transitions.ts`, `pipeline/history-transitions.test.ts`, `pipeline/assets/transitions/ink.png`, `smoke.png` (texture mask grayscale 1920×1080, tạo bằng ffmpeg noise/blur trong script `scripts/make-transition-masks.mjs`, commit ảnh).

**Interfaces:**
- Consumes: `Edl` (Task 4), `runFilmEditor` (Task 5).
- Produces: `cameraFilter(camera: EdlShot["camera"], frames: number, w: number, h: number): string` (thay `cameraMove` trong scene-art); `gradeFilter(grade: Grade): string` (`sepia_warm` = SEPIA hiện tại); map/card nhận `camera` (zoom/pan áp lên khung) và `grade`; `planTransitions(edl, sceneFiles): { index: number; type; seconds }[]`; `joinWithTransitions(files: string[], plan, out): Promise<void>` — đoạn không có chuyển cảnh nối `concat -c copy`; chỗ có chuyển cảnh render lại cặp đuôi/đầu ≤ `seconds` bằng `xfade` (crossfade/dip_black dùng `fade`, ink/smoke dùng `maskedmerge` với texture) rồi ghép; `musicPlanFromEdl(edl, seconds): MusicSegment[]`, `sfxEventsFromEdl(edl): SfxEvent[]` (thay `musicPlan`/`moodOfShot` khi có EDL); `coldOpenFromEdl(edl, shots)`.
- `buildHistoryVideo`: sau đạo diễn → `runFilmEditor` (job `film-editor`) → dựng cảnh với camera/grade → `joinWithTransitions` → nhạc/sfx từ EDL → cold open từ EDL. EDL lưu `.render/history-<id>/edl.json` + `crew_jobs.output`.

- [ ] **Step 1: Test** `history-transitions.test.ts`: `planTransitions` bỏ `cut`; tổng thời lượng sau `joinWithTransitions` (ffmpeg thật, 3 clip màu 2 s, 1 ink 0.4 s) = 6.0 ± 0.05 s (chuyển cảnh chồng vào đuôi/đầu, không đổi tổng vì giọng đọc cố định — tạo chồng bằng cách giữ khung: đuôi clip trước kéo vào đầu clip sau); `musicPlanFromEdl` trả đúng đoạn/mood/gain; `cameraFilter({move:"hold"})` khớp chuỗi zoompan cũ `z=1.02`.
- [ ] **Step 2–4:** FAIL → implement → PASS; test cũ `scene-*`, `history-*` xanh.
- [ ] **Step 5: Đo**: dựng 1 video lịch sử ngắn local (`scripts/history-preview.mts` nếu có, không thì 20 cảnh giả) → `⏱` dựng cảnh không chậm hơn > 10% so với không EDL.
- [ ] **Step 6: Commit** `feat(history): renderer thực thi EDL — máy quay, màu, chuyển cảnh mực/khói, nhạc/SFX, cold open`.

### Task 7: Renderer chuyện đời thực thi EDL

**Files:** Modify: `pipeline/render-timeline.ts`, `pipeline/render.ts` (buildVideo), `pipeline/render-kaggle.ts` (manifest), `kaggle/render/run.py`, `pipeline/still.ts`, `pipeline/sfx.ts`; Test: `pipeline/render-timeline.test.ts`, `pipeline/render-kaggle.test.ts`.

**Interfaces:** Consumes `Edl`, `runFilmEditor`. Produces: `planLongShots(o: ShotPlanInput & { edl?: Edl })` — có EDL thì motion/zoom/fade lấy từ shot EDL (`push_in→"in"`, `pull_out→"out"`, `pan_left→"left"`, `pan_right→"right"`, `tilt_up→"up"`, `hold→"in"` zoom 0), `fade` theo `transitionIn` (`cut`=0, `crossfade`/`dip_black`=seconds); manifest thêm `shots[].transition`, `shots[].zoom`; `run.py` thực thi `dip_black` (nhân alpha về 0 giữa hai cảnh) ngoài crossfade sẵn có; đường ffmpeg CPU cho cùng kết quả.

- [ ] **Step 1: Test**: `planLongShots` không EDL → y hệt hiện tại (snapshot); có EDL → motion/fade theo bảng ánh xạ; `buildRenderManifest` chứa `transition` khi có EDL.
- [ ] **Step 2–4:** FAIL → implement → PASS. Python: chạy `python kaggle/render/run.py --selftest` (thêm cờ selftest 2 ảnh, 1 dip_black, CPU torch) → video 4 s, khung giữa gần đen (mean luma < 20).
- [ ] **Step 5: Commit** `feat(render): chuyện đời thực thi EDL (CPU + Kaggle)`.

### Task 8: QC máy gộp

**Files:** Create: `pipeline/qc-machine.ts`, `pipeline/qc-machine.test.ts`, `pipeline/fixtures/qc/*.txt` (log ffmpeg mẫu). Modify: `pipeline/qc.ts`, `pipeline/history-render.ts` (`historyQc` gọi qua đây).

**Interfaces:** Produces `type MachineQc = { pass: boolean; technicalScore: number; problems: { at?: number; kind: "duration"|"black"|"freeze"|"silence"|"clipping"|"loudness"|"subtitle_drift"|"license"; note: string }[] }`; `machineQc(o: { file: string; expectedSeconds: number; cues?: Cue[]; alignedCues?: Cue[]; images?: ArtImage[] }): Promise<MachineQc>`; parser thuần `parseFreeze(log)`, `parseSilence(log, minSeconds = 3)`, `parseTruePeak(log)`; `technicalScore` = 100 − 25/lỗi nặng − 5/lỗi nhẹ, sàn 0.

- [ ] **Step 1: Test** parser với fixture: freeze 2 đoạn → 2 vấn đề có `at`; silence 4.2 s giữa video → 1 vấn đề, silence 2 s → không; true peak −0.3 dBTP → clipping; lệch phụ đề > 0.5 s trung bình → `subtitle_drift`; `historyQc` cũ vẫn ra cùng danh sách lỗi như trước (test cũ xanh).
- [ ] **Step 2–4:** FAIL → implement (ffmpeg `freezedetect=n=-60dB:d=2`, `silencedetect=n=-45dB:d=3`, `ebur128=peak=true`) → PASS.
- [ ] **Step 5: Commit** `feat(qc): QC máy gộp — đứng hình, mất tiếng, rè, lệch phụ đề`.

### Task 9: Gemini xem video

**Files:** Create: `src/lib/ai/gemini-video.ts`, `src/lib/ai/gemini-video.test.ts`, `pipeline/qc-proxy.ts`, `pipeline/qc-proxy.test.ts`. Modify: `src/lib/ai/cli.ts` (gemini-cli nhận file).

**Interfaces:** Produces `qcWindows(seconds: number, windowSeconds = 600): { from: number; to: number }[]`; `makeProxy(file, out, window): Promise<string>` (480p, 1 fps giữ nguyên tốc độ, AAC 64k, cắt `[from,to]`); `type QcWindowVerdict = { scores: Record<QcCriterion, number | null>; issues: QcIssue[] }`, `type QcIssue = { at: number; until: number; criterion: QcCriterion; severity: "major"|"minor"; note: string; suggestion: string }`; `reviewVideoWindow(o: { proxy: string; window; context: string; routes: Route[] }): Promise<QcWindowVerdict>` — thử route theo thứ tự: `gemini-cli` (đưa file bằng tham chiếu `@<path>`, yêu cầu JSON) → `gemini` (Files API upload, `media_resolution: low`, chờ ACTIVE, `response_format` JSON, xoá file sau); mốc trả về cộng `window.from` → giây tuyệt đối.

- [ ] **Step 1 (spike có ghi kết quả):** trên máy nhà sau khi chủ kênh đăng nhập gói Pro: `gemini -p "@clip.mp4 mô tả 3 cảnh, trả JSON" --output-format json` với clip 60 s. Ghi vào spec §7.2 kết luận: CLI đọc video được/không, thời gian, token. Không được → `qc.models` mặc định đổi sang `gemini` đứng đầu.
- [ ] **Step 2: Test**: `qcWindows(5400)` → 9 cửa sổ phủ kín; `reviewVideoWindow` với route giả trả issue `at: 12` ở cửa sổ `from: 600` → `at: 612`; điểm ngoài [0,100] bị kẹp, tiêu chí thiếu → `null`; route 1 ném → dùng route 2; tất cả ném quota → `QuotaExhaustedError`.
- [ ] **Step 3–5:** FAIL → implement → PASS → commit `feat(qc): Gemini xem video theo cửa sổ (CLI gói Pro → API)`.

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

### Task 11: Vòng sửa

**Files:** Create: `pipeline/crew/revision.ts`, `pipeline/crew/revision.test.ts`. Modify: `pipeline/history-render.ts`, `pipeline/render.ts`/`compile.ts`.

**Interfaces:** Consumes `patchEdl`, `machineQc`, `reviewVideoWindow`, `scoreVideo`, `decide`, `CrewRecorder`. Produces `issuesToShots(issues: QcIssue[], shots: { id: string; start: number; end: number }[], minorToo: boolean): Map<string, QcIssue[]>`; `runQcAndRevise(o: { videoId; channel; file; shots; edl; rerender: (shotIds: string[], edl: Edl) => Promise<string /* file mới */>; redraw?: (shotId, note) => Promise<void>; ... }): Promise<{ file: string; decision; score; rounds: number }>` — mỗi vòng: QC máy toàn bộ + QC AI (vòng 0: mọi cửa sổ; vòng ≥1: chỉ cửa sổ ±15 s quanh shot đã sửa, cửa sổ khác giữ verdict cũ) → `decide` → `revise|light_fix` thì `patchEdl` + `redraw` cho issue `visualMatch` → `rerender` → lặp; giữ **bản có điểm cao nhất**; QC AI bị skip (quota/lỗi) → `notify` Telegram "Video #id chưa được Gemini xem"; ghi `crew_jobs` (`qc` attempt n, `film-editor` returned/attempt n).
- Lịch sử: `rerender` dựng lại file cảnh của shot đổi + `joinWithTransitions` lại. Chuyện đời: `rerender` dựng nhóm timeline chứa shot bằng đường ffmpeg CPU (`buildStillVideo` cho nhóm), cắt thay ở ranh giới nhóm (`-c copy`, cùng codec/pix_fmt/fps với bản Kaggle — kiểm bằng ffprobe trước khi ghép, lệch thì encode lại nhóm đó cho khớp).

- [ ] **Step 1: Test**: `issuesToShots` issue 10–14 s phủ shot 8–12 và 12–16 → cả hai shot; `minor` bị bỏ khi `minorToo=false`; `runQcAndRevise` (mọi phụ thuộc giả): vòng 0 điểm 70 → patch + rerender đúng shot → vòng 1 điểm 92 → `publish`, rounds 1; vòng 1 điểm 65 (< 70 vòng 0) → bản trả về là file vòng 0, sau vòng 2 vẫn < 80 → `held`; QC AI vòng 1 chỉ gọi cho cửa sổ chứa shot sửa (đếm lời gọi).
- [ ] **Step 2–4:** FAIL → implement → PASS. Nối vào `buildHistoryVideo` (thay `historyQc` + keepVideo flow: QC → vòng sửa → keepVideo với decision) và đường compile chuyện đời.
- [ ] **Step 5: Commit** `feat(crew): vòng sửa QC → Editor → dựng lại đoạn lỗi`.

### Task 12: Chính sách đăng lai + Chờ duyệt

**Files:** Modify: `src/db/schema.ts` (enum `video_status` thêm `awaiting_approval`, `held` — migration `drizzle/0013_video_review.sql`; cột `videos.qc jsonb` lưu `{ score, decision, byCriterion, aiCoverage, rounds, issues }`), `pipeline/youtube.ts` (`autoPublishEligible`), `pipeline/history-script.ts`, `pipeline/compile.ts`, `pipeline/render.ts`; Create: `src/lib/crew/publish-policy.ts` (+test), `src/app/studio/actions.ts` (server action `approveVideo(id)`, `returnVideo(id, note)`).

**Interfaces:** `publishPolicy(channel): Promise<"auto"|"approve"|"hybrid">` (key `publish_policy`, mặc định `hybrid`); `autoPublishEligible` thêm điều kiện `video.qc?.decision === "publish"` (video không có `qc` — tạo trước tính năng — giữ hành vi cũ); `approveVideo` → đặt decision `publish` + gọi đường đăng hiện có (dispatch workflow `render.yml` với `publish:<id>` nếu đăng phải chạy trên Actions); `returnVideo` → lưu ghi chú thành issue `{severity:"major", criterion:"pacing", note}` + status `queued` với cờ `revise` để job sau chạy `runQcAndRevise` từ EDL đã lưu.

- [ ] **Step 1: Test** `publish-policy.test.ts`: không có setting → `hybrid`; `autoPublishEligible` với qc decision `approval` → false; không có `qc` + autoPublish → true (như cũ).
- [ ] **Step 2–4:** FAIL → implement → PASS; migration chạy trên Supabase.
- [ ] **Step 5: Commit** `feat(publish): chính sách đăng lai + hàng Chờ duyệt`.

### Task 13: YouTube Analytics

**Files:** Modify: `src/lib/youtube.ts` (SCOPES thêm `https://www.googleapis.com/auth/yt-analytics.readonly`); Create: `src/lib/youtube-analytics.ts`, `src/lib/youtube-analytics.test.ts`.

**Interfaces:** `retentionCurve(channel, videoId): Promise<{ ratio: number; watch: number; relative: number }[] | null>` (Analytics API `reports`, dimensions `elapsedVideoTimeRatio`, metrics `audienceWatchRatio,relativeRetentionPerformance`, filter `video==ID`); `videoStats(channel, videoId, days): Promise<{ views; avgViewPercentage; avgViewDuration; impressionsCtr: number | null }>`; thiếu scope (403 `insufficientPermissions`) → trả `null` + cờ `needsReconnect` để UI hiện nút "Kết nối lại YouTube".

- [ ] **Step 1: Test** với fetch giả: parse 100 điểm đường cong; 403 thiếu scope → `null` và `needsReconnect(channel) === true`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Ghi HANDOFF "Cần chủ kênh: Kết nối lại YouTube cho Sử Ký Kể Chuyện + Chuyện Đời Lắng Đọng". **Commit** `feat(analytics): YouTube Analytics retention + CTR`.

### Task 14: Analyst + vòng đời quy tắc

**Files:** Create: `src/lib/crew/analyst.ts` (thuần), `src/lib/crew/analyst.test.ts`, `pipeline/crew/analyst-job.ts`. Modify: `pipeline/daily.ts` (hoặc nơi `daily.yml` gọi) thêm bước analyst.

**Interfaces:** `findDrops(curve, seconds, topN = 3): { at: number; drop: number }[]` (độ dốc giảm lớn nhất trên cửa sổ 5 % thời lượng, bỏ 3 % đầu — rơi tự nhiên); `shotAt(edl, shots, at): EdlShot | null`; `trialSize(videosLast14Days: number): 3 | 5`; `evaluateLesson(o: { before: number[]; after: number[]; startedAt: Date; now: Date; n: number }): { status: "trial"|"active"|"retired"; reason: string; fewSamples: boolean }` (metric = retention 30 s trung bình; `active` khi trung bình sau ≥ trước + 2 điểm %; `retired` khi không; chưa đủ n và < 21 ngày → giữ `trial`); `runAnalyst(channel)`: video đăng ≥ 48 h chưa có `crew_jobs(role=analyst)` → retentionCurve → findDrops → map về shot/EDL/đoạn kịch bản → Gemini→Claude viết nhận định + đề xuất ≤ 1 quy tắc/vai có bằng chứng → insert `crew_lessons` (`trial`, ≤ M=5 active/vai) → đánh giá các quy tắc trial.

- [ ] **Step 1: Test**: `findDrops` đường cong có cú rơi 10 % ở 40 % → `at≈0.40*seconds`; cú rơi trong 3 % đầu bị bỏ; `evaluateLesson` before [40,42] after [45,46], n=2 → active; after [40] < n, 10 ngày → trial; 25 ngày, 1 mẫu → đánh giá + `fewSamples:true`; `trialSize(2)=3`, `trialSize(6)=5`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): Analyst + Sổ kinh nghiệm (trial/active/retired)`.

### Task 15: Bài học vào prompt các vai

**Files:** Create: `src/lib/crew/lessons.ts` (+test). Modify: prompt Writer (`src/lib/story/prompts.ts` / `history.ts`/`life.ts`), Director (`storyboard.ts`), Film Editor (Task 5 nhận chuỗi), Image Artist (`historyArtPrompt` + prompt ảnh truyện), SEO (`meta-rules.ts`).

**Interfaces:** `lessonsFor(role: CrewRoleId, channel): Promise<string>` → khối văn bản `"BÀI HỌC TỪ SỐ LIỆU (bắt buộc theo):\n- …"`, tối đa 5 active + 3 trial, rỗng khi không có.

- [ ] **Step 1: Test**: 7 active → chỉ 5 mới nhất; trial gắn nhãn "(đang thử)"; retired không xuất hiện; không có → "".
- [ ] **Step 2–4:** FAIL → implement + chèn vào 5 prompt → PASS (test prompt cũ cập nhật snapshot có chủ đích). **Commit** `feat(crew): các vai đọc Sổ kinh nghiệm`.

### Task 16: Producer — thống kê đoàn + bản tin ngày

**Files:** Create: `src/lib/crew/stats.ts` (+test), `pipeline/crew/daily-brief.ts`. Modify: bước daily.

**Interfaces:** `crewStats(jobs: CrewJob[], days = 7): { byRole: Record<CrewRoleId, { jobs; avgMinutes; returnRate; avgScore: number | null }>; bottleneck: CrewRoleId | null; aiQcSkipRate: number; leadTimeHours: number | null }` (bottleneck = vai có tổng phút lớn nhất; hoà → returnRate cao hơn); `dailyBrief()` → Claude viết ≤ 12 dòng từ `crewStats` + video ra hôm qua + quy tắc đổi trạng thái → `notify` Telegram + lưu `app_settings["daily_brief"]`; `aiQcSkipRate > 0.3` → dòng cảnh báo đầu bản tin.

- [ ] **Step 1: Test** `crewStats` với dữ liệu mẫu: bottleneck đúng, returnRate = returned/(done+returned), skip rate.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): thống kê đoàn + bản tin ngày`.

### Task 17: Critic + Script Editor toàn kịch bản

**Files:** Modify: `src/lib/story/editor.ts` (+test).

**Interfaces:** `critiqueScript(o: { text; channel; rules; routes }): Promise<{ score: number; issues: { para: number; kind: "logic"|"pacing"|"emotion"|"hook"|"clarity"; note: string }[] }>`; `reviseScript(o: { text; issues; channel; routes }): Promise<string>` (Script Editor, chỉ sửa đoạn có issue, giữ nguyên dữ kiện lịch sử — lịch sử chạy lại fact-check trên đoạn sửa); vòng tối đa 1 lần sau mở đầu; Critic dùng chuỗi `critic` (Codex trước).

- [ ] **Step 1: Test**: chỉ đoạn có issue bị thay; số đoạn giữ nguyên; lịch sử → gọi fact-check cho đoạn sửa; provider quota → trả nguyên văn + warning.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): Critic + Script Editor toàn kịch bản`.

### Task 18: Research — đối thủ + đề tài

**Files:** Create: `src/lib/crew/research.ts` (+test), `pipeline/crew/research-job.ts`, `docs/superpowers/specs/2026-12-01-doan-phim-ai-research-tools.md` (kết luận spike). Modify: daily.

**Interfaces:** `app_settings["competitors"]` = `{ "lich-su": string[] /* channelId */, "chuyen-doi": string[] }` (mặc định: kênh Thanh Pahm, kênh Nhật video Lữ Thuận, Tiểu Hồ Review — tra channelId bằng YouTube Data API `search`/`videos` từ link đã có trong memory); `outliers(videos: { views; publishedAt; channelMedian }[], factor = 3)`; `runResearch(channel)`: YouTube Data API v3 lấy video mới 7 ngày của đối thủ → outlier → Grok chat (OAuth, model `grok-4.7`, có search) tóm lý do + đề xuất 3 đề tài/tiêu đề → `crew_jobs(researcher)`; quota Data API ghi log.
- [ ] **Step 1: Spike** 5 repo (Open-VidIQ, YouTube Niche Finder, Open Monitor YT, YouTube Marketing Skills, open-vidiq Agent): còn commit trong 6 tháng, giấy phép, chạy headless trên Actions, so kết quả với Data API → ghi file kết luận; dùng được thì gắn làm công cụ (không thì thôi).
- [ ] **Step 2: Test** `outliers` (median kênh 10k, video 40k → outlier, 25k → không); Grok route giả.
- [ ] **Step 3–5:** FAIL → implement → PASS → commit `feat(crew): Research theo dõi đối thủ + đề tài`.

### Task 19: Âm thanh & phụ đề (WhisperX, AudioLDM2) + spike mô hình

**Files:** Modify: `kaggle/vieneu/run.py` (thêm bước WhisperX align khi `ALIGN=1`), `pipeline/tts-kaggle.ts`, `pipeline/narration.ts` (dùng mốc căn khi có); Create: `kaggle/audioldm/run.py`, `pipeline/sfx-library.ts` (+test), `docs/superpowers/specs/2026-12-01-doan-phim-ai-spikes.md`.

**Interfaces:** `alignedCues(dir): Cue[] | null` (đọc `align.json` từ kernel TTS); `sfxFor(type: SfxType, description: string): Promise<string>` → file trong cache `sfx-library` (release `sfx-library` hoặc Kaggle dataset); thiếu → hàng đợi sinh AudioLDM2 (một kernel gom nhiều mô tả), lần này dùng tiếng có sẵn gần nhất.
- [ ] **Step 1:** WhisperX trong kernel TTS: chạy 1 chương thật → `align.json`; đo lệch phụ đề trước/sau (trung bình |Δ|) → ghi spike file.
- [ ] **Step 2: Test** `sfxFor` cache hit/miss (fs giả).
- [ ] **Step 3: Spike** MMAudio, Real-ESRGAN (3 tranh Commons < 1000 px), RIFE, DeepFilterNet (3 đoạn VieNeu): mỗi cái chạy 1 lần trên Kaggle/local, so bằng tai/mắt + số đo (SSIM/độ nét Laplacian, SNR) → kết luận giữ/bỏ trong spike file; chỉ cái "giữ" mới nối vào pipeline sau cờ env mặc định tắt.
- [ ] **Step 4: Commit** `feat(audio): WhisperX căn phụ đề, kho SFX AudioLDM2, kết luận spike`.

### Task 20: Colorist + Retention Editor + Video Artist

**Files:** Create: `pipeline/crew/colorist.ts`, `pipeline/crew/retention-editor.ts`, `pipeline/crew/video-artist.ts` (+tests).

**Interfaces:** `runColorist(o: { frames: { shotId; jpg }[]; edl; channel; routes }): Promise<Edl>` (ảnh 1 khung/cảnh 320 px, gộp ≤ 40 ảnh/lượt Gemini, chỉ đổi `grade` trong `CHANNEL_STYLE.grades`); `runRetentionEditor(o: { edl; script; lessons; routes }): Promise<{ risks: { shotId; reason }[] }>` → đưa thành issues cho `patchEdl` một lượt trước dựng; `runVideoArtist(o: { edl; limit })` → shot `emphasis` có `hero_clip`, `limit` từ override (mặc định 0 → không làm gì), dùng `kaggle/i2v` sẵn có.
- [ ] **Step 1: Test**: colorist chỉ đổi grade hợp lệ, grade lạ → giữ cũ; video-artist limit 0 → không gọi Kaggle; retention risks map đúng shot.
- [ ] **Step 2–4:** FAIL → implement → nối vào `buildHistoryVideo`/buildVideo sau Film Editor (thứ tự: Editor → Retention Editor → patch → Colorist sau khi có ảnh) → PASS. **Commit** `feat(crew): Colorist, Retention Editor, Video Artist (tắt mặc định)`.

### Task 21: Studio — nav, Command Center, Nhân sự AI

**Files:** Modify: `src/lib/nav.ts` (mục "Đoàn phim" `/studio`, icon `Users`). Create: `src/app/studio/page.tsx`, `src/app/studio/crew/page.tsx`, `src/app/studio/crew/[role]/page.tsx`, `src/app/studio/actions.ts` (đã tạo Task 12 — thêm `saveCrewOverride(role, { models?, enabled? })`), `src/components/crew/*`, `src/lib/crew/queries.ts` (+test cho phần gom dữ liệu thuần).

**Interfaces:** `crewNow(): Promise<{ running: CrewJob[]; queuedVideos; awaitingApproval: VideoWithQc[]; held; brief: string | null; stats: ReturnType<typeof crewStats>; quotaWarnings: string[] }>`; trang Command Center: 4 khối (Đang làm theo vai · Chờ duyệt có nút Duyệt/Trả về · Nút thắt tuần + tỉ lệ chưa QC AI · Bản tin ngày). Nhân sự: lưới thẻ theo bộ phận (tên vai, AI hiện tại, trạng thái đang làm/rảnh, việc 7 ngày); hồ sơ: 10 trường + chỉnh chuỗi AI (component Select hiện có) + bật/tắt (vai optional) + 20 việc gần nhất.
- [ ] **Step 1:** Đọc `node_modules/next/dist/docs/` phần App Router page/server actions trước khi viết.
- [ ] **Step 2: Test** `queries.test.ts` gom running theo vai, sắp Chờ duyệt theo điểm.
- [ ] **Step 3–4:** implement → `pnpm build` xanh → mở dev, chụp màn Command Center + một hồ sơ (skill `run`), kiểm mobile 390 px không tràn ngang.
- [ ] **Step 5: Commit** `feat(studio): Command Center + Nhân sự AI`.

### Task 22: Studio — các phòng, GPU Center, Quy trình, Sổ kinh nghiệm, dòng công việc theo người

**Files:** Create: `src/app/studio/room/[dept]/page.tsx`, `src/app/studio/gpu/page.tsx`, `src/app/studio/workflow/page.tsx`, `src/app/studio/lessons/page.tsx`, `src/components/crew/swimlane.tsx`, `src/components/crew/edl-timeline.tsx`, `src/components/crew/qc-sheet.tsx`. Modify: `src/app/videos/[id]/page.tsx` (tab "Đoàn phim").

**Interfaces:** Phòng = job theo `department` với đầu ra hiển thị theo vai (Research: đề tài; Viết: kịch bản + nhận xét Critic; Đạo diễn: bảng cảnh; Mỹ thuật: lưới ảnh; Âm thanh: nhạc/SFX từ EDL; Dựng: `edl-timeline`; QC: `qc-sheet` — bấm mốc mở video tại giây đó `#t=`; Marketing: tiêu đề/thumbnail/số liệu). GPU Center: Kaggle giờ GPU tuần (`gpuQuota`), kernel 10 gần nhất + trạng thái (`kernels/list` + `status`), hạn mức Grok (`/v1` quota như grokcli — gọi endpoint quota bằng token), Codex/Claude (trang usage hiện có), phút Actions 7 ngày (`gh api` qua GH_TOKEN). Quy trình: sơ đồ tĩnh theo kênh từ `ROSTER` + bật/tắt vai optional + ngưỡng QC + chính sách đăng (lưu `app_settings`). Sổ kinh nghiệm: bảng quy tắc, lọc theo vai/trạng thái, bằng chứng, trước/sau. Swimlane: làn = vai có job của video, khối = [started, finished], màu theo status, vòng sửa thấy bằng attempt.
- [ ] **Step 1: Test** gom swimlane thuần (`toLanes(jobs)`: vai sắp theo thứ tự quy trình, attempt tách khối).
- [ ] **Step 2–3:** implement → `pnpm build` → chụp từng trang desktop + mobile.
- [ ] **Step 4: Commit** `feat(studio): phòng chuyên môn, GPU Center, Quy trình, Sổ kinh nghiệm, dòng công việc theo người`.

### Task 23: Chạy thật + bàn giao

- [ ] **Step 1:** Review đối kháng toàn nhánh (`dk-reviewer`, evidence qua `new-review.sh`); sửa phát hiện.
- [ ] **Step 2:** Merge `main`, push; bắn `render.yml` 1 video lịch sử (#10001 Lam Sơn) + 1 video chuyện đời đang queued.
- [ ] **Step 3:** Kiểm: `crew_jobs` đủ vai; EDL lưu; QC có điểm + issues có mốc; vòng sửa (nếu có) chỉ dựng shot đổi; decision theo hybrid; `⏱` mọi vai; tổng thời gian so lần trước. Rút 8 khung (bản đồ, tranh, thẻ, chuyển cảnh mực) gửi chủ kênh.
- [ ] **Step 4:** Cập nhật `HANDOFF.md` (việc cần chủ kênh: kết nối lại YouTube 2 kênh; đăng nhập Gemini CLI gói Pro + `GEMINI_OAUTH_CREDS`), memory dự án.

### Task 22b: Màn dựng chỉnh tay (spec §14)

**Files:** Create `src/app/studio/edit/[videoId]/page.tsx`, `src/components/crew/timeline-editor.tsx` (+ sub-components), `src/lib/crew/edl-edit.ts` (thuần: thao tác sửa EDL + undo/redo, test), `src/app/studio/edit/actions.ts` (lưu nháp, Dựng lại → dispatch workflow); Modify `pipeline/render.ts`/`pipeline/history-script.ts` (lệnh `rerender:<videoId>` dùng vòng sửa với EDL từ nháp), `.github/workflows/render.yml` nếu cần.
**Interfaces:** `applyEdit(edl: Edl, op: EdlEditOp, shots, channel, seconds): Edl` (qua clampEdl); `EdlEditOp` = setTransition | setCamera | setGrade | setMusic | addSfx | moveSfx | removeSfx | setColdOpen | replaceImage; `rerenderFromDraft(videoId)`.
- [ ] Test `edl-edit.test.ts`: mỗi op đổi đúng trường, kẹp theo kênh, undo/redo trả đúng trạng thái; op sửa lời kể không tồn tại.
- [ ] Test lệnh `rerender:<id>`: chỉ shot đổi so với EDL đang lưu được dựng lại (fakes).
- [ ] UI: build xanh, chụp màn desktop + mobile; trạng thái loading/empty/error.
- [ ] Commit.
