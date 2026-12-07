# Đợt 1 — Nền + đo: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pipeline ra được video đều (không chết vì token Codex, không bỏ rơi video dở, mỗi video một job 6 giờ riêng) và lưu lại đường cong giữ chân thật để chủ kênh nhìn thấy trên Studio.

**Architecture:** Việc điều phối chuyển từ "một job daily dựng 3 video song song" sang "daily dispatch mỗi video một job `render.yml`" — tận dụng repo public (phút Actions miễn phí) để mỗi video có trọn trần 6 giờ. Chống đua làm mới token Codex nâng từ biến trong tiến trình lên lease trong DB để nhiều job không đạp nhau. Phần đo: giữ nguyên đường lấy số đã có (`retentionCurve` trong cron), chỉ thôi bỏ dữ liệu — lưu cả đường cong vào `app_settings` và vẽ bằng chart.js theo khuôn `DailyViews` có sẵn.

**Tech Stack:** TypeScript, Next.js App Router, drizzle-orm + Postgres, vitest, chart.js, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md`

## Global Constraints

- Trần 6 giờ/job GitHub Actions; `render.yml` đặt `timeout-minutes: 355` và bước render `timeout-minutes: 300` để còn ~55 phút lưu cache `.render` 2–4 GB. Không nâng hai số này.
- Repo **public** → phút Actions miễn phí, không giới hạn. Giới hạn thật là 6 giờ/job và số job song song.
- Kaggle GPU free 30 giờ/tuần; `_kaggle_gpu` trong `ai_usage` tính theo **phút**. Thứ tự ưu tiên GPU: giọng đọc > ảnh > SFX > nhạc.
- Trang web Vercel 300 giây/lượt → không chấm/viết lại trên web (`shouldPolishOpening`).
- AI dùng gói (Claude Code, Codex, Antigravity), không dùng credit API.
- Chỉ 2 kênh: `lich-su`, `chuyen-doi`. Kênh `main` đã dừng (`series.autopilot = false`).
- Mọi comment/log/chuỗi hiển thị viết **tiếng Việt có dấu**, theo đúng lối các file đang sửa.
- Commit theo Conventional Commits (hook `commit-msg` của devkit chặn nếu sai); hook `pre-commit` chạy clean-scan.
- Chạy test: `pnpm exec vitest run <file>`. Lint: `pnpm lint`.

## Review Focus

Năm chỗ spec ngụ ý mà không task nào tự nhiên chạm tới — mỗi dòng đã được gắn test vào task sở hữu code:

1. **Hai job cùng xin lease làm mới token trong cùng một khoảnh khắc** → chỉ một job được refresh, job kia phải chờ rồi đọc auth mới; không được cả hai cùng gọi (Task 1, test `chỉ một job giành được lease`).
2. **`run_url` rỗng, hoặc trỏ repo khác, hoặc video dựng ở máy nhà** → không được coi là "run đã chết" mà requeue video đang chạy thật; phải lùi về ngưỡng im lặng (Task 2, test `run_url rỗng thì giữ ngưỡng im lặng`).
3. **Dispatch job riêng bị 403 vì token thiếu `actions: write`** → không được bỏ rơi video; phải dựng ngay trong job daily như `dispatchCompile` đang làm (Task 4, test `dispatch thất bại thì dựng tại chỗ`).
4. **Một video YouTube có nhiều bản ghi `videos`, bản cũ `duration_sec` null** → phải lấy thời lượng từ bản có số, không bỏ qua đường cong (Task 6, test `lấy thời lượng từ bản ghi có số`).
5. **Video vẫn đang tiến bộ nhưng đã sang lượt thứ 3** → chỉ đếm lượt **không tiến bộ**; video mỗi lượt dựng thêm được cảnh thì không bị đánh `failed` (Task 5, test `lượt có tiến bộ không tính vào hạn 3 lượt`).

---

### Task 1: Lease làm mới token Codex dùng chung cho mọi job

**Files:**
- Create: `src/lib/ai/codex-lease.ts`
- Create: `src/lib/ai/codex-lease.test.ts`
- Modify: `pipeline/images.ts:146-161` (`codexGate`, `withCodexAuth`)

**Interfaces:**
- Consumes: `saveSecret` / `loadSecrets` từ `@/lib/secrets`; `appSettings` từ `@/db/schema`.
- Produces:
  - `export const CODEX_LEASE_KEY = "codex_refresh_lease"`
  - `export const CODEX_LEASE_MS = 120_000`
  - `export function leaseIsFree(lease: CodexLease | null, now: number): boolean`
  - `export type CodexLease = { holder: string; expiresAt: number }`
  - `export async function acquireCodexRefreshLease(holder: string, now?: number): Promise<boolean>`
  - `export async function releaseCodexRefreshLease(holder: string): Promise<void>`

- [ ] **Step 1: Viết test thất bại cho phần thuần**

```ts
describe("leaseIsFree", () => {
  it("lease còn hạn của job khác thì không trống", () => {
    expect(leaseIsFree({ holder: "run-1", expiresAt: 2_000 }, 1_000)).toBe(false);
  });
  it("lease đã hết hạn thì trống", () => {
    expect(leaseIsFree({ holder: "run-1", expiresAt: 900 }, 1_000)).toBe(true);
  });
  it("chưa có lease thì trống", () => {
    expect(leaseIsFree(null, 1_000)).toBe(true);
  });
});
```

- [ ] **Step 2: Chạy test để thấy nó thất bại**

Run: `pnpm exec vitest run src/lib/ai/codex-lease.test.ts`
Expected: FAIL — không import được `leaseIsFree`.

- [ ] **Step 3: Viết `src/lib/ai/codex-lease.ts`**

`acquireCodexRefreshLease` ghi lease bằng **một câu lệnh** `insert ... on conflict do update ... where` để hai job chạy song song không cùng thắng: điều kiện `where` chỉ cho ghi khi lease hiện tại đã hết hạn hoặc cùng `holder`, và trả về số dòng đã ghi (`returning`) để biết mình có giành được hay không. Không đọc-rồi-ghi hai bước (race). `holder` lấy từ `process.env.GITHUB_RUN_ID ?? process.env.HOSTNAME ?? "local"`.

- [ ] **Step 4: Chạy lại test phần thuần**

Run: `pnpm exec vitest run src/lib/ai/codex-lease.test.ts`
Expected: PASS.

- [ ] **Step 5: Viết test "chỉ một job giành được lease" (Review Focus 1)**

Test giả lập hai lần gọi `acquireCodexRefreshLease` với hai `holder` khác nhau trên cùng DB giả (mock `db()` trả về bản ghi lease dùng chung): lần đầu `true`, lần sau `false`. Khẳng định đúng một lần `true`.

- [ ] **Step 6: Sửa `withCodexAuth` trong `pipeline/images.ts` dùng lease**

Giữ nguyên hành vi khi token còn hạn (vẫn vẽ song song, không chạm DB). Khi `codexNeedsRefresh`: xin lease; giành được thì refresh như hiện nay rồi `releaseCodexRefreshLease`; không giành được thì chờ (poll tối đa `CODEX_LEASE_MS`) rồi gọi `loadSecrets(true)` để đọc `CODEX_AUTH_JSON` mới job kia vừa ghi, và dùng bản mới. Giữ `codexGate` hiện có làm hàng rào trong-tiến-trình (lease lo giữa các job, gate lo trong job).

- [ ] **Step 7: Chạy test và lint**

Run: `pnpm exec vitest run src/lib/ai/codex-lease.test.ts pipeline/images.test.ts && pnpm lint`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/ai/codex-lease.ts src/lib/ai/codex-lease.test.ts pipeline/images.ts
git commit -m "fix(ai): khoá làm mới token Codex dùng chung cho mọi job, không chỉ trong một tiến trình"
```

---

### Task 2: Nhận video chết bằng run GitHub đã kết thúc

**Files:**
- Modify: `pipeline/daily.ts:121-158` (`isRenderStuck`, `requeueStuck`)
- Modify: `pipeline/daily.test.ts`

**Interfaces:**
- Consumes: `confirmedTerminalManualRun(runUrl)` từ `@/lib/crew/manual-edit-lease` (đã có: khớp repo cấu hình, cần `GH_TOKEN`, timeout 5 giây, trả `runUrl` nếu run `completed`, ngược lại `null`).
- Produces: `export function isRenderDead(input: { history: boolean; updatedAt: Date; now: Date; runTerminated: boolean }): boolean` — giữ `isRenderStuck` nguyên chữ ký cho nơi khác đang dùng.

- [ ] **Step 1: Viết test thất bại**

```ts
describe("isRenderDead", () => {
  const now = new Date("2026-12-07T13:00:00Z");
  it("run GitHub đã kết thúc mà video còn rendering thì chết ngay, không chờ ngưỡng", () => {
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:59:00Z"), now, runTerminated: true })).toBe(true);
  });
  it("run_url rỗng thì giữ ngưỡng im lặng", () => { // Review Focus 2
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:59:00Z"), now, runTerminated: false })).toBe(false);
    expect(isRenderDead({ history: false, updatedAt: new Date("2026-12-07T12:25:00Z"), now, runTerminated: false })).toBe(true);
  });
  it("video lịch sử vẫn giữ ngưỡng 7 giờ khi không biết trạng thái run", () => {
    expect(isRenderDead({ history: true, updatedAt: new Date("2026-12-07T08:00:00Z"), now, runTerminated: false })).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run pipeline/daily.test.ts -t isRenderDead`
Expected: FAIL — `isRenderDead` chưa tồn tại.

- [ ] **Step 3: Viết `isRenderDead` trong `pipeline/daily.ts`, cài vào `requeueStuck`**

`requeueStuck` đọc thêm `videos.runUrl`, gọi `confirmedTerminalManualRun` cho từng dòng `rendering` (bỏ qua khi không có `GH_TOKEN`), rồi lọc bằng `isRenderDead`. Giữ nguyên câu `update ... where` kiểm lại nhịp tim lúc ghi (đã có) để không đạp lên worker vừa hồi sinh.

- [ ] **Step 4: Chạy test**

Run: `pnpm exec vitest run pipeline/daily.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pipeline/daily.ts pipeline/daily.test.ts
git commit -m "fix(daily): video kẹt nhận ra bằng run GitHub đã kết thúc, không chờ đủ 30 phút im lặng"
```

---

### Task 3: Hàng đợi ưu tiên video đã làm được nhiều nhất

**Files:**
- Modify: `pipeline/daily.ts:176-190` (`RenderQueueRow`, `renderQueueOrder`, truy vấn trong `renderQueue`)
- Modify: `pipeline/daily.test.ts`

**Interfaces:**
- Produces: `RenderQueueRow` thêm trường `doneSteps?: number | null`; `renderQueueOrder` giữ chữ ký `(rows, focus)`.

- [ ] **Step 1: Viết test thất bại**

```ts
it("video đã làm được nhiều bước xếp trước video mới, nhưng sau hạng renderRank", () => {
  const rows: RenderQueueRow[] = [
    { id: 30, channel: "chuyen-doi", genre: "life", doneSteps: 0 },
    { id: 31, channel: "chuyen-doi", genre: "life", doneSteps: 2 },
    { id: 32, channel: "chuyen-doi", genre: "life", doneSteps: 0, rank: 1 },
  ];
  expect(renderQueueOrder(rows, "chuyen-doi").map(r => r.id)).toEqual([32, 31, 30]);
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run pipeline/daily.test.ts -t "đã làm được nhiều bước"`
Expected: FAIL — thứ tự hiện tại là `[32, 30, 31]`.

- [ ] **Step 3: Thêm tiêu chí vào `renderQueueOrder` và đọc `doneSteps` trong truy vấn**

Thứ tự so sánh: kênh `main` sau cùng → `byRank` → **nhiều `doneSteps` trước** → `id` nhỏ trước. `doneSteps` lấy trong SQL bằng cách đếm số khoá trong `videos.progress->'steps'` có `state = 'done'`.

- [ ] **Step 4: Chạy test**

Run: `pnpm exec vitest run pipeline/daily.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pipeline/daily.ts pipeline/daily.test.ts
git commit -m "feat(daily): hàng đợi render ưu tiên video đang dở nhiều nhất trước video mới"
```

---

### Task 4: Mỗi video một job render riêng

**Files:**
- Create: `pipeline/render-dispatch.ts`
- Create: `pipeline/render-dispatch.test.ts`
- Modify: `pipeline/daily.ts:196-225` (`renderQueue`)

**Interfaces:**
- Consumes: khuôn dispatch trong `pipeline/history-dispatch.ts` (`dispatchHistoryAuto`) và `dispatchCompile` trong `daily.ts` — cùng gọi `POST /repos/{repo}/actions/workflows/render.yml/dispatches` với `GH_TOKEN`.
- Produces:
  - `export const MAX_RENDER_JOBS = 3`
  - `export function renderDispatchPlan(queue: readonly { id: number }[], maxJobs?: number): number[]`
  - `export async function dispatchRenderJob(videoId: number): Promise<boolean>`

- [ ] **Step 1: Viết test thất bại**

```ts
describe("renderDispatchPlan", () => {
  it("chỉ đẩy tối đa MAX_RENDER_JOBS video mỗi lượt", () => {
    const queue = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    expect(renderDispatchPlan(queue)).toEqual([1, 2, 3]);
  });
  it("hàng đợi trống thì không đẩy gì", () => {
    expect(renderDispatchPlan([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run pipeline/render-dispatch.test.ts`
Expected: FAIL — module chưa tồn tại.

- [ ] **Step 3: Viết `pipeline/render-dispatch.ts`**

`dispatchRenderJob` theo đúng khuôn `dispatchHistoryAuto`: kiểm `studioAiPaused`, cần `GH_TOKEN` + `GITHUB_REPOSITORY`, `inputs.video_id = String(videoId)`, trả `true` chỉ khi dispatch thật thành công; thiếu quyền/lỗi thì log tiếng Việt và trả `false` (không ném).

- [ ] **Step 4: Viết test "dispatch thất bại thì dựng tại chỗ" (Review Focus 3)**

Test `renderQueue`: `dispatchRenderJob` trả `false` → phải gọi `renderVideo(v.id)` cho đúng video đó; trả `true` → **không** gọi `renderVideo`.

- [ ] **Step 5: Sửa `renderQueue` dùng dispatch**

Với mỗi video trong `renderDispatchPlan(queue)`: thử `dispatchRenderJob`; thất bại thì `renderVideo` ngay trong job daily (giữ nguyên xử lý `QuotaExhaustedError` và `failures` hiện có). Video không nằm trong kế hoạch lượt này để nguyên `queued` cho lượt sau.

- [ ] **Step 6: Chạy test và lint**

Run: `pnpm exec vitest run pipeline/render-dispatch.test.ts pipeline/daily.test.ts && pnpm lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add pipeline/render-dispatch.ts pipeline/render-dispatch.test.ts pipeline/daily.ts pipeline/daily.test.ts
git commit -m "feat(daily): mỗi video một job render riêng, mỗi video trọn trần 6 giờ"
```

---

### Task 5: Ngân sách phút + đẩy lượt kế cho video chuyện đời

**Files:**
- Modify: `pipeline/render.ts:974` (`buildStillVideo` — vòng dựng từng cảnh video dài)
- Create: `pipeline/life-budget.ts`
- Create: `pipeline/life-budget.test.ts`

**Interfaces:**
- Consumes: `dispatchRenderJob` (Task 4); khuôn ngân sách của kênh lịch sử trong `pipeline/history-scene-store.ts` (biến `HISTORY_SCENE_BUDGET_MINUTES`, mặc định 230).
- Produces:
  - `export const LIFE_RENDER_BUDGET_MINUTES = 230`
  - `export const MAX_RENDER_ATTEMPTS = 3`
  - `export function lifeBudgetExceeded(startedAt: number, now: number, budgetMinutes?: number): boolean`
  - `export function nextRenderAttempt(input: { attempt: number; doneNow: number; doneBefore: number }): { attempt: number; giveUp: boolean }`

- [ ] **Step 1: Viết test thất bại**

```ts
describe("nextRenderAttempt", () => {
  it("lượt có tiến bộ không tính vào hạn 3 lượt", () => { // Review Focus 5
    expect(nextRenderAttempt({ attempt: 2, doneNow: 400, doneBefore: 300 })).toEqual({ attempt: 2, giveUp: false });
  });
  it("lượt không nhích thêm cảnh nào thì tăng số lượt", () => {
    expect(nextRenderAttempt({ attempt: 1, doneNow: 300, doneBefore: 300 })).toEqual({ attempt: 2, giveUp: false });
  });
  it("hết 3 lượt không tiến bộ thì bỏ", () => {
    expect(nextRenderAttempt({ attempt: 3, doneNow: 300, doneBefore: 300 })).toEqual({ attempt: 4, giveUp: true });
  });
});

describe("lifeBudgetExceeded", () => {
  it("quá ngân sách phút thì dừng", () => {
    expect(lifeBudgetExceeded(0, 231 * 60_000)).toBe(true);
    expect(lifeBudgetExceeded(0, 229 * 60_000)).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run pipeline/life-budget.test.ts`
Expected: FAIL — module chưa tồn tại.

- [ ] **Step 3: Viết `pipeline/life-budget.ts`**

`LIFE_RENDER_BUDGET_MINUTES` đọc từ `process.env.LIFE_RENDER_BUDGET_MINUTES`, giá trị rác/trống → 230 (gác chắn như `history-scene-store.ts`).

- [ ] **Step 4: Cài vào `buildStillVideo`**

Trước khi dựng cảnh kế tiếp, kiểm `lifeBudgetExceeded`: quá ngân sách thì dừng êm, ghi `videos.error` dạng `⏱ Lượt này dựng <n>/<tổng> cảnh, còn <m> cảnh — đẩy lượt kế tiếp.` (cùng lối chữ với kênh lịch sử), lưu `attempt` mới và số cảnh đã dựng vào `videos.meta.renderAttempt` / `videos.meta.renderDoneScenes`, trả video về `queued` rồi gọi `dispatchRenderJob`. `giveUp` → đặt `failed` và nhắc qua Telegram bằng đường thông báo đang dùng trong `daily.ts`.

- [ ] **Step 5: Chạy test và lint**

Run: `pnpm exec vitest run pipeline/life-budget.test.ts pipeline/render.test.ts && pnpm lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add pipeline/life-budget.ts pipeline/life-budget.test.ts pipeline/render.ts
git commit -m "feat(render): chuyện đời có ngân sách phút và tự đẩy lượt kế như kênh lịch sử"
```

---

### Task 6: Lưu đường cong giữ chân, và sửa chỗ bỏ qua video thiếu thời lượng

**Files:**
- Create: `src/lib/retention-store.ts`
- Create: `src/lib/retention-store.test.ts`
- Modify: `src/lib/video-insights-snapshot.ts:55-90` (truy vấn `recent` và vòng `for`)
- Modify: `src/lib/video-insights-snapshot.test.ts`

**Interfaces:**
- Consumes: `retentionCurve(channel, videoId)` và `RetentionPoint` từ `@/lib/youtube-analytics`; `watchPercentAt` đã có trong `video-insights-snapshot.ts`.
- Produces:
  - `export function retentionKey(channel: string, youtubeId: string): string` → `yt_retention:<channel>:<youtubeId>`
  - `export type RetentionRecord = { curve: RetentionPoint[]; durationSec: number; at: number }`
  - `export async function saveRetentionCurve(channel: string, youtubeId: string, record: RetentionRecord): Promise<void>`
  - `export async function readRetentionCurve(channel: string, youtubeId: string): Promise<RetentionRecord | null>`
  - `export function durationForYoutubeId(rows: readonly { id: string | null; durationSec: number | null }[], youtubeId: string): number | null`

- [ ] **Step 1: Viết test thất bại**

```ts
describe("durationForYoutubeId", () => {
  it("lấy thời lượng từ bản ghi có số khi bản khác null", () => { // Review Focus 4
    const rows = [{ id: "abc", durationSec: null }, { id: "abc", durationSec: 4654 }];
    expect(durationForYoutubeId(rows, "abc")).toBe(4654);
  });
  it("mọi bản ghi đều null thì trả null", () => {
    expect(durationForYoutubeId([{ id: "abc", durationSec: null }], "abc")).toBe(null);
  });
});

describe("retentionKey", () => {
  it("khoá theo id YouTube nên các bản ghi videos trùng tự gộp", () => {
    expect(retentionKey("chuyen-doi", "5EYrCHfodR4")).toBe("yt_retention:chuyen-doi:5EYrCHfodR4");
  });
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run src/lib/retention-store.test.ts`
Expected: FAIL — module chưa tồn tại.

- [ ] **Step 3: Viết `src/lib/retention-store.ts`**

`saveRetentionCurve` / `readRetentionCurve` dùng `appSettings` với `onConflictDoUpdate` theo đúng lối `save()` trong `video-insights-snapshot.ts`.

- [ ] **Step 4: Sửa `syncVideoInsightsSnapshot`**

Bỏ điều kiện `video.durationSec ?` chặn gọi `retentionCurve`; thời lượng lấy qua `durationForYoutubeId` trên **toàn bộ** bản ghi cùng `youtube_video_id` (truy vấn `recent` bỏ `limit` theo `videos.id` cho cột thời lượng, hoặc thêm một truy vấn gộp `max(duration_sec) group by youtube_video_id`). Lấy được đường cong thì `saveRetentionCurve` trước, rồi vẫn tính `sec30`/`sec60` như cũ. Giữ nguyên `deadlineAt` và việc lưu dần sau mỗi video.

- [ ] **Step 5: Viết test cho `syncVideoInsightsSnapshot`**

Khẳng định: video có bản ghi `duration_sec` null + bản ghi có số → `retentionCurve` **được gọi** và `sec30` khác null.

- [ ] **Step 6: Chạy test và lint**

Run: `pnpm exec vitest run src/lib/retention-store.test.ts src/lib/video-insights-snapshot.test.ts && pnpm lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/retention-store.ts src/lib/retention-store.test.ts src/lib/video-insights-snapshot.ts src/lib/video-insights-snapshot.test.ts
git commit -m "feat(analytics): lưu cả đường cong giữ chân và thôi bỏ qua video thiếu thời lượng"
```

---

### Task 7: Biểu đồ giữ chân trên trang Phân tích

**Files:**
- Create: `src/app/studio/analytics/retention-curve.tsx`
- Create: `src/app/studio/analytics/retention-curve.test.tsx`
- Modify: `src/app/studio/analytics/publication-insights.tsx`
- Modify: `src/app/studio/analytics/publication-analytics.tsx:23-26` (giữ cột `sec30`/`sec60` — sau Task 6 chúng có số thật; chỉ thêm liên kết sang biểu đồ)

**Interfaces:**
- Consumes: `readRetentionCurve` (Task 6); khuôn client component `DailyViews` trong `src/app/studio/analytics/daily-views.tsx` (dynamic `import("chart.js/auto")`, `maintainAspectRatio: false`, `animation: false`, kèm bảng số cho bàn phím).
- Produces: `export function RetentionCurve({ curve, durationSec }: { curve: { ratio: number; watch: number; relative: number }[]; durationSec: number })`

- [ ] **Step 1: Viết test thất bại cho phần tính mốc**

```ts
it("đổi tỉ lệ thời lượng thành mốc phút để vẽ trục", () => {
  expect(curveMinutes([{ ratio: 0, watch: 1, relative: 1 }, { ratio: 0.5, watch: 0.3, relative: 0.8 }], 4654))
    .toEqual([0, 38.8]);
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run src/app/studio/analytics/retention-curve.test.tsx`
Expected: FAIL — `curveMinutes` chưa tồn tại.

- [ ] **Step 3: Viết `retention-curve.tsx`**

Export `curveMinutes(curve, durationSec)` (thuần, làm tròn 1 chữ số thập phân) và component `RetentionCurve`: đường `watch` theo phút, đường `relative` mờ hơn để so với video cùng loại, vạch dọc ở 0,5 / 1 / 5 / 10 phút, và bảng số bên dưới (mốc, % còn lại) cho người dùng bàn phím — đúng lối `DailyViews`.

- [ ] **Step 4: Gắn vào `publication-insights.tsx`**

Đọc `readRetentionCurve(publication.channel, publication.id)`; có dữ liệu thì hiện biểu đồ, chưa có thì một dòng `Chưa có số giữ chân cho bản đăng này.`

- [ ] **Step 5: Chạy test và lint**

Run: `pnpm exec vitest run src/app/studio/analytics && pnpm lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/studio/analytics
git commit -m "feat(studio): trang Phân tích hiện đường cong giữ chân theo phút của từng bản đăng"
```

---

### Task 8: Dải "đang dựng" trên trang Tình trạng

**Files:**
- Modify: `src/lib/studio/telemetry.ts:27-30, 106-154` (`loadStudioMonitor`)
- Modify: `src/app/studio/monitor/page.tsx`
- Create: `src/lib/studio/render-progress.ts`
- Create: `src/lib/studio/render-progress.test.ts`

**Interfaces:**
- Consumes: `MonitorSnapshot` (đã có `videos` với `status`, `updatedAt`, `runUrl`).
- Produces:
  - `export type RenderStage = { step: string; idleMinutes: number }`
  - `export function renderStage(input: { progress: unknown; updatedAt: Date; now: Date }): RenderStage | null` — nơi gọi đã biết video nào, không truyền `videoId` vào hàm thuần

- [ ] **Step 1: Viết test thất bại**

```ts
it("đọc bước đang chạy và số phút chưa nhích", () => {
  const progress = { steps: { tts: { state: "done", log: [] }, images: { state: "run", log: [{ at: "2026-12-07T13:00:00Z", text: "ảnh 22 xong" }] } } };
  expect(renderStage({ progress, updatedAt: new Date("2026-12-07T13:00:00Z"), now: new Date("2026-12-07T13:25:00Z") }))
    .toEqual({ step: "images", idleMinutes: 25 });
});
it("không có bước nào đang chạy thì không hiện", () => {
  expect(renderStage({ progress: { steps: { tts: { state: "done" } } }, updatedAt: new Date(), now: new Date() })).toBe(null);
});
```

- [ ] **Step 2: Chạy test để thấy thất bại**

Run: `pnpm exec vitest run src/lib/studio/render-progress.test.ts`
Expected: FAIL — module chưa tồn tại.

- [ ] **Step 3: Viết `render-progress.ts`, thêm `progress` vào `loadStudioMonitor`**

`renderStage` chọn bước đầu tiên có `state === "run"`; `idleMinutes` tính từ `updatedAt`.

- [ ] **Step 4: Hiện dải trên `monitor/page.tsx`**

Mỗi video `rendering`: tên video, bước đang chạy, "chưa nhích N phút"; dùng `TONE_RUN` / `TONE_WAIT` / `TONE_ERROR` có sẵn trong `@/lib/studio/ops-status-tone` — quá 30 phút không nhích thì tô giọng cảnh báo.

- [ ] **Step 5: Chạy test và lint**

Run: `pnpm exec vitest run src/lib/studio && pnpm lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/studio/render-progress.ts src/lib/studio/render-progress.test.ts src/lib/studio/telemetry.ts src/app/studio/monitor/page.tsx
git commit -m "feat(studio): trang Tình trạng hiện video đang dựng ở bước nào và bao lâu chưa nhích"
```

---

## Sau khi xong 8 task

- [ ] Chạy verify đầy đủ: `bash /c/Users/admin/devkit-global/plugins/devkit-core/scripts/verify.sh`
- [ ] Kiểm trên môi trường thật (devkit-livetest): bắn một lượt `daily` và xác nhận (a) có job `render.yml` riêng được dispatch, (b) `app_settings` có khoá `yt_retention:*`, (c) trang Phân tích vẽ được đường cong, (d) trang Tình trạng hiện dải đang dựng.
- [ ] Dispatch `reach.yml` rồi mở trang Phân tích xem đường cong 4 video đủ mẫu.
