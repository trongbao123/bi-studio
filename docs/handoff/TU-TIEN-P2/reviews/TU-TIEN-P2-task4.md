# Review Evidence — TU-TIEN-P2 Task 4 (Đáy biển phần 1)

- branch: feat-TU-TIEN-P2
- commit_reviewed: 42977439ecca9f579606045bdfef1d55bc38373f
- created_at: 2026-12-13T19:50:00Z
- reviewer: dk-reviewer

- scope:
  - Diff c902e8c..4297743: aab72bf là test đỏ, 4297743 là code. Đọc mọi file theo đúng commit 4297743 (`git show`), không đụng tới phần Task 5 đang làm dở trong worktree.
  - Đối chiếu với plan `docs/superpowers/plans/2026-12-13-tu-tien-studio-3d-phase2.md` (Global Constraints và Task 4), brief `.devkit/design/TU-TIEN-P2.md` (mục 4, danh sách export) và `naming-cleancode.md`.
- evidence:
  - Chạy trên bản `git archive 4297743` giải nén vào thư mục tạm, node_modules nối junction tới worktree, nên không ghi gì vào worktree:
    - day-bien.test, reef.test, registry.test, day-bien.timing.test: 4 file, 45/45 xanh.
    - unit `src/lib/scene3d`, `src/components/three`, `pipeline/xianxia-clip.test.ts`, `pipeline/xianxia-command.test.ts`: 58 file, 1173/1173 xanh.
    - eslint các file mới: sạch. tsc: chỉ còn lỗi `PageProps` vì bản archive không có `.next/types`, không do diff này gây ra.
  - Đo thời gian dựng trên máy reviewer, trung vị của 9 lần sau 3 lần làm nóng:
    - createDayBienRealm khoảng 28 ms (tien-canh khoảng 22 ms).
    - Từng phần: vách 12,3 ms, đáy 6,8 ms, rạn 8,9 ms, tia sáng 0,1 ms.
  - Conformance chạy thật cho day-bien, gồm các mục a–k, g (web và portrait, vật cản `reef-cliff`) và nhóm timing:
    - update chỉ gán `time.value`, nên thuần theo t và không cấp phát.
    - Có `markParticles` (rong) và `markLayer` (tia sáng, 1 lớp).
    - `dispose` gọi `disposeTrees(owned)`. Mọi material và geometry tạo mới cho từng realm, không chia giữa các cõi. Không có texture.
    - `DAY_BIEN_LOOK` đi qua `freezeLook`.
  - Shader:
    - `coral-glow` có `customProgramCacheKey` khác với `moon-rim`.
    - Mỗi material có `onBeforeCompile` riêng; program chia theo key, uniform theo material, nên không biên dịch lại.
    - Precision do ShaderMaterial thêm vào. Không có phép chia nào chạy trong shader.
  - Đường bay rồng (film): y thuộc [13; 27], x thuộc [−28; 20], nằm trong nước, không chạm vách (x ≥ 23,5) hay san hô. Web: y khoảng 31,5–34,5, dưới mặt nước 40.
  - Look (`tu-tien-look.mjs`, ảnh t3/t6/t9):
    - So khung 8: đạt cả 4 chỉ số (YAVG 74,5 so với 87,6; SAT 50 so với 46; HUE 324 so với 318; YHIGH 120).
    - So khung 10: KHÔNG đạt |ΔYAVG| (74,5 so với 51,5, lệch 23 > 18).

## UI

- Không có ảnh `verification.sh ui-shots` cho diff này, vì cõi chưa bật trên web (chưa vào `IMPLEMENTED_REALMS`) nên không có route nào hiện nó.
- Đã xem ảnh phim:
  - `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/day-bien-t6.jpg`
  - `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2/.devkit/shots/day-bien-v3-sheet.jpg`
  - đặt cạnh `C:/Users/admin/ref-reel/sheet.jpg` (khung 7–10).
- Checklist Task 4:
  - đạt: tia sáng xiên, san hô ấm ở 1/3 dưới, vách tối bên phải, không đen bệt, mặt nước gợn sáng, rồng rõ ở t=6.
- So với reel:
  - Ảnh sáng và phẳng hơn khung 10.
  - San hô màu pastel phẳng như đồ chơi; quạt san hô trông như giỏ lưới (F9).
  - Tầng nước giữa trống (Task 5 sẽ thêm sinh vật).
- Không có mobile hay web để soi.

## Findings

- F1 minor — `day-bien-terrain.ts:172`, `:158`. TSDoc nói vách "nghiêng chồm về phía trạm khi lên cao", nhưng code `(… - lean) * facing` làm ngược lại:
  - Vách phải (facing −1): x đỉnh = 38 + 8, tức lùi ra xa trạm. Vách trái cũng lùi ra.
  - Hẻm vì thế loe rộng lên trên, không chồm vào như khung 10. Ảnh t6 cho thấy mép vách phải lệch dần sang phải khi lên cao.
  - Cần sửa dấu hoặc sửa doc.
- F2 minor — `day-bien-terrain.ts:177-180`, `:147`. Thứ tự đỉnh tam giác làm pháp tuyến hình học của cả hai vách hướng +x.
  - Với vách phải, +x là hướng vào trong đá. Mặt thấy được hướng −x và chỉ hiện nhờ DoubleSide.
  - `cliffColor` nhận `normalY` của pháp tuyến hình học, nên trên vách chính rêu bị đảo: rêu mọc dưới gờ nhô (mặt úp xuống), còn mặt gờ ngửa lên thì không có.
  - Vách trái thì đúng.
- F3 minor — `TU-TIEN-P2` plan Step 4 (V). Khung 10 lệch |ΔYAVG| = 23, vượt ngưỡng 18.
  - Không thấy ledger hay báo cáo nào ghi điểm thiếu này, trong khi plan yêu cầu "hết vòng chưa đạt: ghi điểm thiếu vào ledger, báo orchestrator".
  - Task 5 còn vòng V (khung 7–10), nên cần ghi lại để chỉnh tiếp, không bỏ qua.
- F4 minor — `reef.test.ts:7,30`. Plan ghi "hộp cạnh `spec.scale × 1,5`" (cạnh), test lại dùng nửa cạnh = scale × 1,5, tức hộp rộng gấp đôi trên mỗi trục.
  - Khóm nhánh cao khoảng 1,1 × scale nên không thể đạt theo nghĩa của plan.
  - Hệ quả thấy được: khóm (28, −78) scale 7,3 với tới x khoảng 39, cắm vào vách phải (x ≥ 23,5).
  - Builder đã khai lệch này nhưng chưa có Ruling trong plan hay brief. Cũng chưa có Ruling cho màu sương `#093a4e` (plan ghi `#0b4a5e`) và cửa sổ Snell nới rộng.
- F5 minor — `reef.ts:30`. `export type CoralKind` không có trong danh sách export ở brief mục 4. Hook `design-brief.py conform` sẽ bắt; cần thêm vào brief hoặc bỏ export.
- F6 minor — `reef.ts:271`. `SEAWEED.perClump` khai báo nhưng không dùng (code chết).
- F7 minor — `underwater.glsl.ts:7`, `:129`. `pow(1.0 - abs(wave), 7.0)` và `pow(1.0 - vShaft.y, 1.4)`:
  - Nếu sin hoặc varying nội suy vượt 1 một chút do sai số GPU, cơ số âm làm `pow` không xác định (NaN trên một số driver).
  - Với blend cộng, NaN có thể ra điểm đen hoặc rác.
  - Nên kẹp `max(…, 0.0)`.
- F8 minor — `underwater.glsl.ts:133` cùng `day-bien-terrain.ts:296`. `AdditiveBlending` (SRC_ALPHA, ONE) với `vec4(color * level, level)` làm cường độ thật thành level².
  - Mức sàn 0,55 thực tế còn khoảng 0,3, nên chỉnh `uStrength` khó đoán.
  - Hoặc đặt alpha = 1, hoặc ghi rõ ý đồ trong TSDoc.
- F9 minor (hình) — `reef.ts:245-254`. Phát sáng `vColor * 0.4` không phụ thuộc ánh sáng hay độ sâu, làm san hô phẳng màu và không có khối.
  - Quạt 11 nan × 5 vòng cung đọc như giỏ lưới.
  - Xa lệch reel khung 8 và 10. Nên chỉnh ở vòng V của Task 5 (`withCaustics`).
- F10 minor — `day-bien.ts:76`. `(...[, layout]: [RealmId, ActorLayout]) =>` là rest-destructure chỉ để bỏ tham số đầu, khó đọc.
  - Nên dùng `(_requested, layout) =>` hoặc `(requested, layout)` như tien-canh.
- F11 minor — `underwater.glsl.ts:163`. Doc rong ghi "mép dải mềm" nhưng fragment không làm mềm mép (không có uv hay alpha).
  - `ratioToString` (`day-bien-terrain.ts:80`) thật ra là định dạng số thực GLSL. `reef.ts:315` lặp lại `toFixed(4)` thay vì dùng chung.
  - `reef.ts` import `LIGHT_FALLOFF` từ module terrain; hằng dùng chung này nên đặt ở layout.
- F12 minor (rủi ro) — thời gian dựng. Dựng mất 28–38 ms, trần 40 ms (×1,25), toàn bộ chạy đồng bộ trên main thread.
  - Vách chiếm 12 ms (`paint` → `toNonIndexed` khoảng 29 nghìn đỉnh, mỗi đỉnh cấp một mảng).
  - Task 5 thêm khoảng 960 cá và sứa vào cùng `create`, rất dễ vượt 40 ms. Trên CPU yếu hơn máy dev có thể thành long task > 50 ms lúc chuyển cảnh (AC-6).
  - Nên tối ưu vách trước khi thêm sea-life.

Không có blocker hay major. Hợp đồng Realm, conformance, ngân sách vẽ (11 lệnh / khoảng 64 nghìn tam giác), dispose và cache program đều đạt.

verdict: approved
