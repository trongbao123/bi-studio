# Design Brief — ANALYST-LEARN

- branch: feat-ANALYST-LEARN
- created_at: 2026-12-07T17:25:00Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

actor: vai analyst (`pipeline/crew/analyst-job.ts`, chạy trong daily) đọc đường cong giữ chân và ghi bài học vào `crew_lessons`; writer/director/film-editor đọc bài học (`src/lib/crew/lessons.ts:lessonsFor`).

ĐÃ XÁC NHẬN (dk-debugger 7/12/2026, dữ liệu DB thật): `crew_lessons` 0 dòng. 5 video đã phân tích (10073, 10089, 10090, 10091, 10093) đăng 18–29/11, TRƯỚC khi có lượt director (01/12) và EDL (02/12) → không có shot/lời đọc → AI trả `rule: null` dù điểm rơi 18,9–31,5 điểm %. Lời đọc chỉ lấy khi có EDL (`analyst-job.ts:179,184`) dù có thể lấy từ shot director. Video bị ghi `done` "chưa đủ bằng chứng" → `defaultAnalyzedVideoIds` (`:259-268`) coi là xong vĩnh viễn. Ánh xạ `shotAt` đúng 100% khi có dữ liệu (không phải lỗi). 10/11 lượt failed là 403 API chưa bật (3/12, đã hết), 1 lượt timeout 15 s Analytics (`src/lib/youtube-analytics.ts:10`).

behavior HIỆN CÓ giữ nguyên: ngưỡng 0,15 (`:81`), 4 cửa ra quy tắc (`:153-154`), prompt dặn chỉ đề xuất khi có căn cứ.

- AC-1: Given điểm rơi ≥ 0,15 và có shot director nhưng KHÔNG có EDL, When analyst phân tích, Then prompt có lời đọc tại thời điểm rơi lấy từ shot director.
- AC-2: Given không có cả EDL lẫn shot director, When analyst phân tích, Then lấy đoạn lời đọc ước lượng từ `chapters.content` theo tỉ lệ thời điểm/thời lượng (±1 đoạn), ghi rõ "ước lượng theo tỉ lệ" trong prompt và output.
- AC-3: Given không có nguồn lời đọc nào, When analyst kết thúc, Then KHÔNG ghi `done` "chưa đủ bằng chứng" mà ghi `done` MỘT lần với summary riêng "Không có nội dung gốc để phân tích" và output `narrationSource: null` (quyết định 8/12 sau live test DB: 5 video cũ có `chapters.content` chỉ là 30 ký tự giữ chỗ, video đã đăng không bao giờ có thêm nguồn nên skip sẽ lặp mãi mỗi lượt daily; chọn `done` vì `defaultAnalyzedVideoIds` chỉ đếm `done`, `isAnalysisSettled` coi là xong).
- AC-4: Given video đã bị ghi `done` "chưa đủ bằng chứng" trước bản sửa VÀ có điểm rơi ≥ 0,15, When daily chạy, Then video được phân tích lại một lần với nguồn lời đọc mới.
- AC-5: Summary phân biệt "dưới ngưỡng" với "AI không đề xuất".
- AC-6 (minor đợt 1): `pipeline/render-liveness.ts:67` so `updated_at` với mốc quét ở độ chính xác mili giây — không được hỏng khi `updated_at` có micro giây.
- AC-7 (test có sẵn): `src/lib/ai/gemini-video.test.ts:105` xoá cả `MATON_AGY_BIN` → xanh trên máy có biến này; `src/app/studio/shell.test.ts` (test chạy ESLint) có giới hạn thời gian riêng phù hợp test tích hợp, không quá giờ khi chạy cả bộ.

GIẢ ĐỊNH: lời kể chuyện đời đọc đúng nội dung `chapters.content` theo thứ tự (TTS đọc truyện) nên tỉ lệ ký tự ≈ tỉ lệ thời gian (sai số chấp nhận, ghi rõ là ước lượng).
CÒN THIẾU: không.

## 2. Reuse

grep (debugger 7/12): `filmEditorEdl`, `directorShots`, `shotAt`, `expandDirectorShots`, `defaultAnalyzedVideoIds`, `lessonsFor`.
REUSE: `shotAt`, `expandDirectorShots` (lời đọc từ shot director), truy vấn chapters sẵn có; test khuôn `pipeline/crew/analyst-job.test.ts:~151`.
EXTEND: `analyzeVideo` thêm đường lời đọc dự phòng; `defaultAnalyzedVideoIds` bỏ qua lượt done-không-bằng-chứng.
TẠO MỚI: hàm thuần cắt đoạn lời đọc theo tỉ lệ thời gian.

## 3. Algorithm & data structure

- Phương án A: hạ ngưỡng/ép prompt cho AI đề xuất dù không có nội dung — vá triệu chứng, sinh quy tắc rác.
- Phương án B: nguồn lời đọc theo thứ tự ưu tiên EDL → shot director → `chapters.content` theo tỉ lệ; tách đoạn văn bản theo dòng trống, chọn đoạn chứa vị trí ký tự = tỉ lệ × tổng ký tự, kèm 1 đoạn trước/sau. O(độ dài truyện) một lần/điểm rơi.
Chọn: B — sửa đúng gốc (thiếu dữ liệu), N nhỏ (≤ 3 điểm rơi × ≤ 20.000 ký tự).
Evidence: pipeline/crew/analyst-job.ts:analyzeVideo · src/lib/crew/analyst.ts:shotAt

## 4. Architecture & pattern

- Phương án A: thêm logic dự phòng thẳng trong `analyzeVideo` — ít file; hàm đã dài, khó test riêng.
- Phương án B: hàm thuần `narrationAround` (chọn nguồn + cắt lời đọc) trong `src/lib/crew/analyst.ts` cạnh `shotAt`, `analyzeVideo` chỉ gọi; trạng thái "thiếu dữ liệu" dùng `skipped` với summary riêng (đã có giá trị `skipped` trong `crew_jobs.status`, không thêm enum).
Chọn: B — test được thuần, không thêm enum/migration.
Evidence: src/lib/crew/analyst.ts:shotAt exemplar · pipeline/crew/analyst-job.ts:defaultAnalyzedVideoIds
Symbol mới: `narrationAround` (thuần: lời đọc quanh một mốc giây theo nguồn tốt nhất có — src/lib/crew/analyst.ts) · `NarrationSource` (kiểu nguồn: edl/director/estimated — cùng file). Chiều phụ thuộc: pipeline → src/lib.

## 5. Performance & scale

Một truy vấn `chapters.content` mỗi video phân tích (đã có join video → chapter); phân tích lại một lần các video done-không-bằng-chứng (≤ 5 video hiện tại). Không thêm lượt AI ngoài lượt đã có.

## 6. Scope

- pipeline/crew/analyst-job.ts
- pipeline/crew/analyst-job.test.ts
- src/lib/crew/analyst.ts
- src/lib/crew/analyst.test.ts
- src/lib/story/editor.ts
- src/lib/story/paragraphs.ts
- src/app/studio/analytics/analyst-report.ts
- src/app/studio/analytics/analyst-report.test.ts
- pipeline/render-liveness.ts
- pipeline/render-liveness.test.ts
- src/lib/ai/gemini-video.test.ts
- src/app/studio/shell.test.ts
- .devkit/design/ANALYST-LEARN.md
- .devkit/edge-cases/ANALYST-LEARN.md
- .devkit/reviews/ANALYST-LEARN.md
- .devkit/red/ANALYST-LEARN.log
- .devkit/red/ANALYST-LEARN-*.log
- .devkit/rca/ANALYST-LEARN-*.md
- .devkit/failures/ANALYST-LEARN.log

File mới:
- src/app/studio/analytics/analyst-report.test.ts — test chọn nhận định hiển thị; không gộp vào publication-insights.test.ts vì file đó mock `./analyst-report`
- src/lib/story/paragraphs.ts — cách tách đoạn chương dùng chung với editor; không gộp vào src/lib/story/editor.ts vì file đó kéo runtime AI (gemini), analyst phải thuần
- .devkit/design/ANALYST-LEARN.md — design brief; không gộp vào docs/superpowers/specs/2026-12-07-pipeline-view-engine-design.md vì gate máy đọc đúng đường dẫn này
- .devkit/edge-cases/ANALYST-LEARN.md — edge case; không gộp vào .devkit/design/ANALYST-LEARN.md vì verify.sh đọc file riêng
- .devkit/reviews/ANALYST-LEARN.md — review evidence; không gộp vào .devkit/design/ANALYST-LEARN.md vì verify.sh đọc file riêng
- .devkit/red/ANALYST-LEARN.log — red log test-first; không gộp vào .devkit/design/ANALYST-LEARN.md vì test-first.sh ghi đúng đường dẫn này
- .devkit/red/ANALYST-LEARN-*.log — red log từng lần sửa; không gộp vào .devkit/design/ANALYST-LEARN.md vì rca.py đòi một log mỗi lần
- .devkit/rca/ANALYST-LEARN-*.md — RCA từng commit sửa; không gộp vào .devkit/design/ANALYST-LEARN.md vì rca.py đánh số một file mỗi lần
- .devkit/failures/ANALYST-LEARN.log — nhật ký verify đỏ; không gộp vào .devkit/design/ANALYST-LEARN.md vì verify.sh tự ghi

Non-goals: đổi ngưỡng 0,15; đổi prompt để ép AI ra quy tắc; nâng cap 200 KB output crew (ghi nợ: video lịch sử > ~830 shot sẽ vượt); sửa timeout 15 s Analytics.

## 7. Risk & verification

invariant: không quy tắc nào sinh ra từ dữ liệu ước lượng mà không ghi rõ nguồn; video thiếu dữ liệu không bị đóng vĩnh viễn; không phân tích lại vô hạn (AC-4 đúng một lần).
trust boundary: lời đọc từ DB của chính hệ thống đưa vào prompt — giới hạn độ dài đoạn trích (hằng có tên) để không phình prompt.
failure mode: không có chapter content (kể cả chuỗi giữ chỗ 30 ký tự) → AC-3 kết thúc một lần; content rỗng/quá ngắn → coi như không có nguồn; video không có thời lượng → không ước lượng.
test strategy: `narrationAround` bảng biên (giây 0, giữa, cuối, vượt thời lượng; content 1 đoạn/nhiều đoạn; có/không director); analyst-job: thiếu EDL có director → prompt có lời kể (đỏ trước sửa); không nguồn → không `done`; video done cũ được xét lại đúng một lần; liveness micro giây; gemini test với `MATON_AGY_BIN` đặt sẵn.
UX/vận hành: summary tiếng Việt phân biệt 3 trường hợp; output ghi `narrationSource`.
