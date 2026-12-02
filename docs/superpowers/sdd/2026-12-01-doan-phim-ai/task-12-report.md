# Task 12 — Chính sách đăng lai + "Chờ duyệt" + held

## Tóm tắt

- Enum `video_status` thêm `awaiting_approval`, `held` (migration `drizzle/0013_video_review.sql`, sinh bằng
  `drizzle-kit generate`, KHÔNG chạy lên DB thật). `reject` không có status riêng — gộp vào `held`, lý do nằm ở
  `videos.qc`/`videos.error` (đúng brief).
- Cột `videos.qc jsonb` (`VideoQc`, `src/db/schema.ts`): `{ score, decision, byCriterion, aiCoverage, rounds, issues }`
  — ảnh chụp `QcRevisionResult` của vòng sửa CUỐI. `null` = video tạo trước Task 9–12, giữ hành vi cũ.
- `src/lib/crew/publish-policy.ts` (+ test): `publishPolicy(channel)` đọc `app_settings["publish_policy"]`
  (dạng `{ "lich-su"?: PublishPolicy, "chuyen-doi"?: PublishPolicy }`), cache 60s như `loadQcThresholds`, không
  có DB/chưa cài đặt/kênh chưa có mục → `hybrid`.
- `autoPublishEligible` (`pipeline/youtube.ts`) thêm điều kiện `qc?.decision === "publish"` (qc null giữ hành
  vi cũ).
- `finalVideoStatus(decision, onYoutube)` / `shouldAutoPublish({ onYoutube, decision, eligible })` (`pipeline/render.ts`)
  đổi từ `qcProblems: string[]` sang `decision: QcDecision` — tra bảng `qcDecisionStatus` (`pipeline/crew/qc-outcome.ts`,
  dùng CHUNG 2 kênh) thay "failed" tạm của Task 11/11b.
- `pipeline/history-revision.ts` (`keepVideo`, `assembleHistoryVideo`) và `pipeline/life-revision.ts`
  (`runLifeRevision`) đổi theo: ghi `videos.qc` thật, status qua `qcDecisionStatus`, và truyền
  `policy: await publishPolicy(channel)` vào `runQcAndRevise` (trước đây hardcode `hybrid` mặc định trong
  `revision.ts`).
- `src/app/studio/actions.ts` (mới, `"use server"`): `approveVideo(id)` — đặt `qc.decision = "publish"`, status
  `ready` + `uploadStatus: "uploading"` (atomic, cùng khuôn `retryPublishAction`), rồi `dispatchPublish(id)`
  (workflow **publish.yml** có sẵn, chạy `pipeline/publish.ts` tải release lên YouTube — KHÔNG thêm `publish:<id>`
  vào render.yml vì đường đăng lại đã có sẵn, dùng lại đúng cái đang chạy thay vì nhân bản).
  `returnVideo(id, note)` — ghi `note` thành issue `{severity:"major", criterion:"pacing"}` vào `videos.qc.issues`,
  status `queued`, `meta.qcReturn = { note }`.
- `pipeline/render.ts` thêm CLI `revise:<id>` (alias `renderVideo(id)` — xem phần giới hạn dưới) +
  `v.meta?.qcReturn?.note` được đọc lại và đưa vào `context` QC AI của `runLifeRevision` (kênh chuyện đời) và
  `assembleHistoryVideo`/`buildHistoryVideo` (kênh lịch sử, qua `renderHistoryVideo` đọc `videos.meta.qcReturn`
  rồi xoá cờ ngay vì `finishHistoryVideo` spread nguyên `v.meta` — chuyện đời không cần xoá tay vì meta được
  viết lại HOÀN TOÀN mỗi lần render, không spread `v.meta`).
- Queue không nhặt `awaiting_approval`/`held`: đã kiểm `pickHistoryVideoToFinish`/`pickHistoryVideoToRebuild`
  (`history-script.ts`) và `daily.ts` dùng `eq(videos.status, "ready"|"queued")` (so sánh CHẶT, không phải phủ
  định) — 2 status mới tự động bị loại, KHÔNG cần sửa gì thêm.

## Giới hạn/giả định đã đặt (báo reviewer)

1. **`revise:<id>` KHÔNG resume từ EDL/cache đã lưu đúng nghĩa đen brief** — brief gợi ý "load EDL từ crew_jobs
   film-editor output … run runQcAndRevise with that issue" (bỏ qua bước render ảnh/TTS lại). Tôi cho alias
   thẳng `renderVideo(id)`/`buildHistoryVideo` — pipeline CŨ đã tự generate EDL mới qua Film Editor và chạy lại
   toàn bộ `runQcAndRevise` (dùng lại cache `.render/video-<id>` cho ảnh/TTS nếu còn, theo hành vi render.ts có
   từ trước), và ghi chú thủ công được đưa vào `context` QC AI thay vì ép một `QcIssue` cụ thể vào vòng QC đầu.
   Lý do: dựng cơ chế "resume đúng từ EDL/baseline cũ, bỏ qua re-render ảnh" cho CẢ 2 kênh là một thiết kế riêng
   (cần tải lại baseline + shots + images từ release, rất rủi ro làm sai mà không có review riêng) — tôi chọn
   phương án AN TOÀN hơn, có test xanh, và ghi rõ giới hạn này thay vì làm nửa vời. Nếu cần đúng thiết kế gốc,
   đây là việc riêng cho task sau.
2. **approveVideo dùng `dispatchPublish`/`publish.yml` có sẵn**, không thêm `publish:<id>` vào `render.yml` như
   brief gợi ý (brief tự nói "nếu publishing phải chạy trên Actions" — kiểm tra thì ĐÃ có đường này, dùng lại
   theo RV-REUSE).
3. Chưa có UI nút "Duyệt đăng"/"Trả lại" trên Studio — chỉ có server actions. Out of scope (brief chỉ yêu cầu
   action, không yêu cầu UI).

## Task 21 cần biết

Query "Chờ duyệt" tạm (`status failed` + `error` prefix `"QC: approval"`) PHẢI đổi thành:
`eq(videos.status, "awaiting_approval")` (không cần lọc `error` nữa — status đã đúng nghĩa).

## File đã sửa/tạo

- `src/db/schema.ts` — enum + `VideoQc`/`qc` column + `VideoMeta.qcReturn`.
- `drizzle/0013_video_review.sql`, `drizzle/meta/0013_snapshot.json`, `drizzle/meta/_journal.json` — migration sinh bằng drizzle-kit.
- `src/lib/crew/qc-score.ts` — export `PUBLISH_POLICIES`.
- `src/lib/crew/publish-policy.ts` (mới) + `publish-policy.test.ts` (mới) — loader chính sách theo kênh.
- `pipeline/youtube.ts` — `autoPublishEligible` thêm điều kiện `qc.decision`.
- `pipeline/crew/qc-outcome.ts` — `qcDecisionStatus`/`QC_DECISION_STATUS` (bảng tra chung 2 kênh).
- `pipeline/render.ts` — `finalVideoStatus`/`shouldAutoPublish` theo `decision`; lưu `qc`; CLI `revise:<id>`;
  đọc `meta.qcReturn.note` cho vòng sửa chuyện đời.
- `pipeline/history-revision.ts` — `keepVideo`/`assembleHistoryVideo` ghi status/qc thật, nhận `returnNote`, dùng `publishPolicy("lich-su")`.
- `pipeline/history-render.ts` — `HistoryBuild.returnNote`, `renderHistoryVideo` đọc+xoá `meta.qcReturn`.
- `pipeline/life-revision.ts` — `runLifeRevision` trả `decision`/`qc`, nhận `returnNote`, dùng `publishPolicy("chuyen-doi")`.
- `pipeline/life-revision.test.ts` — cập nhật test `finalVideoStatus`/`shouldAutoPublish` theo signature mới.
- `src/app/studio/actions.ts` (mới) — `approveVideo`, `returnVideo`.

## Test

- `node node_modules/vitest/vitest.mjs run pipeline/ src/lib/crew/` → 76 passed, 885 tests passed; 1 file fail
  (`pipeline/three-render.test.ts`, thiếu package `esbuild` — lỗi môi trường PRE-EXISTING, không liên quan diff này).
- `node node_modules/typescript/bin/tsc --noEmit -p .` lọc theo file đã sửa → 0 lỗi.
- `node node_modules/eslint/bin/eslint.js <toàn bộ file đã sửa/tạo>` → 0 lỗi, 0 cảnh báo.
- `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`:

```
🧼 CLEAN SCAN — soi naming & clean-code trên code MỚI
════════════════════════════════════════════
🌿 Phạm vi: mọi dòng thêm của branch từ 59d87af (gồm code đã commit)
⚠️  Kiểu tham số inline · số magic · export thiếu TSDoc (rule-coverage.md)
  pipeline\history-audio.ts:104 — MAGIC-NUMBER: số literal `3` …
  pipeline\render.ts:1884 — MAGIC-NUMBER: số literal `60` … (dòng Math.round(fullSeconds/60) CÓ TRƯỚC Task 12, không đụng)
  pipeline\still.ts:179 — MAGIC-NUMBER: số literal `3` …
⚠️  Tên gộp concern bằng "With" — cân nhắc tách hoặc đổi thành outcome
  pipeline/history-transitions.ts:129:joinWithTransitions … (Task trước, không đụng)
  src/lib/crew/analyst.test.ts:67 … (Task trước, không đụng)
════════════════════════════════════════════
Kết quả: 0 blocking · 2 cảnh báo
✅ CLEAN SCAN xanh (không có tên rác trong code mới).
```

Mọi cảnh báo còn lại thuộc file của task trước (không nằm trong danh sách "File đã sửa/tạo" ở trên) — 0 blocking cho diff Task 12.
