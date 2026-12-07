# RCA MUSIC-AI-1

- failure: F1, fix:d3f0f53
- investigator: dk-debugger
<!-- lần fail: verify @ d97b8d7b16 — verify FAIL gate=build tier=large. Lần vá thứ 2 cho cùng lỗi: investigator phải là dk-debugger. -->

<!-- Bằng chứng dispatch: hook ghi sự kiện agent-dispatch dk-debugger 2026-12-07T17:04:34Z vào .devkit/metrics/events.jsonl của REPO CHÍNH (thư mục phiên làm việc), nhãn task sai 'neon-auto-merge'; dòng gốc được chép nguyên văn sang worktree này để rca gate đọc được. Đó là lần giao dk-debugger truy lỗi build này, sau lần fail F1 17:01:44Z. -->

## Triệu chứng

`verify.sh large` đỏ ở gate build: `next build` → `Error occurred prerendering page "/studio/music"` → `Thiếu DATABASE_URL` (src/db/index.ts:16).
Tái hiện: `env -u DB_URL -u DATABASE_URL npm run build` → exit 1 (dk-debugger, log C:/Users/admin/view-engine-livetest/build-music.log).

## Root cause

Gốc: src/app/studio/music/page.tsx:71
- Vì sao: `MusicLibraryPage` gọi `readMusicLibrary` → `db()` mà không có `await connection()` hay API runtime nào đứng trước, nên lúc build Next chạy luôn truy vấn.
- Vì sao: `next.config.ts` bật `cacheComponents` — Next prerender MỌI route bằng cách chạy component thật cho tới khi gặp `connection()`/API runtime; `db()` khởi tạo lười chỉ an toàn khi có điểm dừng đó trước (src/db/index.ts:23). Các trang Studio khác đều có (vd studio/lessons/page.tsx:11).

## Giả thuyết bị loại

- Trên Vercel trang bị đóng băng dữ liệu lúc deploy — phép thử: build với `DATABASE_URL` trỏ localhost:1 → exit 0, `/studio/music` là ◐ (partial prerender, dữ liệu đọc theo request) → loại.
- Layout Studio opt vào render động cho trang con — phép thử: đọc src/app/studio/layout.tsx chỉ bọc div; build không URL chỉ đỏ ở /studio/music → loại.

## Impact

Sweep: `git diff --name-only main` rồi grep import `src/app/studio/music/page.tsx` — không file nào ngoài Next import trang này (App Router tự nạp); các dòng liệt kê bên dưới chỉ khớp chữ `metadata`, và danh sách caller tính lại theo nhánh nay > 50 file nên quét theo lệnh này.

- kaggle/render/run.py: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- kaggle/vieneu/run.py: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/companion-short.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/history-render.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/history-scene-store.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/history-script.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/i2v-plan.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/i2v-sweep.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/scene-art.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- pipeline/tts.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/about/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/layout.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/login/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/privacy/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/studio/assets/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/studio/crew/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/studio/pipeline/[videoId]/scene-player.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/trends/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/app/usage/page.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/components/crew/export-review-workspace.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/components/crew/timeline-editor.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/components/flow/panels.tsx: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/db/schema.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/lib/ai/anthropic.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/lib/ai/types.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx
- src/lib/seo-optimize.ts: ok — chỉ khớp chữ `metadata` (export chuẩn của trang Next / từ thường), không import src/app/studio/music/page.tsx

## Cùng lớp lỗi

Pattern: `git diff --name-status main..HEAD -- src/app` + `grep -n -E "await connection\(\)|cookies\(\)|searchParams" src/app/studio/*/page.tsx`
- src/app/studio/music/page.tsx:71: fixed — thêm `await connection()` trước khi đọc DB
- src/app/studio/music/actions.ts:1: ok — server action chỉ chạy khi có request, không bị prerender
- src/app/studio/music/decide-form.tsx:1: ok — client component, không đọc DB

## Regression test

Test: src/app/studio/music/music.test.ts
Red: .devkit/red/MUSIC-AI-F1.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F1 -- <lệnh chạy test> -->
