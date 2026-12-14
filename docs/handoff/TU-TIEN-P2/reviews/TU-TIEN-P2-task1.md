# Review Evidence — TU-TIEN-P2 Task 1a/1b/1c

- branch: feat-TU-TIEN-P2
- commit_reviewed: 81019d4b32c6bc6963f2c50c76c6e212e3ca8f47
- created_at: 2026-12-13T08:09:07Z
- reviewer: dk-reviewer

- scope vòng 3: diff 2165b43..81019d4 (b683157 test đỏ, 81019d4 fix N1–N3).
- evidence vòng 3:
  - `vitest run --project unit src/lib/scene3d src/components/three pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts` → 52 file, 500/500 xanh.
  - `pnpm test:timing` → 2/2 xanh.
  - Orchestrator báo đã mở `.devkit/shots/tien-canh@day-bien-t6.jpg` (scene tien-canh, XIANXIA_STATION=day-bien) và thấy đúng Tiên cảnh. Reviewer không chụp lại ảnh này.

- scope: vòng 2 — re-review diff bb9af94..2165b43 (a527188 test đỏ, d933cbf fix, 2165b43 tách test thời gian sang `pnpm test:timing`) trên nền vòng 1 (7c4d68c..bb9af94, Task 1a/1b/1c); đối chiếu docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md, .devkit/design/TU-TIEN-P2.md. Orchestrator đã chấp nhận vitest.config.mts + package.json vào phạm vi; test thời gian chỉ chạy máy nhà.
- evidence:
  - `vitest run --project unit src/lib/scene3d src/components/three pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts` → 52 file, 495/495 xanh.
  - `pnpm test:timing` → 2/2 xanh, chạy lại 2 lần vẫn xanh.
  - Đo tạm trong project timing (file tạm, đã xoá, worktree sạch), 10 lần dựng Tiên cảnh liên tiếp:
    - lần 1: [163, 45, 38, 41, 35, 29, 25, 29, 36, 31] ms
    - lần 2: [172, 44, 43, 51, 34, 35, 27, 31, 33, 26] ms

## UI

Không áp dụng — diff không chạm UI web (lib scene3d, cấu hình test, entry pipeline).

## Findings

Vòng 1 — kiểm lại sau fix:
- [major] realm-conformance.test-util.ts (l)/(m) ngưỡng ×3 che vi phạm 40 ms. Đã sửa: `describeRealmTiming` lấy trung vị 5 lần, dung sai 1,25, chạy trong project `timing` tuần tự (`fileParallelism: false`, groupOrder 2). Dựng Tiên cảnh giờ nhanh hơn vì geometry thân tháp và texture ngói dùng chung (pagoda.ts:166-184). Đo thật: sau khi JIT nóng là 25–36 ms; trung vị của lần 2–6 là 38/43 ms, nằm trong 40 × 1,25. — status: fixed (phần dư xem N2)
- [minor] shared-assets.ts xả cache khi một world bất kỳ dispose. Đã sửa: retain trong constructor world (world.ts:140, câu cuối nên constructor ném sớm thì không giữ); release trong dispose có cờ `disposed` nên chỉ nhả 1 lần. Test world-shared-assets.test.ts có ca A/B và ca dispose 2 lần. Đã kiểm: setRealm sau dispose trả "superseded" và không dựng realm; realm dựng lỗi giữa chừng không đụng bộ đếm. — status: fixed
- [minor] TIEN_CANH_LOOK chung mảng với GRADE/CLOUD_PALETTE. Đã sửa: chuyển sang tien-canh-look.ts, `freezeLook` chép rồi đóng băng sâu; test chứng minh mixLook ghi vào look hằng sẽ ném TypeError và hằng giữ nguyên. — status: fixed
- [minor] (c) không bắt tích phân tuyến tính. Đã sửa: thêm ca t chạy lùi 6 → 0 → 3,3 so với realm mới update(3,3); ảnh chụp gồm mọi uniform số, transform mọi Object3D và mọi ma trận instance đang hiện. — status: fixed
- [minor] (k) xanh suông, (j) thiếu kênh. Đã sửa: (k) đòi 1–3 mesh markLayer; (j) thêm opacity/visible vật liệu, drawRange, instanceCount. Dải sương không markLayer với lý do ống mỏng độ đục 0,12–0,2: chấp nhận. Giới hạn còn lại: luật "≤ 3 lớp" chỉ đếm lớp do cõi tự đánh dấu. — status: fixed (chấp nhận giới hạn)
- [minor] Nước ảnh tĩnh mất chi tiết. Đã sửa: `RenderQuality.still` do `stillQuality` đặt; `waterDetailOf` trả 1 khi still (tien-canh.ts:111-115), có test. Đã kiểm `still` chỉ đi vào realm.setQuality qua `effectiveQuality`; tier.ts dựng RenderQuality theo từng trường nên `still` không lọt vào đường khác. C1/C2 động còn 4 sóng: chấp nhận. — status: fixed
- [minor] Chiều phụ thuộc cloud-shading → post-fx. Đã sửa: realm-look.ts chỉ còn import kiểu Vec3; GRADE/BLOOM/MOON_DIRECTION chuyển sang tien-canh-look.ts. — status: fixed
- [minor] entry.ts rơi lặng lẽ về Tiên cảnh. Đã sửa bằng `requireFilmReadyRealm` (có test), nhưng fix gây hồi quy N1. — status: fixed (xem N1)
- [minor] post-fx setLook/sceneTarget không có test. Đã sửa: post-fx.test.ts dùng vi.mock cho EffectComposer/passes và kiểm bloom, uniform grade, uTime, nhánh không có grade, readBuffer, chuỗi vẽ thẳng. — status: fixed
- [minor] world.ts applyLook ở commit làm exposure nhảy cả màn mây khi hai cõi khác exposure. Hiện mọi look đều exposure 1 nên chưa lộ; thuộc phạm vi LOOK_BLEND của Task 2. — status: open (chuyển Task 2, không chặn)
- [minor] Tên `sharedFarPagoda`/`fastestMs` thiếu verb. Cả hai đã bị gỡ (thay bằng chia sẻ trong createPagoda và `medianMs`). Tên mới (`requireFilmReadyRealm`, `retainSharedAssets`, `freezeLook`, `cloneLook`, `waterDetailOf`, `describeRealmTiming`) đều ổn. — status: fixed
- [minor] Material có chiếu sáng dùng chung giữa các scene khác đèn. Đã sửa: chỉ chia sẻ geometry và texture, vật liệu riêng từng bản dựng (pagoda.ts:176-183, test pagoda.test.ts kiểm material khác nhau). Đã kiểm mirror.ts:40 dùng clone giữ tham chiếu geometry nên không sinh geometry mang cờ shared giả. createPagoda chỉ được gọi trong cõi Tiên cảnh. — status: fixed

Mới ở bản fix:
- [major] N1 src/lib/scene3d/xianxia/entry.ts:87-89 — `resolveRealm: (realmId) => realmId` cộng với `setRealm({ realm: options.station ?? options.scene })` làm world dựng realm theo id TRẠM thay vì theo cõi.
  - Kịch bản: `XIANXIA_STATION=day-bien … xianxiashot:tien-canh:6`. parseShotStation nhận mọi khoá của TIEN_CANH_STATIONS; requireFilmReadyRealm("tien-canh") qua; rồi world.setRealm gọi `createRealm("day-bien")`, ném "Cõi chưa dựng: day-bien", setRealm trả "failed" và failRealmSwitch ném lỗi.
  - Hậu quả: chụp Tiên cảnh theo trạm (tính năng pha 1, commit 9419862) hỏng ngay. Plan dòng 399 nói rõ "`TIEN_CANH_STATIONS` giữ cho `XIANXIA_STATION` khi chụp phim Tiên cảnh".
  - Sau khi day-bien vào sổ cõi (Task 4), cùng lệnh đó sẽ lặng lẽ ra ảnh cõi Đáy biển thay vì Tiên cảnh ở trạm day-bien.
  - Trước fix, resolveFilmRealm("day-bien") trả "tien-canh" nên chạy đúng. Không có test nào phủ đường station trong entry.
  - Sửa: `const realmId = requireFilmReadyRealm(options.scene as RealmId)` rồi `resolveRealm: () => realmId`; thêm test cho hàm thuần tách ra từ entry, hoặc kiểm bằng lệnh chụp có XIANXIA_STATION.
  - Vòng 3: đã sửa. `resolveFilmWorldRequest(scene, station?)` (realm.ts:82-91) dựng cõi theo scene, station chỉ chọn trạm. entry.ts:87-89 truyền `resolveRealm: () => realmId`. realm.test.ts phủ ca có station, ca không station và ca scene chưa quay phim được. world.test.ts có ca world dựng tien-canh với camera ở trạm day-bien. Ảnh GPU do orchestrator xác nhận. Đường entry vẫn chưa có unit test trực tiếp, nhưng logic đã nằm trong hàm thuần có test: chấp nhận.
  — status: fixed
- [minor] N2 src/lib/scene3d/xianxia/realms/realm-conformance.test-util.ts:333-336 — chỉ 1 lần làm nóng trong khi JIT còn tăng tốc tới lần thứ 5–6. Đo được: các lần 2–6 có trung vị 38/43 ms; chỉ từ lần 7 trở đi mới tới 25–36 ms như builder báo (29,2). Test xanh nhờ dung sai 1,25, nên máy chỉ hơi bận là đỏ oan. Nên làm nóng 3 lần, hoặc ghi rõ con số 29,2 đo sau bao nhiêu lần nóng. Test thời gian không chạy trên CI nên hồi quy chỉ lộ khi có người chạy `pnpm test:timing` (orchestrator đã chấp nhận). Vòng 3: đã sửa với WARMUP_RUNS = 3 (realm-conformance.test-util.ts:47,337). — status: fixed
- [minor] N3 src/lib/scene3d/xianxia/realms/shared-assets.ts:44-48 — release khi chưa ai giữ thì xả ngay, và `Math.max(0, …)` nuốt luôn lần nhả lẻ. Một lệnh release không cặp (afterEach trong test, hoặc caller tương lai ngoài world) chạy lúc world A đang sống sẽ trừ vào phần giữ của A; khi world B dispose, bộ đếm về 0 và tài sản A đang vẽ bị xả. Thêm nữa, tài sản dựng ngoài world (holders = 0) không ai xả. Hiện chỉ test gọi kiểu này. Nên tách `resetSharedAssetsForTest` và cho release ném lỗi khi holders = 0. Vòng 3: đã sửa. Release không cặp giờ ném lỗi mà không xả (shared-assets.ts:48-51); `resetSharedAssetsForTest` chỉ được dùng trong shared-assets.test.ts; có test cho ca không cặp và ca dựng ngoài world. — status: fixed

Mới ở vòng 3:
- [minor] src/lib/scene3d/xianxia/realms/realm-conformance.test-util.ts:336 — tên test vẫn ghi "sau 1 lần làm nóng" trong khi code đã làm nóng WARMUP_RUNS = 3 lần. Nên nội suy hằng vào tên test. — status: open
- [minor] src/lib/scene3d/xianxia/world.ts:206 — `releaseSharedAssets()` giờ có thể ném lỗi và đang đứng giữa dispose. Nếu ném, `cloud.dispose()` và `dim.dispose()` phía sau bị bỏ qua, và lỗi lan lên backdrop/engine.dispose (có thể bỏ qua cả bước nhả renderer). Ở production chỉ xảy ra khi bộ đếm lệch, tức là có lỗi khác trước đó (world luôn retain trong constructor và dispose có cờ chặn), nên không chặn. Nên chuyển release xuống cuối dispose hoặc bọc try/finally. — status: open

## Verdict

verdict: approved
