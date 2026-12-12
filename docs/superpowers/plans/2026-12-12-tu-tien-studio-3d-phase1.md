# Studio tu tiên 3D — Pha 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thư viện cảnh tu tiên dùng chung (web + xuất phim), có rồng, phượng hoàng, cõi Tiên cảnh, chuyển cảnh qua mây, mức chất lượng `cinematic` cho desktop, poster chụp từ chính cảnh, và một lệnh xuất thử clip 5 s 1080p.

**Architecture:** Phần dựng cảnh THUẦN nằm ở `src/lib/scene3d/xianxia/` — mọi chuyển động là hàm của thời gian `tSec` truyền vào, ngẫu nhiên có seed (`createRandom` sẵn có), không đọc đồng hồ. Nền web (`src/components/three/`) là lớp mỏng: chọn cõi theo route, vòng rAF, governor, poster. Entry trình duyệt `xianxia/entry.ts` theo đúng hợp đồng của `src/lib/scene3d/terrain/entry.ts` để pipeline chụp khung.

**Tech Stack:** Next.js (bản trong repo — đọc `node_modules/next/dist/docs/` trước khi đụng component), React client component, three 0.187.0 + `three/examples/jsm` (EffectComposer, UnrealBloomPass, OutputPass, SMAAPass), vitest, esbuild + Chrome ngầm (`pipeline/three-render.ts`).

**Spec:** `docs/superpowers/specs/2026-12-12-tu-tien-studio-3d-design.md`

## Global Constraints

- Desktop là chính: DPR trần 2, 60 fps mục tiêu, hậu kỳ bloom + tone mapping ACES + khử răng cưa. Điện thoại: ambient (DPR 1, 30 fps, không hậu kỳ) hoặc poster — chỉ cần không treo.
- Governor hạ theo thứ tự: mật độ hạt → độ phân giải bloom → chi tiết phụ (số đốt rồng) → DPR; không hạ trong lúc đang chuyển cảnh (1,2 s).
- Chuyển cảnh: camera lao qua tầng mây ~1,2 s; rồng/phượng là cùng instance, đổi parent sang cảnh mới.
- App chỉ có giao diện tối. Scrim là dải tối mờ dưới vùng nội dung; thẻ `glass` đạt tương phản WCAG AA.
- Không dùng hình/mô hình/nhạc của reel; không ảnh AI. Mô hình CC0 nếu dùng phải ghi nguồn trong `docs/credits-3d.md`.
- Nội dung trang hiện trước, chunk 3D import động sau; không chặn First Contentful Paint.
- `prefers-reduced-motion`, Save-Data, không WebGL2 → poster (ảnh tĩnh của cõi, WebP, ≤ 150 KB).
- Quy tắc devkit của repo: test đỏ commit riêng trước code; `test-first.sh record`; message commit tiếng Việt Conventional Commits + `Co-Authored-By: Claude <noreply@anthropic.com>`; đọc `naming-cleancode.md`, `naming-variables.md`, `tsdoc.md` trong `C:/Users/admin/devkit-global/plugins/devkit-core/docs/quality/`; import alias `@/`; không ternary lồng.

## Review Focus

- Đổi tab liên tục khi đang chuyển cảnh (bấm 3 tab trong 1 s): chỉ chuyển tới cõi cuối, không rò rỉ cảnh/geometry → Task 6 test `setRealm gọi dồn chỉ giữ cõi cuối và dispose cảnh trung gian`.
- Tab trình duyệt bị ẩn rồi hiện lại sau 10 phút: animation tiếp tục mượt, không nhảy khung khổng lồ → Task 6 test `renderAt kẹp bước thời gian tối đa 0,1 s`.
- Mất WebGL context giữa chừng: về poster của đúng cõi, không trắng màn → Task 7 test poster theo realm khi `onPoster`.
- Đổi kích thước cửa sổ / kéo sang màn DPR khác: composer + bloom đổi kích thước theo, không méo → Task 6 test `resize cập nhật composer và camera.aspect`.
- `prefers-reduced-motion` bật giữa phiên: dừng 3D, hiện poster cõi hiện tại → Task 7 test.

---

### Task 1: Bảng route → cõi

**Files:**
- Create: `src/lib/scene3d/xianxia/realm.ts`
- Test: `src/lib/scene3d/xianxia/realm.test.ts`

**Interfaces:**
- Produces: `type RealmId = "tien-canh" | "day-bien" | "thu-cac" | "bien-may" | "tran-phap" | "dung-nham"`; `type RealmChoice = { realm: RealmId; still: boolean }`; `realmForPath(pathname: string): RealmChoice`; `IMPLEMENTED_REALMS: ReadonlySet<RealmId>` (pha 1 = `{"tien-canh"}`); `resolveImplementedRealm(id: RealmId): RealmId` (chưa làm → `"tien-canh"`).

- [ ] **Step 1: Viết test đỏ** `realmForPath` theo bảng spec: `/`→tien-canh; `/videos`→day-bien; `/videos/42`→{day-bien, still:true}; `/series`, `/series/1`, `/chapters/10108`, `/lich-su`→thu-cac; `/studio/analytics`→bien-may; `/studio`, `/studio/crew`, `/settings`, `/usage`, `/trends`→tran-phap; `/login`, `/about`, `/privacy`→tien-canh; dấu `/` cuối được bỏ (`/videos/`=`/videos`); route lạ → tran-phap. `resolveImplementedRealm("day-bien")` → `"tien-canh"`.
- [ ] **Step 2:** `pnpm exec vitest run src/lib/scene3d/xianxia/realm.test.ts` → FAIL (module chưa có). Commit test, chạy `test-first.sh record --task TU-TIEN-UI --label realm -- <lệnh trên>`.
- [ ] **Step 3:** Viết `realm.ts` (bảng tiền tố, khớp tiền tố dài nhất).
- [ ] **Step 4:** Chạy lại → PASS. Commit `feat(ui3d): bảng route → cõi tu tiên`.

### Task 2: Mức chất lượng `cinematic`

**Files:**
- Modify: `src/components/three/tier.ts`
- Test: `src/components/three/tier.test.ts`

**Interfaces:**
- Produces: `Tier = "cinematic" | "hero" | "ambient" | "poster"`; `QualityProfile` thêm `postFx: boolean` và `detail: number` (1 = đủ, 0.6, 0.35); hằng `CINEMATIC = { tier: "cinematic", dprCap: 2, fps: 60, postFx: true, detail: 1 }`; `pickProfile` trả CINEMATIC cho máy không low-end (thay HERO); `downgradeProfile` theo bậc: cinematic(detail 1) → cinematic(detail 0.6) → cinematic(detail 0.35, postFx true) → hero(dpr 1.5, postFx false) → ambient → poster. `resolveScene` giữ nguyên cho `ambient`/`poster`.

- [ ] **Step 1: Test đỏ**: desktop tín hiệu (pointer fine, width 1920, 8 nhân, WebGL2) → `{tier:"cinematic", dprCap:2, fps:60, postFx:true, detail:1}`; điện thoại (coarse, 390) → ambient, `postFx:false`; reduced-motion → poster; chuỗi `downgradeProfile` đúng 6 bậc như trên, DPR chỉ giảm ở bậc hero.
- [ ] **Step 2:** Chạy `pnpm exec vitest run src/components/three/tier.test.ts` → FAIL; commit test, `test-first.sh record --label tier`.
- [ ] **Step 3:** Sửa `tier.ts`; cập nhật chỗ dùng `HERO`/`profile.tier === "hero"` trong `engine.ts` cho khớp (cinematic được đối xử như hero + hậu kỳ).
- [ ] **Step 4:** Chạy `pnpm exec vitest run src/components/three` → PASS. Commit `feat(ui3d): mức chất lượng cinematic cho desktop`.

### Task 3: Rồng (xương sống + thân)

**Files:**
- Create: `src/lib/scene3d/xianxia/dragon.ts`, `src/lib/scene3d/xianxia/shaders/dragon-scales.glsl.ts`
- Test: `src/lib/scene3d/xianxia/dragon.test.ts`

**Interfaces:**
- Produces: `type FlightPath = { center: [number, number, number]; radius: [number, number, number]; speed: number; seed: number }`; `dragonSpine(path: FlightPath, tSec: number, segments: number, spacing: number): Float32Array` (3·segments số, đốt 0 là đầu); `type XianxiaActor = { object: Object3D; update(tSec: number): void; setDetail(detail: number): void; dispose(): void }`; `createDragon(opts: { path: FlightPath; segments?: number /* mặc định 96 */ }): XianxiaActor`.
- Hình: thân là `InstancedMesh` các đốt dọc spline CatmullRom đi qua `dragonSpine`, bán kính thon dần về đuôi; vảy shader fresnel xanh lam–vàng kim ánh pha lê (bảng màu theo sheet.jpg); đầu có sừng, râu dài uốn theo thời gian, mắt phát sáng cyan; vây lưng dạng quạt bán trong suốt. `setDetail(0.35)` giảm số đốt hiển thị còn ~35% (giữ chiều dài).

- [ ] **Step 1: Test đỏ**: `dragonSpine` cùng `(path, t)` → mảng y hệt; khoảng cách giữa hai đốt liền kề trong ±5% `spacing`; mọi đốt nằm trong hộp `center ± (radius + segments·spacing)`; `t` và `t+0.016` dịch đầu rồng một đoạn > 0 và < 1 đơn vị; `createDragon` không cần WebGL (dựng được object trong test), `update` không ném, `dispose` giải phóng geometry/material (spy `dispose`).
- [ ] **Step 2:** Chạy → FAIL; commit test, `test-first.sh record --label dragon`.
- [ ] **Step 3:** Viết `dragon.ts` + shader.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): rồng thủ tục bay theo đường cong`.

### Task 4: Phượng hoàng

**Files:**
- Create: `src/lib/scene3d/xianxia/phoenix.ts`, `src/lib/scene3d/xianxia/shaders/phoenix-fire.glsl.ts`
- Test: `src/lib/scene3d/xianxia/phoenix.test.ts`

**Interfaces:**
- Consumes: `FlightPath`, `XianxiaActor` (Task 3).
- Produces: `phoenixPose(path: FlightPath, tSec: number): { position: [number, number, number]; heading: number; wingAngle: number }`; `createPhoenix(opts: { path: FlightPath; trailLength?: number /* mặc định 64 */ }): XianxiaActor`.
- Hình: thân nhỏ, hai cánh là dải mesh vỗ bằng vertex shader (màu vàng–cam–đỏ lửa, mép phát sáng), đuôi là ribbon trail mờ dần, hạt lửa rơi nhẹ.

- [ ] **Step 1: Test đỏ**: `phoenixPose` tất định; `wingAngle` ∈ [-1.1, 1.1] rad và đổi dấu ít nhất 1 lần trong 1 s; `heading` khớp hướng vận tốc (sai lệch < 0.2 rad so với vi phân số); actor dựng/dispose như Task 3.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --label phoenix`.
- [ ] **Step 3:** Viết `phoenix.ts` + shader.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): phượng hoàng lửa vỗ cánh kèm vệt đuôi`.

### Task 5: Cõi Tiên cảnh

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/realm-contract.ts`, `src/lib/scene3d/xianxia/realms/tien-canh.ts`, `src/lib/scene3d/xianxia/shaders/{aurora,water,sky}.glsl.ts`
- Test: `src/lib/scene3d/xianxia/realms/tien-canh.test.ts`

**Interfaces:**
- Consumes: `RealmId` (Task 1), `createDragon`, `createPhoenix`.
- Produces: `type CameraStation = { position: [number, number, number]; target: [number, number, number]; fov: number }`; `type Realm = { id: RealmId; scene: Scene; station: CameraStation; stillStation: CameraStation; actorAnchors: { dragon: FlightPath; phoenix: FlightPath }; update(tSec: number, detail: number): void; dispose(): void }`; `createTienCanhRealm(opts: { seed: number }): Realm`.
- Nội dung: tháp chùa 9 tầng mái cong đèn vàng (dựng thủ tục, hoặc mô hình CC0 có ghi nguồn), hồ phản chiếu (shader nước có sóng + phản chiếu giả), trăng tròn lớn, cực quang xanh–tím (shader), núi xa nhiều lớp sương, đèn lồng trời trôi (instanced, số lượng × `detail`), cánh hoa đào bay, sao. Bố cục điện ảnh: tháp lệch 1/3 khung, trăng sau tháp.

- [ ] **Step 1: Test đỏ**: dựng realm không cần WebGL; `scene` chứa đủ nhóm có tên `pagoda`, `lake`, `moon`, `aurora`, `lanterns`, `petals`; số instance đèn lồng ở `detail` 0.35 ≈ 35% ở `detail` 1 (±1); `update` tất định (hai lần cùng `t` → cùng ma trận instance đầu tiên); `dispose` gọi dispose mọi geometry/material/texture (đếm spy = số đã tạo).
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --label tien-canh`.
- [ ] **Step 3:** Viết realm + shader.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): cõi Tiên cảnh — tháp chùa, hồ trăng, cực quang`.

### Task 6: Thế giới + hậu kỳ + chuyển cảnh

**Files:**
- Create: `src/lib/scene3d/xianxia/world.ts`, `src/lib/scene3d/xianxia/camera-flight.ts`
- Test: `src/lib/scene3d/xianxia/world.test.ts`, `src/lib/scene3d/xianxia/camera-flight.test.ts`

**Interfaces:**
- Consumes: `Realm`, `CameraStation`, `createDragon`, `createPhoenix`, `resolveImplementedRealm`, `QualityProfile` (Task 2).
- Produces: `TRANSITION_SEC = 1.2`; `cameraFlight(from: CameraStation, to: CameraStation, u: number): CameraStation` (u∈[0,1], easing in-out, đường cong nâng lên qua tầng mây ở giữa); `type XianxiaWorld = { setRealm(choice: RealmChoice): void; renderAt(tSec: number): void; setProfile(profile: QualityProfile): void; resize(size: { width: number; height: number }): void; isTransitioning(): boolean; dispose(): void }`; `createXianxiaWorld(opts: { renderer: WebGLRenderer; size: { width: number; height: number }; profile: QualityProfile; realmFactory?: (id: RealmId) => Realm }): XianxiaWorld`.
- Hậu kỳ khi `profile.postFx`: EffectComposer → RenderPass → UnrealBloomPass (độ phân giải theo `detail`) → SMAAPass → OutputPass, `renderer.toneMapping = ACESFilmicToneMapping`. Không `postFx`: render thẳng. Rồng/phượng: một instance mỗi con, khi đổi cõi `scene.add` sang cảnh mới và đổi `FlightPath` theo `actorAnchors`. Giữa chuyển cảnh vẽ lớp mây che (plane full màn, độ đục theo `sin(πu)`).

- [ ] **Step 1: Test đỏ** (`camera-flight.test.ts`): `u=0` → `from`, `u=1` → `to`; điểm giữa cao hơn cả hai trạm; đơn điệu theo khoảng cách tới `to`. (`world.test.ts`, renderer giả có `render/setSize/setPixelRatio`, `realmFactory` giả đếm dispose): `setRealm` gọi dồn 3 cõi trong 0,3 s chỉ giữ cõi cuối và dispose cảnh trung gian; `renderAt` kẹp bước thời gian tối đa 0,1 s (gọi t=0 rồi t=600 không làm actor nhảy quá 0,1 s chuyển động); `isTransitioning()` đúng trong 1,2 s; `resize` cập nhật composer và `camera.aspect`; `setProfile` với detail thấp hơn trong lúc chuyển cảnh được hoãn tới khi chuyển xong; `still:true` dùng `stillStation` và dừng chuyển động camera.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --label world`.
- [ ] **Step 3:** Viết `camera-flight.ts`, `world.ts`.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): thế giới tu tiên — hậu kỳ, chuyển cảnh qua mây, nhân vật dùng chung`.

### Task 7: Gắn vào nền web

**Files:**
- Create: `src/components/three/scenes/xianxia.ts`
- Modify: `src/components/three/engine.ts`, `src/components/three/ambient-root.tsx`, `src/components/three/route-scene.ts` (bỏ hoặc chuyển sang `realmForPath`), `src/app/globals.css` (scrim dưới vùng nội dung)
- Test: `src/components/three/ambient-root.test.tsx` (mới), `src/components/three/engine` test hiện có nếu có

**Interfaces:**
- Consumes: `createXianxiaWorld`, `realmForPath`, `CINEMATIC`, `downgradeProfile`.
- Produces: `Engine.setRealm(choice: RealmChoice)` thay `setScene(kind)`; adapter `createXianxiaBackdrop(): BackdropScene` gói `XianxiaWorld` theo hợp đồng `BackdropScene` (`frame(tMs)` → `renderAt(tMs/1000)`); poster theo cõi: `posterUrl(realm: RealmId): string` = `/realms/<realm>.webp`.

- [ ] **Step 1: Test đỏ**: ambient-root với reduced-motion → render poster có `backgroundImage` chứa `/realms/tien-canh.webp` khi pathname `/`; đổi pathname `/videos` → engine nhận `setRealm({realm:"day-bien", still:false})`; `onPoster` (mất context) → poster đúng cõi hiện tại; reduced-motion bật giữa phiên → engine `dispose` và hiện poster.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --label web`.
- [ ] **Step 3:** Sửa engine (governor gọi `setProfile` theo chuỗi Task 2, không hạ khi `isTransitioning()`), ambient-root, CSS scrim (`.content-scrim` gradient tối dưới `main`, đảm bảo chữ `glass` AA).
- [ ] **Step 4:** `pnpm exec vitest run src/components/three src/lib/scene3d` → PASS; `pnpm exec tsc --noEmit` sạch. Commit `feat(ui3d): nền web chạy thế giới tu tiên theo route`.

### Task 8: Entry xuất phim + poster + clip thử

**Files:**
- Create: `src/lib/scene3d/xianxia/entry.ts`, `src/lib/scene3d/xianxia/clip-config.ts`, `pipeline/xianxia-clip.ts`, `public/realms/tien-canh.webp` (sinh ra bằng lệnh)
- Modify: `pipeline/render.ts` (thêm lệnh), `pipeline/three-render.ts` chỉ khi cần tách hàm dùng chung đóng gói esbuild/Chrome (không đổi hành vi terrain)
- Test: `src/lib/scene3d/xianxia/clip-config.test.ts`, `pipeline/xianxia-clip.test.ts` (phần thuần)

**Interfaces:**
- Consumes: `createXianxiaWorld`, `findChrome`, hàm đóng gói/chụp trong `three-render.ts`.
- Produces: `type ClipConfig = { realm: RealmId; seconds: number; fps: number; width: number; height: number; supersample: number }`; `parseXianxiaClipArg(arg: string): ClipConfig` cho lệnh `xianxiaclip:<realm>:<giây>[:<width>x<height>]` (mặc định 1920x1080, 30 fps, supersample 1.5; giây 1–60); `frameTimeSec(index: number, fps: number): number`; entry trình duyệt `window.initXianxia(options: { realm: RealmId; width: number; height: number; supersample: number }): Promise<{ totalFrames: number; renderer: string }>` và `window.renderFrame(index)` như terrain; lệnh `xianxiaposter` chụp khung t=6 s mỗi cõi đã làm → WebP chất lượng 80 ≤ 150 KB vào `public/realms/`.

- [ ] **Step 1: Test đỏ**: `parseXianxiaClipArg("xianxiaclip:tien-canh:5")` → `{realm:"tien-canh", seconds:5, fps:30, width:1920, height:1080, supersample:1.5}`; `":3840x2160"` nhận 4K; giây 0, 61, cõi lạ, kích thước lẻ → ném lỗi nêu đúng cú pháp; `frameTimeSec(30, 30) === 1`.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --label clip`.
- [ ] **Step 3:** Viết entry, config, pipeline lệnh; chạy `pnpm exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiaposter` trên máy này (cần Chrome) để sinh `public/realms/tien-canh.webp`, kiểm cỡ file.
- [ ] **Step 4:** Chạy tay `pnpm exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiaclip:tien-canh:5` → ra file mp4 5 s 1920x1080 (ffprobe xác nhận), mở xem vài khung. PASS test; commit `feat(ui3d): xuất khung phim tu tiên + poster cõi`.

### Task 9: Kiểm chứng hình ảnh và hiệu năng

**Files:**
- Create: `docs/credits-3d.md` (nếu Task 3–5 dùng mô hình CC0, ngược lại ghi "toàn bộ dựng thủ tục")
- Không sửa code trừ lỗi phát hiện (mỗi lỗi: test đỏ + sửa).

- [ ] **Step 1:** Dev server riêng của worktree (cổng ≠ 3000) với `ADMIN_USER=local ADMIN_PASSWORD=localpass`; chụp `/`, `/videos`, `/series` ở 1920×1080 DPR 2, 1280×800, 390×844 bằng script trong `C:/Users/admin/ui-shots` (playwright, chờ 4 s sau load để 3D hiện); mở xem từng ảnh: rồng + phượng thấy rõ ở `/`, chữ thẻ đọc rõ, không tràn ngang.
- [ ] **Step 2:** Quay 6 s video màn hình 1920×1080 bấm từ Hôm nay sang Video rồi về (playwright `recordVideo`), xem chuyển cảnh qua mây.
- [ ] **Step 3:** Đo fps: chạy 10 s ở `/` desktop, đọc fps trung bình/thấp nhất từ governor (log tạm `?fps=1`); một lần mô phỏng CPU 4× chậm, viewport 390 → không treo, governor hạ bậc. Ghi số vào báo cáo.
- [ ] **Step 4:** `pnpm exec vitest run` toàn bộ, `pnpm exec tsc --noEmit`, eslint file đổi, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`, `verify.sh medium`. Commit báo cáo/credits.
