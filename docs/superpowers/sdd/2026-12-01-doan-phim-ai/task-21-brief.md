### Task 21: Studio — nav, Command Center, Nhân sự AI

**Files:** Modify: `src/lib/nav.ts` (mục "Đoàn phim" `/studio`, icon `Users`). Create: `src/app/studio/page.tsx`, `src/app/studio/crew/page.tsx`, `src/app/studio/crew/[role]/page.tsx`, `src/app/studio/actions.ts` (đã tạo Task 12 — thêm `saveCrewOverride(role, { models?, enabled? })`), `src/components/crew/*`, `src/lib/crew/queries.ts` (+test cho phần gom dữ liệu thuần).

**Interfaces:** `crewNow(): Promise<{ running: CrewJob[]; queuedVideos; awaitingApproval: VideoWithQc[]; held; brief: string | null; stats: ReturnType<typeof crewStats>; quotaWarnings: string[] }>`; trang Command Center: 4 khối (Đang làm theo vai · Chờ duyệt có nút Duyệt/Trả về · Nút thắt tuần + tỉ lệ chưa QC AI · Bản tin ngày). Nhân sự: lưới thẻ theo bộ phận (tên vai, AI hiện tại, trạng thái đang làm/rảnh, việc 7 ngày); hồ sơ: 10 trường + chỉnh chuỗi AI (component Select hiện có) + bật/tắt (vai optional) + 20 việc gần nhất.
- [ ] **Step 1:** Đọc `node_modules/next/dist/docs/` phần App Router page/server actions trước khi viết.
- [ ] **Step 2: Test** `queries.test.ts` gom running theo vai, sắp Chờ duyệt theo điểm.
- [ ] **Step 3–4:** implement → `pnpm build` xanh → mở dev, chụp màn Command Center + một hồ sơ (skill `run`), kiểm mobile 390 px không tràn ngang.
- [ ] **Step 5: Commit** `feat(studio): Command Center + Nhân sự AI`.

