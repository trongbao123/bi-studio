---
name: tu-tien-3d
description: Studio tu tiên 3D pha 1 đã lên main 13/12/2026 (eeb0f8b) — thư viện cảnh three.js dùng chung web + phim Thôn Phệ Studio; việc còn lại
metadata:
  node_type: memory
  type: project
  originSessionId: ce85122f-3b14-4821-8287-1f88da993f57
  modified: 2026-12-13T17:50:29.573Z
---

13/12/2026 lên main eeb0f8b: src/lib/scene3d/xianxia (cõi Tiên cảnh, rồng trắng GLB "Lowpoly textured Chinese Dragon" by Khyoocumber CC-BY-4.0 — credit ở /about + <clip>.credits.txt, rồng thủ tục dự phòng, phượng lửa, chuyển cảnh mây, world) + nền web src/components/three (tier cinematic DPR2 60fps RTX3060, engine-policy, poster) + lệnh pipeline xianxiashot / xianxiaclip:<realm>:<s> (25fps mp4) / xianxiaposter.

13/12 tối pha 2 merge sớm aecf291 (push): sổ cõi, look theo cõi, chuyển cảnh bay xuyên khối mây 3D (pool 4 khối, nghỉ hưu mờ dần), công cụ đo `C:/Users/admin/ui-shots/tu-tien-*.mjs`, cõi Đáy biển bật ở /videos (chủ kênh duyệt "ok tuỳ m"). Còn Task 6–12b (Thư các, Biển mây, Trận pháp, Dung nham, trang lỗi, kiểm toàn bộ, duyệt cuối) ở worktree feat-TU-TIEN-P2; ledger `Desktop/tien-canh-anh/so-theo-doi-pha2.md` (Ruling 19–29). Chủ kênh than chậm → mỗi cõi 1 lượt builder, review chỉ chặn major, V ≤ 3 vòng. 3D giữ làm NỀN dưới nội dung (chủ kênh xác nhận). 14/12 rạng sáng dừng giữa chừng (chủ kênh đi ngủ): Thư các + Biển mây đã commit trên nhánh (HEAD 4646d8d), còn đo/review — đọc mục "DỪNG 14/12" cuối ledger. Song song task AI-ROLE-ROUTING (worktree feat-AI-ROLE-ROUTING, HEAD 70fdc79) dừng ở bước kiểm Task 9–16 — đọc `.devkit/handoff.md` của worktree đó.

**Why:** chủ kênh muốn cả web "rồng bay phượng múa" như reel C:/Users/admin/ref-reel, và dùng lại làm phim cho kênh Thôn Phệ Studio.
**How to apply:** chuẩn duyệt hình = giống reel (chủ kênh nói). Việc còn: vòng chỉnh hình so reel (màu tím→xanh ngọc/vàng, đảo tối, mây phẳng, chuông xuyên đầu đao); 5 cõi còn lại (đáy biển, thư các, biển mây, trận pháp, dung nham); nút tím "Xem & duyệt" 3.21:1 (task riêng); hướng màn xoay giữa phiên giữ layout cũ. Devkit gate attestation không chạy khi phiên Claude mở ở main mà reviewer làm ở worktree — mở Claude trong worktree để gate chạy. Không chụp GPU khi chủ kênh ngủ (máy ồn). Liên quan [[studio-desktop-first]], [[channel-chuyen-doi]].
