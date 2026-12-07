# Review Evidence — ANALYST-LEARN

- review_version: 2
- branch: feat-ANALYST-LEARN
- commit_reviewed: ffec2ed69b693fa780ef055c9123e33bcdfe58ad
- created_at: 2026-12-07T17:23:40Z
- reviewer: dk-reviewer (claude-opus-5-5)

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
| Correctness | 1 major | narrationAround/edlNarration/directorNarration/paragraphIndexAt/estimatedNarration/isAnalysisSettled + analyzeVideo/recordStrongDrop/defaultAnalyzedVideoIds/defaultChapterContent + caller daily.ts:313 + reader analyst-report.ts. Repro: chương xuống dòng đơn (src/lib/story/editor.ts:43 thừa nhận dạng này tồn tại) → at=4000/5400 trả 1.500 ký tự ĐẦU truyện. Once-only AC-4 đúng (lượt mới luôn có khoá narrationSource, kể cả null). Liveness: date_trunc ms cả 2 phía, param string → postgres.js type 0 → ép timestamp, cùng quy ước UTC như lte cũ. |
| Security | sạch | Lời đọc từ DB của chính hệ thống, cắt 1.500 ký tự; không input người dùng mới, không secret. |
| Performance | minor | +1 query chapters/video điểm rơi mạnh (gọi kể cả khi đã có lời EDL); defaultAnalyzedVideoIds kéo thêm output (≤ vài chục dòng/kênh, output analyst nhỏ) lọc JS — chấp nhận. |
| Clean Code | sạch (minor gộp) | narrationAround, edlNarration, directorNarration, paragraphIndexAt, estimatedNarration, isAnalysisSettled, recordStrongDrop, defaultChapterContent: tên qua test 3 câu hỏi; policy thuần ở src/lib, input object, guard đầu hàm — khớp exemplar shotAt. |
| Dependency | n/a — không thêm package | — |
| Pattern vetting | sạch | Exemplar shotAt/findDrops (thuần, input object) đã vet; deps tiêm như các dep cũ của AnalystDeps. |
| Engineering judgment | 1 major (gộp với Correctness) | Tách đoạn chỉ theo dòng trống, không theo quy ước repo (editor.ts:paragraphs có fallback dòng đơn); segmentsFromText (description.ts:37) cũng đã cắt nội dung theo tỉ lệ thời gian. |
| Distributed architecture | n/a — chỉ 1 service (pipeline + DB + YouTube Analytics như cũ, không thêm ranh giới) | — |
| Kiến trúc DI & control flow | sạch | 0 ternary lồng (narrationLabel/text là ternary đơn); src/lib/crew/analyst.ts không await/I-O; I/O qua AnalystDeps (repo không NestJS, convention deps tiêm). StrongDropInput, NarrationAroundInput là type có tên. |
| Tuân bảng quy tắc (rule id) | clean-scan sạch + 9 RV-* | clean-scan --branch: 0 blocking · 0 cảnh báo. RV-POLICY-IN-ADAPTER: OK · RV-POLICY-SHAPE: OK · RV-REUSE: src/lib/crew/analyst.ts:98 (định nghĩa lại tách đoạn, bỏ fallback của editor.ts:44) · RV-OVERENGINEER: OK · RV-NAME-MEANING: OK · RV-TEST-QUALITY: src/lib/crew/analyst.test.ts (không ca chương xuống dòng đơn) · RV-SECURITY: OK · RV-PERF: OK (minor) · RV-EDGE-CASES: .devkit/edge-cases/ANALYST-LEARN.md (bảng rỗng). |
| Tests | 1 major | 18 ca mới phủ AC-1..AC-5 + biên giây 0/giữa/cuối/vượt, nội dung rỗng/ngắn, duration 0, cold open; liveness, gemini env (afterEach khôi phục env), shell timeout chỉ ở arg thứ 2 của đúng 1 test. Thiếu ca dòng đơn. |
| Live | n/a — reviewer không chạy daily trên DB thật (sẽ gọi YouTube Analytics + AI trên kênh thật); repro thuần qua vitest tạm (đã xoá) | Builder chưa có bằng chứng chạy analyst trên 5 video thật (10073…10093) — cần sau khi sửa. |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/ANALYST-LEARN.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- File per-feature chỉ là template, bảng Cases RỖNG → đối chiếu với brief §7 + taxonomy thay thế.
- Định dạng input: chương xuống dòng đơn — KHÔNG xử lý (major).
- Biên số: giây 0/cuối/vượt thời lượng, duration 0 — có test.
- Rỗng/ngắn: content rỗng/khoảng trắng/<100 ký tự — có test.
- Thời gian/offset: cold open lịch sử 30–45 s, câu hook chuyện đời đưa lên đầu — chỉ xử lý ở nhánh director, nhánh ước lượng bỏ qua (minor; findDrops đã bỏ 3% đầu nên lệch nhỏ).
- Lặp/retry: video không nguồn skip mỗi lượt, không trần (minor); AC-4 đúng một lần — OK.
- Đồng thời/precision: liveness micro giây — có test SQL.

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/ANALYST-LEARN.md (người duyệt rồi mới add). -->
- [major] src/lib/crew/analyst.ts:98 — PARAGRAPH_SEPARATOR chỉ tách theo dòng trống; chương AI viết xuống dòng đơn (src/lib/story/editor.ts:43 ghi rõ dạng này có thật) thành 1 đoạn > 1.500 ký tự → estimatedNarration (:130) trả paragraphs[0].slice(0,1500) = phần MỞ ĐẦU truyện cho mọi điểm rơi; repro vitest: at=4000, durationSec=5400, 200 dòng nối "\n" → text bắt đầu "Dòng số 0". Prompt vẫn ghi "lệch ±1 đoạn" → AI đề xuất quy tắc từ đoạn sai. Sửa: dùng chung quy tắc tách đoạn của editor.ts:paragraphs (export/chuyển sang chỗ dùng chung), thêm test dòng đơn — status: fixed
- [major] .devkit/edge-cases/ANALYST-LEARN.md:14 — bảng Cases rỗng (chỉ template) ở tier DEEP; reviewer không đối chiếu được, và chính class "định dạng input" bị bỏ sót dẫn tới finding trên. Điền bảng (dòng đơn, cold open/hook, không nguồn lặp lại, done cũ xét lại, micro giây) — status: fixed
- [minor] src/lib/crew/analyst.ts:123 — nhánh ước lượng không trừ mở đầu trailer lịch sử (COLD_OPEN_SECONDS 30–45 s) / câu hook chuyện đời; video 45 phút, điểm rơi ~81 s lệch ~1,6% ≈ 500+ ký tự nên nhãn "±1 đoạn" không bảo đảm — status: wontfix(lời đọc gắn nhãn ước lượng, findDrops bỏ 3% đầu, quy tắc chỉ vào trial)
- [minor] pipeline/crew/analyst-job.ts:217 — video không nguồn skip mỗi lượt daily không trần → mỗi lượt 1 lần retentionCurve + 1 dòng crew_jobs skipped — status: fixed
- [minor] pipeline/crew/analyst-job.ts:215 — deps.chapterContent được await cả khi đã có lời EDL/director → truy vấn thừa — status: fixed
- [minor] src/lib/crew/analyst.ts:147 — isAnalysisSettled xét lại cả lượt done cũ đã có EDL mà AI từ chối → 1 lượt AI thừa/video — status: wontfix(chỉ một lần, crew_lessons 0 dòng nên không trùng quy tắc)

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-07T17:46:10Z (1a8229013ead8376fe4556f8d20fe0542abe77f9..e968cd75c9b2d688048ceb8e10ad07a6c94e262e)

File đổi:
- pipeline/crew/analyst-job.test.ts
- pipeline/crew/analyst-job.ts
- src/lib/crew/analyst.test.ts
- src/lib/crew/analyst.ts
- src/lib/story/editor.ts
- src/lib/story/paragraphs.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: src/lib/story/paragraphs.ts — splitParagraphs chép nguyên quy tắc cũ của editor.ts (dòng trống ≥ 2 ký tự xuống dòng, không có thì từng dòng); thuần, không kéo runtime AI. OK.
- reviewed: src/lib/story/editor.ts — chỉ đổi `paragraphs()` → `splitParagraphs()` ở 5 chỗ gọi + comment; hành vi y hệt. OK.
- reviewed: src/lib/crew/analyst.ts — estimatedNarration dùng splitParagraphs; CRLF/dòng chỉ có khoảng trắng rơi về tách từng dòng rồi lọc rỗng — vẫn đúng cho ước lượng. Major 1 fixed.
- reviewed: src/lib/crew/analyst.test.ts — ca 200 dòng nối xuống dòng đơn, at=4000/5400 → "Dòng số 148", không chứa "Dòng số 0". Đúng kịch bản repro vòng 1.
- reviewed: pipeline/crew/analyst-job.ts — chỉ gọi chapterContent khi narrationAround không có lời EDL/director (minor c fixed). Nhánh không nguồn ghi `done` + `narrationSource: null` → isAnalysisSettled = true, không lặp retentionCurve. Không đóng oan dữ liệu tạm thời: lỗi DB ở filmEditorEdl/directorShots/chapterContent ném ra → job.fail (thử lại); null chỉ khi không có lượt done/không parse được — với video đã đăng ≥ 48 h đó là trạng thái vĩnh viễn; durationSec null đã bị lọc ở defaultChannelVideos. Còn 1 minor mới (dưới).
- reviewed: pipeline/crew/analyst-job.test.ts — 2 ca: không truy vấn chương khi có lời director; placeholder 30 ký tự → done một lần, isAnalysisSettled(output) = true, không gọi AI. OK.

Findings vòng 2:
- [minor] pipeline/crew/analyst-job.ts:220 — 10073/10089/10090 (đã có lượt done cũ kèm `insight` của AI) được xét lại → không nguồn → ghi done MỚI không có `insight`; src/app/studio/analytics/analyst-report.ts:readPublicationDiagnosis lấy lượt done id lớn nhất → Studio đổi từ nhận định cũ sang "Chưa có nhận định AI được lưu cho bản đăng này." (mất hiển thị, dữ liệu cũ vẫn trong DB; câu hiển thị không sai sự thật). Đề xuất: nhánh không nguồn ghi kèm `insight` = SUMMARY_NO_SOURCE_MATERIAL, hoặc report bỏ qua lượt không insight — status: fixed

## Re-check 2026-12-07T17:55:17Z (e968cd75c9b2d688048ceb8e10ad07a6c94e262e..ffec2ed69b693fa780ef055c9123e33bcdfe58ad)

File đổi:
- src/app/studio/analytics/analyst-report.test.ts
- src/app/studio/analytics/analyst-report.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: src/app/studio/analytics/analyst-report.ts — readPublicationDiagnosis bỏ limit(1), lấy mọi lượt done của bản đăng (vài dòng/video) xếp id giảm; pickPublicationDiagnosis thuần: lượt mới nhất có insight ?? lượt mới nhất ?? null. 3 video 10073/10089/10090 giữ nhận định cũ. Chấp nhận: nếu lượt mới hơn là belowThreshold thì vẫn hiện insight cũ (hiếm, chỉ xảy ra khi xét lại một lần). OK.
- reviewed: src/app/studio/analytics/analyst-report.test.ts — 4 ca: mới nhất không insight → lượt cũ; mới nhất có insight; không lượt nào có insight → mới nhất; rỗng → null. Mock @/db đúng. OK.
- Findings gộp (a)–(d) tách thành 4 dòng đúng format theo yêu cầu verify.sh.

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
