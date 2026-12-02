### Task 12: Chính sách đăng lai + Chờ duyệt

**Files:** Modify: `src/db/schema.ts` (enum `video_status` thêm `awaiting_approval`, `held` — migration `drizzle/0013_video_review.sql`; cột `videos.qc jsonb` lưu `{ score, decision, byCriterion, aiCoverage, rounds, issues }`), `pipeline/youtube.ts` (`autoPublishEligible`), `pipeline/history-script.ts`, `pipeline/compile.ts`, `pipeline/render.ts`; Create: `src/lib/crew/publish-policy.ts` (+test), `src/app/studio/actions.ts` (server action `approveVideo(id)`, `returnVideo(id, note)`).

**Interfaces:** `publishPolicy(channel): Promise<"auto"|"approve"|"hybrid">` (key `publish_policy`, mặc định `hybrid`); `autoPublishEligible` thêm điều kiện `video.qc?.decision === "publish"` (video không có `qc` — tạo trước tính năng — giữ hành vi cũ); `approveVideo` → đặt decision `publish` + gọi đường đăng hiện có (dispatch workflow `render.yml` với `publish:<id>` nếu đăng phải chạy trên Actions); `returnVideo` → lưu ghi chú thành issue `{severity:"major", criterion:"pacing", note}` + status `queued` với cờ `revise` để job sau chạy `runQcAndRevise` từ EDL đã lưu.

- [ ] **Step 1: Test** `publish-policy.test.ts`: không có setting → `hybrid`; `autoPublishEligible` với qc decision `approval` → false; không có `qc` + autoPublish → true (như cũ).
- [ ] **Step 2–4:** FAIL → implement → PASS; migration chạy trên Supabase.
- [ ] **Step 5: Commit** `feat(publish): chính sách đăng lai + hàng Chờ duyệt`.

