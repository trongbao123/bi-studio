### Task 7: Renderer chuyện đời thực thi EDL

**Files:** Modify: `pipeline/render-timeline.ts`, `pipeline/render.ts` (buildVideo), `pipeline/render-kaggle.ts` (manifest), `kaggle/render/run.py`, `pipeline/still.ts`, `pipeline/sfx.ts`; Test: `pipeline/render-timeline.test.ts`, `pipeline/render-kaggle.test.ts`.

**Interfaces:** Consumes `Edl`, `runFilmEditor`. Produces: `planLongShots(o: ShotPlanInput & { edl?: Edl })` — có EDL thì motion/zoom/fade lấy từ shot EDL (`push_in→"in"`, `pull_out→"out"`, `pan_left→"left"`, `pan_right→"right"`, `tilt_up→"up"`, `hold→"in"` zoom 0), `fade` theo `transitionIn` (`cut`=0, `crossfade`/`dip_black`=seconds); manifest thêm `shots[].transition`, `shots[].zoom`; `run.py` thực thi `dip_black` (nhân alpha về 0 giữa hai cảnh) ngoài crossfade sẵn có; đường ffmpeg CPU cho cùng kết quả.

- [ ] **Step 1: Test**: `planLongShots` không EDL → y hệt hiện tại (snapshot); có EDL → motion/fade theo bảng ánh xạ; `buildRenderManifest` chứa `transition` khi có EDL.
- [ ] **Step 2–4:** FAIL → implement → PASS. Python: chạy `python kaggle/render/run.py --selftest` (thêm cờ selftest 2 ảnh, 1 dip_black, CPU torch) → video 4 s, khung giữa gần đen (mean luma < 20).
- [ ] **Step 5: Commit** `feat(render): chuyện đời thực thi EDL (CPU + Kaggle)`.

