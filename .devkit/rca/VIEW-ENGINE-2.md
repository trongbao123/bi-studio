# RCA VIEW-ENGINE-2

- failure: F4
- investigator: self
<!-- lần fail: verify @ 043c5cf6da — verify FAIL gate=test tier=large. F2, F3 (@ 3a61aac2) cùng lớp: F2 là gemini-video (đã RCA ở VIEW-ENGINE-1), F3 là shell.test quá giờ như dưới. -->

## Triệu chứng

`verify.sh large` → `npm test` toàn repo (248 file): 1 đỏ trong 2.319 — `src/app/studio/shell.test.ts › restores browser panel preferences without synchronous render cascades` quá giờ 15.000 ms. Lần thứ 3 trong 4 lượt chạy cả bộ trên máy này (F3, F4; lượt full-suite đầu tiên xanh).
Tái hiện: `pnpm exec vitest run src/app/studio/shell.test.ts` → 3/3 xanh, 4,2 s (nhánh) / 4,6 s (main @ 5032018); đỏ chỉ khi chạy chung 248 file.

## Root cause

Gốc: src/app/studio/shell.test.ts:23
- Vì sao: test khởi tạo `new ESLint()` và lint nhiều file thật bên trong một unit test (khởi động parser TS + plugin Next), việc nặng CPU/I/O; khi vitest chạy song song 248 file trên máy dev này thì test này tranh CPU và vượt giới hạn 15 s.
- Vì sao: giới hạn thời gian của test là hằng cố định dành cho unit test, không tính tới việc nó thực chất là một integration test chạy công cụ lint — thời gian thật phụ thuộc tải máy, nên kết quả chập chờn. Có từ trước nhánh này; nhánh không chạm `shell.test.ts` hay các file nó lint.

## Giả thuyết bị loại

- Diff VIEW-ENGINE làm test chậm hơn — phép thử: chạy riêng trên nhánh 4,23 s, trên `main` 4,62 s → nhánh không chậm hơn.
- Diff VIEW-ENGINE làm vỡ hành vi test kiểm — phép thử: chạy riêng 3/3 xanh trên nhánh; lượt full-suite đầu tiên trên nhánh cũng xanh.

## Impact

- không có caller (chưa có code đổi sau lần fail — chạy lại new-rca.sh/impact sau khi sửa)

## Cùng lớp lỗi

Pattern: `grep -rln "new ESLint()" src pipeline --include=*.test.ts`
- src/app/studio/editor-purity.test.ts:1: ok — cùng kiểu lint-trong-test, chưa đỏ lần nào trong 4 lượt; theo dõi cùng task riêng.
- src/app/studio/shell.test.ts:23: ok — chưa sửa vì ngoài phạm vi VIEW-ENGINE; đề xuất task riêng tách test lint-trong-test sang lệnh lint hoặc nới giới hạn riêng cho đúng test integration này.

## Regression test

Test: n/a — test chập chờn có từ trước, không do code nhánh này; sửa thuộc task riêng. Bằng chứng nhánh không làm đổi hành vi: chạy riêng xanh trên cả nhánh và main.
Red: n/a
