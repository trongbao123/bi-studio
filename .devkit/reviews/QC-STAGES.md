# Review Evidence (small) — QC-STAGES

- branch: fix-QC-STAGES
- commit_reviewed: 8d783405c82485e4e31429579a887e1af6c230aa
- created_at: 2026-12-04T07:20:06Z
- reviewer: Codex independent soundtrack reviewer

## Checklist rút gọn (tier small vượt cỡ trivial)

<!-- verify.sh small CHẶN nếu còn ô "Kết quả" trống. Không áp dụng → 'n/a — <lý do>'.
     Naming = tên nói đúng trách nhiệm nghiệp vụ (docs/quality/naming-cleancode.md), không tên rác/chung chung.
     Root cause = bugfix sửa ở GỐC (file:line + vì sao), không vá triệu chứng; feature → 'n/a — feature'.
     Pattern = code bám theo exemplar đã VET (docs/quality/pattern-vetting.md), không nhân bản lối mòn.
     Tests = test chạm đúng behavior đổi (regression đỏ trước khi sửa với bugfix), không sửa assertion cho xanh. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Naming | reviewed | Reviewed WindowStageError, stage names, and the structured windowFailures array. |
| Root cause | reviewed | Failures previously collapsed into skipped outcomes; per-window causes now survive the recorder. Retry remains inside the provider phase and reuses its proxy. |
| Pattern | reviewed | Retains coverage gate, immutable input window and route fallback; no raw stderr stored. |
| Tests | reviewed | Independent revision and Gemini suites executed, including provider connection-reset retry for one window, ENOSPC sanitized cause and partial coverage preventing publication. Live credentials and Kaggle not exercised. |

## Findings

<!-- mỗi finding: file:line · kịch bản gây sai · severity blocker|major|minor -->

- [major] pipeline/crew/revision.ts:233 — one failed split child suppresses its sibling or loses a successful observation and reports parent instead of failed interval — status: fixed
- [minor] pipeline/crew/revision.ts:230 — recursive split lacks a minimum representable proxy duration for persistent oversized inputs — status: fixed

Independent recheck of split flow: oversized proxy triggers contiguous subdivision, parent cleanup, bounded splitting, sibling continuation and exact leaf failure reporting. The 1,200-second regression individually observes windows 300, 600 and 900 after the 0–300 proxy fails. All 53 focused tests passed.

## Verdict

verdict: approved
