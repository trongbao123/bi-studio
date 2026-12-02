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

