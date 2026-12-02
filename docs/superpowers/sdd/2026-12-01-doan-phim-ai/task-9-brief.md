### Task 9: Gemini xem video

**Files:** Create: `src/lib/ai/gemini-video.ts`, `src/lib/ai/gemini-video.test.ts`, `pipeline/qc-proxy.ts`, `pipeline/qc-proxy.test.ts`. Modify: `src/lib/ai/cli.ts` (gemini-cli nhận file).

**Interfaces:** Produces `qcWindows(seconds: number, windowSeconds = 600): { from: number; to: number }[]`; `makeProxy(file, out, window): Promise<string>` (480p, 1 fps giữ nguyên tốc độ, AAC 64k, cắt `[from,to]`); `type QcWindowVerdict = { scores: Record<QcCriterion, number | null>; issues: QcIssue[] }`, `type QcIssue = { at: number; until: number; criterion: QcCriterion; severity: "major"|"minor"; note: string; suggestion: string }`; `reviewVideoWindow(o: { proxy: string; window; context: string; routes: Route[] }): Promise<QcWindowVerdict>` — thử route theo thứ tự: `gemini-cli` (đưa file bằng tham chiếu `@<path>`, yêu cầu JSON) → `gemini` (Files API upload, `media_resolution: low`, chờ ACTIVE, `response_format` JSON, xoá file sau); mốc trả về cộng `window.from` → giây tuyệt đối.

- [ ] **Step 1 (spike có ghi kết quả):** trên máy nhà sau khi chủ kênh đăng nhập gói Pro: `gemini -p "@clip.mp4 mô tả 3 cảnh, trả JSON" --output-format json` với clip 60 s. Ghi vào spec §7.2 kết luận: CLI đọc video được/không, thời gian, token. Không được → `qc.models` mặc định đổi sang `gemini` đứng đầu.
- [ ] **Step 2: Test**: `qcWindows(5400)` → 9 cửa sổ phủ kín; `reviewVideoWindow` với route giả trả issue `at: 12` ở cửa sổ `from: 600` → `at: 612`; điểm ngoài [0,100] bị kẹp, tiêu chí thiếu → `null`; route 1 ném → dùng route 2; tất cả ném quota → `QuotaExhaustedError`.
- [ ] **Step 3–5:** FAIL → implement → PASS → commit `feat(qc): Gemini xem video theo cửa sổ (CLI gói Pro → API)`.

