# Review Evidence — LIFE-OPENING-GATE

- review_version: 2
- review_round: 3
- branch: feat-LIFE-OPENING-GATE
- commit_reviewed: dfaa60a062baa3812b264d7543454d89166859c6
- created_at: 2026-12-06T17:52:07Z
- reviewer: dk-reviewer (Claude, adversarial)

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
| Correctness | 4 major + 1 blocker | Soát 8 hàm mới/sửa (gradeOpening, finishChapterGate, writeChapterStep, regradeOpeningGate, runScriptCriticRound, polishOpening catch, openingGateVerdict, combineOpeningGate) + writeNext/writeSeries/regradeOpeningGateBacklog/runDaily + caller: actions.ts writeChapterAction/setApprovedAction, history-script.ts writeHistoryScript/recheckHistoryScript/queueReadyScript/startNextHistoryVideo, render.ts repolish. Vòng lặp tự viết vô hạn khi blocked + autoApprove; lỗ hổng cổng (history auto, start quota, pending duyệt tay); quota Critic thành blocked vĩnh viễn; mở đầu lịch sử viết lại sau soát sự thật. |
| Security | sạch | setApprovedAction vẫn qua attempt()/auth hiện có; không input mới từ người dùng; jsonb ghi từ server. |
| Performance | 1 blocker (chi phí AI) | Vòng ghi chương blocked không có trần (daily.ts:408/417); Critic 2 vòng = tối đa 2 critic + 2 editor (+2 soát sự thật lịch sử) mỗi chương; sweep 1 lần/chương nhưng không cô lập lỗi. |
| Clean Code | 1 minor | Tên mới qua test 3 câu hỏi (gradeOpening, finishChapterGate, regradeOpeningGate, writeOutcomeNote, combineOpeningGate). runScriptCriticRound giờ chạy nhiều vòng nhưng tên còn 'Round' số ít (minor). Bản sao Critic call ở regradeOpeningGate trùng finishChapterGate (minor). |
| Dependency | n/a — không thêm package | package.json không đổi. |
| Pattern vetting | sạch | Exemplar pipeline/render.ts:shouldAutoPublish — hàm quyết định thuần input object; openingGateVerdict/combineOpeningGate bám đúng. |
| Engineering judgment | 1 major | Cột jsonb nullable có lý do (factIssues gắn ngữ nghĩa lịch sử). Nhưng chọn 'quota Critic → blocked' trái brief 'hết quota để lượt sau làm'; đặt cờ pending SAU khi chấm thay vì TRƯỚC (không chịu được crash/quota). |
| Distributed architecture | 1 major | Vercel server action + GitHub daily + historyauto job cùng đọc/ghi chapters.openingGate: historyauto (queueReadyScript/startNextHistoryVideo) không đọc cờ. Migration: chạy ở Vercel build; daily GitHub dùng cùng main — cùng rủi ro thứ tự deploy như migration trước, chấp nhận. |
| Kiến trúc DI & control flow | sạch | Repo Next.js, không NestJS DI. Đã đối chiếu: daily.ts:writeOutcomeNote (thuần), editor.ts:openingGateVerdict/combineOpeningGate (thuần, không await), service.ts:gradeOpening/finishChapterGate/regradeOpeningGate (I/O trong service theo convention repo). Không ternary lồng (ternary ở service.ts:215/334/331 đơn tầng). |
| Tuân bảng quy tắc (rule id) | clean-scan 0/0 + 9 RV-* | Xem mục RV dưới. |
| Tests | 1 major | 100/100 pass (5 file). Thiếu: writeSeries không tự duyệt khi blocked (chỉ test hàm text), vòng viết lặp khi autoApprove+blocked, historyauto với chương blocked, Critic hết quota, start quota → gate, regrade lịch sử có soát sự thật. |
| Live | wontfix — DB production dùng chung | Builder chỉ có unit test; chưa chạy migration trên DB thật/branch DB, chưa chạy daily (maintenanceOnly hoặc dry) để thấy sweep + cột mới. Reviewer không có DB để chạy. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/LIFE-OPENING-GATE.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Lỗi giữa chừng/partial failure: quota ở gradeOpening lượt start để lại openingGate cũ (null) → chưa xử lý (finding).
- Retry/idempotency: sweep chấm bù idempotent theo trạng thái (pending → null/blocked), không chấm lặp; nhưng 1 chương lỗi ném chặn cả vòng for (finding minor).
- Hết quota: polishOpening ném đúng; editScript nuốt quota → blocked vĩnh viễn (finding).
- Dữ liệu cũ (NULL): coi là đạt, không hồi tố — chấp nhận theo brief.
- Concurrency giữa job: historyauto không đọc cờ (finding).

### RV-* (rule-coverage)
- clean-scan --branch: `Kết quả: 0 blocking · 0 cảnh báo` (phạm vi từ 991cb2d).
- RV-POLICY-IN-ADAPTER: OK — quyết định cổng ở editor.ts:openingGateVerdict/combineOpeningGate (thuần); nhánh `revised.warning ? {blocked} : null` lặp ở service.ts:215 và service.ts:334 có thể đưa vào openingGateVerdict (minor).
- RV-POLICY-SHAPE: OK — input object, guard rõ.
- RV-REUSE: service.ts:320-335 sao chép nguyên khối Critic của finishChapterGate (service.ts:205-215) — minor.
- RV-OVERENGINEER: OK.
- RV-NAME-MEANING: service.ts:runScriptCriticRound — giờ là vòng lặp nhiều round, tên số ít; đề xuất `runScriptCriticRounds` (minor).
- RV-TEST-QUALITY: pipeline/daily.ts:431 — nhánh chặn auto-approve không có test, chỉ test chuỗi Telegram (major, gộp trong finding Tests).
- RV-SECURITY: OK.
- RV-PERF: pipeline/daily.ts:408/417 — vòng viết chương blocked không trần (blocker).
- RV-EDGE-CASES: service.ts:271-286, editor.ts:382-385, history-script.ts:144/253/263 (xem Findings).

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/LIFE-OPENING-GATE.md (người duyệt rồi mới add). -->
- [blocker] pipeline/daily.ts:431 — series autoApprove (chuyện đời) + chương blocked: không tạo `videos` nên `stock` (daily.ts:408) không tăng, MAX_PENDING (daily.ts:417) bị bỏ qua khi autoApprove → mỗi lượt daily (2 lần/ngày) lại viết thêm chaptersPerDay chương ~17.000 từ + 2 vòng Critic; brief ghi Critic hay chấm 58–60 < 75 nên gần như mọi chương bị blocked → đốt token vô hạn + chuỗi Telegram cho tới khi chủ kênh duyệt tay. Cần đếm chương draft blocked vào kho/áp MAX_PENDING cho cả autoApprove — status: fixed
- [major] pipeline/history-script.ts:144 — kênh lịch sử: writeHistoryScript bỏ qua `done.blocked`, startNextHistoryVideo (history-script.ts:263) và queueReadyScript/pickReadyScript (history-script.ts:253) tự duyệt + xếp hàng chương draft dù openingGate blocked/pending → AC-5 "dùng cùng cơ chế" không đạt; đường historyauto lách cổng hoàn toàn (trong khi vẫn trả thêm chi phí 2 vòng Critic) — status: fixed
- [major] src/lib/story/service.ts:191 — chương lịch sử viết lượt start trên Vercel (pending) rồi finish ngoài Vercel (historyauto continue/recheck) hoặc được sweep regrade (service.ts:320): gradeOpening/polishOpening viết lại mở đầu SAU factCheckChapter (service.ts:245); regradeOpeningGate không soát sự thật lại → mở đầu lịch sử mới viết đi thẳng vào dựng không qua soát sự thật (trước đây polish chỉ chạy ở start, trước soát lượt cuối). Phá AC-5 — status: fixed
- [major] src/lib/story/service.ts:271 — lượt start: save() đầu tiên ghi lại openingGate CŨ (null với chương mới), rồi gradeOpening ném QuotaExhaustedError → chương ở outline có nội dung, gate null; lượt sau writeNext gọi "continue" (daily.ts:69) không bao giờ chấm mở đầu nữa → chương chưa chấm vẫn đạt cổng và tự dựng. Cần ghi `{status:"pending"}` TRƯỚC khi chấm — status: fixed
- [major] src/lib/story/editor.ts:382 — Critic/Script Editor hết quota (editScript nuốt QuotaExhaustedError thành warning) → runScriptCriticRound dừng (score null) → combineOpeningGate blocked VĨNH VIỄN, chỉ duyệt tay mới thoát. Trái brief "hết quota vẫn ném/để lượt sau làm"; nên coi là pending (lượt sau chấm lại) hoặc ném — status: fixed
- [major] src/app/actions.ts:142 — AC-3: chương viết trên web (pending) chủ kênh bấm duyệt ngay → render luôn, không chấm bù, thông báo không nói gì (chỉ cảnh báo khi blocked). Đường web là đường chính tạo pending nên AC-3 "chấm TRƯỚC khi dựng" gần như không được thực thi; tối thiểu cảnh báo "chưa chấm mở đầu" — status: fixed
- [major] .devkit/reports/life-opening-gate.md:1 — Live: chưa chạy migration 0014 trên DB thật/branch DB và chưa chạy runDaily để thấy sweep đọc `opening_gate->>'status'`; chỉ unit test — status: wontfix(DB production dùng chung, không có branch DB; migration 0014 chạy ở Vercel build như 0001–0013 — kiểm sau deploy: cột opening_gate tồn tại + log sweep daily đầu tiên)
- [minor] pipeline/daily.ts:366 — sweep không cô lập lỗi từng chương: 1 chương ném (quota, `dossierText(chapter.dossier!)` service.ts:331 khi dossier null) chặn mọi chương sau và đẩy vào failures → tin "Job tự động có lỗi" mỗi lượt khi hết quota (không qua notifyQuotaOnce, quotaLeft vẫn true). Gộp: runScriptCriticRound (service.ts:384) vòng 2 chấm lại nguyên văn khi vòng 1 điểm thấp nhưng 0 góp ý (editor.ts:371) — tốn 1 lượt Critic vô ích; tên số ít `runScriptCriticRound` → `runScriptCriticRounds`; khối Critic lặp service.ts:205-215 vs 320-335; saveChapterAction không xoá cờ blocked sau khi chủ kênh sửa tay → thông báo "bỏ qua cổng" sai — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-06T18:25:07Z (8e69a28363b0bf0c4b6656ac863f62e67d2baee6..b52b1bc588ed32a6b708a0a6e07e2f4978ce73de)

File đổi:
- pipeline/daily.test.ts
- pipeline/daily.ts
- pipeline/history-script.test.ts
- pipeline/history-script.ts
- src/app/actions.ts
- src/lib/story/editor.test.ts
- src/lib/story/editor.ts
- src/lib/story/service.test.ts
- src/lib/story/service.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/daily.ts — hasUnresolvedOpeningGate dừng viết cả autoApprove (blocker vòng 1 fixed); sweep cô lập lỗi từng chương, quota → break (fixed); nhưng daily.ts:448 `autoApprove && !ch.blocked` vẫn tự duyệt chương PENDING (finding mới R2-1)
- reviewed: pipeline/daily.test.ts — thêm test hasUnresolvedOpeningGate; vẫn không có test nhánh tự duyệt khi pending
- reviewed: pipeline/history-script.ts — pickReadyScript lọc openingGate != null, historyAutoStep dừng khi còn blocked/pending, startNextHistoryVideo chỉ chặn `written.blocked` → pending lọt (R2-1)
- reviewed: pipeline/history-script.test.ts — fixture pickReadyScript thêm openingGate; OK
- reviewed: src/app/actions.ts — setApprovedAction cảnh báo pending (fixed); saveChapterAction đẩy mọi chương có cờ về pending → AI viết đè bản sửa tay (finding mới R2-2)
- reviewed: src/lib/story/editor.ts — editScript ném lại QuotaExhaustedError (fixed)
- reviewed: src/lib/story/editor.test.ts — test quota ném lại; OK
- reviewed: src/lib/story/service.ts — pending ghi trước khi chấm (fixed); verifyHistoryOpeningRewrite soát sự thật mở đầu viết lại (fixed, còn nhánh warning bỏ soát R2-3); runScriptCriticRounds quota → pending (gây R2-1), dừng khi Script Editor không sửa gì (minor fixed); applyCriticGate gom khối lặp (fixed); regrade ensureDossier (fixed)
- reviewed: src/lib/story/service.test.ts — 148/148 pass (6 file); thiếu ca Critic quota → pending → caller không tự duyệt

Findings vòng 2:
- [major] pipeline/daily.ts:448 — chương daily viết ngoài Vercel, Critic hết quota ở lượt kết → runScriptCriticRounds trả gate "pending" (service.ts quota branch) → writeChapterStep trả `blocked: false` (service.ts:353 chỉ so "blocked") → writeSeries autoApprove tự duyệt + tạo video, Telegram báo "Đã tự duyệt"; tương tự history-script.ts:273 startNextHistoryVideo chỉ chặn `written.blocked` → kịch bản chưa qua Critic được dựng. Sửa vòng 1 #4 biến "chặn vĩnh viễn" thành "lách cổng". Cần caller chặn khi gate != null (trả thêm `gateOpen`/dùng hasUnresolvedOpeningGate) + test — status: fixed
- [major] src/app/actions.ts:114 — chủ kênh sửa tay chương blocked (hoặc chỉ sửa tiêu đề/SEO) → openingGate thành "pending" → sweep daily chạy regradeOpeningGate: polishOpening viết lại mở đầu + Script Editor viết lại đoạn bị chê, GHI ĐÈ bản chủ kênh vừa sửa, không hỏi; có thể blocked lại → vòng lặp sửa tay/AI viết đè. Sửa tay nên xoá cờ (chủ kênh chịu trách nhiệm) hoặc chỉ chấm không viết lại — status: fixed
- [minor] src/lib/story/service.ts:203 — verifyHistoryOpeningRewrite: `polished.warning != null` thì bỏ soát và giữ bản viết lại ít lỗi nhất (chưa soát sự thật) → blocked; chủ kênh duyệt tay chương lịch sử đó (đường pending/regrade, sau factCheckChapter) thì mở đầu chưa soát vẫn được dựng; nên phục hồi mở đầu gốc khi trượt. Gộp: dừng viết khi còn blocked/pending chỉ log console, không nhắc Telegram — kênh đứng im lặng nếu chủ kênh bỏ lỡ tin báo một lần (đặc biệt chương sweep lỗi không-quota lặp lại chỉ console.warn) — status: fixed

Câu hỏi coordinator: (a) kênh đứng hẳn? Pending chỉ treo khi sweep không chạy được: hết quota → viết mới cũng không chạy được nên không mất gì; lỗi không-quota lặp (vd ensureDossier hỏng) → bộ đó đứng vô thời hạn, chỉ console.warn (minor trên). (b) Telegram lặp? Không — báo blocked 1 lần lúc viết/chấm bù; các lượt sau chỉ log console.

## Re-check 2026-12-06T18:57:52Z (b52b1bc588ed32a6b708a0a6e07e2f4978ce73de..dfaa60a062baa3812b264d7543454d89166859c6)

File đổi:
- pipeline/daily.test.ts
- pipeline/daily.ts
- pipeline/history-script.test.ts
- pipeline/history-script.ts
- pipeline/opening-gate-sweep.ts
- src/app/actions.ts
- src/db/schema.ts
- src/lib/story/opening-gate.ts
- src/lib/story/service.test.ts
- src/lib/story/service.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/daily.ts — R2-1 fixed: tự duyệt dùng hasUnresolvedOpeningGate([ch]) (pending+blocked); writeOutcomeNote có nhánh pending; dừng viết báo Telegram 1 lần qua notifiedStuck
- reviewed: pipeline/daily.test.ts — test writeOutcomeNote pending + hasUnresolvedOpeningGate; OK
- reviewed: pipeline/history-script.ts — writeHistoryScript/startNextHistoryVideo chặn theo openingGate != null (R2-1 fixed cho lịch sử); historyAutoStep báo 1 lần
- reviewed: pipeline/history-script.test.ts — ca pickReadyScript pending/blocked; OK
- reviewed: pipeline/opening-gate-sweep.ts — tách nguyên văn regradeOpeningGateBacklog (không đổi hành vi) + nhánh lỗi không-quota báo Telegram 1 lần rồi đánh dấu notifiedStuck; quota vẫn break im lặng
- reviewed: src/app/actions.ts — R2-2 fixed: sửa tay đặt openingGate null, sweep không còn viết đè bản chủ kênh
- reviewed: src/db/schema.ts — thêm field jsonb tuỳ chọn notifiedStuck, không cần migration
- reviewed: src/lib/story/opening-gate.ts — hasUnresolvedOpeningGate giữ nguyên logic; unnotified/markNotifiedStuck/notifyOnce đúng; minor: mark ghi đè gate từ snapshot caller (có thể dựng lại "pending" nếu job khác vừa chấm xong giữa lúc đọc và ghi — cửa sổ rất hẹp, chấp nhận)
- reviewed: src/lib/story/service.ts — re-export giữ đường import; verifyHistoryOpeningRewrite phục hồi mở đầu gốc khi viết lại vẫn trượt (minor fixed); writeChapterStep trả thêm openingGate
- reviewed: src/lib/story/service.test.ts — ca phục hồi mở đầu gốc lịch sử; 330/330 pass (28 file src/lib/story + pipeline liên quan)

Findings vòng 3:
- [minor] src/lib/story/opening-gate.ts:33 — markOpeningGateNotifiedStuck ghi {...snapshot, notifiedStuck} không điều kiện: nếu giữa lúc đọc và ghi có job khác (historyauto chạy song song sweep) chấm xong thành null, cổng cũ bị dựng lại; nên thêm WHERE opening_gate->>'status' = snapshot.status. Gộp: chương blocked nhận 2 tin (lúc viết + lúc tạm dừng), sau đó im — chấp nhận — status: wontfix(cửa sổ race rất hẹp, chỉ khi 2 job chồng nhau; hậu quả là chặn thừa, an toàn)

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
