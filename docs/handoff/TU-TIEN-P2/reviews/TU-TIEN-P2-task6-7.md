# Review Evidence — TU-TIEN-P2 Task 6+7 (cõi Thư các: đảo bay, thư các, thác vào biển mây, cuộn giấy, ánh chữ; bật cõi; chỉnh hình V4/V5)

- branch: feat-TU-TIEN-P2
- commit_reviewed: 9f80e81462db1f8c64cb4297e21ab29ef7e2b343
- created_at: 2026-12-14T00:10:00Z
- reviewer: dk-reviewer

- scope:
  - Diff aecf291..9f80e81, gồm 8 commit theo cặp test đỏ → code. Code đọc theo `git show 9f80e81:<path>`, worktree sạch ở 9f80e81.
  - Đối chiếu plan `docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md` (Global Constraints, Task 6, Task 7, bước E) và Ruling 26: chỉ chặn blocker/major.
- evidence:
  - Kết quả chạy:
    - `vitest run src/lib/scene3d src/components/three pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts`: 68 file, 1301/1301 xanh. Có cả conformance `thu-cac` và timing.
    - `tsc --noEmit`: sạch.
  - Hợp đồng Realm:
    - `describeRealmConformance` và `describeRealmTiming` chạy thật cho `thu-cac`, ngân sách 110 lệnh vẽ / 240 nghìn tam giác, vật cản web là `library-pavilion`.
    - Registry, `FILM_READY_REALMS` và `IMPLEMENTED_REALMS` đều có `thu-cac`. `ROUTE_RULES` sẵn `/series`, `/chapters`, `/lich-su` → thu-cac.
  - Atlas phù văn:
    - `getRuneAtlas` = `sharedAsset("rune-atlas")` nên được `markShared`.
    - `disposeTrees` có gom texture trong uniform (`uAtlas`), nhưng bỏ qua `isShared`, nên realm không dispose atlas. Test rune-atlas:92 khẳng định điều này và khẳng định `releaseSharedAssets` dispose đúng 1 lần.
    - Thời gian dựng ≤ 40 ms có test.
  - Cấp phát mỗi khung:
    - `updateScrolls` ghi thẳng vào `instanceMatrix.array` và `aUnroll`, dùng `pose` cấp sẵn, không cấp phát.
    - Ánh chữ tính hoàn toàn trong vertex shader.
  - Song sinh CPU của ánh chữ:
    - `glyphPosition` khớp `GLYPH_VERTEX`: `mod` theo chiều cao hộp, cùng chọn vòng `fract(phase*13.37)*3`, cùng góc `atan2 + t*0.18*(0.6+0.8*phase)`.
    - Riêng các hằng số GLSL đang viết cứng, xem minor m3.
  - Material chiếu sáng không dùng chung giữa các cõi:
    - Thư các, cột, tường, đế, đầu đao, mái (`roofMaterial()` tạo mới mỗi lần, chỉ texture ngói là dùng chung), cầu, đảo (`withMoonRim`) đều tạo mới mỗi lần dựng.
    - Geometry thư các dùng chung qua `sharedAsset`, có test.
  - `customProgramCacheKey`: diff không thêm `onBeforeCompile` mới. Đảo dùng lại `withMoonRim` đã có.
  - Hồi quy Tiên cảnh:
    - `skyFragment(SKY_PALETTE)` cho ra đúng chuỗi cũ. `createSkyDome`/`createMoon` giống hệt `makeSky`/`makeMoon`.
    - `createFloatingIslands` với `SKY_ISLANDS` giữ khoá cache cũ. `facingOf` tiêu thụ `rand` giống code cũ khi `facing` không đặt.
    - Kết luận: không đổi hình, khớp PSNR inf builder báo.
  - Hồi quy Đáy biển: chỉ thêm `export` cho `createDriftLayer`/`DriftStyle`/`FOG_VISIBILITY_CHUNK`.
  - Poster và route:
    - `public/realms/thu-cac.webp` ở 9f80e81 nặng 87 674 B (< 150 000). Poster đã sinh lại trong chính commit sửa hình.
    - `poster.ts` chỉ import `./realm`. `realm.ts` không import gì. Không module nào kéo `three`.
  - Đo cây trên đảo chính (script tsx tạm ngoài repo, seed 5): 7/9 cây `island-trees` có gốc nằm trong đế thư các (nửa cạnh 20,24). 3 cây nằm dưới mái hiên tầng 1 và cao khoảng 10–14 đơn vị, trong khi mái hiên ở khoảng 6,4. Cây 2 đứng giữa bậc thềm (dx 0,6; dz 22,5). Chi tiết ở finding M1.

## UI

- Đã xem: `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/thu-cac-t6.jpg`, `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/thu-cac-v5-sheet.jpg`, `C:/Users/admin/ref-reel/sheet.jpg`.
- Giới hạn: không có ảnh web desktop/mobile của `/series` trong `.devkit/shots`, và reviewer chưa chạy `verification.sh ui-shots`. Bố cục web dọc mới chỉ được kiểm qua test chiếu đường bay (`web-portrait`), chưa xem bằng ảnh.
- Nhận xét hình:
  - Khung 5–6 bám reel ở các điểm: trăng lớn góc trái, đảo bay có thác, điện mái cong đèn vàng lệch phải, cả rồng lẫn phượng.
  - Lỗi: cây thông xuyên đế/mái/bậc thềm thư các (M1). Ánh chữ có màu be nhạt thay vì vàng (m1). Quầng bụi thác thành đốm sáng tròn lơ lửng trong mây (m2).

## Findings

- **M1 (major)** — `src/lib/scene3d/xianxia/realms/tien-canh-vista.ts:162` (`group.add(createIslandDressing(specs, seed))`), kết hợp với `thu-cac-layout.ts:57` (đảo 0, radius 28) và `thu-cac.ts:575-577`.
  - Nguyên nhân: `createIslandDressing` rải cây ở bán kính 0,55–0,9 × 28 = 15,4–25,2 quanh tâm đảo 0. Không có vùng chừa cho thư các. Riêng đế thư các đã rộng nửa cạnh 17,6 × 1,15 = 20,24, bậc thềm ra tới z ≈ 26, mái hiên tầng 1 nửa cạnh 17,25.
  - Kết quả đo (seed 5): 7/9 cây mọc trong đế, 3 cây dưới mái hiên với chiều cao lớn hơn cao độ mái nên đâm xuyên mái. Cây 2 đứng chính giữa bậc thềm trước cửa.
  - Ảnh `thu-cac-t6.jpg` thấy rõ: cây trước cửa và trên bậc (~1440,600), cụm cây xuyên mái tầng 1 bên trái (~1180–1250,480–620).
  - Mức độ: hỏng hình ở vật thể chính của cõi, trên poster lẫn nền ba route `/series`, `/chapters`, `/lich-su`. Đổi seed không hết vì mật độ cây trong vùng đế xấp xỉ 50% mỗi cây.
  - Cỏ (`inner 0.38`) cũng mọc trong đế, nhưng phần lớn bị che.
- **m1 (minor)** — `thu-cac-atmosphere.ts:214`, `glyph.glsl.ts:685`: `GLYPH_COLOR` [0.75,0.52,0.16] sau tonemapping và cộng màu lên nền lam hiện màu be/trắng xám (t6). Plan checklist Task 7 yêu cầu "chữ vàng". Hiện chữ vẫn đọc được là chữ, chưa thành hạt lấp lánh.
- **m2 (minor)** — `tien-canh-vista.ts:96` (`sprayGlow` ở `waterTopY + 1.5` = -38,5):
  - Biển mây có 3 lớp ở -40/-34/-28, nên quầng bụi chân thác nằm dưới hai lớp trên. Quầng hiện thành đốm tròn sáng lơ lửng trong mây (t6 ~745,810; ~500,1050; mép trái ~0,910), không thành bụi nước ở mặt mây.
  - Thêm nữa, `SPRAY_BOX` (thu-cac-layout:541) phủ cả vùng 280 × 140 nên "bụi nước chân thác" thành hạt rải khắp biển mây, không tụ ở chân thác.
- **m3 (minor)** — `glyph.glsl.ts:655-661`:
  - Các hằng `13.37`, `3.0`, `0.6`, `0.8`, `61.7`, `7.31` viết cứng trong GLSL. Trong khi đó `glyphPosition` dùng `GLYPH_RING_PHASE_STRIDE`, `GLYPH_RING_RADII.length`, `GLYPH_SPIN_BASE`/`SPREAD`.
  - Hệ quả: song sinh CPU có thể lệch shader khi ai đó đổi hằng TS. Test :111 chỉ soi `mod(`. `SCROLL_VERTEX` thì đã nội suy hằng, nên nên làm tương tự.
- **m4 (minor)** — `thu-cac-atmosphere.ts:438-439`: TSDoc `createThuCacAtmosphere` còn ghi "60 cuộn giấy … 900 ánh chữ", trong khi hằng số là 24/240. Doc cũng không còn đúng về bụi nước, vì bụi đã chuyển sang `thu-cac.ts`.
- **m5 (minor)** — `library-pavilion.ts:131` với `thu-cac.ts:512`: đế vuông nửa cạnh 20,24 có góc cách tâm 28,6, lớn hơn bán kính đảo 28. Góc đế chìa ra ngoài mép đảo một chút.
- **m6 (minor)** — `thu-cac.ts:583`: `...THU_CAC_CLOUD_SEA, top: THU_CAC_CLOUD_SEA.top, bottom: THU_CAC_CLOUD_SEA.bottom` thừa, vì spread đã có `top`/`bottom`.
- **m7 (minor, an toàn merge)**:
  - 7 file test (`realm.test.ts`, `registry.test.ts`, `world.test.ts`, `poster.test.ts`, `xianxia-clip.test.ts`, `xianxia-command.test.ts`, `backdrop-state.test.ts`) đổi mốc "cõi chưa dựng" từ `thu-cac` sang `bien-may`.
  - Nhánh Biển mây làm song song cũng sẽ phải đổi đúng các dòng này. Khi gộp chắc chắn xung đột, và nếu gộp máy móc thì các test "chưa dựng" sẽ đỏ.
  - Cần thống nhất mốc (ví dụ `dung-nham`) trước khi merge.

verdict: blocked
