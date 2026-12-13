# Review Evidence — TU-TIEN-P2 Task 5 (Đáy biển phần 2, bật cõi, dùng chung geometry, world nhường luồng)

- branch: feat-TU-TIEN-P2
- commit_reviewed: a81d89b4566949502244cadc1357d5e6eb95cd2a
- created_at: 2026-12-13T14:57:00Z
- reviewer: dk-reviewer

- scope:
  - Diff 4297743..a81d89b (10 commit; các cặp test đỏ → code). Đọc theo `git show a81d89b:<path>`. Worktree đã có thêm 2af0ee3/d4ae542 (bong bóng) và poster đang sửa của builder khác; hai thứ này nằm ngoài phạm vi.
  - Đối chiếu plan `docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md` (Global Constraints, Task 5, bước E), brief `.devkit/design/TU-TIEN-P2.md` (danh sách export mục Đáy biển) và Ruling 25/26.
- evidence:
  - Đã chạy `vitest run world.test.ts tien-canh.test.ts shared-assets.test.ts`. Ba file này không đổi giữa a81d89b và HEAD. Kết quả: 3 file, 612/612 xanh.
  - Đã kiểm pháp tuyến vây cá (`fishGeometry`) bằng test tạm, xoá ngay sau khi chạy. Hai tam giác ngược chiều không triệt tiêu về 0: pháp tuyến ra ±z đơn vị, không có NaN trong shader cá.
  - Poster `public/realms/day-bien.webp` ở a81d89b nặng 132 210 B, dưới mức 150 KB.
  - sharedAsset:
    - Mọi khoá đều có seed (`island-rock:`, `sakura-trunks:`, `sky-islands-plan:`, `day-bien-cliff:<name>:`, `day-bien-coral:<kind>:`), trừ đáy cát và texture hoa. Hai thứ này không phụ thuộc seed nên dùng chung là đúng.
    - Chỉ geometry và texture được dùng chung. Material chiếu sáng (`withMoonRim`, `MeshStandardMaterial`, `coralMaterial`, `ShaderMaterial`) được tạo mới mỗi lần dựng; test khẳng định `second.material !== first.material`.
    - `disposeTrees` bỏ qua `isShared`. `islandPlan` đánh dấu từng body bằng `markShared`, và `dispose` của plan giải phóng các body khi cache bị xả.
    - World gọi `retainSharedAssets` trong constructor và `releaseSharedAssets` trong `finally` của `dispose`. Cache chỉ bị xả khi bên giữ cuối cùng nhả.
    - Phim: `disposeSession` gọi `world.dispose` (xả cache) trước `renderer.dispose`, nên thứ tự đúng.
    - Mirror bỏ "rock" và "sakura-blossoms". Thân đào được nhân bản sang mirror vẫn dùng chung geometry nhưng không biến đổi geometry.
    - Thứ tự `rand` của `islandPlan` giữ nguyên như code cũ (body rồi tới hướng thác, theo từng đảo), khớp với PSNR inf mà builder báo.
  - World nhường luồng (`world.ts:252`):
    - `installAfterCompile` đặt `compiling` trước lần `await` đầu, nên `isBusy` đúng.
    - Sau mỗi lần nhường, vòng lặp kiểm `this.compiling !== request` rồi mới gửi tiếp. Vì vậy:
      - setRealm dồn → `supersedePending` dispose realm và settle "superseded", vòng lặp dừng, không còn `compileAsync` nào gửi cho realm đã dispose.
      - `installAfterCompile` trả `done` (superseded), không "applied" nhầm.
      - `world.dispose()` trong lúc đang nhường cũng làm vòng lặp dừng, không gọi `post.compileAsync` sau `post.dispose`.
    - Lỗi `compileAsync` rơi vào nhánh catch như cũ.
    - three 0.187 `compileAsync` bỏ qua material đã dispose (`program === undefined`), nên job còn treo của realm đã bị thay vẫn resolve.
  - Thuần t trong phim: `entry.ts` `await world.setRealm` trước mỗi `renderAt` (cả lần dựng đầu lẫn mốc chuyển cảnh), nên khung không bị thiếu hay khác hình vì nhường luồng.
  - Sinh vật biển:
    - Bảng lệch/trễ/pha tính một lần lúc dựng. Cá và sứa ghi ma trận bằng biến tạm cấp sẵn.
    - Song sinh CPU khớp shader:
      - `jellyPose.pulse` khớp `JELLY_VERTEX`.
      - `bubblePosition` khớp `BUBBLE_VERTEX` (cùng hằng 0,9/0,7, cùng `mod`/`floor`).
    - Pha vẫy `aFish.x` lấy đúng chỉ số `floor(slot/3)` của `fishPose`.
    - Ma trận cá là cơ sở trực chuẩn thuận tay phải (f × u = s).
    - Cắt mật độ cắt từ đuôi nhưng vẫn giữ thứ tự xen kẽ giữa các đàn.
  - `withCaustics.customProgramCacheKey`:
    - Hằng "caustics" đủ dùng vì chunk chỉ chứa hằng cấp module. `coralMaterial` có khoá riêng "coral-glow-caustics".
    - `onBeforeCompile` vẫn chạy cho từng material, nên mỗi material giữ uniform `uTime` của chính nó.
  - Bật cõi:
    - `IMPLEMENTED_REALMS` có day-bien.
    - Các test cũ dùng day-bien làm ví dụ "chưa bật" đã chuyển sang thu-cac.
    - Route /videos chuyển sang poster day-bien.
    - Conformance day-bien vẫn nằm trong `describeRealmConformance`.
  - F1–F12 của Task 4, kiểm theo 28762c0/a81d89b:
    - F1: dấu `lean` đã đổi thành `+`, doc "dương = về phía trạm" đúng.
    - F2: `cellCorners` xoay chiều theo `facing`; rêu tính theo pháp tuyến mặt, đã kiểm cross product.
    - F4: test ghi rõ cạnh và nửa cạnh.
    - F5: `CoralKind` đã có trong brief.
    - F6: `perClump` đã bỏ, rong tách sang `seaweed.ts`.
    - F7: đã kẹp `max(…, 0.0)`.
    - F8: đổi alpha thành 1 và ghi lý do trong doc.
    - F10: đổi thành `_requested`.
    - F11: dùng chung `glslFloat`, `LIGHT_FALLOFF` chuyển về layout, sửa doc rong.
    - F12: vách bỏ `paint`/`toNonIndexed` và dùng chung geometry.
    - F3 (ghi ledger điểm thiếu khung 10): không kiểm được. Không thấy ledger trong repo.

## UI

- `verification.sh ui-shots` không chạy được trên máy này:
  - BLOCKED — `ui_verification.py` gọi `subprocess.Popen(["bash", "-c", start])`. Trên Windows, CreateProcess tìm thấy `System32\bash.exe` (WSL) trước Git Bash, và WSL không mount được VHD ("Failed to attach disk … ERROR_PATH_NOT_FOUND"). Manifest: `.devkit/verification/ui/TU-TIEN-P2/20261213T145420655679Z-manifest.json`, log `…-app.log`.
  - `next start -p 3217` chạy tay thì lên. /videos chuyển hướng sang /login (Basic auth `ADMIN_USER`/`ADMIN_PASSWORD`), nên không chụp tay được nếu không có secret.
  - Chưa xem được ảnh web desktop và mobile của /videos.
- Ảnh đã xem:
  - Poster a81d89b, giải nén ra `C:/Users/admin/AppData/Local/Temp/rv5/day-bien-a81d89b.png`.
  - `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/p2-tc-db-sheet.jpg` (Tiên cảnh → mây → Đáy biển).
- Nhận xét ảnh:
  - Đàn cá, sứa, bong bóng, san hô phát quang và tia sáng đều hiện.
  - Không có ô đen, không có NaN, không đen bệt. Khung chuyển cảnh được mây phủ kín.
  - Hình còn yếu (minor, không chặn):
    - Chuông sứa đặc như cái nấm hay chụp đèn, chưa trong suốt.
    - Quạt san hô vẫn đọc ra như vỏ sò hoặc giỏ (F9 cũ).
    - Bong bóng dày đặc. Builder khác đang giảm ở d4ae542.
- Giới hạn: chưa soi bố cục mobile một cột và chuyển tab web thật trên /videos. Ruling 25 đã chấp nhận 1 khung trễ ≤ 70 ms; reviewer không đo lại.

## Findings

Không có blocker hay major (theo Ruling 26).

- F1 minor — `sea-life.ts:165-175`. `writeFrame` vẫn cấp phát mỗi khung:
  - `flightPoint` → `pointAtArc`/`curvePoint` trả Vec3 mới (2 mảng mỗi lần gọi), cộng thêm mảng literal trong `frames.set([...])`.
  - Mỗi khung: 3 đàn × 12 mức trễ × 2 slot = 72 lần, tức khoảng 216 mảng ngắn.
  - Trái chữ "KHÔNG cấp phát" của Global Constraints (dòng 27, 244). Timing 0,5 ms vẫn đạt, nên chỉ là áp lực GC.
  - Hướng sửa: ghi thẳng 12 số vào `frames`, thêm biến thể `flightPoint` có `out`.
- F2 minor — `sakura-tree.ts:150`. Khoá `sakura-trunks:${seed}:${spots.length}` không mã hoá vị trí `spots`.
  - Nếu sau này có caller thứ hai gọi cùng seed, cùng số cây nhưng khác vị trí, nó sẽ nhận nhầm geometry thân cây của caller đầu.
  - Hiện chỉ có `createIsland` → `BLOSSOM_SPOTS` nên chưa sai.
- F3 minor — `shared-assets.ts:6`. Cache không bao giờ bị xả khi seed đổi trong lúc world còn sống, nên mỗi seed mới cộng thêm vách, san hô và đảo vào bộ nhớ.
  - Hiện web dùng seed 0 cố định và phim dùng `STAGE_SEED`, nên chưa có rò thật.
  - Nên ghi giới hạn này trong TSDoc `sharedAsset`.
- F4 minor — `world.ts:252-262`. Chỉ nhường luồng giữa các đối tượng. `compileAsync(realm.scene)` vẫn biên dịch đồng bộ mọi material của cõi trong một tác vụ.
  - Doc "không cộng dồn thành long task" hứa nhiều hơn thực tế: phần realm vẫn là một khối.
  - Ruling 25 đã chấp nhận, nhưng doc nên ghi rõ.
- F5 minor — `world.test.ts:126`. `FLUSH_TURNS = 8` là số nhịp cố định.
  - Nếu actors cộng clouds vượt khoảng 7 đối tượng, `switching` không resolve và test chỉ fail bằng timeout, khó chẩn đoán.
  - Nên lặp tới khi `isBusy()`/promise xong, có trần.
- F6 minor (hình) — `sea-life.glsl.ts` JELLY_FRAGMENT. Chuông có `level` sàn 0,26 cộng rim, nhưng ảnh poster vẫn ra khối đặc như nấm.
  - Quạt san hô vẫn như vỏ sò (F9 cũ).
  - Để vòng V hoặc chủ kênh nghiệm thu.
- F7 minor (công cụ) — `ui_verification.py` dùng `bash` trần nên trên Windows chạy vào WSL. `ui-shots` vì thế luôn BLOCKED trên máy này; cần đường dẫn Git Bash tuyệt đối hoặc `shutil.which`.
- F8 minor (thủ tục) — F3 của Task 4 (|ΔYAVG| khung 10 vượt 18, phải ghi ledger) chưa xác nhận được đã ghi.

verdict: approved
