# Review Evidence (small) — GEO-RECOVERY

- branch: feat-GEO-RECOVERY
- commit_reviewed: 6153da8f121b5794f12e843440af66d323029756
- created_at: 2026-12-03T12:27:12Z
- reviewer: reviewui (independent reviewer)

## Checklist rút gọn (tier small vượt cỡ trivial)

<!-- verify.sh small CHẶN nếu còn ô "Kết quả" trống. Không áp dụng → 'n/a — <lý do>'.
     Naming = tên nói đúng trách nhiệm nghiệp vụ (docs/quality/naming-cleancode.md), không tên rác/chung chung.
     Root cause = bugfix sửa ở GỐC (file:line + vì sao), không vá triệu chứng; feature → 'n/a — feature'.
     Pattern = code bám theo exemplar đã VET (docs/quality/pattern-vetting.md), không nhân bản lối mòn.
     Tests = test chạm đúng behavior đổi (regression đỏ trước khi sửa với bugfix), không sửa assertion cho xanh. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Naming | Reviewed | Shot repair returns geographic shots with original cue boundaries, and rejects unresolved routes without two consecutive known locations. |
| Root cause | Reviewed | Official Gazette 273+274 (2014), PDF page 37, lists thôn Tam Tầng, xã Quang Châu, H. Việt Yên at 21°13′21″ and 106°05′47″. Independently extracted the row from the official PDF. This establishes the mapped location, not the historic itinerary. HTTP 503 no longer creates a new permanent negative entry. |
| Pattern | Reviewed | Existing validation checks remaining terrain duration and engine availability. Durable claim UUID scopes failure, heartbeat and progress. Unscoped tracker clients retain existing behavior. |
| Tests | Reviewed | 25 tests passed across terrain-research, scene-terrain and geocode suites on 6153da8. No production render was launched by this reviewer. Existing negative-cache rows predating this change carry no record of HTTP cause. |

## Findings

<!-- mỗi finding: file:line · kịch bản gây sai · severity blocker|major|minor -->

- Major, fixed. Every directed terrain shot now stays 3D or fails before handoff; missing interior points cannot create invented route segments.
- Major, fixed. Each historical render attempt owns its failure state and tracker writes, including local runs with no GitHub URL.

Official gazette source: https://congbao.chinhphu.vn/van-ban/thong-tu-so-05-2014-tt-btnmt-5934/2982.htm

## Verdict

verdict: approved
