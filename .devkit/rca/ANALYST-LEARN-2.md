# RCA ANALYST-LEARN-2

- failure: fix:df7e0be
- investigator: self
<!-- lần fail: fix-commit @ 6d0bf62284 — fix(analyst): tách đoạn chương dùng chung với editor, không truy vấn chương khi đã có lời đọc. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

`narrationAround` (nguồn ước lượng) với chương AI viết chỉ xuống dòng đơn trả luôn phần MỞ ĐẦU truyện dù điểm rơi ở 74% video, nên prompt Analyst nhận lời đọc sai chỗ và gắn nhãn "ước lượng" cho đoạn không liên quan.
Tái hiện: `pnpm exec vitest run src/lib/crew/analyst.test.ts` (200 dòng nối `
`, at=4000, durationSec=5400 trả "Dòng số 0").

## Root cause

Gốc: src/lib/crew/analyst.ts:98 (`PARAGRAPH_SEPARATOR = /\n\s*\n/`, dùng ở `estimatedNarration`)
- Vì sao: chỉ tách đoạn theo dòng trống; chương xuống dòng đơn thành 1 đoạn > 1.500 ký tự, nên vị trí tỉ lệ luôn rơi vào đoạn duy nhất và bị cắt từ đầu.
- Vì sao: quy tắc tách đoạn của repo (`splitOpening`... trong editor.ts, có nhánh xuống dòng đơn) bị viết lại cục bộ thay vì dùng chung; nay dời ra src/lib/story/paragraphs.ts (`splitParagraphs`) cho cả hai cùng import.

## Giả thuyết bị loại

- Hạ ngưỡng cắt đoạn hoặc cắt theo ký tự quanh vị trí tỉ lệ — vá triệu chứng, vẫn lệch với chương nhiều đoạn dòng trống; loại, dùng đúng quy tắc tách đoạn của repo.
- Tỉ lệ ký tự/thời gian sai — phép thử: test chương 5 đoạn ngăn dòng trống cho đoạn đúng (đã xanh trước và sau fix); lỗi chỉ ở chương dòng đơn.

## Impact

- pipeline/crew/analyst-job.ts: fixed — gọi `narrationAround` trước không cần nội dung chương, chỉ truy vấn chương khi chưa có lời đọc; chữ ký không đổi
- pipeline/crew/director-shots.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- pipeline/daily.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- pipeline/hero.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- pipeline/render.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- pipeline/scene-art.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/app/studio/analytics/publication-insights.tsx: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/app/studio/room/[dept]/page.tsx: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/components/crew/role-profile.tsx: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/components/flow/inspector.tsx: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/components/flow/panels.tsx: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/ai/gemini-video.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/ai/routing.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/crew/analyst.ts: fixed — đổi sang `splitParagraphs`, bỏ regex cục bộ
- src/lib/crew/prompts/film-editor.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/flow/progress.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/flow/subnodes.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/editor.ts: fixed — xoá `paragraphs` cục bộ, import `splitParagraphs`; logic y hệt, test editor xanh
- src/lib/story/fact-check.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/history.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/life-anti-template.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/life-thumb.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/life-title.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/life.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/service.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi
- src/lib/story/storyboard.ts: ok — không gọi `narrationAround`/`splitParagraphs`, chữ ký hàm không đổi

## Cùng lớp lỗi

Pattern: grep -rnF -e 'split(/\n{2,}' -e 'split(/\n\s*\n' -e 'split("\n\n")' src pipeline
- src/lib/flow/seo.ts:106: ok — đếm đoạn mô tả SEO, không ước lượng vị trí trong chương.
- src/lib/story/prompts.ts:242: ok — khử đoạn trùng giữa các chương, không cần tách dòng đơn.
- src/lib/story/editor.ts:85: ok — tách phần thân đã có từ `splitOpening`, không ước lượng vị trí.
- src/lib/story/editor.ts:253: ok — chọn ký tự ghép lại đã có nhánh xuống dòng đơn riêng.

## Regression test

Test: src/lib/crew/analyst.test.ts
Red: .devkit/red/ANALYST-LEARN-F2.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label fix-df7e0be -- <lệnh chạy test> -->
