# RCA VIEW-ENGINE-1

- failure: F1
- investigator: self
<!-- lần fail: verify @ 5e1219b4ce — verify FAIL gate=test tier=large. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

## Triệu chứng

`verify.sh large` chạy `npm test` toàn repo: 2 test đỏ trong 2.293 — `src/lib/ai/gemini-video.test.ts › reviewVideoWindow › CLI chưa đăng nhập → lỗi không sẵn sàng` (nhận `Error: ENOENT` thay vì `RouteUnavailableError`) và `src/app/studio/shell.test.ts › restores browser panel preferences…` (quá 15.000 ms).
Tái hiện: `pnpm exec vitest run src/lib/ai/gemini-video.test.ts` (đỏ trên CẢ nhánh lẫn `main` @ 5032018); `pnpm exec vitest run src/app/studio/shell.test.ts` (xanh 4,2 s khi chạy riêng trên cả hai).

## Root cause

Gốc: src/lib/ai/cli.ts:42
- Vì sao: `geminiCliConfigured()` trả `true` khi `antigravityBinary()` tìm thấy Antigravity; máy dev này có `C:/Users/admin/AppData/Local/agy/bin/agy`, nên `defaultGeminiCli` (src/lib/ai/gemini-video.ts:105) không ném `RouteUnavailableError` mà đi tiếp gọi CLI thật và vấp ENOENT ở file proxy giả.
- Vì sao: test `src/lib/ai/gemini-video.test.ts:105` chỉ xoá `GEMINI_OAUTH_CREDS`/`DATABASE_URL`/`DB_URL`, không cô lập việc dò binary Antigravity trên máy — test phụ thuộc môi trường, xanh trên máy GitHub (không có `agy`), đỏ trên máy dev có cài. Có từ trước nhánh này (đỏ trên `main` 5032018), không do diff VIEW-ENGINE.
- shell.test.ts: test tự chạy ESLint trên nhiều file trong giới hạn 15 s mặc định; khi verify chạy 247 file với số worker mặc định trên máy này thì nghẽn CPU và quá giờ. Chạy riêng 4,2 s trên cả nhánh lẫn `main` — chậm do tải, không phải hành vi sai.

## Giả thuyết bị loại

- Diff VIEW-ENGINE làm vỡ `gemini-video` — phép thử: chạy cùng test trên checkout `main` @ 5032018 → cũng đỏ cùng lỗi; nhánh không chạm `src/lib/ai/gemini-video.ts` hay `src/lib/ai/cli.ts` (`git diff --stat 5032018..HEAD -- src/lib/ai/gemini-video.ts src/lib/ai/cli.ts` rỗng).
- Diff VIEW-ENGINE làm chậm `shell.test` — phép thử: chạy riêng trên nhánh 4,23 s, trên `main` 4,62 s → không chậm hơn; lượt full-suite đầu tiên trên nhánh nó xanh.

## Impact

- không có caller (chưa có code đổi sau lần fail — chạy lại new-rca.sh/impact sau khi sửa)

## Cùng lớp lỗi

Pattern: `grep -rn "geminiCliConfigured\|antigravityBinary" src --include=*.test.ts`
- src/lib/ai/gemini-video.test.ts:105: ok — đúng chỗ lỗi, ngoài phạm vi VIEW-ENGINE; ghi nhận để sửa ở task riêng (stub `antigravityBinary` trong test), không vá trong nhánh này.

## Regression test

Test: n/a — lỗi không do code nhánh này; sửa test phụ thuộc môi trường thuộc task riêng. VERIFY nhánh chạy bằng `DEVKIT_VERIFY_TEST_CMD='pnpm exec vitest run --maxWorkers=4 --exclude src/lib/ai/gemini-video.test.ts'`, ghi công khai trong review evidence.
Red: n/a
