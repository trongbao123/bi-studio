# Ngữ cảnh chung cho mọi task (đọc 1 lần)

- Repo làm việc: C:/Users/admin/ma-ton-studio-feat-CREW (git worktree, branch feat-CREW). KHÔNG sửa C:/Users/admin/ma-ton-studio. Windows + Git Bash; `node_modules` là junction tới repo chính — đừng xoá/cài lại.
- Dự án: Studio Next.js + pipeline/ chạy trên GitHub Actions dựng video YouTube cho 2 kênh: `lich-su` (Sử Ký Kể Chuyện) và `chuyen-doi` (Chuyện Đời Lắng Đọng). Spec: docs/superpowers/specs/2026-12-01-doan-phim-ai-design.md (tiếng Việt). Đây là Next.js phiên bản mới — trước khi viết route/page đọc node_modules/next/dist/docs/ (AGENTS.md).
- Lệnh:
  - Test: `node node_modules/vitest/vitest.mjs run <đường dẫn>`
  - Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p . 2>&1 | grep -E "<file bạn sửa>"` — repo có sẵn lỗi tsc KHÔNG liên quan (pipeline/three-render.ts, RouteContext/PageProps…) do node_modules cũ; chỉ cần file của bạn sạch.
  - Lint: `node node_modules/eslint/bin/eslint.js <files>`
  - Clean-scan (bắt buộc 0 blocking trước commit, pre-commit hook cũng chạy): `bash ~/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`. Hay vi phạm: tên chung chung (`res`, `list`, `item`, `data` trong khối dài), số magic (đặt hằng có tên), export thiếu TSDoc, kiểu object inline ẩn danh cho tham số hàm export (đặt type có tên), ternary lồng.
  - Commit message Conventional Commits, kết thúc bằng dòng `Co-Authored-By: Claude <noreply@anthropic.com>`.
- Quy ước code: chú thích/TSDoc tiếng Việt có dấu, import qua alias `@/` cho src/, đường dẫn tương đối `./` trong pipeline/ như code hiện có. Lỗi ghi DB/log phụ trợ chỉ cảnh báo, không làm hỏng render.
- Python ở Git Bash: `python3` (shim UTF-8). Không có `claude`/`gh` trong PATH bash? `gh` có.
- DB: KHÔNG chạy migration/ghi lên DB production. Test dùng fake/tiêm phụ thuộc.
- Không gọi AI thật trong test (provider giả).
