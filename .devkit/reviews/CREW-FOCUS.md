# Review Evidence (small) — CREW-FOCUS

- branch: feat-CREW-FOCUS
- commit_reviewed: 25a77759addfef64e875f4be8ad40741810320be
- created_at: 2026-12-03T12:11:36Z
- reviewer: reviewui (independent reviewer)

## Checklist rút gọn (tier small vượt cỡ trivial)

<!-- verify.sh small CHẶN nếu còn ô "Kết quả" trống. Không áp dụng → 'n/a — <lý do>'.
     Naming = tên nói đúng trách nhiệm nghiệp vụ (docs/quality/naming-cleancode.md), không tên rác/chung chung.
     Root cause = bugfix sửa ở GỐC (file:line + vì sao), không vá triệu chứng; feature → 'n/a — feature'.
     Pattern = code bám theo exemplar đã VET (docs/quality/pattern-vetting.md), không nhân bản lối mòn.
     Tests = test chạm đúng behavior đổi (regression đỏ trước khi sửa với bugfix), không sửa assertion cho xanh. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Naming | Reviewed | CanvasRole exposes role, activity and current job or model. |
| Root cause | Reviewed | Native toolbar navigation can retain server children. The client now hides an implicit drawer in the canvas, while explicit role URLs open it. |
| Pattern | Reviewed | The parent owns URL-backed department selection. Counts, bulk selection and rendered nodes use the same filtered rows. The keyed graph returns to its initial viewport when scope changes. |
| Tests | Reviewed | Seven focused workforce and route regression cases passed. Department selection, link preservation and drawer condition were checked in source; these cases have no independent browser test in this review. |

## Findings

<!-- mỗi finding: file:line · kịch bản gây sai · severity blocker|major|minor -->

- Major, fixed in 83d1626. Switching into Cards kept the implicit role inspector open.
- Major, fixed in 83d1626. Bulk select included roles hidden by the selected department.

## Re-check

- src/components/crew/role-canvas.tsx — reviewed the zero-height reproduction reported by browser QA. The graph parent now reserves max(24rem, 65dvh) directly in inline CSS before React Flow measures it.

## Verdict

verdict: approved
