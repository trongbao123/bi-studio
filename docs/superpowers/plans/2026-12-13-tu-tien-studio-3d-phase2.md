# Studio tu tiên 3D — Pha 2 Implementation Plan (5 cõi còn lại)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng 5 cõi còn lại (Đáy biển, Thư các, Biển mây, Trận pháp, Dung nham) theo hợp đồng `Realm` của pha 1. Mỗi cõi có trạm camera, đường bay rồng/phượng cho 3 bố cục (`film`, `web`, `web-portrait`), poster, clip phim, test và vòng chỉnh hình so `sheet.jpg`. Chuyển cảnh GIỮA HAI CÕI KHÁC NHAU phải trông đúng. Bật từng cõi trong `IMPLEMENTED_REALMS`. Giữ cinematic ≥ 58 fps trên RTX 3060.

**Architecture:** Giữ kiến trúc pha 1 (lib thuần `src/lib/scene3d/xianxia/`, web mỏng `src/components/three/`, pipeline `xianxia*`). Thêm:
1. Sổ cõi `realms/registry.ts` (id → factory), thay mặc định cứng `createTienCanhRealm` trong `world.ts`.
2. `RealmLook` trên hợp đồng `Realm`: màu màn chuyển cảnh, phơi sáng, chỉnh màu, bloom, sóng nhiệt, nhân vật nào hiện. Áp lúc commit dưới mây.
3. Chuyến bay khác cõi hai chặng: thoát trong toạ độ cõi cũ → vào trong toạ độ cõi mới; đổi cảnh khi mây phủ kín.
4. Compile shader nhân vật + lớp phủ theo đèn/sương của cõi mới (`compileAsync(obj, camera, targetScene)`).
5. Bộ test hợp đồng cõi dùng chung (`realm-conformance.test-util.ts`); mỗi cõi chỉ viết test phần đặc thù.
6. Hai danh sách cõi: `FILM_READY_REALMS` (đã đăng ký, chụp/xuất phim được) và `IMPLEMENTED_REALMS` (đã bật web, có poster).

**Tech Stack:** như pha 1 — Next.js trong repo, three 0.187.0 + `three/examples/jsm`, vitest node (không jsdom), esbuild 0.25 + playwright-core + Chrome hệ thống (headless + `--use-angle=d3d11`), ffmpeg (libwebp, signalstats).

**Spec:** `docs/superpowers/specs/2026-12-12-tu-tien-studio-3d-design.md` (G2, bảng route → cõi) · **Pha 1:** `docs/superpowers/plans/2026-12-12-tu-tien-studio-3d-phase1.md` · **Ledger:** `C:/Users/admin/Desktop/tien-canh-anh/so-theo-doi-pha2.md` (Ruling đánh số tiếp từ 19) · **Brief:** `.devkit/design/TU-TIEN-P2.md`

## Global Constraints

- Giữ toàn bộ Global Constraints pha 1: DPR trần 2, cổng 60 fps, bảng 7 bậc, `RenderQuality`, thời gian tuyệt đối `tSec` không kẹp trong lib, `alpha:false`, `compileAsync` trước khi bay, test node không `Image`/`document`/`CanvasTexture`, không dựng `EffectComposer`/`SMAAPass` trong test, module poster/route không import `three`, lệnh xianxia ở `pipeline/xianxia-command.ts`. Các điểm dưới đây là mới hoặc điều chỉnh.
- Mọi lệnh chạy trong worktree `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2` (viết tắt `<wt>`), dạng `pnpm -C <wt> exec …`, không `cd X &&`. Test: `pnpm -C <wt> exec vitest run <file>`. Chụp: `XIANXIA_GPU=1 pnpm -C <wt> exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiashot:<cõi>:<giây>`.
- Test-first: `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/test-first.sh record --task TU-TIEN-P2 --label <nhãn> -- <lệnh test>`. Commit tiếng Việt, Conventional Commits, có `Co-Authored-By: Claude <noreply@anthropic.com>`. Đọc `naming-cleancode.md`, `naming-variables.md`, `tsdoc.md` (devkit `docs/quality/`). Alias `@/`, không ternary lồng. Test chứng minh giá trị/bất biến, không viết test "không ném".
- **Chuyển động của cõi là hàm thuần của `tSec`** (cá, sứa, bong bóng, cuộn giấy, chữ, than hồng, vòng phù văn): `xxxPose(seed, index, tSec)` thuần, KHÔNG tích phân trạng thái (không boids thật). Realm dựng xong tự gọi `update(0)` (sửa minor pha 1 "atmosphere chưa update(0)").
- **Núm chất lượng trong cõi:** cảnh vật chỉ đọc `particleDensity` (số instance hạt, số lớp trong suốt), KHÔNG đọc `actorDetail` (núm của nhân vật; minor pha 1 "nước theo actorDetail"). Mỗi `InstancedMesh` hạt gắn `userData.particleBase = <số gốc>` và `count = visibleCount(base, particleDensity)`. Mọi lớp trong suốt lớn (sương, mây, tia sáng) phải mỏng đi theo `particleDensity` (minor pha 1 "sương hồ + thẻ hoa bỏ qua chất lượng").
- **Ngân sách vẽ mỗi cõi** (chỉ cảnh, `FILM_QUALITY`, đếm như `tien-canh.test.ts`): Đáy biển ≤ 90 lệnh / 220 nghìn tam giác; Thư các ≤ 110 / 240 nghìn; Biển mây ≤ 60 / 160 nghìn; Trận pháp ≤ 50 / 80 nghìn; Dung nham ≤ 50 / 120 nghìn; Tiên cảnh giữ 125 / 260 nghìn. Tối đa 3 lớp trong suốt phủ gần kín màn mỗi cõi. Đổi ngân sách phải ghi Ruling vào ledger kèm số đo fps.
- **Cổng hiệu năng:** cõi bật web phải đo `/<route>?fps=1&quality=cinematic`, 1920×1080 DPR 2, RTX 3060: fps trung bình 10 s ≥ 58, cửa sổ 2 s thấp nhất ≥ 55. Không đạt thì giảm base hạt/lớp trong suốt của cõi đó, KHÔNG sửa bảng bậc.
- **Tách "dựng được" khỏi "bật web":** cõi mới vào `realms/registry.ts` + `FILM_READY_REALMS` ngay task dựng, để `xianxiashot`/`xianxiaclip` chụp được. Chỉ vào `IMPLEMENTED_REALMS` ở bước "Bật cõi", CÙNG commit với `public/realms/<id>.webp` (không bao giờ 404).
- **Look theo cõi:** chỉnh màu/bloom/phơi sáng/sóng nhiệt khai trong `RealmLook` của cõi, không sửa hằng toàn cục `GRADE`/`BLOOM_SETTINGS`. Vừa không phá Tiên cảnh, vừa tránh xung đột với nhánh `feat-TIEN-CANH-V2` đang chạm `grade.ts`/`sky.glsl.ts`.
- **Tương phản:** cõi sáng (Biển mây, Dung nham) đạt AA bằng `look.exposure` của cõi trước. Chỉ tăng `.content-scrim` toàn cục khi exposure 0,7 vẫn không đạt.
- Không mô hình/ảnh của reel, không ảnh AI. Mô hình CC0/CC-BY nếu dùng thì ghi `docs/credits-3d.md` + `credits.ts` (mặc định pha 2 dựng thủ tục toàn bộ). Texture chỉ `DataTexture` (atlas phù văn rasterize bằng code).
- Export mới phải có tên trong brief mục 4 TRƯỚC khi ghi code (hook `design-brief.py conform`).

### Quy trình chuẩn dùng lại trong các task cõi

- **V — vòng chỉnh hình (tối đa 5 vòng/task):** chụp GPU `xianxiashot:<cõi>:3`, `:6`, `:9` vào `.devkit/shots/`. Chạy `node C:/Users/admin/ui-shots/tu-tien-look.mjs <ảnh> <khung reel>` (Task 3): in YAVG/SATAVG/HUEMED/YHIGH của ảnh và của ô reel. Mở ảnh cạnh `C:/Users/admin/ref-reel/sheet.jpg`, ghi 3 nhận xét (màu · bố cục · sáng/bloom) + số đo vào ledger. Đạt khi |ΔYAVG| ≤ 18, SATAVG ≥ 0,8 × reel, |ΔHUEMED| ≤ 30 (vòng tròn), YHIGH ≤ 235, CỘNG checklist mắt riêng của cõi. Hết số vòng mà chưa đạt: ghi điểm thiếu vào ledger, báo orchestrator (không tự kéo dài).
- **E — bật cõi `<id>`:**
  - E1 test đỏ: `realm.test.ts` `resolveImplementedRealm(<id>) === <id>`; `poster.test.ts` `posterUrl(<id>) === "/realms/<id>.webp"`; `backdrop-state.test.ts` route của cõi → poster `<id>`; `poster-files.test.ts` (Task 3) tự đòi file tồn tại ≤ 150 KB. Test nào đang dùng `<id>` làm ví dụ "cõi chưa dựng" (vd `pipeline/xianxia-command.test.ts:25` dùng `day-bien`, `registry.test.ts`) đổi sang cõi chưa bật kế tiếp, hoặc chuỗi cõi lạ khi đã bật hết.
  - E2: FAIL → commit test → `test-first.sh record --task TU-TIEN-P2 --label <id>-on -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realm.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts src/components/three/backdrop-state.test.ts pipeline/xianxia-command.test.ts`.
  - E3: thêm `<id>` vào `IMPLEMENTED_REALMS`; `XIANXIA_GPU=1 … xianxiaposter:<id>` → `public/realms/<id>.webp` ≤ 150 KB.
  - E4: PASS. `XIANXIA_GPU=1 … xianxiaclip:<id>:5`, rồi `ffprobe -v error -show_entries stream=width,height,r_frame_rate,nb_frames <mp4>` → 1920×1080, 25/1, 125 khung. Đo cổng hiệu năng bằng `node C:/Users/admin/ui-shots/tu-tien-fps.mjs <route>` (Task 3).
  - E5: commit `feat(ui3d): bật cõi <tên> trên web kèm poster`.

## Review Focus

- Đổi cõi khác nhau: camera không quét qua khoảng trống giữa hai hệ toạ độ; đổi cảnh chỉ khi mây phủ kín → Task 2 test (m).
- Khựng khi tới cõi mới vì shader nhân vật/lớp phủ biên dịch lúc commit (minor pha 1) → Task 2 test (n) `compileAsync(obj, camera, targetScene)`.
- Look (exposure, grade, bloom, veil) đổi đúng lúc commit và sống qua việc dựng lại chuỗi hậu kỳ khi hạ bậc → Task 1 Step 1 (world/post), Task 2 test (o).
- Phượng ẩn ở cõi `cast.phoenix=false` nhưng đường bay vẫn liên tục khi quay về → Task 2 test (p).
- Rò bộ nhớ khi đi vòng 6 cõi → Task 2 test (r) + Task 12 Step 4 (`renderer.info.memory` qua HUD).
- Hạt/lớp trong suốt mỗi cõi theo `particleDensity` + `stillQuality` (`/videos/[id]` tĩnh mờ) → conformance (d) cho mọi cõi.
- `renderAt(t)` thuần theo t ở mọi cõi mới (cá/sứa/than hồng không tích luỹ trạng thái) → conformance (c).
- Poster không 404 ở mọi bước bật dần → bước E + `poster-files.test.ts`.
- Trang lỗi dùng Dung nham mà không kéo `three` vào bundle đầu → Task 11 `static-graph` + `realm-override.ts` thuần.

---

### Task 0: Môi trường worktree

- [ ] `pnpm -C <wt> install --frozen-lockfile` (worktree chưa có `node_modules`). Chép `.env.local` từ repo chính như pha 1 Task 15 Step 0; `git -C <wt> check-ignore .env.local` phải in tên file; KHÔNG commit.
- [ ] Mốc: `pnpm -C <wt> exec vitest run` xanh, `pnpm -C <wt> exec tsc --noEmit` sạch. Chụp `XIANXIA_GPU=1 … xianxiashot:tien-canh:6` → chép thành `.devkit/shots/p2-baseline-tien-canh-t6.jpg` (Task 1 so PSNR). Ghi kích thước chuỗi trả về của `bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts")` (byte) vào ledger làm mốc gói.

### Task 1: Nền móng đa cõi — sổ cõi, `RealmLook`, hậu kỳ theo cõi, bộ test hợp đồng cõi

Không đổi hình Tiên cảnh.

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/registry.ts`, `realms/realm-look.ts`, `realms/particles.ts`, `realms/realm-conformance.test-util.ts`, `realms/web-paths.test-util.ts`
- Modify: `realms/realm-contract.ts` (thêm `look`), `realms/tien-canh.ts` (`look: TIEN_CANH_LOOK`), `realms/tien-canh-atmosphere.ts` (dùng `particles.ts`; `markParticles` cho đèn lồng + hoa đào), `realm.ts` (`FILM_READY_REALMS`), `grade.ts` + `shaders/grade.glsl.ts` (uniform `uHaze`, `uTime`), `post-fx.ts` (`PostChain.setLook`, `setTime`), `world-post.ts` (giữ look hiện tại, áp lại cho chain mới), `world.ts` (mặc định `realmFactory = createRealm`; áp look khi dựng cõi đầu), `entry.ts` (`resolveRealm` theo `FILM_READY_REALMS`, bỏ cảnh báo theo `IMPLEMENTED_REALMS`), `pipeline/xianxia-clip.ts` (clip nhận cõi trong `FILM_READY_REALMS`), `realms/tien-canh-web-paths.test.ts` (dùng util chung)
- Test: `realms/registry.test.ts`, `realms/tien-canh-conformance.test.ts`, `world.test.ts`, `post-fx.test.ts`, `grade.test.ts`, `pipeline/xianxia-clip.test.ts`

**Interfaces:**
- `realm.ts` (không import three): `FILM_READY_REALMS: ReadonlySet<RealmId>` (Task 1 = `{"tien-canh"}`; mỗi task dựng cõi thêm id của mình).
- `realm-look.ts`: `type Rgb = readonly [number, number, number]`; `type GradeSettings = { shadowTint: Rgb; highlightTint: Rgb; contrast: number; saturation: number; vignette: number }`; `type ActorCast = { dragon: boolean; phoenix: boolean }`; `type RealmLook = { veil: Rgb; exposure: number; grade: GradeSettings; bloomStrength: number; haze: number; cast: ActorCast }`; `type PostLook = Pick<RealmLook, "grade" | "bloomStrength" | "haze">`; `TIEN_CANH_LOOK: RealmLook = { veil: [0.62,0.68,0.86], exposure: 1, grade: GRADE, bloomStrength: BLOOM_SETTINGS.strength, haze: 0, cast: { dragon: true, phoenix: true } }` (đúng giá trị đang chạy, nên hình không đổi); `isValidLook(look: RealmLook): boolean` (veil ∈ [0,1]³, exposure ∈ [0,5; 2], bloomStrength ∈ [0; 1,5], haze ∈ [0; 0,01], cast có ≥ 1 true).
- `realm-contract.ts`: `Realm` thêm `readonly look: RealmLook`. Cõi mới (khác Tiên cảnh) có `stationFor(requested)` trả trạm chính cho mọi `requested` (ghi TSDoc).
- `particles.ts` (chuyển từ `tien-canh-atmosphere.ts`, sửa import nơi dùng, không re-export): `type Box = { readonly min: Vec3; readonly max: Vec3 }`, `type Atmosphere`, `visibleCount(base, particleDensity)`; thêm `PARTICLE_BASE_KEY = "particleBase"` và `markParticles(mesh: InstancedMesh, base: number): InstancedMesh` (gắn `userData.particleBase`, để conformance (d) tìm được).
- `registry.ts`: `createRealm: RealmFactory` (tra bảng `id → (opts: { seed: number }) => Realm`; id chưa đăng ký → ném `Error("Cõi chưa dựng: <id>")`); `hasRealm(id: RealmId): boolean`.
- `post-fx.ts`: `PostChain` thêm `setLook(look: PostLook): void` (đặt uniform grade, `bloomPass.strength`, `uHaze`; không dựng lại pass) và `setTime(tSec: number): void` (uniform `uTime` của grade). Chain vẽ thẳng: hai hàm no-op. `world-post.ts` `PostController` thêm `setLook(look: PostLook)`, `setTime(tSec: number)`; chain dựng lại (đổi plan) nhận ngay look/time hiện tại.
- `grade.glsl.ts`: `GRADE_FRAGMENT` thêm `uniform float uHaze; uniform float uTime;`. Lệch UV mẫu `tDiffuse` theo nhiễu × `uHaze` × (1 − vUv.y), tức sóng nhiệt mạnh ở đáy khung. `uHaze = 0` thì UV không đổi. Pass grade chỉ chạy khi `bloomScale ≥ GRADE_MIN_BLOOM_SCALE`, nên bậc thấp mất sóng nhiệt — chấp nhận.
- `realm-conformance.test-util.ts` (chỉ test): `type ConformanceSpec = { id: RealmId; create: (seed: number) => Realm; budget: { calls: number; triangles: number }; webObstacles: readonly string[] }`; `describeRealmConformance(spec: ConformanceSpec): void` sinh các ca (a)–(i) ở Step 1.
- `web-paths.test-util.ts` (chỉ test): chuyển `cameraAt`, `shareOf`, `shareClearOfText` và hằng 1920×1080 / 390×844 từ `tien-canh-web-paths.test.ts`; export `landscapeShare(path, station, obstacles)`, `portraitShare(path, station, obstacles)`, `MIN_SAMPLES_OUTSIDE_CONTENT = 0.7`, `MIN_SAMPLES_IN_FREE_BAND = 0.5`.

- [ ] **Step 1: Test đỏ**:
  - `registry.test.ts`: `createRealm("tien-canh", 3).id === "tien-canh"`; `createRealm("day-bien", 0)` ném "Cõi chưa dựng: day-bien" (mỗi task dựng cõi đổi sang cõi chưa dựng kế tiếp); tập id có factory === `FILM_READY_REALMS`; `IMPLEMENTED_REALMS ⊆ FILM_READY_REALMS`.
  - `describeRealmConformance` cho `tien-canh` (budget 125 / 260 000, obstacle `pagoda`):
    - (a) `scene.background` khác null, không trong suốt.
    - (b) `stationFor` trả bản sao.
    - (c) **thuần theo t**: realm X `update(6)` và realm Y `update(0)`, `update(3.3)`, `update(6)` có mọi `uTime` ShaderMaterial và ma trận instance 0 của mọi `InstancedMesh` bằng nhau (±1e-9). Realm vừa dựng (chưa gọi update) bằng realm sau `update(0)`.
    - (d) cây có ≥ 1 mesh mang `userData.particleBase` (Tiên cảnh: đèn lồng, hoa đào); `setQuality({…FILM_QUALITY, particleDensity: 0.5})` → mọi mesh đó có `count === visibleCount(base, 0.5)`; `setQuality(stillQuality(FILM_QUALITY))` → `visibleCount(base, 0.4)`.
    - (e) ngân sách lệnh vẽ/tam giác.
    - (f) dispose: duyệt cây, spy mọi geometry/material/texture/InstancedMesh → mỗi cái đúng 1 lần.
    - (g) đường bay `web`: rồng và phượng ≥ 0,7 mẫu ngoài cột nội dung, ≥ 0,5 trong dải trống, 0 mẫu trong hộp obstacle; `web-portrait` ≥ 0,7 ngoài tiêu đề/thẻ; rồng và phượng ngược chiều; `film` khác `web`.
    - (h) `isValidLook(realm.look)`.
    - (i) mọi texture trong cây là `DataTexture` (không `CanvasTexture`/ảnh).
  - `world.test.ts` + `post-fx.test.ts` (postChainFactory giả ghi lời gọi): dựng cõi đầu → `chain.setLook` nhận `PostLook` của cõi và `renderer.toneMappingExposure === look.exposure`; `renderAt(t)` gọi `setTime(t)` trên chain; sau `setQuality` C1→C2 (dựng lại chain) chain MỚI nhận `setLook` với look hiện tại trước khung vẽ đầu.
  - `grade.test.ts`: `GRADE_FRAGMENT` khai `uHaze`, `uTime`; `createGradePass().uniforms.uHaze.value === 0`.
  - `pipeline/xianxia-clip.test.ts`: `parseXianxiaClipArg` nhận cõi trong `FILM_READY_REALMS`; thông báo lỗi liệt kê đúng tập này.
- [ ] **Step 2:** `pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia pipeline/xianxia-clip.test.ts` → FAIL. Commit test, `test-first.sh record --task TU-TIEN-P2 --label multi-realm-base -- <lệnh>`.
- [ ] **Step 3:** Viết code. `tien-canh-web-paths.test.ts` chuyển sang util chung, giữ nguyên ngưỡng.
- [ ] **Step 4:** PASS; `tsc --noEmit` sạch. **Hình không đổi:** chụp `xianxiashot:tien-canh:6`, rồi `ffmpeg -i .devkit/shots/p2-baseline-tien-canh-t6.jpg -i .devkit/shots/tien-canh-t6.jpg -lavfi psnr -f null -` → PSNR ≥ 40 dB. Commit `feat(ui3d): sổ cõi và look theo cõi cho thế giới nhiều cõi`.

### Task 2: Chuyển cảnh giữa hai cõi khác nhau

**Files:**
- Modify: `src/lib/scene3d/xianxia/camera-flight.ts`, `world.ts`, `world-actors.ts`, `world-overlay.ts`
- Test: `camera-flight.test.ts`, `world.test.ts`

**Interfaces:**
- `camera-flight.ts`: `CROSS_REALM_REACH = 12` (đơn vị camera lao tới trước, mỗi chặng); `CROSS_CLOUD_GAIN = 1.1`; `crossRealmFlight(from: CameraStation, to: CameraStation, u: number, out?: CameraStation): CameraStation`. Với u < 0,5: `cameraFlight(from, exitOf(from), 2u)`, trong đó exit = from dịch `CROSS_REALM_REACH` theo hướng nhìn và nâng `CLOUD_LIFT`. Với u ≥ 0,5: `cameraFlight(entryOf(to), to, 2u − 1)`, entry = to lùi `CROSS_REALM_REACH` và nâng `CLOUD_LIFT`. Kẹp u. `crossCloudOpacity(u: number): number` = `min(1, CROSS_CLOUD_GAIN · sin(πu))`, phủ kín khi u ∈ [0,364; 0,636] (≈ 0,33 s).
- `world-overlay.ts`: `ScreenOverlay.setColor(color: Rgb): void`.
- `world-actors.ts`: `WorldActors.objects(): readonly Object3D[]` (để compile theo cảnh đích); `WorldActors.setCast(cast: ActorCast): void` (ẩn/hiện `object.visible`; actor ẩn vẫn `update` để đường bay liên tục).
- `world.ts`:
  - `Flight` thêm `crossRealm: boolean` (= `request.realm !== displayed.realm`).
  - `installAfterCompile` chờ `Promise.all([compileAsync(realm.scene, camera), …actors.objects().map((o) => compileAsync(o, camera, realm.scene)), compileAsync(cloud.mesh, camera, realm.scene), compileAsync(dim.mesh, camera, realm.scene)])`. World chưa có actor thì chỉ compile scene.
  - Bay khác cõi: camera = `crossRealmFlight`, mây = `crossCloudOpacity`. `commit` (tại `FLIGHT_COMMIT_PROGRESS = 0.5`) áp look mới: `renderer.toneMappingExposure`, `post.setLook`, `cloud.setColor(look.veil)` (trước commit là veil cõi cũ), `actors.setCast`.
  - Cùng cõi khác trạm: giữ `cameraFlight`/`cloudOpacity` cũ.

- [ ] **Step 1: Test đỏ**:
  - `camera-flight.test.ts`: u=0 → from, u=1 → to (±1e-9). Mọi u < 0,5 cách `from` ≤ `CROSS_REALM_REACH + CLOUD_LIFT + 1`; mọi u ≥ 0,5 cách `to` ≤ cùng ngưỡng, đúng cả khi `to` cách `from` 5 000 đơn vị. Liên tục trong mỗi chặng: hai mẫu u cách 0,01 lệch < 2·`CROSS_REALM_REACH`·0,05. `crossCloudOpacity(0) = 0`, `(1) ≈ 0`, `= 1` với mọi u ∈ [0,37; 0,63].
  - `world.test.ts` (renderer giả + factory giả có `look`; trạm cõi A ở gốc, cõi B ở `[5000,-300,0]`; nhịp 60 Hz):
    - (m) trước commit camera cách trạm A ≤ 30; sau commit cách trạm B ≤ 30; mọi khung trong ±0,1 s quanh commit có độ đục mây ≥ 0,99; khung đầu sau commit vẽ `B.scene`.
    - (n) trước khi promise ra `"applied"`: `compileAsync` được gọi với `(B.scene, camera)`, và với từng `actors.objects()` + mesh mây/tối kèm đối số thứ 3 `B.scene`. Một lời gọi reject → `"failed"`, `onError` 1 lần, B dispose 1 lần, vẫn vẽ A.
    - (o) trước commit: `toneMappingExposure === A.look.exposure`, `setLook` cuối = look A, màu mây = `A.look.veil`; sau commit đều là của B. Sau đó `setQuality` đổi plan → chain mới nhận `setLook` của B.
    - (p) B có `cast.phoenix = false`: trước commit phượng `visible`, sau commit ẩn; quay lại A thì hiện. Đầu phượng giữa hai khung liên tiếp quanh mỗi commit lệch < 2·|speed|/60, kể cả lúc ẩn.
    - (q) cùng cõi khác trạm vẫn dùng đường bay cũ (test (d) pha 1 xanh, `crossRealm = false`).
    - (r) đi vòng A→B→C→D→E→F→A (6 factory giả, chờ hết mỗi chuyến): mỗi cõi cũ dispose đúng 1 lần, cõi đang hiện chưa dispose; `world.dispose()` → cõi cuối, actor, chain mỗi thứ 1 lần.
    - (s) đổi đích giữa chuyến khác cõi (A→B, tới u = 0,3 thì gọi C): B dispose 1 lần (chưa commit); không khung nào vẽ cảnh rỗng; chuyến mới bắt đầu từ tư thế hiện tại; mây không tụt (độ đục khung sau ≥ khung trước − 0,05).
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-P2 --label cross-realm -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/camera-flight.test.ts src/lib/scene3d/xianxia/world.test.ts`.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** PASS; `pnpm -C <wt> exec vitest run src/lib/scene3d src/components/three` xanh. Commit `feat(ui3d): chuyển cảnh giữa hai cõi qua màn mây theo cõi, biên dịch nhân vật trước khi bay`.

### Task 3: Công cụ kiểm chứng — poster/clip theo cõi, HUD đếm lệnh vẽ + bộ nhớ, script đo màu và fps

**Files:**
- Modify: `pipeline/xianxia-clip.ts`, `pipeline/xianxia-command.ts`, `src/lib/scene3d/xianxia/poster.ts`, `src/components/three/debug-flags.ts`, `src/components/three/engine-hud.ts`, `src/components/three/engine.ts` (chỉ nối HUD)
- Create: `src/lib/scene3d/xianxia/poster-files.test.ts`; script ngoài repo `C:/Users/admin/ui-shots/tu-tien-look.mjs`, `C:/Users/admin/ui-shots/tu-tien-fps.mjs`
- Test: `pipeline/xianxia-clip.test.ts`, `pipeline/xianxia-command.test.ts`, `src/components/three/debug-flags.test.ts`, `poster.test.ts`

**Interfaces:**
- `poster.ts`: `POSTER_SHOT_SEC: Readonly<Record<RealmId, number>>` (mặc định 6 mọi cõi; vòng V của từng cõi đổi giá trị của cõi đó).
- `xianxia-clip.ts`: `parseXianxiaPosterArg(arg: string): RealmId[]` (`xianxiaposter` → mọi cõi trong `IMPLEMENTED_REALMS`; `xianxiaposter:<id>` → `[id]`, id phải thuộc `FILM_READY_REALMS`; sai → lỗi kèm cú pháp); `runXianxiaPoster(opts: PosterOptions & { realms: readonly RealmId[] })` chụp mỗi cõi ở `POSTER_SHOT_SEC[id]`.
- `debug-flags.ts`: `type DrawStats = { calls: number; triangles: number; geometries: number; textures: number; programs: number }`; `type RendererInfoLike = { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs: readonly unknown[] | null }`; `readDrawStats(info: RendererInfoLike): DrawStats`; `HudStats` thêm `draw: DrawStats | null`; `formatHud` nối `" · <calls> lệnh vẽ · <k> nghìn tam giác · g/t/p <g>/<t>/<p>"` khi có `draw`.
- `engine.ts`/`engine-hud.ts`: khi `debug.hud` thì `renderer.info.autoReset = false` và `renderer.info.reset()` đầu mỗi khung được vẽ (đếm đủ mọi pass hậu kỳ); HUD đọc `readDrawStats(renderer.info)`. Không bật HUD thì không đụng `info`.
- `tu-tien-look.mjs <ảnh.jpg> <khung 1..12>`: cắt ô reel từ `sheet.jpg` (lưới 4×3; đọc kích thước bằng ffprobe; ô = W/4 × H/3; khung n → cột (n−1) mod 4, hàng ⌊(n−1)/4⌋). Chạy `ffmpeg -v error -i <x> -vf signalstats,metadata=print:file=- -f null -` cho cả hai, in bảng YAVG/SATAVG/HUEMED/YHIGH và ĐẠT/KHÔNG theo ngưỡng của quy trình V.
- `tu-tien-fps.mjs <route> [--seconds 10]`: Chrome headless d3d11 (dùng `LAUNCH` của `tu-tien-shots.mjs`), 1920×1080 DPR 2, mở `<route>?fps=1&quality=cinematic`, gom `dataset.ui3d` mỗi 2 s, in fps trung bình/thấp nhất, `draw`, GPU. SwiftShader → thoát mã 2.

- [ ] **Step 1: Test đỏ**: `parseXianxiaPosterArg("xianxiaposter")` → `["tien-canh"]`; `("xianxiaposter:tien-canh")` → `["tien-canh"]`; `("xianxiaposter:la")` ném lỗi chứa `xianxiaposter[:<cõi>]`; `xianxiaCommand("xianxiaposter:tien-canh")` gọi `runXianxiaPoster` (mock) với `realms: ["tien-canh"]`. `readDrawStats({ render: { calls: 120, triangles: 250000 }, memory: { geometries: 210, textures: 34 }, programs: new Array(58) })` → đúng 5 số; `programs: null` → 0. `formatHud` có `draw` → chứa `"120 lệnh vẽ"` và `"g/t/p 210/34/58"`; `draw: null` → chuỗi pha 1 y nguyên. `poster-files.test.ts`: mỗi id trong `IMPLEMENTED_REALMS` có `public/realms/<id>.webp` tồn tại, ≤ `POSTER_MAX_BYTES`; mọi giá trị `POSTER_SHOT_SEC` ∈ [0; 600].
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-P2 --label verify-tools -- pnpm -C <wt> exec vitest run pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts src/components/three/debug-flags.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts`.
- [ ] **Step 3:** Viết code + 2 script.
- [ ] **Step 4:** PASS. `node C:/Users/admin/ui-shots/tu-tien-look.mjs .devkit/shots/tien-canh-t6.jpg 2` in bảng. Dev server cổng 3100 như pha 1, `node C:/Users/admin/ui-shots/tu-tien-fps.mjs /` in fps + `draw` của Tiên cảnh → ghi mốc vào ledger. Commit `feat(ui3d): poster theo từng cõi, HUD đếm lệnh vẽ và bộ nhớ`.

### Task 4: Đáy biển phần 1 — đáy, vách vực, san hô/rong, mặt nước nhìn từ dưới, tia sáng, trạm + đường bay

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/day-bien.ts`, `realms/day-bien-layout.ts`, `realms/reef.ts`, `shaders/underwater.glsl.ts`
- Modify: `realms/registry.ts`, `realm.ts` (`FILM_READY_REALMS` thêm `day-bien`), `registry.test.ts` (ví dụ chưa dựng → `thu-cac`)
- Test: `realms/day-bien.test.ts` (gọi `describeRealmConformance` + ca riêng), `realms/reef.test.ts`

**Interfaces:**
- `day-bien-layout.ts`: `SURFACE_Y = 40` (mặt nước), `SEABED_Y = 0`; `DAY_BIEN_STATION: CameraStation` (dưới nước, ngước nhẹ lên mặt nước, vách vực một bên như khung 10); `DAY_BIEN_DRAGON_PATH`, `DAY_BIEN_PHOENIX_PATH: FlightPath`; `DAY_BIEN_WEB_ACTOR_PATHS`, `DAY_BIEN_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair`; `DAY_BIEN_FOG = { color: "#0b4a5e", density: 0.012 }`; `DAY_BIEN_LOOK: RealmLook`, khởi điểm: veil `[0.10,0.36,0.46]`, exposure 1, grade `{ shadowTint: [0,0.03,0.05], highlightTint: [0.95,1.05,1.08], contrast: 1.06, saturation: 1.15, vignette: 0.3 }`, bloomStrength 0.45, haze 0, cast `{ dragon: true, phoenix: false }` (xem Quyết định chủ kênh #1).
- `reef.ts`: `SEAWEED_COUNT = 500`; `type CoralSpec = { at: Vec3; kind: "branch" | "fan" | "brain" | "anemone"; scale: number; hue: Rgb }`; `REEF_CORALS: readonly CoralSpec[]`; `type CoralSegment = { from: Vec3; to: Vec3; radius: number }`; `coralBranches(seed: number, spec: CoralSpec): readonly CoralSegment[]` (thuần, có seed); `createReef(opts: { seed: number; time: IUniform<number> }): Group`. San hô gộp geometry theo loại (≤ 6 lệnh vẽ). Rong là `InstancedMesh` dải lắc bằng vertex shader, pha theo instance, `userData.particleBase = SEAWEED_COUNT`.
- `underwater.glsl.ts`: `CAUSTICS_CHUNK` (hàm GLSL `causticAt(vec2 xz, float t)`), `SEABED_VERTEX/FRAGMENT` (cát + đá, caustics, sương theo độ sâu), `SURFACE_BELOW_VERTEX/FRAGMENT` (mặt nước từ dưới: cửa sổ Snell sáng quanh hướng lên, gợn theo `uTime`, ngoài cửa sổ phản xạ tối), `LIGHT_SHAFT_VERTEX/FRAGMENT` (chùm tia cộng màu từ mặt nước, nhiễu theo t), `SEAWEED_VERTEX/FRAGMENT`.
- `day-bien.ts`: `createDayBienRealm(opts: { seed: number }): Realm`. Nền gradient đục (xanh ngọc trên → chàm đáy), `FogExp2` theo `DAY_BIEN_FOG`, đáy + vách vực hai bên (mesh thủ tục, dùng lại `rockTone`), san hô/rong, mặt nước nhìn từ dưới, 6–10 tia sáng (lớp trong suốt, số tia theo `particleDensity`). Đèn: hemisphere lam + directional rọi từ mặt nước.

- [ ] **Step 1: Test đỏ**: `describeRealmConformance({ id: "day-bien", create, budget: { calls: 90, triangles: 220_000 }, webObstacles: ["reef-cliff"] })`. Ca riêng: camera trạm có y < `SURFACE_Y − 4` và ngước lên 5°–25°; chiếu tâm nhóm `reef` qua camera trạm → NDC y ∈ [−0,85; −0,2]; mesh `surface-below` ở y = `SURFACE_Y`, pháp tuyến hướng xuống; đường bay rồng `film` (480 mẫu) luôn dưới `SURFACE_Y − 2` và trên `SEABED_Y + 3`; `coralBranches` tất định, mọi đoạn nằm trong hộp cạnh `spec.scale × 1,5` quanh `at`; nhóm `reef` ≤ 8 lệnh vẽ; `update(t)` đặt `uTime` của rong/tia sáng/đáy = t; số tia sáng hiển thị ở `particleDensity` 0,5 bằng một nửa (làm tròn), tối thiểu 2.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-P2 --label day-bien-1 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/day-bien.test.ts src/lib/scene3d/xianxia/realms/reef.test.ts src/lib/scene3d/xianxia/realms/registry.test.ts`.
- [ ] **Step 3:** Viết code; đăng ký `day-bien` trong registry + `FILM_READY_REALMS`.
- [ ] **Step 4:** PASS. **V** (≤ 3 vòng ở task này, chỉ số so khung 8 và 10). Checklist mắt: tia sáng xiên từ trên; san hô ấm (hồng/cam/tím) ở 1/3 dưới; vách vực tối một bên; không đen bệt; mặt nước sáng gợn ở trên khung; rồng thấy rõ ở t=6. Commit `feat(ui3d): cõi Đáy biển — đáy, vách vực, san hô, mặt nước nhìn từ dưới, tia sáng`.

### Task 5: Đáy biển phần 2 — sứa, đàn cá, bong bóng, caustics, phù du; bật cõi — CHECKPOINT chủ kênh

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/sea-life.ts`, `shaders/sea-life.glsl.ts`
- Modify: `realms/day-bien.ts`, `realms/reef.ts` (vật liệu san hô/đá dùng `withCaustics`), `realm.ts` (bật), `public/realms/day-bien.webp` (sinh bằng lệnh), test của bước E
- Test: `realms/sea-life.test.ts`, `realms/day-bien.test.ts` (thêm)

**Interfaces:**
- `sea-life.ts`: `FISH_SCHOOLS = 3`, `FISH_PER_SCHOOL = 300`, `JELLYFISH_COUNT = 36`, `BUBBLE_COUNT = 400`, `PLANKTON_COUNT = 1500`, `SCHOOL_LAG_SEC = 0.9`.
  - `type FishSchool = { path: FlightPath; count: number; spread: Vec3; seed: number }`; `DAY_BIEN_SCHOOLS: readonly FishSchool[]`; `type FishPose = { position: Vec3; heading: Vec3 }`; `fishPose(school: FishSchool, index: number, tSec: number): FishPose`. Con thứ i đi theo đầu đàn trễ `lag_i = SCHOOL_LAG_SEC · i / count`, cộng lệch cố định `offset_i` (lấy mẫu có seed trong elipxoit `spread`, loại mẫu quá gần nhau) xoay theo khung tiếp tuyến của đường đầu đàn, cộng lắc `0,3·sin(ω_i·t + φ_i)`. Hướng = vi phân số của `position`.
  - `type JellyPose = { position: Vec3; pulse: number }`; `jellyPose(seed: number, index: number, tSec: number): JellyPose`; `JELLY_BOX`, `BUBBLE_BOX`, `PLANKTON_BOX: Box` (`Box` của `realms/particles.ts`); `bubblePosition(seed: number, index: number, tSec: number): Vec3` (nổi 1,5–3 đơn vị/s, chạm mặt thì về đáy hộp).
  - `createSeaLife(opts: { seed: number; time: IUniform<number> }): Atmosphere`. Cá `InstancedMesh` thân ~48 tam giác, vẫy đuôi trong vertex shader theo pha instance; sứa: chuông lathe + xúc tu dải, tự phát sáng vàng–cyan cho bloom; bong bóng/phù du cộng màu; mỗi lớp có `userData.particleBase`.
- `reef.ts`: `withCaustics(params: MeshStandardMaterialParameters, time: IUniform<number>): MeshStandardMaterial` (chèn `CAUSTICS_CHUNK` qua `onBeforeCompile`, theo mẫu `withMoonRim` ở `island-dressing.ts`).
- `sea-life.glsl.ts`: `FISH_VERTEX/FRAGMENT`, `JELLY_VERTEX/FRAGMENT`, `BUBBLE_VERTEX/FRAGMENT`.

- [ ] **Step 1: Test đỏ**: `fishPose` tất định; mỗi con nằm trong `flightPoint(path, t − lag_i)` ± (`spread` + 0,4); `heading` là vector đơn vị, lệch < 0,3 rad so vi phân số; khoảng cách nhỏ nhất giữa hai con cùng đàn tại t ∈ {0; 3; 7,5} ≥ 0,25; index khác cho vị trí khác. `jellyPose`: trong `JELLY_BOX`, `pulse` ∈ [0,1], chu kỳ 2,5–4 s (đổi chiều ≥ 1 lần trong 4 s), biên độ nhấp nhô ≤ 1,5. `bubblePosition`: trong `BUBBLE_BOX`; trong một chu kỳ y tăng đơn điệu rồi về đáy. `createSeaLife().setQuality(particleDensity 0,5)` → mọi lớp `count = visibleCount(base, 0,5)`; hai bản cùng seed cùng t có ma trận instance 0 của cá/sứa bằng nhau. `withCaustics`: gọi `onBeforeCompile` với shader giả → fragment chứa `causticAt(`, uniform thời gian là đúng object `time` truyền vào. Conformance `day-bien` vẫn xanh (ngân sách tính cả sinh vật).
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-P2 --label day-bien-2 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/sea-life.test.ts src/lib/scene3d/xianxia/realms/day-bien.test.ts`.
- [ ] **Step 3:** Viết code, gắn vào realm.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, nhìn khung 7–10, chỉ số so khung 8 và 10). Checklist: ≥ 5 con sứa phát sáng trong khung; ≥ 1 đàn cá thành hình; caustics thấy trên đáy; bong bóng; rồng lượn qua (trong 3 khung t=3/6/9, ít nhất 2 khung thấy rõ đầu rồng); bảng màu xanh ngọc–chàm có điểm ấm ở san hô. Chỉnh `POSTER_SHOT_SEC["day-bien"]` sang giây đẹp nhất.
- [ ] **Step 5: Bật cõi (E)** cho `day-bien`. Đo fps `/videos` (cổng hiệu năng) và `/videos/<id>` (tĩnh mờ: hạt ×0,4, lớp tối 0,35).
- [ ] **Step 6: CHECKPOINT chủ kênh:** gửi `day-bien-t3/t6/t9.jpg`, ảnh web `/videos` 1920×1080 (`tu-tien-shots.mjs`, `PREFIX=p2-day-bien`), clip `xianxia-day-bien-5s.mp4`, video 6 s chuyển `/` → `/videos` → `/` (script Task 12 Step 2, chạy sớm với 2 cõi). Ghi phản hồi thành Ruling. CHỈ sang Task 6 khi chủ kênh duyệt; góp ý chung (cá, mây chuyển cảnh, look) áp cho các cõi sau.

### Task 6: Thư các phần 1 — đảo bay, thư các, thác đổ vào biển mây

**Files:**
- Create: `realms/thu-cac.ts`, `realms/thu-cac-layout.ts`, `realms/library-pavilion.ts`, `realms/cloud-sea.ts`, `shaders/cloud-sea.glsl.ts`
- Modify: `realms/tien-canh-vista.ts` (`createFloatingIslands(seed, time, specs = SKY_ISLANDS)` — thêm tham số, mặc định giữ hình Tiên cảnh), `registry.ts`, `realm.ts` (`FILM_READY_REALMS`)
- Test: `realms/thu-cac.test.ts`, `realms/cloud-sea.test.ts`, `realms/library-pavilion.test.ts`

**Interfaces:**
- `cloud-sea.ts` (dùng chung Thư các + Biển mây): `type CloudSeaOptions = { seed: number; y: number; size: number; layers: number; layerGap: number; top: Rgb; bottom: Rgb; sunDirection: Vec3; time: IUniform<number> }`; `type CloudSea = { readonly group: Group; setDensity(particleDensity: number): void }`; `createCloudSea(opts: CloudSeaOptions): CloudSea` (các mặt phẳng fbm trôi theo t, mép sáng phía mặt trời, tan theo khoảng cách); `cloudLayersVisible(layers: number, particleDensity: number): number` (= `max(1, round(layers × density))`); `CLOUD_SEA_VERTEX/FRAGMENT`.
- `library-pavilion.ts`: `createLibraryPavilion(opts: { seed: number; time: IUniform<number> }): Group`. Điện hai tầng mái rộng, dùng lại `roofGeometry` (`pagoda-roof.ts`), `buildPillars`/`buildRailings`/`buildGoldTrim`/`createTileTexture` (`pagoda-details.ts`), cửa sổ sáng `WINDOW_*`, biển hiệu. Tên nhóm `library-pavilion`.
- `thu-cac-layout.ts`: `THU_CAC_ISLANDS: readonly IslandSpec[]` (đảo chính mang thư các + 4–6 đảo phụ có thác); `CLOUD_SEA_Y = -40`; `type Bridge = { from: Vec3; to: Vec3; sag: number }`; `THU_CAC_BRIDGES: readonly Bridge[]`; `THU_CAC_STATION`; `THU_CAC_DRAGON_PATH`, `THU_CAC_PHOENIX_PATH`, `THU_CAC_WEB_ACTOR_PATHS`, `THU_CAC_WEB_PORTRAIT_ACTOR_PATHS`; `THU_CAC_LOOK` (khởi điểm veil `[0.70,0.74,0.86]`, grade = `GRADE`, bloomStrength 0.36, cast cả hai).
- `thu-cac.ts`: `createThuCacRealm(opts: { seed: number }): Realm`. Trời đêm chàm–tím có trăng (dùng lại `SKY_*`/`MOON_*`, hướng trăng riêng), đảo bay (`createFloatingIslands(seed, time, THU_CAC_ISLANDS)` + `createIslandDressing`), thư các trên đảo chính, thác (`WATERFALL_*`) đổ xuống biển mây, cầu treo, biển mây 3 lớp.

- [ ] **Step 1: Test đỏ**: conformance (budget 110 / 240 000, obstacle `library-pavilion`). Riêng: tâm `library-pavilion` qua camera trạm → |NDC x| ∈ [0,2; 0,45], y ∈ [−0,5; 0,4]; mỗi thác có đáy ≤ `CLOUD_SEA_Y + 2` (đổ vào mây) và đỉnh ở mép một đảo; mỗi cầu treo nối đúng hai đảo (đầu mút cách mặt đảo ≤ 1); `cloudLayersVisible(3, 0.5) === 2`, `(3, 0.1) === 1`; các lớp `createCloudSea` cách nhau `layerGap`, `renderOrder` tăng dần; `createFloatingIslands(seed, time)` không tham số thứ 3 cho ra cây y hệt trước (số mesh + tổng số đỉnh bằng nhau), tức Tiên cảnh không đổi.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label thu-cac-1 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/thu-cac.test.ts src/lib/scene3d/xianxia/realms/cloud-sea.test.ts src/lib/scene3d/xianxia/realms/library-pavilion.test.ts src/lib/scene3d/xianxia/realms/tien-canh.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 3 vòng, so khung 3–4). Checklist: thư các rõ mái cong + đèn ấm; ≥ 3 thác đổ xuống mây; biển mây có khối và mép sáng (không mảng xám phẳng); đảo có chiều sâu. Commit `feat(ui3d): cõi Thư các — đảo bay, thư các, thác đổ vào biển mây`.

### Task 7: Thư các phần 2 — cuộn giấy trôi, ánh chữ phù văn; bật cõi

**Files:**
- Create: `realms/rune-atlas.ts` (dùng chung Thư các + Trận pháp), `realms/thu-cac-atmosphere.ts`, `shaders/glyph.glsl.ts`
- Modify: `realms/thu-cac.ts`, `realm.ts` (bật), `public/realms/thu-cac.webp`, test bước E
- Test: `realms/rune-atlas.test.ts`, `realms/thu-cac-atmosphere.test.ts`

**Interfaces:**
- `rune-atlas.ts`: `RUNE_ATLAS = { cells: 8, cellPx: 64 }` (512×512, 64 chữ); `type RuneStroke = { from: readonly [number, number]; to: readonly [number, number]; bend: number; width: number }` (toạ độ chuẩn hoá trong ô); `runeStrokes(seed: number, glyph: number): readonly RuneStroke[]`; `createRuneAtlas(seed: number): DataTexture` (rasterize theo khoảng cách tới nét, khử răng cưa, RGBA8, mipmap); `runeCellUv(glyph: number): readonly [number, number, number, number]`.
- `thu-cac-atmosphere.ts`: `SCROLL_COUNT = 60`, `GLYPH_COUNT = 900`, `SCROLL_BOX`, `GLYPH_BOX: Box`; `type ScrollPose = { position: Vec3; spin: number; unroll: number }`; `scrollPose(seed: number, index: number, tSec: number): ScrollPose`; `glyphPosition(seed: number, index: number, tSec: number): Vec3` (xoắn ốc chậm đi lên quanh thư các, quay vòng trong hộp); `createThuCacAtmosphere(opts: { seed: number; time: IUniform<number> }): Atmosphere` (cuộn giấy `InstancedMesh`; ánh chữ vàng cộng màu, mỗi instance một ô atlas; bụi nước chân thác); `GLYPH_VERTEX/FRAGMENT`.

- [ ] **Step 1: Test đỏ**: `runeStrokes` tất định, mỗi chữ 3–7 nét, mọi đầu mút ∈ [0,1; 0,9]². `createRuneAtlas(7)` 512×512; độ phủ mỗi ô 4–40%; ô 0 và ô 1 khác nhau > 10% điểm ảnh; hai lần dựng cùng seed giống hệt từng byte. `runeCellUv(9)` = ô cột 1 hàng 1. `scrollPose`/`glyphPosition` luôn trong hộp, tất định; `unroll` ∈ [0,1]; `glyphPosition` trong một chu kỳ y tăng. `setQuality` đặt `count = visibleCount`. Conformance `thu-cac` vẫn xanh (ngân sách tính cả khí quyển).
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label thu-cac-2 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/rune-atlas.test.ts src/lib/scene3d/xianxia/realms/thu-cac-atmosphere.test.ts src/lib/scene3d/xianxia/realms/thu-cac.test.ts`.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 3). Checklist: chữ vàng trôi đọc được là "chữ", không phải hạt lấp lánh ngẫu nhiên (anti-goal spec); cuộn giấy mở/cuộn; thấy cả rồng lẫn phượng. Chỉnh `POSTER_SHOT_SEC["thu-cac"]`.
- [ ] **Step 5: Bật cõi (E)** cho `thu-cac`; đo fps `/series`, `/chapters`, `/lich-su`. Commit.

### Task 8: Biển mây — đỉnh núi, bình minh tím, biển mây, phượng bay vòng; bật cõi

**Files:**
- Create: `realms/bien-may.ts`, `realms/bien-may-layout.ts`, `realms/peak.ts`, `shaders/dawn-sky.glsl.ts`
- Modify: `realms/tien-canh-effects.ts` (`type RayStyle = { color: Rgb; spread: number }`; `createMoonRays(direction, time, style?: RayStyle)` — tham số tuỳ chọn, mặc định giữ hình Tiên cảnh), `registry.ts`, `realm.ts`, `public/realms/bien-may.webp`, test bước E
- Test: `realms/bien-may.test.ts`, `realms/peak.test.ts`, `realms/tien-canh-effects.test.ts`

**Interfaces:**
- `peak.ts`: `type PeakSpec = { seed: number; height: number; radius: number; ridges: number }`; `peakHeight(spec: PeakSpec, x: number, z: number): number` (thuần, đỉnh nhọn có sống núi); `createPeak(spec: PeakSpec): Group` — núi chính + 2–3 đỉnh phụ, `rockTone` + viền sáng bình minh, sương đọng sườn đón nắng, một đình nhỏ trên đỉnh (`createPagoda({ detail: "far" })` thu nhỏ). Tên nhóm `peak`.
- `bien-may-layout.ts`: `BIEN_MAY_SUN_DIRECTION: Vec3` (thấp, sát chân trời); `BIEN_MAY_STATION`; `BIEN_MAY_DRAGON_PATH`, `BIEN_MAY_PHOENIX_PATH` (vòng quanh đỉnh); `BIEN_MAY_WEB_ACTOR_PATHS`, `BIEN_MAY_WEB_PORTRAIT_ACTOR_PATHS` (phượng là nhân vật chính, rồng xa hơn trong mây); `BIEN_MAY_LOOK` (khởi điểm veil `[0.86,0.74,0.86]`, exposure 0.9, highlightTint `[1.1,1.0,0.92]`, bloomStrength 0.3, cast cả hai).
- `dawn-sky.glsl.ts`: `DAWN_SKY_VERTEX/FRAGMENT` (gradient tím than → hồng → vàng sát chân trời; đĩa + quầng mặt trời theo `uSunDir`; vài vệt mây ti).
- `bien-may.ts`: `createBienMayRealm(opts: { seed: number }): Realm` — trời bình minh, đỉnh núi, biển mây (`createCloudSea`, 3 lớp, mép sáng phía mặt trời), tia nắng (`createMoonRays` với style vàng hồng), dãy núi xa (`createMountainRing` màu bình minh).

- [ ] **Step 1: Test đỏ**: conformance (budget 60 / 160 000, obstacle `peak`). Riêng: tâm `peak` qua camera trạm → |NDC x| ∈ [0,2; 0,5]; điểm mặt trời (camera + `BIEN_MAY_SUN_DIRECTION` × 400) nằm trong khung; mặt biển mây thấp hơn camera và thấp hơn 60% chiều cao đỉnh; đường bay phượng `film` (480 mẫu) vòng quanh trục đỉnh với khoảng cách ngang tới trục ∈ [0,8R; 1,2R] (R = bán kính quỹ đạo) và không xuyên núi (`peakHeight(x, z) < y − 2`); `peakHeight` tất định, điểm cao nhất ở tâm ±2; `createMoonRays(dir, time)` không style → material/uniform như trước (Tiên cảnh không đổi).
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label bien-may -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/bien-may.test.ts src/lib/scene3d/xianxia/realms/peak.test.ts src/lib/scene3d/xianxia/realms/tien-canh-effects.test.ts src/lib/scene3d/xianxia/realms/tien-canh.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 5). Checklist: tím bình minh rõ (không xám); đỉnh núi nổi khối, có viền nắng; biển mây cuộn có chiều sâu; phượng vòng quanh đỉnh để lại vệt lửa. Chỉnh `POSTER_SHOT_SEC["bien-may"]`.
- [ ] **Step 5: Bật cõi (E)** cho `bien-may`; đo fps `/studio/analytics`. Đo sớm tương phản `/studio/analytics` bằng `tu-tien-contrast.mjs` (cõi sáng nhất): < 4,5 thì giảm `look.exposure` trước. Commit.

### Task 9: Trận pháp — nền sao, vòng phù văn xoay, cột sáng; bật cõi

**Files:**
- Create: `realms/tran-phap.ts`, `realms/tran-phap-layout.ts`, `realms/formation.ts`, `realms/starfield.ts`, `shaders/formation.glsl.ts`
- Modify: `realms/tien-canh-atmosphere.ts` (chuyển `createStars` sang `starfield.ts`, hành vi y hệt), `registry.ts`, `realm.ts`, `public/realms/tran-phap.webp`, test bước E
- Test: `realms/tran-phap.test.ts`, `realms/formation.test.ts`, `realms/starfield.test.ts`

**Interfaces:**
- `starfield.ts`: `createStarfield(opts: { seed: number; count: number; radius: number; minElevation: number; time: IUniform<number> }): Points` (tách từ `createStars`; Tiên cảnh gọi với `STAR_COUNT`, 400, 0.05).
- `formation.ts`: `type FormationRing = { radius: number; width: number; speed: number; glyphs: number; color: Rgb }`; `FORMATION_RINGS: readonly FormationRing[]` (4 vòng); `formationAngle(ring: FormationRing, tSec: number): number` (= speed·t); `SIGIL_COUNT = 24`; `sigilPose(seed: number, index: number, tSec: number): { position: Vec3; angle: number }`; `createFormation(opts: { seed: number; time: IUniform<number>; atlas: DataTexture }): Atmosphere` — vòng phẳng nghiêng, UV cực lấy ô của `createRuneAtlas`, nhịp sáng; cột sáng dọc ở các nút; ấn phù văn lơ lửng. `formation.glsl.ts`: `FORMATION_VERTEX/FRAGMENT`, `NEBULA_SKY_VERTEX/FRAGMENT`.
- `tran-phap-layout.ts`: `TRAN_PHAP_STATION` (cao, nhìn xiên xuống tâm trận); `TRAN_PHAP_DRAGON_PATH`, `TRAN_PHAP_PHOENIX_PATH`, `TRAN_PHAP_WEB_ACTOR_PATHS`, `TRAN_PHAP_WEB_PORTRAIT_ACTOR_PATHS`; `TRAN_PHAP_LOOK` (khởi điểm veil `[0.30,0.26,0.55]`, shadowTint `[0.01,0.01,0.03]`, bloomStrength 0.5, cast cả hai).
- `tran-phap.ts`: `createTranPhapRealm(opts: { seed: number }): Realm` — nền sao + tinh vân (shader trời riêng, tông chàm–tím), bệ đá tròn, trận pháp, cột sáng.

- [ ] **Step 1: Test đỏ**: conformance (budget 50 / 80 000, obstacle `formation`). Riêng: bán kính vòng tăng dần; hai vòng kề nhau ngược chiều; |speed| ≤ 0,12 rad/s; sau `update(t)` góc quay mesh vòng k = `formationAngle(ring_k, t)` (±1e-9); tâm trận qua camera trạm → |NDC x| ≤ 0,3, y ∈ [−0,7; −0,1]; `sigilPose` tất định, trong hộp. `starfield.test.ts`: chốt snapshot vị trí 5 sao đầu từ code CŨ ở Step 1 (trước khi tách), `createStarfield` cùng tham số cho đúng mảng đó; conformance Tiên cảnh vẫn xanh.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label tran-phap -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/tran-phap.test.ts src/lib/scene3d/xianxia/realms/formation.test.ts src/lib/scene3d/xianxia/realms/starfield.test.ts src/lib/scene3d/xianxia/realms/tien-canh-conformance.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng; chỉ số so khung 2 cho độ tối/bão hoà). Checklist: vòng phù văn đọc được là chữ, xoay chậm ngược chiều nhau; sáng vàng–lam có bloom; nền sao sâu, không đen bệt; bố cục điện ảnh, không phải hạt ngẫu nhiên. Chỉnh `POSTER_SHOT_SEC["tran-phap"]`.
- [ ] **Step 5: Bật cõi (E)** cho `tran-phap`; đo fps `/studio`, `/settings`, `/usage`, `/trends`. Commit.

### Task 10: Dung nham — biển dung nham nứt, than hồng, khói, sóng nhiệt

**Files:**
- Create: `realms/dung-nham.ts`, `realms/dung-nham-layout.ts`, `realms/lava.ts`, `shaders/lava.glsl.ts`
- Modify: `registry.ts`, `realm.ts` (`FILM_READY_REALMS`; bật web ở Task 11)
- Test: `realms/dung-nham.test.ts`, `realms/lava.test.ts`

**Interfaces:**
- `lava.ts`: `LAVA_SETTINGS = { cellScale: number; flowSpeed: number; crackWidth: number; glow: number }`; `EMBER_COUNT = 1200`, `SMOKE_PUFFS = 40`, `EMBER_BOX`, `SMOKE_BOX: Box`; `type EmberPose = { position: Vec3; life: number }`; `emberPose(seed: number, index: number, tSec: number): EmberPose` (bay lên xoáy nhẹ, `life` 0→1 rồi sinh lại ở mặt dung nham); `createLavaSea(opts: { size: number; time: IUniform<number> }): Mesh` (shader voronoi trôi: vỏ nguội đen–nâu, khe nứt cam–vàng tự phát sáng > 1 cho bloom, khe sáng/tối theo nhiễu chậm); `createEmbers(opts: { seed: number; time: IUniform<number> }): Atmosphere` (than hồng cộng màu + khói tối).
- `lava.glsl.ts`: `LAVA_VERTEX/FRAGMENT`, `EMBER_VERTEX/FRAGMENT`, `SMOKE_VERTEX/FRAGMENT`.
- `dung-nham-layout.ts`: `DUNG_NHAM_STATION` (cao, chúc xuống ≥ 35° như khung 11–12); `DUNG_NHAM_DRAGON_PATH`, `DUNG_NHAM_PHOENIX_PATH`, `DUNG_NHAM_WEB_ACTOR_PATHS`, `DUNG_NHAM_WEB_PORTRAIT_ACTOR_PATHS` (rồng lao về phía camera như khung 11–12, phượng vòng phía trên); `DUNG_NHAM_LOOK` (khởi điểm veil `[0.45,0.16,0.08]`, exposure 0.95, shadowTint `[0.03,0.005,0]`, highlightTint `[1.1,0.95,0.85]`, saturation 1.2, bloomStrength 0.5, haze 0.0025, cast cả hai).
- `dung-nham.ts`: `createDungNhamRealm(opts: { seed: number }): Realm` — biển dung nham, đảo cột đá bazan (`InstancedMesh` lăng trụ lục giác, tên `basalt`), núi lửa xa in bóng, đèn điểm cam từ dưới, than hồng + khói.

- [ ] **Step 1: Test đỏ**: conformance (budget 50 / 120 000, obstacle `basalt`). Riêng: góc chúc camera trạm ≥ 35°; lưới 9×9 tia NDC từ camera trạm cắt mặt dung nham (y = 0) trong phạm vi mesh ≥ 70% số tia; `emberPose` tất định, trong `EMBER_BOX`, `life` ∈ [0,1], trong một đời y tăng; `update(t)` đặt `uTime` mặt dung nham = t; `look.haze > 0` và `isValidLook`.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label dung-nham -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/dung-nham.test.ts src/lib/scene3d/xianxia/realms/lava.test.ts src/lib/scene3d/xianxia/realms/registry.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 11–12). Checklist: mạng nứt cam–vàng phủ phần lớn khung trên nền vỏ tối (đỏ chủ đạo như reel); than hồng bay lên; sóng nhiệt thấy ở nửa dưới (chỉ C0/C1); rồng nổi bật trên nền đỏ; không cháy trắng diện rộng. Xuất thêm `xianxiaclip:dung-nham:5` để xem chuyển động. Commit `feat(ui3d): cõi Dung nham — biển dung nham nứt, than hồng, sóng nhiệt`.

### Task 11: Trang lỗi dùng cõi Dung nham; bật cõi

Ghi đè cõi không kéo `three` vào bundle đầu.

**Files:**
- Create: `src/components/three/realm-override.ts`, `src/components/three/use-realm-override.ts`
- Modify: `src/components/three/backdrop-state.ts`, `src/components/three/ambient-root.tsx`, `src/app/error.tsx`, `realm.ts` (bật `dung-nham`), `public/realms/dung-nham.webp`, test bước E
- Test: `src/components/three/realm-override.test.ts`, `backdrop-state.test.ts`, `static-graph.test.ts`

**Interfaces:**
- `realm-override.ts` (không import three/React): `pushRealmOverride(realm: RealmId): () => void` (trả hàm gỡ; gỡ lần 2 vô hại); `currentRealmOverride(): RealmId | null` (lần đẩy còn sống mới nhất thắng); `subscribeRealmOverride(listener: () => void): () => void`.
- `use-realm-override.ts` (`"use client"`): `useRealmOverride(realm: RealmId): void` (đẩy trong `useEffect`, gỡ khi unmount, vd sau khi bấm "Thử lại").
- `backdrop-state.ts`: `effectiveRealmChoice(pathname: string, override: RealmId | null): RealmChoice` (`override` → `{ realm: override, still: false }`, không thì `realmForPath`); `BackdropInput` thêm `override: RealmId | null`; poster theo `effectiveRealmChoice`.
- `ambient-root.tsx`: `useSyncExternalStore(subscribeRealmOverride, currentRealmOverride, () => null)`; gọi `setRealm(effectiveRealmChoice(pathname, override))` khi pathname HOẶC override đổi; `currentRealm` của `launchEngine` dùng cùng hàm; `FallbackPoster` giữ theo pathname. `error.tsx`: gọi `useRealmOverride("dung-nham")`, giao diện thẻ giữ nguyên.

- [ ] **Step 1: Test đỏ**: store — chưa đẩy → null; đẩy `dung-nham` → `"dung-nham"` và listener được gọi 1 lần; hai lần đẩy lồng (A rồi B) → B; gỡ B → A; gỡ A → null; gỡ lặp không đổi gì và không gọi listener thừa; huỷ đăng ký thì listener không còn được gọi. `effectiveRealmChoice("/videos/42", null)` → `{ realm: "day-bien", still: true }`; `("/videos/42", "dung-nham")` → `{ realm: "dung-nham", still: false }`. `backdropView({ …, override: "dung-nham" })` → poster `/realms/dung-nham.webp`. `static-graph.test.ts`: `staticBundleInputs` của `src/components/three/realm-override.ts`, `src/components/three/use-realm-override.ts`, `src/app/error.tsx` không chứa `node_modules/three/` hay `src/lib/scene3d/xianxia/world`. Kèm bước E cho `dung-nham`.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label error-realm -- pnpm -C <wt> exec vitest run src/components/three src/lib/scene3d/xianxia/realm.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts`.
- [ ] **Step 3:** Đọc `node_modules/next/dist/docs/` phần `error.js` và client component trước khi sửa `.tsx`. Viết code; chạy `xianxiaposter:dung-nham`; thêm vào `IMPLEMENTED_REALMS`.
- [ ] **Step 4:** PASS; `tsc --noEmit`, eslint file đổi. Tìm một route thật ném lỗi để mở `error.tsx` trên dev server (vd `/videos/<id không tồn tại>`). App trả notFound thay vì ném thì ghi BLOCKED cho ảnh web trang lỗi, dựa vào test + ảnh phim. Có trang lỗi thì chụp 1920×1080 và đo fps. Commit `feat(ui3d): trang lỗi dùng cõi Dung nham`.

### Task 12: Kiểm chứng web toàn bộ + devkit verify

**Files:** chỉ sửa code khi phát hiện lỗi (mỗi lỗi: test đỏ → sửa, nhãn `p2-fix-<n>`). Script ngoài repo: mở rộng `C:/Users/admin/ui-shots/tu-tien-shots.mjs` (danh sách route), thêm `C:/Users/admin/ui-shots/tu-tien-cycle.mjs`.

- [ ] **Step 1: Ảnh theo route** (Chrome headless + d3d11, `?fps=1&quality=cinematic`, dev server 3100): `/`, `/videos`, `/videos/<id thật>`, `/series`, `/chapters`, `/lich-su`, `/studio/analytics`, `/studio`, `/settings`, `/usage`, `/trends`, trang lỗi (nếu mở được) ở 1920×1080 DPR 2 (chính) và 1280×800; 390×844 không cờ. Mỗi ảnh kèm `<ảnh>.json` (`dataset.ui3d`: tier, GPU, fps, `draw`). SwiftShader → DỪNG. Mở xem từng ảnh: đúng cõi theo route; rồng/phượng theo `cast`; không bay sau thẻ ở 1920 và 390.
- [ ] **Step 2: Chuyển cảnh khác cõi**: `recordVideo` 12 s, bấm Hôm nay → Video → Truyện → Kênh → Thêm → Hôm nay. Trích khung (`ffmpeg -vf signalstats`): không khung nào YAVG < 8 (màn đen); quanh mỗi lần đổi cõi là mây màu veil của cõi; rồng bay liên tục. Cài bộ ghi `requestAnimationFrame` trong trang lúc bấm tab: khoảng cách khung lớn nhất trong 1,5 s sau bấm ≤ 50 ms (không khựng vì compile).
- [ ] **Step 3: Fps từng cõi**: `tu-tien-fps.mjs` cho 1 route mỗi cõi (`/`, `/videos`, `/series`, `/studio/analytics`, `/studio`, trang lỗi): trung bình ≥ 58, cửa sổ thấp nhất ≥ 55. `/?fps=1` (governor bật) 20 s, ghi tier cuối. Mô phỏng di động (CPU 4×, 390) qua 3 cõi: không treo, governor hạ bậc. Bảng số vào ledger.
- [ ] **Step 4: Bộ nhớ qua vòng cõi**: `tu-tien-cycle.mjs` đi 6 cõi × 2 vòng (chờ mỗi chuyến xong + 3 s), đọc `draw.geometries/textures/programs` khi đứng ở `/` lần 1 và lần 3: lần 3 ≤ lần 1 × 1,05 + 2 với mỗi chỉ số. Vượt → test đỏ ở lib (dispose thiếu) rồi sửa.
- [ ] **Step 5: Tương phản**: `tu-tien-contrast.mjs` cho `/`, `/videos`, `/series`, `/studio/analytics`, `/studio` (+ trang lỗi): mọi chữ 14–16px trong `.glass` ≥ 4,5:1. Không đạt → giảm `look.exposure` của cõi đó (test đỏ trên giá trị look trước), rồi mới tới `.content-scrim`.
- [ ] **Step 6: Reduced-motion**: `emulateMedia({ reducedMotion: "reduce" })` từng route → poster `/realms/<cõi>.webp` đúng cõi, HTTP 200; trang lỗi → `dung-nham.webp`.
- [ ] **Step 7: Gói**: so kích thước `bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts")` với mốc Task 0: tăng ≤ 250 KB (minified). Vượt → ghi Ruling, xét tách chunk theo cõi (xem Quyết định D3 trong brief).
- [ ] **Step 8: Gates**: `pnpm -C <wt> exec vitest run` toàn bộ, `tsc --noEmit`, eslint file đổi, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/verification.sh --root <wt> ui-shots --start "ADMIN_USER=local ADMIN_PASSWORD=localpass pnpm exec next dev -p 3100" --url http://localhost:3100 --paths "/,/videos,/series,/studio/analytics,/studio"` (BLOCKED thì ghi lý do, không coi là PASS), `verify.sh large` (Windows: `MATON_AGY_BIN=` như pha 1). Cập nhật `docs/credits-3d.md` (ghi "pha 2 dựng thủ tục toàn bộ" nếu không thêm mô hình). Orchestrator ghi module doc brain mới `features/nen-3d-tu-tien.md` (bảng cõi, `RealmLook`, quy trình bật cõi, ngân sách vẽ). Commit sửa lỗi (nếu có).

---

## Giả định

- Cõi mới chỉ có MỘT trạm (trạm chính); `stationFor(requested)` trả trạm chính với mọi `requested`. Trạm phụ cho phim sau này thêm bằng bảng trạm riêng của cõi, không đổi hợp đồng. `TIEN_CANH_STATIONS` các khoá khác vẫn giữ cho `XIANXIA_STATION` khi chụp phim Tiên cảnh.
- Đàn cá không né rồng: rồng chạy theo `PathMix` (trạng thái của world), cõi không biết vị trí đó. Né thật cần cõi đọc vị trí actor, phá ranh giới realm/actor; để sau nếu chủ kênh muốn.
- Sóng nhiệt nằm trong pass grade nên chỉ có ở bậc C0/C1; ambient/điện thoại không có sóng nhiệt.
- `day-bien` mặc định không hiện phượng (lửa dưới nước sai vật lý); spec G3 chỉ đòi ≥ 1 nhân vật mỗi cõi. Chờ chủ kênh chốt (Quyết định #1).
- Ngưỡng màu của `tu-tien-look.mjs` là sàn tự động; quyết định cuối là mắt chủ kênh (Ruling 17: "giống reel").
- Một nhánh, merge một lần sau Task 12 (trừ khi chủ kênh chọn merge sớm sau checkpoint Task 5 — Quyết định #3).

## Quyết định cần chủ kênh (mặc định để làm tiếp nếu chưa trả lời)

1. **Phượng ở Đáy biển:** mặc định ẩn (chỉ rồng lượn, như reel khung 7–10). Phương án khác: phượng bay trên mặt nước, nhìn mờ qua cửa sổ Snell (khó hơn, tốn thêm một vòng chỉnh hình).
2. **Trang 404:** mặc định KHÔNG dùng Dung nham (route lạ vẫn về Trận pháp như pha 1); chỉ `error.tsx` dùng Dung nham. Muốn 404 cũng đỏ thì thêm `src/app/not-found.tsx` gọi `useRealmOverride("dung-nham")`.
3. **Merge:** mặc định một nhánh, merge sau Task 12. Phương án khác: merge sớm sau checkpoint Task 5 (web có Đáy biển ngay), các cõi sau merge theo cặp.
4. **Thứ tự với `feat-TIEN-CANH-V2`** (cùng chạm `grade.ts`, `world-overlay.ts`, `sky.glsl.ts`): đề xuất merge TIEN-CANH-V2 trước Task 1 của pha 2, hoặc pha 2 rebase sau Task 2 — tránh sửa song song uniform của pass grade.

## Quyết định chủ kênh giao agent ("tùy m full là dc", 13/12/2026)
1. Phượng hoàng ẩn ở Đáy biển (chỉ rồng bơi, như reel khung 7–10).
2. 404 giữ Trận pháp; chỉ error.tsx dùng Dung nham.
3. Merge sớm ngay sau checkpoint Đáy biển (Task 5) được chủ kênh duyệt; phần còn lại merge sau Task 12.
4. Merge feat-TIEN-CANH-V2 vào main TRƯỚC Task 1; nhánh này merge main sau đó rồi mới làm Task 1.
