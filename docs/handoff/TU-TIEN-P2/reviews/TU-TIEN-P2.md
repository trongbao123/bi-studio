# Review Evidence — TU-TIEN-P2 (cổng merge sớm Task 5b Step 5, gộp Task 0–5)

- branch: feat-TU-TIEN-P2
- commit_reviewed: f2c2a7a91868309bbb326b2bd2c4a0f94c174f57
- created_at: 2026-12-13T15:40:00Z
- reviewer: dk-reviewer

- scope:
  - Diff 428681d..f2c2a7a (86 file, +7723/−806). 428681d = merge-base = main hiện tại, nhánh không lệch main.
  - Soi kỹ phần chưa review a81d89b..HEAD: 2af0ee3 (test đỏ BUBBLE_COUNT 200), d4ae542 (BUBBLE_COUNT 400→200, cỡ [0,14;0,34]→[0,08;0,19], vòng sáng shader smoothstep(0,45;0,85)·(1−smoothstep(0,7;1,0))), f2c2a7a (poster day-bien.webp 145 028 B).
  - Phần đã duyệt riêng: task1 (…81019d4), task2 (…222c156 + 8d843d5), task3 (…f7f7dce + a4fba18/c902e8c), task4 (…4297743), task5 (…a81d89b). Mọi file review đều `verdict: approved`, major cũ (task1 N1, task2 F1–F3/N2/N5/N7, task3 F1) ghi đã đóng.
  - Ledger `C:/Users/admin/Desktop/tien-canh-anh/so-theo-doi-pha2.md` Ruling 19–29.

- evidence:
  - `vitest run --project unit src/lib/scene3d src/components/three pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts`: 59 file, 1221/1221 xanh. Không chạy toàn bộ suite unit và project timing.
  - `tsc --noEmit` exit 0; `eslint` trên src/lib/scene3d, src/components/three, pipeline/xianxia-*.ts exit 0.
  - Bong bóng: BUBBLE_COUNT chỉ dùng ở sea-life.ts và sea-life.test.ts; mọi test kích thước bảng trôi dùng hằng số nên không lệch. Shader vòng: smoothstep(0,7;1,0) có edge0 < edge1, không có UB; mép r → 1 về 0, khớp `discard` ở r > 1.
  - Poster: 145 028 B ≤ POSTER_MAX_BYTES 150 000; `public/realms/` có đủ tien-canh.webp, day-bien.webp cho IMPLEMENTED_REALMS = {tien-canh, day-bien}.
  - An toàn merge:
    - static-graph.test.ts: poster.ts (kéo realm.ts), backdrop-state.ts, debug-flags.ts không kéo three/world — xanh. debug-flags thêm `readDrawStats` chỉ dùng kiểu `RendererInfoLike`, không import three.
    - `NEXT_PUBLIC_AMBIENT=off`: ambient-root.tsx và tier.ts không đổi trong diff, hành vi như main.
    - Cõi chưa bật: `resolveImplementedRealm` rơi về tien-canh ở cả world (world.ts:88) và `posterUrl`; backdrop-state.test có /series, /studio → poster tien-canh. Ảnh /series 1280 cho thấy Tiên cảnh vẽ bình thường (100 lệnh vẽ, 60 fps).
    - Pipeline: `xianxiaposter` (không tham số) vẫn khớp, giữ hành vi sinh mọi cõi IMPLEMENTED_REALMS; `xianxiashot:`/`xianxiaclip:` cú pháp cũ vẫn parse (regex thêm nhóm `~realm` tuỳ chọn). Test command/clip xanh.
    - Không file rác: diff ngoài src chỉ gồm plan doc, package.json (test:timing), pipeline/xianxia-*, public/realms/day-bien.webp, vitest.config.mts. Các `scripts/_tmp-*` không thuộc nhánh. `.devkit/` bị .gitignore.
  - Rulings: 19 (overdraw puff 18×) chấp nhận được vì fps chuyển cảnh đo trên build đạt 60; 22 (cổng p95 tương đối do FrameGate lượng tử 16,7 ms) hợp lý; 25 (1 khung ≤ 70 ms sau commit khác cõi, 0 long task) chấp nhận tạm có hạn Task 12; 28 (mốc cycle sau làm nóng, vòng 2 = 3) hợp lý — vòng 1 thấp hơn vì chưa vào Đáy biển; 29 xem finding M2.

## UI

- verification.sh ui-shots: BLOCKED — Basic auth, harness không khai được (theo ledger Ruling 29). Ảnh thay thế đã xem:
  - C:/Users/admin/ui-shots/t15/out/p2-early-1920-videos.png (Đáy biển: sứa, rồng, bong bóng nhỏ dạng vòng, HUD 31 lệnh/157k tam giác 60 fps; chữ đọc rõ trên nền)
  - C:/Users/admin/ui-shots/t15/out/p2-early-390-videos.png (mobile một cột, nền Đáy biển, chips/nav dưới đọc rõ; ui3d null ở json = HUD không bật trên mobile)
  - C:/Users/admin/ui-shots/t15/out/p2-early-1280-video-detail.png (/videos/10097 nền tĩnh, panel đặc che nền, 60 fps)
  - C:/Users/admin/ui-shots/t15/out/p2-early-1280-series.png (thu-cac chưa bật → Tiên cảnh, không 404)
- Ảnh thumbnail vỡ ở /series là dữ liệu có sẵn, không do diff. Chuyển cảnh mây và reduced-motion không xem được qua ảnh tĩnh; dựa vào số đo orchestrator (reduced-motion poster HTTP 200, 0 long task).

## Findings

- [minor] M1 pipeline/xianxia-clip.ts:152 và pipeline/xianxia-command.ts:47 — tên file ra không chứa cõi đích chuyển cảnh. `xianxiashot:tien-canh~day-bien:6` ghi `tien-canh-t6.jpg`, đè ảnh `xianxiashot:tien-canh:6`; `xianxiaclip:tien-canh~day-bien:4` ghi `xianxia-tien-canh-4s.mp4`, đè clip thường (ledger đã ghi "lệnh xuất tên tien-canh-4s"). Chỉ ảnh hưởng công cụ chụp nội bộ.
- [minor] M2 Ruling 29 lấy trần maxGap ≤ 70 ms của Ruling 25 (khung đầu vẽ cõi đích sau commit khác cõi) để chấp nhận chuyển cảnh CÙNG cõi /videos → /videos/10097 có maxGap 53–62 ms và p95 vượt 1,3–2,8 ms. Chuyển cảnh cùng cõi không dựng cõi, nên nguyên nhân của Ruling 25 không áp được; trần gốc Ruling 22 là 50 ms. Có 0 long task nên không chặn, nhưng Task 12 cần đo riêng chi phí mây/chuyến bay trên trang chi tiết thay vì chỉ đo mốc đứng yên.
- [minor] M3 pipeline/xianxia-command.ts:48 — `XIANXIA_STATION` giờ áp cho cả `xianxiaclip`. Ai còn biến này trong môi trường sau khi chụp ảnh sẽ xuất clip ở trạm khác mà không để ý. Tài liệu cú pháp `SUPPORTED_SYNTAX` không nhắc biến này.

Không có blocker hay major. Không thấy hồi quy giữa các task: bất biến mây (Ruling 21), dựng cõi theo scene (task1 N1), cờ bận HUD và dispose (task3) vẫn có test xanh trong lần chạy trên.

## Verdict

verdict: approved
