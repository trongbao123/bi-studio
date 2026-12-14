# Review Evidence — TU-TIEN-P2 Task 3 (re-review)

- branch: feat-TU-TIEN-P2
- commit_reviewed: f7f7dce642ce42d4b406416b7fafd643ca05b0ec
- created_at: 2026-12-13T19:00:00Z
- reviewer: dk-reviewer

- scope:
  - Vòng 1: diff 8d843d5..8ba8597, verdict blocked (F1 major).
  - Vòng 2: diff 8ba8597..f7f7dce (be9db84 test đỏ, f7f7dce fix) và script ngoài repo đã sửa `C:/Users/admin/ui-shots/tu-tien-{lib,transition,cycle}.mjs`.
  - Đối chiếu plan `docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md` (Task 3) và brief `.devkit/design/TU-TIEN-P2.md`.
- evidence:
  - `vitest run` gồm xianxia-clip, xianxia-command, toàn bộ `src/components/three`, poster, poster-files: 19 file, 187/187 xanh.
  - `.devkit/red/TU-TIEN-P2-verify-tools-review.log` đỏ 1 test (`busyFlag` chưa có). Các đổi ở F6/F7 chỉ là sửa test nên không cần đỏ.
  - `engine.ts` gọi `isBusy()` một lần mỗi tick như trước. `hud?.markBusy` là no-op khi HUD tắt, nên đường thường không đụng DOM hay `renderer.info`. `markBusy` chỉ ghi DOM khi trạng thái đổi.
  - `ui3dBusy` chỉ được ghi trong `engine-hud.ts:55`; không có code nào khác đọc hay ghi nó.
  - Số đo build do builder báo, reviewer không tự chạy lại:
    - chuyển cảnh đơn: 59,8–60,0 fps, p95 20,3 ms (mốc đứng yên 20,3), maxGap ≤ 25 ms;
    - gọi dồn cùng cõi, nhịp 150 và 200 ms: p95 20,2–20,6 ms, maxGap ≤ 25,9 ms, exit 0;
    - cycle 3 vòng: exit 0.

## UI

- BLOCKED — không có ảnh `verification.sh ui-shots` cho diff này. Thay đổi nhìn thấy được duy nhất là CSS của HUD gỡ lỗi (`?fps=1`), không đụng UI người dùng. Tôi không chạy app. Kết luận F5 dưới đây là suy từ CSS (`max-width:calc(100vw - 16px)`, `overflow-wrap:anywhere`, `text-align:right`), chưa xem bằng ảnh.

## Đóng finding vòng 1

- F1 ĐÓNG. `scoreWindow` chấm từng cửa sổ theo 4 tiêu chí: fps ≥ 58, p95 ≤ p95 đứng yên + 1 ms, maxGap ≤ 50 ms, 0 long task. Cửa sổ còn trượt khi không thấy cờ busy hoặc world chưa rảnh sau 12 s.
- F2 ĐÓNG. Không còn gộp các cửa sổ.
- F3 ĐÓNG. Cửa sổ kéo tới khi `data-ui3d-busy` về 0, cộng 0,5 s, tối thiểu 2,5 s.
- F4 ĐÓNG. Orchestrator đã sửa ghi chú Ruling. Header của script vẫn ghi đúng "cổng 60 fps của engine".
- F5 ĐÓNG (theo CSS, chưa xem ảnh).
- F6 ĐÓNG. `pipeline/xianxia-clip.test.ts:135` giờ so với `[...IMPLEMENTED_REALMS]`.
- F7 ĐÓNG, nhưng còn lệch nhỏ, xem N3.
- F8 ĐÓNG. Cycle chờ cờ busy, fail rõ ràng khi chưa có `draw`, mặc định 3 vòng.
- F9 ĐÓNG. Đổi tên thành `generatePosters`, comment đầu file có `[:<cõi>]`.

## Findings mới

- [minor] N1 `tu-tien-transition.mjs` — mốc đứng yên có thể nới cổng p95. Script chỉ fail mốc khi có long task. Nó không kiểm `fps` của mốc ≥ 58, không kiểm cờ busy = 0 lúc đo, và không chặn p95 tuyệt đối.
  - Kịch bản: máy tải nặng trong 5 s đo mốc (builder đã gặp test đỏ thất thường), p95 mốc lên 25 ms, thì cửa sổ chuyển cảnh được phép tới 26 ms.
  - Mức lách có giới hạn, vì fps ≥ 58 và maxGap ≤ 50 vẫn chặn từng cửa sổ, nên tôi để minor.
  - Đề xuất: cho mốc trượt khi fps < 58 hoặc busy = 1; chặn `idleP95 ≤ 1000/60 + 5`; hoặc so thêm với mốc lưu trong ledger (20,3 ms).
- [minor] N2 `tu-tien-lib.mjs waitSettled` + `tu-tien-transition.mjs` — hai phía của phép so không đo cùng điều kiện, có hai lệch:
  - Cửa sổ chuyển cảnh gọi `page.evaluate` mỗi 30 ms trong lúc đo, còn mốc đứng yên thì không. Overhead này dồn về phía chuyển cảnh, nên làm cổng chặt hơn (có thể fail giả), không gây lách.
  - Cửa sổ tối thiểu 2,5 s có cả đoạn rảnh trước và sau chuyến bay, làm loãng fps. Với khoảng 150 khung, ngưỡng 58 fps cho rớt khoảng 5 khung mỗi lần, lỏng hơn cửa sổ 1,5 s cũ. p95 và maxGap vẫn bù được phần này.
- [minor] N3 `src/lib/scene3d/xianxia/poster.test.ts:23-29` đặt trần `MAX_CLIP_SEC = 60` "khoảng clip", trong khi `poster-files.test.ts` cho [0; 600]. Poster chụp qua `runXianxiaShot`, có trần 600 (`xianxia-clip.ts:19`), nên trần 60 lấy sai lý do và hai test mâu thuẫn nhau.
- [minor] N4 `src/components/three/engine-hud.ts:80` `dispose` không xoá `dataset.ui3dBusy`. Kịch bản: engine dispose hoặc rơi về poster (`goPoster` dừng vòng rAF) giữa chuyến bay, cờ kẹt ở "1". Script đo sẽ báo "vẫn bận sau 12 s" thay cho lý do thật. Chỉ ảnh hưởng chế độ gỡ lỗi.
- [minor] N5 nit:
  - `tu-tien-transition.mjs measureWindow(page, t0, clicks)` có tham số `clicks` không dùng.
  - `debug-flags.test.ts:2` import không theo thứ tự (`busyFlag` đứng sau `parseBackdropDebug`).

Không còn blocker hay major.

verdict: approved
