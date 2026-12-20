# Trang video kiểu dòng thời gian — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Repo theo devkit: test-first (`test-first.sh record --task VIDEO-TIMELINE --label tN`), không `--no-verify`, commit tiếng Việt + `Co-Authored-By: Claude <noreply@anthropic.com>`, pre-code contract `C:/Users/admin/devkit-global/AGENTS.md` mục 3.

**Goal:** Trang `/videos/[id]` thành dòng thời gian kiểu CapCut: bước đang chạy + tiến độ tự cập nhật, trình phát, dải đoạn có khung hình thật + chữ truyện, ghi chú theo đoạn rồi Trả về.

**Architecture:** Lõi thuần `src/lib/storyboard/` (kiểu, dựng đoạn, trạng thái đoạn, vị trí ô, ghép ghi chú). Pipeline `pipeline/storyboard.ts` cắt 1 khung/đoạn bằng ffmpeg, ghép một ảnh lưới `storyboard.jpg` lên release, ghi chỉ mục vào `videos.meta.storyboard`. Trang đọc meta + `progress`, ảnh lưới qua route `/api/videos/[id]/storyboard.jpg?v=<assetId>` sẵn có.

**Tech Stack:** Next.js (repo; đọc `node_modules/next/dist/docs/` trước khi viết page/route), React, Tailwind token Studio, Drizzle/Postgres, ffmpeg (`pipeline/ffmpeg.ts`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-video-page-timeline-design.md`

## Global Constraints
- Chỉ xem + Duyệt/Trả về; bấm đoạn chỉ xem; lỗi đoạn → ghi chú rồi Trả về.
- 6 bước hiển thị: Viết truyện → Vẽ ảnh → Đọc giọng → Ghép video → Kiểm tra → Duyệt & đăng.
- Trả về: mỗi ghi chú một dòng `[mm:ss–mm:ss] <ghi chú>` ghép vào `meta.qcReturn.note`; tổng ≤ 2000 ký tự (`MAX_RETURN_NOTE_CHARS`); mỗi ghi chú thêm một `QcIssue` đúng `at/until`; cần ≥1 ghi chú.
- Storyboard gắn `sourceAssetId` = asset `long.mp4`; lệch thì coi như chưa có (ô sọc + chữ).
- Đợt này sinh storyboard cho video chuyện đời (render chính radio/không radio, `manual-render`, xuất lại RADIO). Lịch sử/bản gộp: ô sọc + chữ.
- Sơ đồ `flow-studio.tsx` giữ cho `/studio/workflow`, `/studio/crew`; trên trang video chỉ ở tab "Nâng cao".
- Desktop ~1680px là chính; 390px không tràn ngang.

## Review Focus
1. Video 72 phút ~270 đoạn: dải phải cuộn ngang mượt, không tạo 270 ảnh riêng (dùng một ảnh lưới + background-position) — test số request ảnh = 1 (Task 4).
2. Bản `long.mp4` mới sau trả về/xuất lại mà storyboard cũ: không hiện khung của bản cũ — test `sourceAssetId` lệch → ô sọc (Task 1, Task 4).
3. Ghi chú vượt 2000 ký tự tổng (nhiều đoạn): chặn ở trang và ở action — test (Task 3).
4. Video không ở trạng thái chạy: không poll mãi — test dừng poll khi không có bước `run` (Task 4).
5. Video chưa có `progress.steps` (cũ) hoặc không có đoạn nào: trang vẫn hiện, có câu giải thích — test (Task 4).

---

### Task 1: Lõi storyboard thuần

**Files:**
- Create: `src/lib/storyboard/storyboard.types.ts`, `src/lib/storyboard/segments.ts`, `src/lib/storyboard/return-notes.ts`, `src/lib/storyboard/constants/storyboard.constant.ts`
- Modify: `src/db/schema.ts` (thêm `storyboard?: StoryboardIndex` vào kiểu meta video, cạnh `radioTimeline` ~dòng 204)
- Test: `src/lib/storyboard/segments.test.ts`, `src/lib/storyboard/return-notes.test.ts`

**Interfaces — Produces:**
- `type StoryboardSegment = { i: number; start: number; end: number; text: string }`
- `type StoryboardIndex = { v: 1; sourceAssetId: number; spriteAssetId: number; cols: number; cellW: number; cellH: number; segments: StoryboardSegment[] }`
- `type SegmentState = "done" | "run" | "wait"`; `type TimelineCell = StoryboardSegment & { state: SegmentState; frame: { col: number; row: number } | null }`
- `buildSegments(input: { cues: { start: number; end: number; text: string }[]; bounds?: { start: number; end: number }[] }): StoryboardSegment[]` — có `bounds` (radio segments / scenes) thì mỗi bound một đoạn, chữ = nối cue giao với bound; không thì gộp cue thành đoạn ≤ `MAX_SEGMENT_SECONDS` (20).
- `timelineCells(input: { index: StoryboardIndex | null; longAssetId: number | null; ttsPart: { done: number; total: number } | null; fallback: StoryboardSegment[] }): TimelineCell[]` — index hợp lệ khi `index.sourceAssetId === longAssetId` → mọi ô `done` có `frame` (col = i % cols, row = floor(i / cols)); không thì dùng `fallback` (ô ước lượng), `frame: null`, trạng thái theo `ttsPart` (i < done → done, i === done → run, còn lại wait).
- `composeReturnNote(notes: { at: number; until: number; note: string }[]): string` — mỗi dòng `[mm:ss–mm:ss] note` (giờ ≥ 60 phút vẫn mm:ss tính phút tổng, vd `71:49`); `returnNoteTooLong(text: string): boolean` so với 2000.
- Constants: `STORYBOARD_FILE = "storyboard.jpg"`, `STORYBOARD_COLS = 10`, `STORYBOARD_CELL = { w: 320, h: 180 }`, `MAX_SEGMENT_SECONDS = 20`, `MAX_RETURN_NOTE_CHARS = 2000` (chuyển từ `src/app/studio/actions.ts:65`, import lại ở đó).

- [ ] **Step 1: Viết test đỏ** — `buildSegments` với 3 bound + 5 cue ra 3 đoạn đúng chữ; không bound: 50 s cue liên tục → các đoạn ≤ 20 s; `timelineCells` index khớp assetId → frame `{col:1,row:0}` cho i=1 và `{col:0,row:1}` cho i=10; assetId lệch → `frame: null` cho mọi ô; `ttsPart {done:2,total:5}` → `["done","done","run","wait","wait"]`; `composeReturnNote([{at:2470,until:2492,note:"ảnh lệch"}])` = `"[41:10–41:32] ảnh lệch"`; `at: 4309` → `"71:49"`; chuỗi 2001 ký tự → `returnNoteTooLong` true.
- [ ] **Step 2:** commit test, `test-first.sh record --task VIDEO-TIMELINE --label t1 -- pnpm exec vitest run src/lib/storyboard` → FAIL.
- [ ] **Step 3:** viết các hàm/kiểu trên.
- [ ] **Step 4:** `pnpm exec vitest run src/lib/storyboard` → PASS.
- [ ] **Step 5:** commit.

### Task 2: Pipeline sinh storyboard + lệnh bù

**Files:**
- Create: `pipeline/storyboard.ts`
- Modify: `pipeline/render.ts` (sau `uploadAsset(... "long.mp4")` ~dòng 2625, cả radio lẫn không radio; dispatcher lệnh ~dòng 2873 thêm `storyboard:<id>`), `pipeline/manual-render.ts` (sau `uploadAsset` ~dòng 101 khi asset mới thành `long.mp4`), nơi xuất lại RADIO đổi con trỏ `long.mp4` (`src/lib/radio-editor/export.ts` / `pipeline/radio-editor-job.ts` — chỗ chạy trên runner có file mp4)
- Test: `pipeline/storyboard.test.ts` (logic, ffmpeg giả), `pipeline/storyboard.ffmpeg.test.ts` (ffmpeg thật, theo mẫu `*.ffmpeg.test.ts` sẵn có)

**Interfaces:**
- Consumes: `buildSegments`, `StoryboardIndex`, constants (Task 1); `uploadAsset(videoId, releaseId, file, name)` (`pipeline/release.ts:64`); `ffmpeg(args)` (`pipeline/ffmpeg.ts`).
- Produces: `buildStoryboard(input: { videoId: number; releaseId: number | null; videoFile: string; sourceAssetId: number; segments: StoryboardSegment[]; dir: string }): Promise<StoryboardIndex | null>` — cắt khung giữa mỗi đoạn (`-ss mid -frames:v 1`, scale 320x180), ghép lưới `tile=10xN`, upload `storyboard.jpg`, ghi `meta.storyboard` + `assets["storyboard.jpg"]` có điều kiện `assets->>'long.mp4' = sourceAssetId`; lỗi thì log cảnh báo, trả null, KHÔNG làm hỏng lượt dựng.
- `storyboardForVideo(videoId: number): Promise<void>` cho lệnh `storyboard:<id>`: tải `long.mp4` theo asset hiện tại, dựng đoạn từ `meta.radioTimeline.segments` + cue (radio) hoặc `progress.scenes.long` (không radio), gọi `buildStoryboard`.

- [ ] **Step 1: Test đỏ** — `storyboard.test.ts`: ffmpeg giả nhận đúng N lần cắt + 1 lần ghép; upload lỗi → trả null và không ném; ghi meta có điều kiện assetId. `storyboard.ffmpeg.test.ts`: video màu 30 s, 3 đoạn → `storyboard.jpg` kích thước 3200×180 (10 cột × 1 hàng, ô thiếu để đen).
- [ ] **Step 2:** commit test, record `--label t2` → FAIL.
- [ ] **Step 3:** viết `pipeline/storyboard.ts`, nối 3 điểm gọi + lệnh `storyboard:<id>` (theo cách `lifethumbs:` được nối).
- [ ] **Step 4:** `pnpm exec vitest run pipeline/storyboard` → PASS.
- [ ] **Step 5:** commit.

### Task 3: Trả về kèm ghi chú theo đoạn

**Files:**
- Modify: `src/app/studio/actions.ts` (`returnVideo` ~dòng 150)
- Test: test action hiện có của `returnVideo` (tìm file test đang phủ nó; nếu chưa có thì `src/app/studio/return-video.test.ts`)

**Interfaces:**
- Consumes: `composeReturnNote`, `returnNoteTooLong` (Task 1).
- Produces: `returnVideoWithNotes(videoId: number, notes: { at: number; until: number; note: string }[], reviewedAssetId: number | null): Promise<ActionState>` — bỏ ghi chú rỗng; 0 ghi chú → lỗi "Cần ghi chú lý do trả lại."; chuỗi ghép quá dài → lỗi; mỗi ghi chú một `QcIssue {at, until, criterion:"pacing", severity:"major", note, suggestion: note}`; phần cập nhật DB/điều kiện giữ y `returnVideo` (tách phần chung thành hàm nội bộ, `returnVideo(videoId, note, id)` gọi lại với `[{at:0, until:0, note}]` để hành vi cũ giữ nguyên).

- [ ] **Step 1: Test đỏ** — 2 ghi chú → `meta.qcReturn.note` = 2 dòng có mốc, `qc.issues` thêm 2 mục đúng `at/until`; tổng 2001 ký tự → lỗi, DB không đổi; chỉ ghi chú trắng → lỗi; `returnVideo` cũ vẫn tạo 1 issue `at:0` (hồi quy).
- [ ] **Step 2:** commit, record `--label t3` → FAIL.
- [ ] **Step 3:** cài đặt.
- [ ] **Step 4:** vitest file đó → PASS.
- [ ] **Step 5:** commit.

### Task 4: Trang dòng thời gian

**Files:**
- Create: `src/app/videos/[id]/timeline/step-strip.tsx`, `timeline/timeline-strip.tsx`, `timeline/segment-panel.tsx`, `timeline/use-live-progress.ts`, `timeline/timeline-view.tsx`
- Modify: `src/app/videos/[id]/page.tsx` + `load-video-detail.ts` (nạp `meta.storyboard`, `assets["long.mp4"]`, `progress`), `video-overview.tsx` (thay sơ đồ/khối cũ bằng `TimelineView`; sơ đồ chỉ còn ở `video-advanced.tsx`), `owner-box.tsx` (nút Trả về dùng `returnVideoWithNotes`)
- Test: `src/app/videos/[id]/timeline/timeline.test.tsx` (theo kiểu test render server/HTML sẵn có của thư mục), ảnh `.devkit/shots/video-timeline-{desktop,mobile}-{dang-dung,da-xong}.png`

**Interfaces:**
- Consumes: `timelineCells`, `TimelineCell`, `StoryboardIndex`, `STORYBOARD_FILE` (Task 1); `returnVideoWithNotes` (Task 3); `VideoProgress`/`NodeId` (`src/lib/flow/progress.ts`, `src/lib/flow/model.ts`).
- Produces: `stepStrip(progress: VideoProgress, status: string): { label: string; state: "done"|"run"|"wait"|"error" }[]` (6 nhãn Global Constraints; ánh xạ `agent`→Viết truyện, `images`→Vẽ ảnh, `tts`→Đọc giọng, `video`→Ghép video, QC→Kiểm tra, `youtube`/duyệt→Duyệt & đăng; builder chốt ánh xạ QC từ dữ liệu hiện có) và `runningLine(progress): string | null` ("Đọc giọng: đoạn 168/272"; thêm "còn ~N phút" chỉ khi đo được tốc độ từ log).
- Ô dùng ảnh lưới: `background-image: url(/api/videos/<id>/storyboard.jpg?v=<spriteAssetId>)`, `background-position: -col*320px -row*180px` (scale theo kích thước ô hiển thị).
- Trình phát: dùng lại `QcPlayer` (`src={/api/videos/<id>/long.mp4?v=<longAssetId>}`); "Phát đoạn này" đặt `currentTime = cell.start` rồi `play()` qua ref (`data-qc-player`); test: bấm nút gọi seek đúng `start`.
- `useLiveProgress(videoId, initial)`: poll `router.refresh()` mỗi 5 s khi có bước `run`, dừng khi không.

- [ ] **Step 1: Test đỏ** — có index khớp: HTML có đúng 1 URL `storyboard.jpg`; index lệch assetId → không có URL đó, ô sọc; `stepStrip` khi `tts` run → bước 3 `run`, 1–2 `done`, 4–6 `wait`; `runningLine` = "Đọc giọng: đoạn 168/272"; không có `progress.steps` và không đoạn → có câu "Chưa có đoạn nào"; không bước `run` → hook không đặt interval; trang chính không render `FlowStudio`.
- [ ] **Step 2:** commit, record `--label t4` → FAIL.
- [ ] **Step 3:** cài đặt theo mockup `.superpowers/brainstorm/1527-1797774100/content/trang-video-b-chi-tiet.html` và token Studio.
- [ ] **Step 4:** vitest thư mục → PASS; chạy dev server, chụp 4 ảnh (1680 + 390, đang dựng + đã xong) bằng dữ liệu thật đọc-only hoặc fixture, xem bằng mắt.
- [ ] **Step 5:** commit.

### Task 5: Kiểm, merge, nghiệm thu trên #10100
- [ ] `MATON_AGY_BIN= bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/verify.sh medium` → xanh; `clean-scan.sh --branch origin/main` → 0 blocking; review độc lập (dk-reviewer).
- [ ] PR → CI xanh → merge.
- [ ] `gh workflow run render.yml -f video_id=storyboard:10100` → `meta.storyboard` có, `sourceAssetId` = `assets["long.mp4"]`; mở `/videos/10100` thấy dải khung hình thật, bấm đoạn ra chữ đúng mốc.
