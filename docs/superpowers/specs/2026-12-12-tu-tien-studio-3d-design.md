# Studio "tu tiên" 3D — thiết kế (12/12/2026)

## Ý định và lý do
Chủ kênh muốn toàn bộ web Studio "xuất sắc", nhìn vào phải ra chất tu tiên như reel tham khảo "Astra 6.3 dựng cảnh tu tiên bằng three.js" (C:\Users\admin\ref-reel\reel.mp4, bảng khung hình sheet.jpg): rồng vảy pha lê xanh bay lượn, tháp chùa đèn lồng dưới trăng tròn và cực quang, đảo bay, thác nước, đáy biển có sứa/cá/san hô, biển dung nham đỏ. Chủ kênh nhấn: phải "rồng bay phượng múa". Người dùng duy nhất là chủ kênh. Chủ kênh chốt (12/12): CHẤT LƯỢNG + ĐỘ PHÂN GIẢI CAO là ưu tiên, dùng chủ yếu trên MÁY TÍNH (desktop, màn 1080p–4K); điện thoại ít dùng — chỉ cần chạy được, không phải mục tiêu tối ưu.

## Mục tiêu dài hạn (chủ kênh nói 12/12)
Sắp mở kênh phim tu tiên "Thôn Phệ Studio" làm PHIM bằng three.js. Vì vậy mọi thứ dựng cho web (rồng, phượng, các cõi, ánh sáng, hậu kỳ) phải là THƯ VIỆN CẢNH dùng lại được cho dựng phim: cùng một mã vẽ được nền web thời gian thực VÀ xuất khung hình độ phân giải cao (1080p/4K, siêu lấy mẫu) theo đúng cách pipeline đang chụp cảnh địa hình (`src/lib/scene3d/terrain/entry.ts`: gói esbuild chạy trong Chrome ngầm, `window.renderFrame(i)` đẩy JPEG; `pipeline/three-render.ts`).

## Mục tiêu
- G1. Một thế giới 3D sống chạy phía sau MỌI trang của app (Hôm nay, Video, Truyện, Kênh, Thêm và các trang con), giống một cảnh phim tu tiên liên tục.
- G2. Mỗi tab là một "cõi" riêng, đổi tab thì camera bay sang cõi đó (chuyển cảnh mượt ~1,2 s), rồng và phượng hoàng bay theo:
  - Hôm nay (/): Tiên cảnh — tháp chùa nhiều tầng đèn lồng, hồ phản chiếu, trăng tròn, cực quang, đèn lồng trời trôi, hoa đào bay.
  - Video (/videos…): Đáy biển — tia sáng xuyên nước, sứa phát sáng, đàn cá, san hô, bong bóng; rồng lượn qua.
  - Truyện (/series, /chapters…): Thư các trên đảo bay — đảo bay, thác nước đổ xuống mây, giấy cuộn/ánh chữ trôi.
  - Kênh (/studio/analytics): Đỉnh núi trên biển mây — bình minh tím, mây trôi, phượng hoàng bay vòng.
  - Thêm (/studio và trang con khác): Trận pháp — vòng phù văn sáng xoay chậm trên nền sao.
  - Trạng thái lỗi/cảnh báo (trang lỗi, error.tsx): ánh dung nham đỏ.
- G3. Nhân vật chính: RỒNG (thân dài uốn lượn, vảy pha lê xanh–vàng, vây/râu, mắt phát sáng) và PHƯỢNG HOÀNG (cánh lửa vàng–đỏ, đuôi dài vẽ vệt sáng). Ít nhất một trong hai luôn xuất hiện ở mỗi cõi; ở Hôm nay có cả hai.
- G4. Nội dung trang (thẻ kính `glass`, chip, nút, chữ) vẫn rõ và dễ bấm như bản UI vừa làm (docs/ui/studio-redesign.md) — 3D là nền, không đè lên thao tác.
- G5. Khung chữ/thẻ mang chất tu tiên nhẹ: viền vàng mảnh, góc hoa văn mây, tiêu đề dùng font có nét thư pháp/serif Việt hoá đủ dấu; chip/nút giữ màu trạng thái hiện có.

## Không làm (non-goals)
- Không đổi luồng nghiệp vụ, dữ liệu, server action, cấu trúc điều hướng (tab bar 5 mục giữ nguyên).
- Không dùng hình, mô hình, nhạc của reel tham khảo (bản quyền) — tự dựng bằng code/shader, hoặc dùng mô hình giấy phép CC0/miễn phí thương mại có ghi nguồn.
- Không làm âm thanh nền.

## Anti-goals (coi là thất bại dù chạy được)
- Desktop giật/khựng khi cuộn hoặc chuyển tab; trang mở chậm hơn rõ rệt (nội dung phải hiện trước, 3D tải sau). Điện thoại: không treo/crash (được phép hạ chất lượng hoặc ảnh tĩnh).
- Chữ khó đọc trên nền sáng/nhiễu; nút bị che.
- Trông như hiệu ứng rẻ tiền (hạt lấp lánh ngẫu nhiên) thay vì một cảnh có bố cục điện ảnh.

## Ràng buộc
- Next.js bản mới trong repo (đọc node_modules/next/dist/docs/ trước khi viết code), React client component, three 0.187.0 đã có trong package.json.
- Phát triển tiếp khung nền 3D hiện có: `src/components/three/engine.ts` (1 renderer cho cả phiên, đổi cảnh khi đổi route, governor tự hạ bậc khi khung > 20 ms, dừng vẽ khi cuộn 180 ms, poster CSS khi mất WebGL), `tier.ts` (hồ sơ chất lượng theo thiết bị: hero / ambient / poster, reduced-motion → poster), `route-scene.ts`, `ambient-root.tsx` (gắn trong src/app/layout.tsx). Hiện `/videos/[id]` tắt 3D — giữ quy tắc "trang làm việc nặng được phép hạ 3D" nhưng thay "tắt" bằng cõi tĩnh mờ.
- Chất lượng desktop (mục tiêu chính): độ phân giải gốc của màn (devicePixelRatio tới 2, màn Retina/4K), khử răng cưa (MSAA hoặc SMAA/FXAA hậu kỳ), bloom + tone mapping ACES + màu điện ảnh, bóng/ánh sáng thể tích giả, chi tiết cao (hàng nghìn hạt, mesh rồng/phượng nhiều đốt). Mục tiêu 60 fps trên máy có GPU rời/tích hợp đời mới; governor hiện có tự hạ bậc nếu khung > 20 ms (hạ DPR trước, rồi hậu kỳ). JS 3D tải lười sau khi nội dung hiện; không chặn First Contentful Paint; tài nguyên mỗi cõi chấp nhận tới vài MB (texture nén KTX2/WebP hoặc sinh bằng code).
- Điện thoại (phụ): hồ sơ ambient (DPR 1, 30 fps, không bloom) hoặc poster; chỉ cần không treo và vẫn ra chất tu tiên.
- Thiết bị yếu / reduced-motion / Save-Data / mất WebGL → poster: ảnh tĩnh của chính cõi đó (chụp sẵn, WebP, ≤ 150 KB/cõi) để vẫn giữ chất tu tiên.
- Chữ trên nền: lớp phủ tối dưới thẻ (scrim) đảm bảo tương phản WCAG AA cho chữ 14–16px.

## Các cách đã cân nhắc
- A (CHỌN). Một thế giới 3D sống xuyên app: một scene graph, mỗi cõi là một "trạm" camera trong cùng thế giới hoặc cảnh riêng có chuyển cảnh; rồng/phượng là nhân vật dùng chung bay giữa các cõi. Wow nhất, đúng tinh thần reel; việc lớn nhất (rồng/phượng phải tự dựng). Chọn vì chủ kênh muốn "xuất sắc, rồng bay phượng múa", và khung engine hiện có đã lo hiệu năng.
- B. 3D thật chỉ ở trang Hôm nay, trang khác ảnh nền tĩnh + CSS. Nhẹ, nhanh gấp đôi nhưng chỉ một trang "sống" — không đạt "toàn bộ web".
- C. Video nền lặp/tranh AI + CSS, không three.js. Loại: trái yêu cầu "full three.js", kém xa reel.
Chủ kênh giao quyền chọn ("tùy mày"), agent chọn A.

## Đã quyết (theo chủ kênh)
- Toàn bộ web, phong cách như reel, phải có rồng bay và phượng múa.
- Cách làm A.

## Quyết định của agent (chủ kênh có thể sửa)
- Bảng cõi theo tab như mục G2.
- Rồng dựng thủ tục (procedural): đường cong spline động (CatmullRom) làm xương sống; thân là chuỗi đốt instanced (InstancedMesh) dọc đường cong, vảy bằng shader (fresnel xanh–vàng, ánh pha lê), đầu/râu/vây là mesh đơn giản + shader phát sáng. Phượng: thân nhỏ + cánh là dải mesh vỗ bằng vertex shader, đuôi là trail (ribbon) phát sáng cộng bloom.
- Hậu kỳ (desktop): EffectComposer với bloom (UnrealBloomPass), tone mapping ACES, khử răng cưa, vignette/màu điện ảnh nhẹ; ambient (điện thoại) không hậu kỳ, giả glow bằng sprite cộng màu.
- Hồ sơ chất lượng mới cho desktop: tier.ts thêm mức `cinematic` (DPR tới 2, 60 fps, hậu kỳ đầy đủ) làm mặc định cho máy bàn/laptop có WebGL2; hero/ambient giữ cho máy yếu và điện thoại.
- Chuyển cảnh: camera bay theo đường cong giữa trạm (1,2 s, easing), che bằng mây/sương; nếu tải cõi mới chưa xong thì giữ cõi cũ.
- Tài nguyên: ưu tiên sinh bằng code/shader (nước, cực quang, dung nham, mây, sao); texture ảnh nếu dùng thì nén KTX2/WebP.

## Quyết định của agent sau vòng kiểm (chủ kênh có thể sửa)
- Kiến trúc thư viện: `src/lib/scene3d/xianxia/` chứa phần THUẦN dựng cảnh — nhân vật (`dragon`, `phoenix`), cõi (`realms/*`), ánh sáng/hậu kỳ, đường bay camera — mọi chuyển động là hàm của thời gian `t` truyền vào (xác định, không đọc đồng hồ/ngẫu nhiên không seed), độc lập kích thước khung. Nền web (`src/components/three/`) chỉ là lớp mỏng: chọn cõi theo route, chạy vòng rAF, governor, poster. Một entry dựng phim (`src/lib/scene3d/xianxia/entry.ts`, cùng hợp đồng `initScene`/`renderFrame(i)` như terrain) để sau này pipeline xuất khung — đợt này chỉ cần entry chạy được + 1 lệnh thử xuất 5 s clip 1080p của cõi Hôm nay để chứng minh dùng lại được; chưa làm kênh phim.
- Chuyển tab: mỗi cõi là một cảnh riêng nạp/giải phóng theo route, chuyển bằng camera lao qua tầng mây/sương (~1,2 s); rồng/phượng là nhân vật dùng chung chuyển sang cảnh mới (cùng instance, đổi parent). Không làm một scene graph khổng lồ.
- Ưu tiên khi nặng (desktop): giữ DPR và bloom; governor hạ theo thứ tự: mật độ hạt → độ phân giải bloom → số đốt rồng/chi tiết phụ → DPR (cuối cùng). Không hạ trong 1,2 s chuyển cảnh (đợi xong mới xét).
- Bảng route → cõi: `/` Tiên cảnh; `/videos`, `/videos/[id]` Đáy biển (trang chi tiết video: cùng cõi nhưng camera đứng yên, hạt giảm, nền mờ hơn — không tắt); `/series*`, `/chapters*`, `/lich-su` Thư các đảo bay; `/studio/analytics` Đỉnh núi biển mây; `/studio` và mọi `/studio/*` khác, `/settings`, `/usage`, `/trends` Trận pháp; `/login`, `/about`, `/privacy` Tiên cảnh (camera toàn cảnh); `error.tsx`/trang lỗi Dung nham. Bỏ trạng thái `off` (thay bằng chế độ tĩnh mờ).
- App chỉ có giao diện tối (không có theme sáng) → 3D luôn chạy với nền tối; scrim là dải tối mờ dưới vùng nội dung (không phủ cả trang), cõi sáng (trăng, bình minh) được chỉnh phơi sáng để thẻ `glass` đạt tương phản AA.
- Poster: chụp tự động từ chính cảnh bằng entry dựng phim (cùng mã) — không dùng ảnh AI; một bản mỗi cõi, WebP.
- Thứ tự giao (MVP trước): (1) thư viện + rồng + phượng + cõi Tiên cảnh + chuyển cảnh + hồ sơ cinematic + poster; (2) Đáy biển; (3) Thư các đảo bay; (4) Đỉnh núi biển mây; (5) Trận pháp + Dung nham; (6) khung thẻ hoa văn + font tiêu đề. Mỗi pha merge được riêng.
- Tài sản: rồng/phượng dựng thủ tục (độc nhất cho kênh). Cảnh vật (tháp chùa, đảo, san hô) được phép dùng mô hình CC0 (Poly Haven, Kenney, Quaternius…) có ghi nguồn trong `docs/credits-3d.md`, nén Draco/KTX2; dùng `three/examples/jsm` (có sẵn trong gói three). Font tiêu đề qua `next/font/google` như layout hiện có (Noto Serif/Be Vietnam Pro đã dùng) — thêm 1 font thư pháp Google có đủ dấu tiếng Việt nếu tìm được, không thì Noto Serif.
- Lỗi/cảnh báo trong trang (thẻ đỏ) KHÔNG đổi cõi; chỉ trang lỗi toàn trang dùng Dung nham.

## Để builder quyết
- Cấu trúc file trong src/components/three/ (một thế giới chung hay mỗi cõi một module), chi tiết shader, số lượng hạt, cách chia bundle, thư viện hậu kỳ (three/examples/jsm có sẵn).
- Cách đo fps tự động (giữ governor hiện có) và cách chụp poster cho từng cõi.
- Mức chi tiết từng cõi miễn đạt mục tiêu hiệu năng và anti-goals.

## Kiểm chứng
- Mỗi cõi chụp 1920×1080 (DPR 2) và 1280×800 là chính, 390×844 phụ (C:/Users/admin/ui-shots, dev server riêng ADMIN_USER=local ADMIN_PASSWORD=localpass), tự mở xem; quay vài giây chuyển tab để thấy rồng/phượng bay.
- Đo fps thật trên trình duyệt desktop của máy này (báo số theo từng cõi, DPR 2) và một lần mô phỏng di động (DevTools CPU 4× chậm) để chắc không treo; reduced-motion → poster.
- Test đơn vị cho phần thuần: chọn cõi theo route, chọn hồ sơ chất lượng, đường bay camera.
