# Review Evidence (small) — CREW-CARDS-CANVAS

- branch: feat-CREW-CARDS-CANVAS
- commit_reviewed: 0a31a8d65ae7ef50b273956dd5a117c28f7da8fc
- created_at: 2026-12-03T10:52:57Z
- reviewer: reviewui (independent reviewer)

## Checklist rút gọn (tier small vượt cỡ trivial)

<!-- verify.sh small CHẶN nếu còn ô "Kết quả" trống. Không áp dụng → 'n/a — <lý do>'.
     Naming = tên nói đúng trách nhiệm nghiệp vụ (docs/quality/naming-cleancode.md), không tên rác/chung chung.
     Root cause = bugfix sửa ở GỐC (file:line + vì sao), không vá triệu chứng; feature → 'n/a — feature'.
     Pattern = code bám theo exemplar đã VET (docs/quality/pattern-vetting.md), không nhân bản lối mòn.
     Tests = test chạm đúng behavior đổi (regression đỏ trước khi sửa với bugfix), không sửa assertion cho xanh. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Naming | Reviewed | Department nodes, roles, recorded AI calls and GPU minutes have separate responsibilities. |
| Root cause | Feature | Uses the existing authenticated video graph and workforce controls. |
| Pattern | Reviewed | MetricChart exposes its actual recorded values through a companion list. Missing days stay null. Workflow choices are channel-scoped. |
| Tests | Reviewed | 12 focused metric, workforce and invalid render selection cases passed independently on 9707042. |

## Findings

<!-- mỗi finding: file:line · kịch bản gây sai · severity blocker|major|minor -->

- src/components/crew/role-canvas.tsx:20 · fixed spacing allows unlimited task and model text to overlap following rows, and the first role is partly outside the narrow initial viewport · major, fixed after review.
- src/app/studio/workflow/staff-directory.tsx:32 · submitting search or switching renders drops the other query value · major, fixed after review.
- src/app/studio/resources/page.tsx:49 · duration counters include startup time but are labeled generically as GPU usage · major, fixed after review.

Recheck confirmed bounded scrollable role content and first-column placement, preservation of video and search parameters in links and form submissions, and an explicit estimate/startup disclosure beside the GPU chart. Independent review inspected the layout rules. Pixel-level browser checks were outside this review.

## Verdict

verdict: approved
