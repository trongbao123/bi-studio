# Review Evidence — promotion-rollout

- review_version: 2
- branch: feat-promotion-rollout
- commit_reviewed: 17156869e57a30af7c911545335ba7230879e18e
- created_at: 2026-12-04T04:30:12Z
- reviewer: Codex independent sound reviewer (score subsystem independently reviewed by release integrator)

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | reviewed | Per-clip provenance and parent matching inspected. Corrected exports carry asset-bound cues and the selected round’s own measured opening duration. |
| Security | reviewed | Database state claims guard QC and upload; textfile and ASS inputs escaped; no credentials rendered. |
| Performance | reviewed | One parent download per batch, one editorial ranking pass; stored outputs reused on retry. |
| Clean Code | reviewed | Reviewed selection bounds, render paths, cast script validation and upload claim transitions. |
| Dependency | reviewed | Added no package dependency; installed FFmpeg/ffprobe used to inspect produced media. |
| Pattern vetting | reviewed | Compared existing short QC with new validate-and-publish contract; user exemplar inaccessible. |
| Engineering judgment | reviewed | Parent and derived asset IDs tracked separately; each portrait is inspected independently. |
| Distributed architecture | reviewed | State written before YouTube or Facebook transfer; only history-channel reels use the assigned page, exact reviewed clip asset and reconciliation on uncertain external uploads. |
| Kiến trúc DI & control flow | reviewed | Renderer, cue selection and claim/save boundaries checked against stale and partial execution. |
| Tuân bảng quy tắc (rule id) | reviewed | Inspected exact source, identity, data ownership, error paths and function boundaries. |
| Tests | reviewed | 33 focused tests on this rollout passed independently after reproducing two failures before Graph acknowledgement fix. Integrated caption and batch scheduling paths are identical to the previously reviewed version. |
| Live | reviewed | ffprobe confirmed a 9.000-second H.264/AAC 720x1280 portrait. Facebook and YouTube external posting and real Kaggle GPUs untested; no public post was created during review. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/promotion-rollout.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: fixed|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/promotion-rollout.md (người duyệt rồi mới add). -->

- [major] pipeline/render.ts:1900 — selected QC revision can lack parent-bound captions for highlight planning — status: fixed
- [major] src/components/flow/publication-links.tsx:15 — controls survive parent asset replacement — status: fixed

- [major] pipeline/history-revision.ts:314 — source intro duration could shift subtitles on a revised export — status: fixed

- [major] src/lib/facebook.ts:131 — Reel marked scheduled after unconfirmed Graph response — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
