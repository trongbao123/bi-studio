# Review Evidence — TU-TIEN-P2 Task 2a + Task 2

- branch: feat-TU-TIEN-P2
- commit_reviewed: 222c156b9301af50e843a38c2b503e09f5a441e0
- created_at: 2026-12-13T11:40:00Z
- reviewer: dk-reviewer

- scope: diff 81019d4..25331cc (1ece9b7/b71a475 Task 2a, aba2e4e/3734437 Task 2, f259fbc + 25331cc chỉnh hình mây). Đối chiếu plan `docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md` (Global Constraints, Task 2a, Task 2, Review Focus) và brief `.devkit/design/TU-TIEN-P2.md`.
- evidence:
  - `vitest run src/lib/scene3d/xianxia pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts` → 38 file, 438/438 xanh.
  - Test tạm (sao từ world.test.ts, chạy xong đã xoá, worktree sạch):
    - A→B đã commit (38 khung, u = 0,514, lõi = 1), rồi gọi C → 6 khung kế tiếp lõi = 0. Cắt từ mây kín sang cảnh trong một khung.
    - A→B đã commit (lõi = 1), rồi gọi trạm khác của B (chuyến cùng cõi) → lõi = 0 ngay khung sau. Cuối chuyến cùng cõi lõi = 1, gọi trạm thứ ba → lõi = 0.
  - Script tạm đo fill-rate bằng bảng puff thật (seed 8, camera đi dọc trục, fov 40, 16:9): diện tích quad cộng dồn bằng 38–70 lần màn hình; 23–38 puff phủ ≥ 90 % màn ở mỗi vị trí từ z = −10 tới tâm.
  - Script tạm, công thức alpha đúng của shader (có texture thật, trung bình noise 0,527): (c2) cho coverage 1,0 ở 2R và 0,0 ở 3L. Kết quả (c2) vẫn đúng dù oracle lệch shader.
  - Đã xem ảnh `.devkit/shots/p2-cloud-cross-r7-sheet.jpg` và `.devkit/shots/p2-cloud-local-r7-sheet.jpg`.

## UI

- Đã xem: `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-cross-r7-sheet.jpg`, `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-local-r7-sheet.jpg` (khung phim 2560×1080).
- Ảnh web desktop/mobile qua `verification.sh ui-shots`: BLOCKED — không có ảnh ui-shots cho diff này. Diff chỉ đổi nền 3D, không đổi bố cục DOM. Chưa kiểm chuyển cảnh trên app web và chưa đo fps lúc chuyển cảnh (cổng của Task 3).
- Nhận xét ảnh: lõi mây (hàng 2 của cả hai sheet) vẫn là các mảng hai tông xanh chàm/xanh nhạt, mép gắt, không có chiều sâu, kèm vệt kéo dài ở góc trái dưới (cross hàng 2 ô 2 và ô 4; local hàng 2 ô 3 và ô 4). Xem F3.

## Findings

- [major] F1 world.ts:389-393, 372 — gọi dồn lúc camera đang trong lõi thì cắt cảnh. `releaseAbandonedFlight` gỡ khối entry. `startFlight` → `showExitCloud` dời khối exit tới `exitCloudSpot(pose)` / `apexCloudSpot`, cách camera khoảng 13 đơn vị, nên `bankApproachOpacity` ≈ 0 và `coreOpacity` = 0. Có hai đường dẫn tới lỗi:
  - Chuyến khác cõi đã commit, rồi gọi một cõi khác hoặc một trạm cùng cõi trong khoảng u ∈ [0,5; ~0,6].
  - Chuyến cùng cõi đang ở quanh đỉnh (u ≈ 0,5), rồi gọi một trạm khác. Đường này dễ gặp nhất: bấm hai trạm liên tiếp, vì request cùng cõi vào hàng đợi ngay, không phải chờ biên dịch.
  Cả hai đã đo bằng test tạm: lõi 1 → 0 trong một khung. Khung trước kín mây, khung sau là cảnh trong vắt và mây hiện dần lại từ xa. V2 giữ được độ đục khi gọi dồn (`cloudStart`), bản này hồi quy. Test (s2) chỉ kiểm exposure và cảnh không rỗng, không kiểm độ phủ mây ở khung gọi dồn. Khi gọi dồn, khối mây đang bao camera phải còn lại (hoặc mây mới phải đặt quanh tư thế hiện tại) tới khi camera tự ra khỏi lõi. Cần thêm test: mọi khung sau lời gọi dồn có lõi ≥ lõi khung trước − ε cho tới khi camera rời lõi.
- [major] F2 cloud-bank.ts:30 + shaders/cloud-bank.glsl.ts:21,54 — fill-rate. Hành lang 70 puff kích thước 3,5–7 nằm quanh đúng trục camera bay. `live = step(0.0001, fade)` chỉ bỏ puff gần hơn 1 đơn vị. Đo bằng bảng thật: từ z = −10 tới tâm có 23–38 quad phủ ≥ 90 % màn, tổng diện tích bằng 50–70 lần màn hình. Ở 1920×1080 DPR 2 (≈ 8,3 triệu điểm ảnh) là khoảng 400–550 triệu fragment mỗi khung, mỗi fragment 3 lần đọc texture. Cổng hiệu năng đòi ≥ 58 fps và không long task lúc chuyển cảnh, trong khi Tiên cảnh đã sát 60 fps. Puff vẫn raster khi `uBankOpacity` = 0 (đầu chuyến, khối ở xa) và khi lõi đã che kín 100 % (lõi vẽ sau, không chặn puff). Kịch bản lỗi: chuyển cảnh trên web ở chất lượng cinematic tụt khung. Chưa đo trên GPU nên đây là ước lượng. Muốn hạ mức thì đo fps lúc chuyển cảnh trên bản build trước khi đóng Task 2, hoặc làm cả ba việc: ẩn puff khi `uBankOpacity` ≈ 0, bỏ puff khi lõi ≥ 0,99, giảm kích thước/số puff hành lang gần camera.
- [major] F3 shaders/cloud-bank.glsl.ts:94-104 — lõi vẫn là "mảng phẳng rằn ri". Noise lõi chiếu 3D → 2D bằng `vec2(point.x + point.z*0.5, point.y + point.z*0.37)`, ba lớp cùng một texture, rồi `smoothstep(0.4, 0.6, …)` cắt gắt. Kết quả trên sheet r7 là mảng hai tông mép cứng như họa tiết rằn ri. Ở hướng nhìn gần song song mặt chiếu, uv kéo dài thành vệt. Checklist Task 2 Step 4 ghi rõ "không phải mảng phẳng rằn ri". Commit 25331cc khẳng định "không còn khung phẳng" nhưng ảnh r7 chưa đạt. Độ che kín không bị ảnh hưởng: alpha lõi = `uCoreOpacity`, không phụ thuộc noise, nên lõi ≥ 0,99 ở khung commit vẫn đảm bảo bằng hình học.
- [minor] F4 world.ts:400 — `commit` không còn `applyLook`. Look đích chỉ áp trong `applyFlightLook`. Nếu một khung nhảy từ u < `LOOK_BLEND.end` qua thẳng hết chuyến, `finishFlight` chạy trước `poseCamera`, nên exposure/post giữ look pha trộn cho tới chuyến sau. Hiện chưa có đường gọi nào gây ra: frame-clock kẹp bước 0,1 s, phim vẽ tuần tự. Nên áp look đích ở `finishFlight` cho chắc.
- [minor] F5 world.ts:459, camera-flight.ts:65 — cấp phát mỗi khung trong đường nóng, trái Global Constraints "không cấp phát mỗi khung": object literal `{ cameraPosition, tSec, style }` tạo mỗi khung cho `follow`, và `forwardOf` trả mảng mới mỗi lần `crossRealmFlight` gọi `exitStation`/`entryStation`. Mức nhỏ nhưng đi ngược luật.
- [minor] F6 cloud-coverage.test-util.ts:8,48 — oracle độ phủ không còn khớp shader. Shader tính `smoothstep(0.22, 0.52, body*0.5 + density*0.8 − 0.2) * smoothstep(0, 0.5, 1 − r²)`; util tính `smoothstep(0.28, 0.62, body*0.95)`, thiếu thừa số mép, còn TSDoc vẫn ghi công thức cũ `body * (0,5 + 0,9 * mật độ)`. Hằng ALPHA_RAMP/BODY_DENSITY đổi ở 25331cc, sau test đỏ. Đã đo với công thức đúng: (c2) vẫn đạt, nên đây chỉ là nợ test.
- [minor] F7 camera-flight.test.ts:155 — builder khai "không đổi assertion" sau test đỏ, nhưng chỉ đúng với world.test.ts. Ở camera-flight.test.ts, sau aba2e4e đã bỏ vế `|| next === COMMIT_PROGRESS`, tức bỏ yêu cầu liên tục từ trái vào u = 0,5. Hợp lý vì plan quy định u ≥ 0,5 thuộc chặng 2, nhưng đây là nới assertion không được khai.
  - Sửa ở world.test.ts (đánh giá mục 8): chụp `core` theo từng khung thay vì đọc uniform sau khi chạy xong. Đây là sửa cách đo, không nới ngưỡng (vẫn SEALED 0,99, đúng khung): chấp nhận.
- [minor] F8 world.test.ts:828 — (o2) không chạy qua world, chỉ gọi `mixLook` + `lookBlend` ở 60 Hz. Phim chạy 25 fps nên cửa sổ LOOK_BLEND 0,192 s chỉ còn khoảng 4,8 khung, bước lớn nhất khoảng 0,31·|B − A| mỗi khung (với 60 Hz là 0,13). Khi có cõi exposure lệch xa, phim sẽ thấy lõi mây nhảy sáng. Nên thêm (o2) ở 25 fps.
- [minor] F9 world.ts 487 dòng, vượt 400 dòng của naming-cleancode. Có thể tách phần Flight (start/retarget/release/commit/poseFlight) sang module riêng.

Đánh giá phần builder khai lệch plan:
1. bankApproachOpacity/BANK_APPROACH_DISTANCE: chấp nhận. Có cái này thì khối mây ở `exitStation` không bật ra ở khung 0. Phí raster vẫn còn, xem F2.
2. crossRealmFlight bay thẳng từng chặng: chấp nhận. Camera đi đúng trục khối (trục = from → exitStation), bất biến camera trong 0,6R suốt [0,42; 0,58] vẫn giữ. Camera dừng hẳn ở tâm lõi (easeInOut từng chặng), giống phương án cameraFlight của plan.
3. Xoá cloud-shading.ts + test cũ: chấp nhận. tsc sạch, không còn chỗ dùng.
4. Tách world-clouds.ts: chấp nhận. Tên export có trong brief, hide trước dispose realm ở commit/retarget/finish/dispose đúng thứ tự.
5. `<A>~<B>` cho xianxiashot (transitionPrerollTimes, TRANSITION_AT_SEC): chấp nhận. Vẽ nháp trên lưới fps khớp mốc bay của clip. `tien-canh~tien-canh` chỉ ra chuyến cùng cõi (cần XIANXIA_STATION); trên GPU, đường khác cõi chỉ kiểm được qua cấu hình tạm (p2-cross.mp4).
6. XIANXIA_STATION cho xianxiaclip: chấp nhận, có parse kiểm trước khi mở Chrome.
7. (n)/(o2) chỉ chạy renderer giả: (n) chấp nhận (node không có WebGL; đã đọc three `compile` dùng `scene.traverse` nên khối mây/actor đang ẩn vẫn được biên dịch; try/finally trả target cả khi ném đồng bộ, còn `compileAsync` của three không reject). (o2) xem F8.
8. Sửa world.test.ts sau commit đỏ: đúng là không đổi ngưỡng; phần nới assertion không khai nằm ở camera-flight.test.ts (F7).

Các điểm đã kiểm và đạt:
- Commit, đổi chặng và đổi đường nhân vật dùng chung `progressOf ≥ COMMIT_PROGRESS`; flyTo(B, 0) và setCast xảy ra ở commit, kể cả retarget (s) và chuyến mới sau commit (s2).
- Lõi che kín ở khung commit được bảo đảm bằng hình học: depthTest false, renderOrder 910 (realm cao nhất là 4, chỉ lớp tối 1000 vẽ sau), alpha = uCoreOpacity, không phụ thuộc noise.
- Toạ độ 5000 không còn mất chính xác: noise tính theo `cameraPosition − uBankCenter`.
- dispose khối mây đúng 1 lần, texture puff dùng chung không bị dispose, release nằm trong finally.
- Ngân sách đạt: 2 lệnh vẽ/khối, 140 puff, màu trần 0,85.

verdict vòng 1: blocked (F1, F2, F3 major còn mở)

## Vòng 2 — diff 25331cc..5a77713 (075a48a test đỏ, 89ecacf fix, 5a77713 bỏ import)

- evidence vòng 2:
  - `vitest run src/lib/scene3d/xianxia pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts` → 38 file, 455/455 xanh. `tsc --noEmit` sạch.
  - Test tạm (sao từ world.test.ts, chạy xong đã xoá, worktree sạch):
    - A→B commit, lõi = 1, gọi C: lõi khối cũ giảm 1 → 0,91 → 0,61 → 0,25 → 0,01 theo chuyển động camera; lõi khối mới lên 0,02 → 1 ở commit C. Cuối chuyến không còn khối nào trong cảnh B/C. Lúc B.dispose() vẫn còn 1 `cloud-bank` trong B.scene (xem N1).
    - Chuyến cùng cõi gọi dồn 3 lần: lõi liên tục; hết chuyến 0 khối trong cảnh, `isBusy` = false. Không chồng khối, không rò: vẫn chỉ 2 khối, đổi vai bằng `swapSlots`.
  - Script tạm, độ hiện dần `bankApproachOpacity` ở khung đầu chuyến, đo trên trạm thật Tiên cảnh (xem N2):
    - khác cõi từ thu-cac → 0,62;
    - cùng cõi tran-phap→day-bien → 1,00;
    - cùng cõi day-bien→tran-phap → 0,96;
    - cùng cõi tien-canh→day-bien → 0,84;
    - cùng cõi thu-cac→bien-may → 0,70.
  - Đã xem `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-cross-r9-sheet.jpg` và `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-local-r9-sheet.jpg`.
- UI vòng 2:
  - Lõi r9 đã là sương mềm, chuyển sáng tối rộng, không còn vệt kéo; F3 đóng.
  - Puff ngoài lõi (local r9 hàng 3) vẫn loang hai tông đậm/nhạt. Theo Ruling orchestrator, để chủ kênh duyệt ở checkpoint Task 5.
  - Ảnh web desktop/mobile từ `verification.sh ui-shots` vẫn BLOCKED — diff chỉ đổi nền 3D, không có ảnh ui-shots.

### Trạng thái finding vòng 1
- F1 — status: fixed. `adoptCoveringCloud` (world.ts:300) giữ khối đang bao camera tại chỗ ở vai entry; khối entry chỉ hiện từ commit. Có test gọi dồn sau commit, cùng cõi ở đỉnh và chưa commit; ngưỡng tụt 0,6/khung, đo được tối đa 0,36. Phát sinh N1.
- F2 — status: accepted (Ruling orchestrator). Puff không vẽ khi độ hiện < 0,2 hoặc lõi ≥ 0,99; quad chặn ở 0,4 × khoảng cách; test trần 18 lần màn hình. Cổng fps lúc chuyển cảnh đo ở Task 3/12. Phát sinh N3.
- F3 — status: fixed cho lõi (triplanar 3 tầng); hình puff chờ chủ kênh duyệt (Ruling).
- F4 — status: fixed. `finishFlight` áp look đích với chuyến khác cõi; có test khung nhảy qua hết chuyến.
- F5 — status: fixed. `follow(position, tSec, style)` không còn tạo object; `writeForward` ghi vào scratch.
- F6 — status: fixed. `puffShapeAlpha` + `PUFF_SHAPE` dùng chung cho shader (defines) và oracle; MEAN_DENSITY = 0,527 khớp số đo.
- F7 — status: fixed. Thêm test chặt hơn: ngay dưới u = 0,5 camera ở exitStation, đúng u = 0,5 camera ở entryStation.
- F8 — status: fixed. Có test qua world ở 25 Hz (0,32·|B−A|) và 60 Hz (0,14·|B−A|), cùng các cặp look trong sổ.
- F9 — status: partially fixed. Đã tách world-flight.ts và world-look.ts, nhưng world.ts vẫn 420 dòng (> 400). Xem N4.

### Finding mới
- [major] N2 world.ts:372 (`showExitCloud`) + world-clouds.ts `exitCloudSpot`/`apexCloudSpot` — khối mây bật ra ở khung đầu chuyến.
  - `BANK_APPROACH_DISTANCE.hidden` = 13,8 được chọn với giả định khối luôn cách camera khoảng 13,4. Thực tế khoảng cách lúc u = 0 phụ thuộc trạm:
    - exitStation = vị trí + 12·hướng nhìn + (0, 6, 0). Trạm nhìn xuống (thu-cac, dung-nham) thì phần nâng bị triệt tiêu, khối gần hơn.
    - Khối ở đỉnh đường bay (apex) cách camera = nửa quãng giữa hai trạm + phần nâng.
  - Đo trên trạm thật: độ hiện ngay khung đầu là 0,62 (khác cõi từ thu-cac) và 0,70–1,00 (cùng cõi tien-canh→day-bien, day-bien→tran-phap, tran-phap→day-bien, thu-cac→bien-may). Riêng tran-phap→day-bien, tâm khối cách camera 7,3 trong khi nửa chiều dài khối là 11, nên camera nằm trong thân khối ngay khung 0.
  - Kịch bản: trên web, bấm trạm Trận pháp rồi Đáy biển → khung trước trong, khung sau puff hiện gần hết độ đục. Đây đúng là "bật ra ở đầu chuyến" mà TSDoc của `bankApproachOpacity` cam kết tránh.
  - Lỗi có từ vòng 1, vòng 1 tôi bỏ sót. Không ảnh hưởng phim hiện tại (`tien-canh~tien-canh` mặc định).
  - Hướng sửa: hiện dần theo u hoặc theo tỉ lệ khoảng cách so với lúc bắt đầu chuyến thay cho ngưỡng tuyệt đối; hoặc đặt khối theo khoảng cách cố định dọc đường bay. Thêm test: mọi cặp trạm trong sổ, khung đầu chuyến có độ hiện ≤ 0,05.
- [minor] N1 world.ts:352-353 — trong `commit`, `previous.realm.dispose()` chạy trước `showEntryCloud`. Khi có khối được giữ tại chỗ (gọi dồn), khối đó vẫn là con của cảnh cõi cũ lúc cõi cũ dispose (đã đo: 1 khối trong B.scene lúc B.dispose). Điều này trái cam kết ở world-clouds.ts:49. Tiên cảnh hiện chỉ `disposeTrees(owned)` nên chưa hỏng. Một cõi sau này mà dispose theo `scene.traverse` sẽ dispose geometry/material của khối mây: không vỡ hình nhưng phải biên dịch lại shader, gây long task ở chuyến sau. Sửa: gỡ khối entry trước `previous.realm.dispose()` (hoặc đảo thứ tự hai dòng), và thêm test "không khối mây nào trong cảnh lúc cảnh đó dispose".
- [minor] N3 cloud-bank.ts:223 — `puffs.visible` bật theo ngưỡng `uBankOpacity ≥ 0,2`, nên độ phủ puff nhảy từ 0 lên 0,2 × alpha (≤ 16 %) trong một khung khi khối hiện dần qua ngưỡng. Nên trừ ngưỡng ra khỏi độ hiện (remap về [0, 1] từ 0,2) để không có bậc.
- [minor] N4 world.ts 420 dòng, vẫn > 400 (F9 chưa đóng hẳn). Có thể dời `adoptCoveringCloud`/`showExitCloud`/`showEntryCloud` sang world-clouds.
- Kiểm thuần t cho phim: `adoptCoveringCloud` đọc `coreLevel` của khung trước, nên phụ thuộc lịch sử, nhưng chỉ khi gọi dồn. Phim chỉ có một lần chuyển (`transition`), không có gọi dồn, nên `renderAt(t)` vẫn tất định khi biết mốc. Chấp nhận.

verdict vòng 2: blocked (N2 major còn mở)


## Vòng 3 — diff 5a77713..1a56d50 (57efce1 test đỏ, 1a56d50 fix N1–N4)

- evidence vòng 3:
  - `vitest run src/lib/scene3d/xianxia` → 36 file, 466/466 xanh. `tsc --noEmit` sạch.
  - Test tạm (sao từ world.test.ts, chạy xong đã xoá, worktree sạch), chạy 30 cặp trạm thật Tiên cảnh × {cùng cõi, khác cõi}. Ở khung cuối chuyến (FLIGHT_FRAMES − 1), test đếm các puff có hình cầu bao (theo `puffScreenSize`) cắt frustum camera và cộng `puffFade · uBankOpacity · PUFF_PEAK_ALPHA`. Kết quả:
    - cùng cõi day-bien→tran-phap: tổng 5,57, 15 puff alpha > 0,3; khung sau 0;
    - cùng cõi bien-may→thu-cac: tổng 11,20, 14 puff alpha > 0,3; khung sau 0;
    - cùng cõi day-bien→tien-canh: tổng 16,97 (puff mờ, đông); khung sau 0;
    - cùng cõi tran-phap→dung-nham: tổng 0,60;
    - mọi chuyến khác cõi: < 0,3. Khối entry nằm sau camera nên không lộ.
  - Đã xem `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-local-r10-sheet.jpg`. Đầu chuyến không còn mây bật ra, mây hiện dần từ khung 9–12 của sheet. Sheet chỉ phủ đầu chuyến, không có khung cuối chuyến.
- UI vòng 3: ảnh web desktop/mobile từ `verification.sh ui-shots` vẫn BLOCKED — diff chỉ đổi nền 3D, không có ảnh ui-shots. Hiện tượng biến mất ở cuối chuyến (N5) chưa có ảnh GPU, mới đo bằng hình học.

### Trạng thái finding vòng 2
- N1 — status: fixed. `commit` gọi `showEntry` (chuyển khối sang cảnh đích) trước `previous.realm.dispose()` (world.ts). Có test: lúc B dispose, B.scene không còn `cloud-bank`.
- N2 — status: fixed cho đầu chuyến. `bankApproachOpacity(distance, startDistance)` đặt mốc khoảng cách ở `setCamera` đầu tiên sau `place`; với 60 cặp trạm thật, khung 0 có độ phủ ≤ 0,05.
  - Không thể chia cho 0 hay ra NaN: `startDistance ≤ CLOUD_CORE_RADIUS` trả 1 trước khi gọi `smoothstep`, còn lại độ rộng khoảng là −0,4·start ≠ 0.
  - Mốc khoảng cách của chuyến nối tiếp:
    - Khối exit mới: `place` đặt lại mốc, nên mốc là khoảng cách tại khung đầu chuyến mới.
    - Khối được giữ tại chỗ (`adoptCovering`): giữ mốc cũ. Camera đã ở trong lõi nên mốc ≤ R, độ hiện = 1.
    - Khối entry: `place` lúc commit, camera ở tâm nên mốc ≤ R. Phim 25 fps: khung commit ở u ≤ 0,533 thì camera cách tâm khoảng 0,17.
  - Thuần t: mốc lấy ở khung đầu chuyến (tư thế đó là hàm của `startSec`), nên `renderAt(t)` của phim vẫn tất định khi biết mốc.
  - Phát sinh N5 ở cuối chuyến.
- N3 — status: fixed. `puffBankOpacity` co phần vượt 0,2 về [0, 1]; puff bật vẽ khi giá trị này > 0, nên độ đục đi lên từ 0, không còn bậc.
- N4 — status: fixed. world.ts 397 dòng; logic khối mây chuyển sang world-clouds.ts (126 dòng).

### Finding mới vòng 3
- [major] N5 cloud-bank.ts `bankApproachOpacity` + world.ts `finishFlight` (`hideAll`) — chuyến cùng cõi: mây biến mất trong một khung ở cuối chuyến.
  - Độ hiện chỉ tăng khi lại gần mốc, không giảm lại khi camera rời khối. Ở khung cuối của chuyến cùng cõi, khối ở đỉnh đường bay vẫn còn nhiều puff trong khung hình với độ đục đáng kể. Khung kế tiếp `finishFlight` gỡ cả khối.
  - Đo trên trạm thật: day-bien→tran-phap có 15 puff alpha > 0,3 trong frustum, bien-may→thu-cac có 14, day-bien→tien-canh có tổng alpha 17; khung sau đều về 0.
  - Kịch bản trên web: bấm Đáy biển → Trận pháp, cuối chuyến mây đang lơ lửng trước mặt thì biến mất cùng lúc.
  - Test (cover) không bắt được vì `coverLevelIn` lấy max(lõi, 0,5 × uBankOpacity): bước nhảy 0,5 < ngưỡng 0,6, và test không xét puff có trong khung hình hay không.
  - Có thể đã có từ vòng 2 với ngưỡng tuyệt đối (cùng bản chất N2, ở phía cuối chuyến); vòng 2 tôi không đo phía này.
  - Hướng sửa: cho độ hiện về 0 khi u → 1 (ví dụ nhân thêm hệ số theo u, hoặc theo khoảng cách tới trạm đích), hoặc chỉ gỡ khối khi độ đục puff đã về 0.
  - Thêm test: khung cuối chuyến có tổng alpha puff trong frustum ≤ ngưỡng nhỏ, cho mọi cặp trạm.
- [minor] N6 `.devkit/design/TU-TIEN-P2.md` — các export mới thêm ở vòng 2–3 (`BANK_APPROACH_RATIO`, `puffBankOpacity`, `ExitCloudRequest`, `PUFF_MIN_APPROACH_OPACITY`, `PUFF_MAX_VIEW_RATIO`, `PUFF_SHAPE`, `puffShapeAlpha`, `puffScreenSize`) không có trong brief mục 4, trái Global Constraint "Export mới phải có tên trong brief TRƯỚC khi ghi code" (hook `design-brief.py conform`). Vòng 2 tôi bỏ sót. Cần bổ sung vào brief.

verdict vòng 3: blocked (N5 major còn mở)


## Vòng 4 — diff 1a56d50..e1fc7b8 (a472b47 test đỏ, 13a2396 fix, e1fc7b8 đổi tên biến test)

- evidence vòng 4:
  - `vitest run src/lib/scene3d/xianxia` → 36 file, 528/528 xanh. `tsc --noEmit` sạch. world.ts 397 dòng.
  - Đã xem `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-cloud-local-r11-end-sheet.jpg`: cuối chuyến mây thưa dần qua các khung 5–7 rồi hết, không còn biến mất đột ngột.
  - Test tạm dùng `visiblePuffAlpha` của builder (sao từ world.test.ts, chạy xong đã xoá, worktree sạch), quét gọi dồn trong lúc mây đang trước mặt:
    - Tổ hợp: 6 trạm from × to × next (next ≠ to), cả cùng cõi lẫn khác cõi; gọi ở khung 33/39/45/51/57/63 của chuyến 72 khung (60 Hz).
    - Kết quả: 105 tổ hợp có tổng độ đục puff trong khung hình tụt > 8 trong một khung, trường hợp nặng nhất từ 98,1 về 0 (cùng cõi bien-may→dung-nham, gọi tien-canh ở khung 45 / 72).
    - Ví dụ: cùng cõi day-bien→tien-canh, gọi trạm khác ở khung 51 / 72 → 38,1 → 0; tien-canh→bien-may, gọi ở khung 33 / 72 → 34,2 → 0.
- UI vòng 4: ảnh web desktop/mobile từ `verification.sh ui-shots` vẫn BLOCKED — diff chỉ đổi nền 3D, không có ảnh ui-shots. Hiện tượng biến mất khi gọi dồn (N7) chưa có ảnh GPU, mới đo bằng hình học.

### Trạng thái finding vòng 3
- N5 — status: fixed cho chuyến đơn.
  - `bankDepartureOpacity(u)` = 1 − smoothstep(0,6; 1; u) lấy min với độ hiện dần, áp cho mọi khối đang hiện.
  - Test 60 ca trạm thật: khung cuối ≤ 0,5 và 15 khung cuối mỗi bước ≤ 4. Sheet r11-end khớp.
  - Lõi khác cõi không bị ảnh hưởng: rời đi chỉ tác động `uBankOpacity` của puff, không tác động `uCoreOpacity`. Commit ở u = 0,5 < 0,6 nên chưa mờ. Test lõi ≥ 0,99 ở commit vẫn xanh trên 30 ca khác cõi.
  - Khối exit của chuyến khác cõi bị gỡ ở commit, lúc camera trong lõi đục và puff đã tắt (lõi ≥ 0,99), nên không lộ.
- N6 — status: fixed. Brief có đủ 10 tên: `BANK_APPROACH_RATIO`, `BANK_DEPARTURE_FROM`, `bankDepartureOpacity`, `puffBankOpacity`, `ExitCloudRequest`, `PUFF_MIN_APPROACH_OPACITY`, `PUFF_MAX_VIEW_RATIO`, `PUFF_SHAPE`, `puffShapeAlpha`, `puffScreenSize`.

### Finding mới vòng 4
- [major] N7 world-clouds.ts `adoptCovering` + `showExit` — gọi dồn khi camera ở ngoài lõi nhưng mây đang trước mặt thì mây biến mất trong một khung.
  - Fix F1 chỉ giữ khối nếu lõi của nó đang bao camera (`coreLevel > 0`). Ngoài lõi thì:
    - khối entry bị `hide` ngay;
    - khối exit bị `showExit` dời sang chỗ mới, độ hiện dần đặt lại về 0.
  - Toàn bộ khối puff đang hiện trước mặt biến mất trong một khung. Đo: 105 tổ hợp tụt > 8, nặng nhất 98,1 → 0.
  - Kịch bản trên web: bấm một trạm cùng cõi, rồi khi mây đang trôi trước mặt (u khoảng 0,45–0,8) bấm trạm khác → cả đám mây biến mất, cảnh hiện trong vắt ngay khung sau.
  - Cùng bản chất F1 (cắt khi gọi dồn), chỉ khác phần puff ngoài lõi. Các test gọi dồn hiện chỉ đo lõi/`cover`, không đo puff trong khung hình, nên không bắt được.
  - Hướng sửa:
    - Khối cũ còn độ đục puff > 0 thì giữ lại và cho mờ theo thời gian riêng của nó (một `fadeOut` thuần theo `tSec` kể từ lúc bị thay), thay vì `hide`/`place` ngay.
    - Hoặc khởi đầu chuyến mới với độ hiện kế thừa.
    - Thêm test gọi dồn dùng `visiblePuffAlpha`: bước nhảy ở khung gọi ≤ ngưỡng nhỏ.
- [minor] N8 world.test.ts `MAX_VIEW_ALPHA_STEP = 18` — ngưỡng bước quá lỏng.
  - Chỉ số `visiblePuffAlpha` đếm cả puff khi hình cầu bao chạm khung nhìn (vào/ra kiểu có/không), nên tự nhiên đã nhảy tới khoảng 17 mỗi khung. Trần 18 vì thế không phân biệt được một khối bật/tắt thật có tổng ≤ 18. Ví dụ: ca N5 gốc day-bien→tien-canh có tổng khoảng 17 lúc biến mất, và vẫn lọt ngưỡng này nếu xảy ra ngoài 15 khung cuối.
  - Phần chặn cuối chuyến (≤ 0,5 và ≤ 4) thì có giá trị.
  - Nên đổi chỉ số sang diện tích đã cắt theo khung (như `screenAreaRatio`) nhân độ đục, để bước tự nhiên nhỏ và ngưỡng chặt được.
  - Ngưỡng này được nới sau commit đỏ; builder đã khai.
- [minor] N9 world.test.ts — `export function visiblePuffAlpha` nằm trong file test. Export từ file `.test.ts` không ai import được, dễ thành nhầm lẫn; nên chuyển sang `cloud-coverage.test-util.ts` cạnh `screenAreaRatio`.

verdict vòng 4: blocked (N7 major còn mở)


## Vòng 5 — diff e1fc7b8..222c156 (3d52217 test đỏ, 222c156 fix; Ruling 21 pool khối mây)

- evidence vòng 5:
  - `vitest run src/lib/scene3d/xianxia` → 37 file, 932/932 xanh. `tsc --noEmit` sạch. world.ts 399 dòng, world-clouds.ts 217, cloud-bank.ts 326.
  - Test tạm (sao từ world.test.ts, chạy xong đã xoá, worktree sạch):
    - Đo lại ca N7 bằng bản sao `visiblePuffAlpha`: 6 trạm from × to × next, cùng cõi và khác cõi, gọi dồn ở khung 33–63 / 72. 0 tổ hợp tụt > 8 (vòng 4 có 105, nặng nhất 98,1 → 0).
    - Stress pool: 300 chuỗi × 60/25 Hz, 4–11 lần gọi, khoảng cách giữa hai lần 0,08–0,68 s, nửa trạm cùng cõi, nửa khác cõi (offset xa nhau) → 1488 lần commit, 0 lần lõi < 0,99 ở khung commit hoặc khung trước đó; tối đa 4 khối cùng hiện.
- UI vòng 5: chưa có ảnh GPU cho gọi dồn (builder khai). Ảnh web desktop/mobile từ `verification.sh ui-shots` vẫn BLOCKED — diff chỉ đổi nền 3D, không có ảnh ui-shots.

### Trạng thái finding vòng 4
- N7 — status: fixed.
  - Khối cũ nghỉ hưu tại chỗ, puff chốt độ đục rồi mờ theo `bankRetireOpacity(tSec − mốc)` trong 0,45 s; khi về 0 thì gỡ. Khối có độ hiện ≤ 0,02 được về pool ngay.
  - `approachPeak` giữ khối được giữ lại không tụt khi camera bay xa mốc.
  - Đo lại ca N7 không còn bước tụt.
- N8 — status: fixed. Bỏ ngưỡng 18 theo frustum, thay bằng đo từng khối: độ đục puff tụt ≤ 0,2/khung, và cha + vị trí của khối không đổi khi độ hiện > 0,05. Cách đo này đủ bắt dạng N7 (gỡ khỏi cảnh, dời vị trí, đặt lại độ hiện). Một lỗ còn lại, ghi ở N10.
- N9 — status: fixed (đã bỏ `visiblePuffAlpha` khỏi file test).

### Các câu hỏi của orchestrator
- Thuần t cho phim: `retireStart` là `tSec` của khung `follow` đầu sau khi nghỉ hưu. Phim chỉ có một lần chuyển, nghỉ hưu ở `finishFlight` (khung đầu có t ≥ mốc + 1,2 s), nên tất định theo lưới khung. Vẽ nháp của xianxiashot dùng cùng lưới nên khớp. Chấp nhận.
- Rò pool: luôn đúng 4 khối dựng một lần, `dispose` cả 4. Cuối mọi chuỗi ngẫu nhiên, mọi khối đều có cha null và ẩn (test (e)). Không cấp phát mỗi khung ở đường thường: `holder` dùng `find`; `filter` + `sort` chỉ chạy khi hết khối rảnh.
- Khối nghỉ hưu nằm trong cảnh cõi cũ khi cõi cũ dispose: `commit` → `showEntry` → `hideAll` gỡ mọi khối (kể cả khối nghỉ hưu) trước `previous.realm.dispose()`. Camera lúc đó trong lõi đích đã kín nên việc gỡ không lộ. Cõi đích bị bỏ khi đổi đích (retarget) chưa từng chứa khối. `world.dispose` gọi `hideAll` trước. Đạt.
- Hết khối rảnh thì hoãn mây của chuyến mới: stress 1488 commit không lần nào lõi < 0,99. Chưa thấy đường nào làm commit thiếu che, nhưng không có chặn bằng code (xem N11).
- Ngân sách lệnh vẽ: mỗi khối vẫn 2 lệnh (đạt ≤ 3/khối); khi 4 khối cùng hiện là 8 lệnh và overdraw có thể cộng dồn nhiều khối (xem N12).

### Finding mới vòng 5
- [minor] N10 world.test.ts (chuỗi ngẫu nhiên) — test chỉ đo độ tụt của `uBankOpacity` (puff) và cha/vị trí, không đo độ tụt của lõi. Một thay đổi làm lõi đang bao camera tắt đột ngột (`core.visible` false, hoặc `coreOpacity` nhân `level` giảm nhanh) mà cha/vị trí giữ nguyên thì chỉ bị bắt nếu xảy ra đúng khung commit. Nên đo cả `level` (max puff/lõi) với cùng ngưỡng tụt.
- [minor] N11 world-clouds.ts `placeExit`/`pendingExit` — khi pool cạn, khối exit được đặt muộn ở khung đầu tiên có khối. Nếu lúc đó camera đã trong bán kính lõi thì `startDistance ≤ R` → độ hiện = 1 và lõi bật từ 0 lên tối đa trong một khung. Nếu pool cạn suốt nửa đầu chuyến khác cõi, commit có thể không được che. Stress chưa tái hiện được, nên để minor. Đề xuất: không bao giờ hoãn khối exit của chuyến khác cõi — lấy lại khối nghỉ hưu mờ nhất bất kể mức, vì nó đang mờ, ít lộ hơn một commit không che — hoặc assert/log khi commit mà không có khối exit.
- [minor] N12 — khi 4 khối cùng hiện (đo được trong stress), lệnh vẽ mây là 8 và fill-rate puff cộng dồn có thể vượt trần 18× của Ruling (trần đó tính cho một khối). Cổng fps lúc chuyển cảnh ở Task 3/12 cần có một kịch bản gọi dồn liên tiếp, không chỉ chuyến đơn.
- [minor] N13 world.test.ts:1315 — còn dòng debug `if (process.env.DBG && seed === 164 …) console.log(…)`, và dòng `expect` ngay dưới lệch thụt lề. Cần xoá trước khi merge.

verdict vòng 5: approved (không còn blocker/major; N10–N13 minor ghi nhận)

verdict: approved
