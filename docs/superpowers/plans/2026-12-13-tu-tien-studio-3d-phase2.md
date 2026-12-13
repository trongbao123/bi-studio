# Studio tu tiên 3D — Pha 2 Implementation Plan (5 cõi còn lại) — bản 2 sau plan review

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng 5 cõi còn lại (Đáy biển, Thư các, Biển mây, Trận pháp, Dung nham) theo hợp đồng `Realm` của pha 1. Mỗi cõi có trạm camera, đường bay rồng/phượng cho 3 bố cục (`film`, `web`, `web-portrait`), poster, clip phim, test và vòng chỉnh hình so `sheet.jpg`. Chuyển cảnh giữa hai cõi khác nhau bay XUYÊN QUA MÂY 3D THẬT (không còn lớp phủ màn hình). Bật từng cõi trong `IMPLEMENTED_REALMS`. Cổng hiệu năng: fps trung bình ≥ 58 mỗi cõi trên RTX 3060.

**Architecture:** Giữ kiến trúc pha 1 (lib thuần `src/lib/scene3d/xianxia/`, web mỏng `src/components/three/`, pipeline `xianxia*`). Thêm:
1. Sổ cõi `realms/registry.ts` (id → factory), thay mặc định cứng `createTienCanhRealm` trong `world.ts`.
2. `RealmLook` trên `Realm`: màu mây, hướng đèn chính, phơi sáng, chỉnh màu, bloom, sóng nhiệt, nhân vật nào hiện. Nội suy trong lúc camera nằm trong lõi mây.
3. Mây chuyển cảnh là khối mây 3D trong toạ độ thế giới (`cloud-bank.ts`: puff instanced mềm có chiều sâu + lõi cầu bên trong), viền sáng theo đèn chính của cõi, màu theo cõi. Camera bay vào lõi; ở mốc commit camera nằm trong lõi nên che kín ≥ 0,99 bằng hình học.
4. Chuyến bay khác cõi hai chặng, chặng và mốc commit cùng khoá theo tiến độ tuyệt đối u = 0,5; nhân vật giữ đường cõi cũ tới commit rồi `setPath(B, 0)`.
5. Biên dịch trước shader cõi mới + nhân vật + mây với render target của chuỗi hậu kỳ đang bind (đúng biến thể program sẽ dùng).
6. Bộ test hợp đồng cõi dùng chung (`realm-conformance.test-util.ts`): thuần t, mật độ hạt, không đọc `actorDetail`, ngân sách vẽ, thời gian dựng, dispose (trừ tài sản dùng chung), đường bay web.
7. Tài sản dùng chung cấp module (atlas phù văn, texture puff mây) có chủ sở hữu rõ: realm không dispose, `releaseSharedAssets()` khi world dispose.
8. Hai danh sách cõi: `FILM_READY_REALMS` (đã đăng ký, chụp/xuất phim được) và `IMPLEMENTED_REALMS` (đã bật web, có poster).

**Tech Stack:** như pha 1 — Next.js trong repo, three 0.187.0 + `three/examples/jsm`, vitest node (không jsdom), esbuild 0.25 + playwright-core + Chrome hệ thống (headless + `--use-angle=d3d11`), ffmpeg (libwebp, signalstats).

**Spec:** `docs/superpowers/specs/2026-12-12-tu-tien-studio-3d-design.md` (G2) · **Pha 1:** `docs/superpowers/plans/2026-12-12-tu-tien-studio-3d-phase1.md` · **Review:** `.devkit/reviews/TU-TIEN-P2-plan.md` · **Ledger:** `C:/Users/admin/Desktop/tien-canh-anh/so-theo-doi-pha2.md` (Ruling đánh số tiếp từ 19) · **Brief:** `.devkit/design/TU-TIEN-P2.md`

## Global Constraints

- Giữ Global Constraints pha 1: DPR trần 2, cổng 60 fps, bảng 7 bậc, `RenderQuality`, thời gian tuyệt đối `tSec` không kẹp trong lib, `alpha:false`, `compileAsync` trước khi bay, test node không `Image`/`document`/`CanvasTexture`, không dựng `EffectComposer`/`SMAAPass` trong test, module poster/route không import `three`, lệnh xianxia ở `pipeline/xianxia-command.ts`. Điểm dưới đây là mới/điều chỉnh.
- Mọi lệnh chạy trong worktree `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-P2` (`<wt>`), dạng `pnpm -C <wt> exec …`, không `cd X &&`. Chụp phim: `XIANXIA_GPU=1 pnpm -C <wt> exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiashot:<cõi>:<giây>`.
- Test-first: `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/test-first.sh record --task TU-TIEN-P2 --label <nhãn> -- <lệnh test>`. Commit tiếng Việt, Conventional Commits, `Co-Authored-By: Claude <noreply@anthropic.com>`. Đọc `naming-cleancode.md`, `naming-variables.md`, `tsdoc.md`. Alias `@/`, không ternary lồng; test chứng minh giá trị/bất biến.
- **Thuần theo t:** mọi chuyển động của cõi là hàm của `tSec`; không tích phân trạng thái (không boids thật). Realm dựng xong tự gọi `update(0)`. Chuyến bay + mây tất định khi biết mốc bắt đầu chuyến (như pha 1).
- **Không cấp phát mỗi khung:** hàm pose nhận tham số `out` và trả lại chính `out`; dữ liệu theo instance (lệch, pha, tốc độ) tính MỘT lần lúc dựng vào bảng `Float32Array`. Hạt đơn giản (bong bóng, phù du, than hồng, ánh chữ, ấn phù văn, puff mây) tính vị trí trong vertex shader từ thuộc tính instance + `uTime`; hàm CPU song sinh chỉ dùng trong test, cùng hằng số với shader. Chỉ vật cần hướng (cá, sứa, cuộn giấy) cập nhật ma trận trên CPU bằng biến tạm cấp phát sẵn.
- **Núm chất lượng trong cõi:** cảnh vật chỉ đọc `particleDensity`, KHÔNG đọc `actorDetail` (có test). Instance hạt gắn `markParticles(mesh, base)`; lớp trong suốt lớn gắn `markLayer(mesh)` và mỏng đi theo `particleDensity` (có test).
- **Ngân sách vẽ mỗi cõi** (chỉ cảnh, `FILM_QUALITY`): Đáy biển ≤ 90 lệnh / 220 nghìn tam giác; Thư các ≤ 110 / 240 nghìn; Biển mây ≤ 60 / 160 nghìn; Trận pháp ≤ 50 / 80 nghìn; Dung nham ≤ 50 / 120 nghìn; Tiên cảnh giữ ngân sách đang có trong test. Mây chuyển cảnh: ≤ 3 lệnh vẽ mỗi khối, ≤ 140 puff. Tối đa 3 lớp trong suốt phủ gần kín màn mỗi cõi.
- **Ngân sách dựng mỗi cõi:** `create(seed)` trung vị 5 lần (sau 1 lần làm nóng, tài sản dùng chung đã cache) ≤ 40 ms trong node; cập nhật `update(t)` của cõi ≤ 1 ms trung bình trong node.
- **Cổng hiệu năng (đo trên bản build):** `pnpm -C <wt> exec next build` rồi `next start -p 3100`; làm nóng mỗi route (mở, chờ 5 s) trước khi đo. Mỗi cõi: fps trung bình 10 s ≥ 58 ở `?fps=1&quality=cinematic` 1920×1080 DPR 2; sau làm nóng không có long task > 50 ms (PerformanceObserver `longtask`) cả lúc đứng yên lẫn lúc chuyển cảnh. Mốc Tiên cảnh đo lại ở Task 0 sau khi merge `feat-TIEN-CANH-V2` (builder đo ~59,9 trên dev). Cõi không đạt: giảm base hạt/lớp trong suốt của cõi đó (không sửa bảng bậc), vẫn không đạt thì ghi Ruling kèm số đo cho orchestrator.
- **Tách "dựng được" khỏi "bật web":** cõi mới vào registry + `FILM_READY_REALMS` ngay task dựng; vào `IMPLEMENTED_REALMS` ở bước "Bật cõi", CÙNG commit với `public/realms/<id>.webp`.
- **Look theo cõi:** chỉnh trong `RealmLook` của cõi; không sửa hằng toàn cục `GRADE`/`BLOOM_SETTINGS`.
- **Tương phản:** cõi sáng đạt AA bằng `look.exposure` của cõi trước; chỉ tăng `.content-scrim` khi exposure 0,7 vẫn không đạt.
- Không mô hình/ảnh của reel, không ảnh AI; mặc định dựng thủ tục toàn bộ. Texture chỉ `DataTexture`.
- Export mới phải có tên trong brief mục 4 TRƯỚC khi ghi code (hook `design-brief.py conform`).

### Quy trình chuẩn dùng lại trong các task cõi

- **V — vòng chỉnh hình (tối đa 5 vòng/task):** chụp GPU `xianxiashot:<cõi>:3`, `:6`, `:9`; chạy `node C:/Users/admin/ui-shots/tu-tien-look.mjs <ảnh> <khung reel>` (Task 3) in YAVG/SATAVG/HUEMED/YHIGH của ảnh và ô reel; mở ảnh cạnh `sheet.jpg`; ghi 3 nhận xét (màu · bố cục · sáng/bloom) + số đo vào ledger. Đạt khi |ΔYAVG| ≤ 18, SATAVG ≥ 0,8 × reel, |ΔHUEMED| ≤ 30 (vòng tròn), YHIGH ≤ 235, CỘNG checklist mắt của cõi. Cõi không có khung reel tương ứng (Biển mây, Trận pháp) chỉ dùng số đo làm sàn độ tối/bão hoà; nghiệm thu bằng mắt chủ kênh ở Task 12b. Hết số vòng chưa đạt: ghi điểm thiếu vào ledger, báo orchestrator.
- **E — bật cõi `<id>`:**
  - E1 test đỏ: `realm.test.ts` `resolveImplementedRealm(<id>) === <id>`; `poster.test.ts` `posterUrl(<id>) === "/realms/<id>.webp"`; `backdrop-state.test.ts` route của cõi → poster `<id>`; `poster-files.test.ts` tự đòi file ≤ 150 KB. Test đang dùng `<id>` làm ví dụ "cõi chưa dựng/chưa bật" (vd `pipeline/xianxia-command.test.ts:25`, `registry.test.ts`) đổi sang cõi kế tiếp, hoặc chuỗi cõi lạ khi đã bật hết.
  - E2: FAIL → commit test → `test-first.sh record --task TU-TIEN-P2 --label <id>-on -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realm.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts src/components/three/backdrop-state.test.ts pipeline/xianxia-command.test.ts`.
  - E3: thêm `<id>` vào `IMPLEMENTED_REALMS`; `XIANXIA_GPU=1 … xianxiaposter:<id>` → `public/realms/<id>.webp` ≤ 150 KB.
  - E4: PASS. `xianxiaclip:<id>:5` + `ffprobe -v error -show_entries stream=width,height,r_frame_rate,nb_frames <mp4>` → 1920×1080, 25/1, 125 khung. Cổng hiệu năng bằng `node C:/Users/admin/ui-shots/tu-tien-fps.mjs <route>` trên bản build (Task 3). Look cõi mới đạt test nội suy cặp với mọi cõi đã có (Task 2 (o2)).
  - E5: commit `feat(ui3d): bật cõi <tên> trên web kèm poster`.

## Review Focus

- Mốc commit = chỗ đổi chặng camera = chỗ đổi đường nhân vật, kể cả chuyến nối tiếp → Task 2 (m), (s).
- Che kín ở khung commit bằng hình học mây 3D (camera trong lõi) → Task 2a (c1)–(c4).
- Look/veil nội suy trong lõi mây, giới hạn độ lệch mỗi khung → Task 2 (o), (o2).
- Biên dịch trước với render target của chain đang bind → Task 2 (n).
- Nhân vật giữ đường cõi cũ tới commit, `setPath(B, 0)` tại commit; liên tục trong từng chặng → Task 2 (p).
- Không cấp phát mỗi khung, thời gian dựng/cập nhật cõi → conformance (l), (m) mọi cõi.
- Rò bộ nhớ qua vòng 6 cõi; tài sản dùng chung không bị realm dispose → Task 2 (r), Task 1c, Task 12 Step 4.
- Cổng fps đo trên bản build, làm nóng, long task → Task 3, 5b, 12.
- Poster không 404 ở mọi bước bật dần, kể cả FallbackPoster ở trang lỗi → bước E, Task 11.

---

### Task 0: Môi trường + merge main + mốc đo

- [ ] **Bước đầu tiên:** `git -C <wt> merge main` (main phải đã có `feat-TIEN-CANH-V2`; chưa có thì DỪNG, báo orchestrator — mọi mốc dưới đây phải đo sau V2).
- [ ] `pnpm -C <wt> install --frozen-lockfile`. Chép `.env.local` từ repo chính như pha 1; `git -C <wt> check-ignore .env.local` phải in tên file; KHÔNG commit.
- [ ] Mốc: `vitest run` xanh, `tsc --noEmit` sạch. Chụp `xianxiashot:tien-canh:6` → chép thành `.devkit/shots/p2-baseline-tien-canh-t6.jpg`. Ghi kích thước `bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts")` (byte). Build + start (cổng 3100), làm nóng `/`, đo fps Tiên cảnh 10 s cinematic 1920×1080 DPR 2 + đếm long task → ghi ledger làm mốc của cổng hiệu năng (script tạm dùng `tu-tien-shots.mjs` `readStats`; Task 3 có script chính thức).

### Task 1a: Sổ cõi + `FILM_READY_REALMS`

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/registry.ts`
- Modify: `realm.ts`, `world.ts` (mặc định `realmFactory = createRealm`), `entry.ts` (`resolveRealm` theo `FILM_READY_REALMS`, bỏ cảnh báo theo `IMPLEMENTED_REALMS`), `pipeline/xianxia-clip.ts` (clip nhận cõi trong `FILM_READY_REALMS`)
- Test: `realms/registry.test.ts`, `pipeline/xianxia-clip.test.ts`

**Interfaces:**
- `realm.ts` (không import three): `FILM_READY_REALMS: ReadonlySet<RealmId>` (= `{"tien-canh"}`; mỗi task dựng cõi thêm id).
- `registry.ts`: `createRealm: RealmFactory` (tra bảng `id → (opts: { seed: number }) => Realm`; id chưa đăng ký → ném `Error("Cõi chưa dựng: <id>")`); `hasRealm(id: RealmId): boolean`.

- [ ] **Step 1: Test đỏ**: `createRealm("tien-canh", 3).id === "tien-canh"`; `createRealm("day-bien", 0)` ném "Cõi chưa dựng: day-bien"; tập id có factory === `FILM_READY_REALMS`; `IMPLEMENTED_REALMS ⊆ FILM_READY_REALMS`; `parseXianxiaClipArg` nhận cõi trong `FILM_READY_REALMS`, lỗi liệt kê đúng tập này; world dựng không truyền `realmFactory` + `resolveRealm` identity với `"tien-canh"` → realm có id `"tien-canh"`.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label realm-registry -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/registry.test.ts src/lib/scene3d/xianxia/world.test.ts pipeline/xianxia-clip.test.ts`.
- [ ] **Step 3–4:** Viết code; PASS; `tsc` sạch. Commit `feat(ui3d): sổ cõi theo id, tách cõi dựng được khỏi cõi bật web`.

### Task 1b: `RealmLook` + hậu kỳ theo cõi

**Files:**
- Create: `realms/realm-look.ts`
- Modify: `realms/realm-contract.ts` (`look`), `realms/tien-canh.ts` (`look: TIEN_CANH_LOOK`), `grade.ts` + `shaders/grade.glsl.ts` (uniform `uHaze`, `uTime`), `post-fx.ts`, `world-post.ts`, `world.ts` (áp look khi dựng cõi đầu)
- Test: `realms/realm-look.test.ts`, `grade.test.ts`, `post-fx.test.ts`, `world.test.ts`

**Interfaces:**
- `realm-look.ts`: `type Rgb = readonly [number, number, number]`; `type GradeSettings = { shadowTint: Rgb; highlightTint: Rgb; contrast: number; saturation: number; vignette: number }`; `type ActorCast = { dragon: boolean; phoenix: boolean }`; `type RealmLook = { veil: Rgb; veilRim: Rgb; keyLight: Vec3; exposure: number; grade: GradeSettings; bloomStrength: number; haze: number; cast: ActorCast }` (`veil`/`veilRim`/`keyLight` = màu thân mây, màu viền mây, hướng tới đèn chính của cõi); `type PostLook = Pick<RealmLook, "grade" | "bloomStrength" | "haze">`; `TIEN_CANH_LOOK` (giá trị đang chạy sau V2: grade = `GRADE`, bloom = `BLOOM_SETTINGS.strength`, exposure 1, haze 0, veil/veilRim lấy từ màu mây hiện có của `world-overlay.ts`, keyLight = `MOON_DIRECTION`, cast cả hai); `isValidLook(look: RealmLook): boolean` (màu ∈ [0,1]³, keyLight đơn vị, exposure ∈ [0,5; 2], bloom ∈ [0; 1,5], haze ∈ [0; 0,01], cast ≥ 1 true); `mixLook(a: RealmLook, b: RealmLook, w: number, out: RealmLook): RealmLook` (nội suy mọi số/màu, keyLight chuẩn hoá lại; `cast` lấy của `b` khi w ≥ 0,5; ghi vào `out`, không cấp phát).
- `grade.ts`: `applyPostLook(uniforms: GradeUniforms, look: PostLook): void` (ghi đúng giá trị vào uniform grade + `uHaze`); `type GradeUniforms` (kiểu uniform của pass grade).
- `post-fx.ts`: `PostChain` thêm `setLook(look: PostLook): void` (gọi `applyPostLook`, `bloomPass.strength`; không dựng lại pass), `setTime(tSec: number): void`, `sceneTarget(): WebGLRenderTarget | null` (render target mà RenderPass vẽ vào; chain vẽ thẳng → null). `world-post.ts` `PostController` thêm `setLook`, `setTime`; chain dựng lại nhận ngay look/time hiện tại.
- `grade.glsl.ts`: lệch UV mẫu `tDiffuse` theo nhiễu × `uHaze` × (1 − vUv.y); `uHaze = 0` thì UV không đổi. Pass grade chỉ chạy khi `bloomScale ≥ GRADE_MIN_BLOOM_SCALE` — bậc thấp mất sóng nhiệt, chấp nhận.

- [ ] **Step 1: Test đỏ**: `applyPostLook` ghi đúng từng giá trị (shadowTint, highlightTint, contrast, saturation, vignette, haze) vào uniform của `createGradePass()`; `createGradePass().uniforms.uHaze.value === 0`. `mixLook(A, B, 0)` = A, `(…, 1)` = B, `(…, 0.5)` exposure = trung bình; keyLight kết quả có độ dài 1 (±1e-9); trả đúng object `out`; cast đổi ở 0,5. `isValidLook(TIEN_CANH_LOOK)`. World (postChainFactory giả): dựng cõi đầu → `chain.setLook` nhận `PostLook` của cõi, `toneMappingExposure === look.exposure`; `renderAt(t)` gọi `setTime(t)`; sau `setQuality` C1→C2 chain MỚI nhận `setLook` look hiện tại trước khung đầu.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label realm-look -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/realm-look.test.ts src/lib/scene3d/xianxia/grade.test.ts src/lib/scene3d/xianxia/post-fx.test.ts src/lib/scene3d/xianxia/world.test.ts`.
- [ ] **Step 3–4:** Viết code; PASS. Chụp `xianxiashot:tien-canh:6`, `ffmpeg -i .devkit/shots/p2-baseline-tien-canh-t6.jpg -i .devkit/shots/tien-canh-t6.jpg -lavfi psnr -f null -` → PSNR ≥ 40 dB (haze 0 không đổi hình). Commit `feat(ui3d): look theo cõi cho hậu kỳ`.

### Task 1c: Bộ test hợp đồng cõi + hạt/tài sản dùng chung; Tiên cảnh tuân thủ

**Files:**
- Create: `realms/particles.ts`, `realms/shared-assets.ts`, `realms/realm-conformance.test-util.ts`, `realms/web-paths.test-util.ts`, `realms/tien-canh-conformance.test.ts`
- Modify: `realms/tien-canh-atmosphere.ts` (dùng `particles.ts`, `markParticles` cho đèn lồng + hoa đào), `realms/tien-canh.ts` (nước KHÔNG đọc `actorDetail` nữa — sửa minor pha 1; `markLayer` cho sương hồ/tia trăng), `realms/dispose-trees.ts` (bỏ qua tài sản dùng chung), `realms/tien-canh-web-paths.test.ts` (dùng util chung)
- Test: `realms/shared-assets.test.ts`, `realms/tien-canh-conformance.test.ts`

**Interfaces:**
- `particles.ts` (chuyển từ `tien-canh-atmosphere.ts`, sửa import nơi dùng, không re-export): `type Box = { readonly min: Vec3; readonly max: Vec3 }`, `type Atmosphere`, `visibleCount(base, particleDensity)`; `PARTICLE_BASE_KEY = "particleBase"`; `markParticles(mesh: InstancedMesh, base: number): InstancedMesh`; `LAYER_KEY = "densityLayer"`; `markLayer(mesh: Mesh): Mesh` (lớp trong suốt lớn phải mỏng đi theo mật độ).
- `shared-assets.ts`: `SHARED_ASSET_KEY = "sharedAsset"`; `markShared<T extends { userData: Record<string, unknown> }>(asset: T): T`; `isShared(asset: { userData?: Record<string, unknown> }): boolean`; `sharedAsset<T extends { dispose(): void; userData: Record<string, unknown> }>(key: string, build: () => T): T` (cache cấp module theo khoá, đánh dấu shared); `releaseSharedAssets(): void` (dispose mọi tài sản đã cache đúng 1 lần, xoá cache; lần `sharedAsset` sau dựng mới). Chủ sở hữu: module; realm KHÔNG dispose; `world.dispose()` gọi `releaseSharedAssets()`.
- `realm-conformance.test-util.ts`: `type ConformanceSpec = { id: RealmId; create: (seed: number) => Realm; budget: { calls: number; triangles: number }; webObstacles: readonly string[] }`; `describeRealmConformance(spec: ConformanceSpec): void`.
- `web-paths.test-util.ts`: chuyển `cameraAt`, `shareOf`, `shareClearOfText`, hằng khung từ `tien-canh-web-paths.test.ts`; export `landscapeShare`, `portraitShare`, `MIN_SAMPLES_OUTSIDE_CONTENT = 0.7`, `MIN_SAMPLES_IN_FREE_BAND = 0.5`.

- [ ] **Step 1: Test đỏ**:
  - `shared-assets.test.ts`: `sharedAsset("a", build)` gọi `build` 1 lần cho 2 lần lấy; tài sản có `isShared`; `disposeTrees` trên cây chứa tài sản shared không gọi `dispose` của nó; `releaseSharedAssets()` gọi đúng 1 lần; lấy lại sau release → `build` chạy lần 2, object mới.
  - `describeRealmConformance` cho `tien-canh` (ngân sách đang có trong `tien-canh.test.ts`, obstacle `pagoda`):
    - (a) `scene.background` khác null, đục. (b) `stationFor` trả bản sao.
    - (c) thuần t: realm X `update(6)` và realm Y `update(0)`, `update(3.3)`, `update(6)` → mọi `uTime`, ma trận instance 0 của mọi `InstancedMesh` bằng nhau (±1e-9); realm vừa dựng = realm sau `update(0)`.
    - (d) có ≥ 1 mesh `markParticles`; `particleDensity` 0,5 → `count === visibleCount(base, 0.5)`; `stillQuality` → `visibleCount(base, 0.4)`.
    - (e) ngân sách lệnh vẽ/tam giác.
    - (f) dispose: duyệt cây, gom geometry/material/InstancedMesh và MỌI texture (slot vật liệu + `ShaderMaterial.uniforms`); mỗi cái không shared bị dispose đúng 1 lần; cái shared không bị dispose.
    - (g) đường bay `web` (≥ 0,7 ngoài cột nội dung, ≥ 0,5 trong dải trống, 0 trong obstacle), `web-portrait` (≥ 0,7 ngoài tiêu đề/thẻ), rồng/phượng ngược chiều, `film` khác `web`.
    - (h) `isValidLook(realm.look)`.
    - (i) mọi texture gom ở (f) là `DataTexture` (hoặc render target).
    - (j) KHÔNG đọc `actorDetail`: hai realm cùng seed, `setQuality` chỉ khác `actorDetail` (1 vs 0,5) → snapshot (mọi uniform số, `count`, `visible`) bằng nhau.
    - (k) mọi mesh `markLayer` ở mật độ 0,5 có opacity hiệu dụng (uniform/`material.opacity`) hoặc số lớp hiện nhỏ hơn ở mật độ 1.
    - (l) thời gian dựng: 1 lần làm nóng, rồi trung vị 5 lần `create(seed)` ≤ 40 ms.
    - (m) `update(t)` 600 lần (t tăng 1/60) trung bình ≤ 1 ms.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label realm-conformance -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms`.
- [ ] **Step 3–4:** Viết code; PASS; PSNR Tiên cảnh ≥ 40 dB (sửa nước không đọc `actorDetail` không đổi hình ở `FILM_QUALITY`). Commit `refactor(ui3d): bộ test hợp đồng cõi dùng chung, tài sản dùng chung, Tiên cảnh tuân thủ`.

### Task 2a: Khối mây 3D cho chuyển cảnh (thay lớp phủ mây màn hình)

Chủ kênh thấy lớp mây 2D trên màn như "rằn ri"; lớp phủ màn hình không thể có khối. Thay bằng khối mây thật trong toạ độ thế giới mà camera bay xuyên qua.

**Files:**
- Create: `src/lib/scene3d/xianxia/cloud-bank.ts`, `shaders/cloud-bank.glsl.ts`, `cloud-coverage.test-util.ts`
- Test: `cloud-bank.test.ts`

**Interfaces:**
- `cloud-bank.ts`: `CLOUD_PUFFS = 140`, `CLOUD_MIN_PUFFS = 60`, `CLOUD_CORE_RADIUS = 4`, `CLOUD_BANK_LENGTH = 22`, `CLOUD_BANK_WIDTH = 14`.
  - `type CloudBankTable = { readonly offsets: Float32Array; readonly sizes: Float32Array; readonly phases: Float32Array }`; `createCloudBankTable(seed: number): CloudBankTable` — puff trong elipxoit dẹt kéo dài theo trục bay (dài `CLOUD_BANK_LENGTH`, rộng `CLOUD_BANK_WIDTH`), dày dần về lõi, không tâm puff nào trong `0,5 × CLOUD_CORE_RADIUS` quanh tâm (camera không đâm xuyên tâm puff); tính một lần.
  - `coreOpacity(distance: number): number` = `smoothstep(CLOUD_CORE_RADIUS, 0.6 × CLOUD_CORE_RADIUS, distance)` (1 khi camera sâu trong lõi).
  - `type CloudBankStyle = Pick<RealmLook, "veil" | "veilRim" | "keyLight">`.
  - `type CloudBank = { readonly object: Group; place(center: Vec3, axis: Vec3): void; setStyle(style: CloudBankStyle): void; setCamera(position: Vec3): void; setTime(tSec: number): void; setDensity(particleDensity: number): void; setVisible(visible: boolean): void; dispose(): void }`; `createCloudBank(opts: { seed: number }): CloudBank`.
  - Hình: (1) puff = `InstancedMesh` quad quay về camera trong vertex shader, vị trí = offset bảng + trôi chậm theo `uTime` (thuần t), alpha mềm lấy từ texture puff `sharedAsset("cloud-puff", …)` (DataTexture 128×128 noise fbm), sáng viền phía `keyLight` (`veilRim`), thân màu `veil`, mờ dần khi sát camera (không "bật" khi xuyên qua), `depthTest` bật, `depthWrite` tắt, chịu fog của cảnh; (2) lõi = cầu `BackSide` bán kính `CLOUD_CORE_RADIUS` tô noise theo hướng nhìn thế giới, màu `veil`/`veilRim`, độ đục `coreOpacity(khoảng cách camera–tâm)` (thuần theo tư thế camera ⇒ thuần t). Tổng ≤ 3 lệnh vẽ.
- `cloud-bank.glsl.ts`: `CLOUD_PUFF_VERTEX/FRAGMENT`, `CLOUD_CORE_VERTEX/FRAGMENT`.
- `cloud-coverage.test-util.ts` (chỉ test): `cloudCoverage(table: CloudBankTable, bank: { center: Vec3; axis: Vec3 }, camera: CameraStation, grid: { cols: number; rows: number }): number` (tia từ camera qua lưới NDC, cộng dồn alpha puff xấp xỉ cầu; trả tỉ lệ tia có alpha tích luỹ ≥ 0,9).

- [ ] **Step 1: Test đỏ**:
  - (c1) `coreOpacity(0) = 1`, `(0.6·R) = 1`, `(R) = 0`, không tăng theo khoảng cách.
  - (c2) camera trên trục, cách tâm `2·R`, nhìn vào tâm: `cloudCoverage(…, {cols:16, rows:9}) ≥ 0,9` (đang bay vào đã thấy khối mây dày, không phải mảng phẳng); ở cách tâm 3 × `CLOUD_BANK_LENGTH` coverage ≤ 0,2 (khối mây có biên, nhìn từ xa là khối).
  - (c3) `createCloudBankTable` tất định; không tâm puff nào trong `0,5·R`; `setDensity(0.5)` → `count = max(CLOUD_MIN_PUFFS, visibleCount(CLOUD_PUFFS, 0.5))`; ≤ 3 mesh; `setTime(6)` đặt `uTime = 6`; `setStyle` ghi đúng veil/veilRim/keyLight vào uniform; `setCamera` ở tâm → uniform độ đục lõi = 1.
  - (c4) `dispose()` gọi dispose geometry/material của khối đúng 1 lần; texture puff `isShared` và KHÔNG bị dispose.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label cloud-bank -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/cloud-bank.test.ts`.
- [ ] **Step 3–4:** Viết code; PASS. Commit `feat(ui3d): khối mây 3D có lõi che kín cho chuyển cảnh`.

### Task 2: Nối chuyển cảnh vào world — mây 3D, chặng bay theo commit, nhân vật, look, biên dịch trước; quay được chuyển cảnh cho phim

**Files:**
- Modify: `camera-flight.ts`, `world.ts`, `world-actors.ts`, `world-post.ts`, `world-overlay.ts` (bỏ chế độ mây — chỉ còn lớp tối `still`; xoá `cloudDrift` và test cũ của mây, chuyển bất biến "che ≥ 0,99 ở khung commit" của V2 sang test mới), `entry.ts` (tuỳ chọn chuyển cảnh), `clip-config.ts`, `pipeline/xianxia-clip.ts` (cú pháp `<A>~<B>`)
- Test: `camera-flight.test.ts`, `world.test.ts`, `world-overlay.test.ts`, `pipeline/xianxia-clip.test.ts`

**Interfaces:**
- `camera-flight.ts`: `CROSS_REALM_REACH = 12`; `COMMIT_PROGRESS = 0.5`; `LOOK_BLEND = { start: 0.42, end: 0.58 }`; `exitStation(from: CameraStation, out?: CameraStation): CameraStation` (lao `CROSS_REALM_REACH` theo hướng nhìn + nâng `CLOUD_LIFT`); `entryStation(to: CameraStation, out?: CameraStation): CameraStation` (lùi `CROSS_REALM_REACH` + nâng `CLOUD_LIFT`); `crossRealmFlight(from, to, u, out?)`: u < `COMMIT_PROGRESS` → `cameraFlight(from, exitStation(from), u/0,5)`; ngược lại → `cameraFlight(entryStation(to), to, (u − 0,5)/0,5)`; `lookBlend(u: number): number` = smoothstep(`LOOK_BLEND.start`, `LOOK_BLEND.end`, u). World không còn dùng `cloudOpacity` (gỡ export + test của nó nếu không còn ai dùng) và không có hàm ngược mây.
- `world-actors.ts`: `WorldActors.objects(): readonly Object3D[]`; `WorldActors.setCast(cast: ActorCast): void` (ẩn/hiện; actor ẩn vẫn `update`).
- `world-post.ts`: `PostController.compileAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<unknown>` — lưu `renderer.getRenderTarget()`, `setRenderTarget(chain?.sceneTarget() ?? null)`, gọi `renderer.compileAsync(object, camera, targetScene)` (phần biên dịch chạy đồng bộ trong lời gọi), trả lại target cũ. Lý do: three chọn biến thể program theo target đang bind (màn hình: ACES + sRGB; RT của composer: không tone mapping, tuyến tính).
- `world.ts`:
  - World sở hữu 2 khối mây (`createCloudBank` seed khác nhau): `exitBank`, `entryBank`; `releaseSharedAssets()` trong `dispose`.
  - **Khác cõi** (`flight.crossRealm`): đặt `exitBank` ở `exitStation(from).position`, trục = hướng bay, gắn vào cảnh A, style = look A; đặt `entryBank` ở `entryStation(to).position`, gắn vào cảnh B, style = look B. Camera = `crossRealmFlight`. Commit đúng khi u ≥ `COMMIT_PROGRESS` (cùng điểm đổi chặng): đổi cảnh vẽ sang B, `actors.mountOn(B.scene)`, `actors.flyTo(pathsB, 0)`, `actors.setCast(B.look.cast)`, dispose A. Trước commit nhân vật GIỮ đường của A (không `flyTo` lúc bắt đầu bay).
  - **Look:** mỗi khung trong chuyến khác cõi: `mixLook(lookFrom, B.look, lookBlend(u), scratch)` → `toneMappingExposure`, `post.setLook`, style cả hai khối mây. `lookFrom` = look đang áp lúc bắt đầu chuyến (chuyến nối tiếp lấy look đang nội suy dở).
  - **Cùng cõi khác trạm:** `cameraFlight` như pha 1; một khối mây đặt ở đỉnh đường bay (`cameraFlight(from, to, 0.5).position`), nhân vật `flyTo(paths, TRANSITION_SEC)` lúc bắt đầu (pha 1).
  - **Gọi dồn:** chuyến khác cõi CHƯA commit + đích mới → giữ nguyên mốc thời gian/u của chuyến, chỉ đổi đích (dispose đích cũ chưa commit, đặt lại `entryBank` theo đích mới); ĐÃ commit → chuyến mới từ tư thế hiện tại, u = 0. Cùng cõi: chuyến mới từ tư thế hiện tại.
  - **Biên dịch trước:** `installAfterCompile` chờ `Promise.all` của `post.compileAsync(realm.scene, camera, realm.scene)`, từng `actors.objects()` và cả hai khối mây với `targetScene = realm.scene`.
- `entry.ts` / `clip-config.ts`: `XianxiaInitOptions` thêm `transition?: { to: RealmId; atSec: number }`; `renderFrame(i)` khi `t` vượt `atSec` lần đầu thì `await world.setRealm({ realm: to, still: false })` trước khi vẽ (mốc bay = t của khung đó, tất định). `pipeline/xianxia-clip.ts`: `xianxiaclip:<A>~<B>:<giây>` (chuyển ở 1,5 s), `xianxiashot:<A>~<B>:<giây>`; `ClipConfig`/`ShotConfig` thêm `transitionTo?: RealmId`.

- [ ] **Step 1: Test đỏ**:
  - `camera-flight.test.ts`: u=0 → from, u=1 → to (±1e-9); u < 0,5 cách `from` ≤ `CROSS_REALM_REACH + CLOUD_LIFT + 1`, u ≥ 0,5 cách `to` ≤ cùng ngưỡng (kể cả `to` cách 5 000); liên tục trong mỗi chặng; tại u ∈ [`LOOK_BLEND.start`; 0,5) camera cách `exitStation(from).position` ≤ 0,6·`CLOUD_CORE_RADIUS`, tại u ∈ [0,5; `LOOK_BLEND.end`] cách `entryStation(to).position` ≤ cùng ngưỡng (look chỉ đổi khi camera đã trong lõi); `lookBlend` 0 trước start, 1 sau end.
  - `world.test.ts` (renderer giả có `getRenderTarget`/`setRenderTarget`; factory giả có `look`; A ở gốc, B ở `[5000,-300,0]`; nhịp 60 Hz):
    - (m) commit xảy ra ở khung đầu tiên có u ≥ 0,5; mọi khung trước commit camera cách trạm A ≤ 30 và vẽ `A.scene`; mọi khung từ commit cách trạm B ≤ 30 và vẽ `B.scene`; ở khung commit độ đục lõi `entryBank` ≥ 0,99 (thay test "alpha ≥ 0,99" của V2).
    - (n) trước khi `"applied"`: mỗi lời gọi `renderer.compileAsync` thấy render target đang bind = `chain.sceneTarget()` của chain giả (postFx bật) hoặc `null` (postFx tắt); target được trả về như cũ sau lời gọi; đối tượng được compile gồm `B.scene`, từng actor object, cả hai khối mây, tham số 3 là `B.scene`. Một lời gọi reject → `"failed"`, `onError` 1 lần, B dispose 1 lần, vẫn vẽ A.
    - (o) exposure/bloom/veil/grade bằng look A trước `LOOK_BLEND.start`, bằng look B sau `LOOK_BLEND.end`; ngoài cửa sổ không đổi; giữa hai khung liên tiếp mọi thành phần lệch ≤ 0,14·|B − A| + 1e-9; chain dựng lại giữa chuyến nhận look đang nội suy.
    - (o2) (dùng ở bước E) với mọi cặp look của các cõi trong registry: chạy chuyến giả 60 Hz, lệch exposure mỗi khung ≤ 0,06 và lệch màu veil mỗi khung ≤ 0,06.
    - (p) trước commit đầu rồng/phượng trên đường của A (khớp `flightPoint` đường A ±1e-6 khi chuyến bắt đầu sau khi blend cũ đã xong); từ commit trên đường của B; trong mỗi chặng hai khung liên tiếp lệch < 2·|speed|/60; B có `cast.phoenix = false` → phượng ẩn từ commit, quay lại A thì hiện; đường bay vẫn liên tục khi ẩn.
    - (q) cùng cõi khác trạm: `cameraFlight`, nhân vật trộn 1,2 s như pha 1 (test (d), (e) pha 1 xanh), một khối mây ở đỉnh đường bay.
    - (r) vòng A→B→C→D→E→F→A (6 factory giả): mỗi cõi cũ dispose đúng 1 lần; `world.dispose()` → cõi cuối, actor, chain, hai khối mây mỗi thứ 1 lần, `releaseSharedAssets` 1 lần.
    - (s) A→B, tại u = 0,3 gọi C: B dispose 1 lần; u không reset (commit vẫn ở khung có u ≥ 0,5 tính từ mốc cũ); từ commit vẽ `C.scene`, camera cách trạm C ≤ 30 mọi khung sau commit, lõi ≥ 0,99 ở khung commit.
    - (s2) A→B đã commit, tại u = 0,7 gọi C (cõi khác): chuyến mới từ tư thế hiện tại, u = 0; không khung nào vẽ cảnh rỗng; lõi ≥ 0,99 ở commit mới; look nội suy từ look đang áp (không nhảy).
  - `pipeline/xianxia-clip.test.ts`: `parseXianxiaClipArg("xianxiaclip:tien-canh~tien-canh:5")` → `transitionTo: "tien-canh"`; cõi lạ sau `~` ném lỗi có cú pháp.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label cross-realm -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/camera-flight.test.ts src/lib/scene3d/xianxia/world.test.ts src/lib/scene3d/xianxia/world-overlay.test.ts pipeline/xianxia-clip.test.ts`.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** PASS; `vitest run src/lib/scene3d src/components/three` xanh. **Xem mây:** `XIANXIA_GPU=1 … xianxiaclip:tien-canh~tien-canh:4` (Tiên cảnh trạm → trạm qua khối mây) — trích khung quanh 1,5–2,7 s; checklist: mây có khối, viền sáng phía trăng, thấy chiều sâu/thị sai khi lao vào, không phải mảng phẳng rằn ri; khung giữa che kín. Ghi ledger. Commit `feat(ui3d): chuyển cảnh bay xuyên mây 3D, đổi cõi ở lõi mây, biên dịch trước theo render target hậu kỳ`.

### Task 3: Công cụ kiểm chứng — poster theo cõi, HUD đếm lệnh vẽ + bộ nhớ, script màu/fps/chuyển cảnh/vòng cõi

**Files:**
- Modify: `pipeline/xianxia-clip.ts`, `pipeline/xianxia-command.ts`, `src/lib/scene3d/xianxia/poster.ts`, `src/components/three/debug-flags.ts`, `src/components/three/engine-hud.ts`, `src/components/three/engine.ts` (chỉ nối HUD)
- Create: `src/lib/scene3d/xianxia/poster-files.test.ts`; script ngoài repo trong `C:/Users/admin/ui-shots/`: `tu-tien-look.mjs`, `tu-tien-fps.mjs`, `tu-tien-transition.mjs`, `tu-tien-cycle.mjs`, `tu-tien-serve.mjs`
- Test: `pipeline/xianxia-clip.test.ts`, `pipeline/xianxia-command.test.ts`, `src/components/three/debug-flags.test.ts`, `poster.test.ts`

**Interfaces:**
- `poster.ts`: `POSTER_SHOT_SEC: Readonly<Record<RealmId, number>>` (mặc định 6; vòng V của cõi đổi giá trị của cõi đó).
- `xianxia-clip.ts`: `parseXianxiaPosterArg(arg: string): RealmId[]` (`xianxiaposter` → mọi cõi `IMPLEMENTED_REALMS`; `xianxiaposter:<id>` → `[id]`, id ∈ `FILM_READY_REALMS`; sai → lỗi kèm cú pháp); `runXianxiaPoster(opts: PosterOptions & { realms: readonly RealmId[] })` chụp ở `POSTER_SHOT_SEC[id]`.
- `debug-flags.ts`: `type DrawStats = { calls: number; triangles: number; geometries: number; textures: number; programs: number }`; `type RendererInfoLike = { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs: readonly unknown[] | null }`; `readDrawStats(info: RendererInfoLike): DrawStats`; `HudStats` thêm `draw: DrawStats | null`; `formatHud` nối `" · <calls> lệnh vẽ · <k> nghìn tam giác · g/t/p <g>/<t>/<p>"` khi có `draw`.
- `engine.ts`/`engine-hud.ts`: khi `debug.hud`: `renderer.info.autoReset = false`, `renderer.info.reset()` đầu mỗi khung được vẽ; HUD đọc `readDrawStats(renderer.info)`. Không bật HUD thì không đụng `info`.
- Script (ngoài repo, dùng `LAUNCH` Chrome headless d3d11 của `tu-tien-shots.mjs`; SwiftShader → thoát mã 2):
  - `tu-tien-serve.mjs`: `pnpm -C <wt> exec next build` rồi `next start -p 3100` (ADMIN_USER/ADMIN_PASSWORD như pha 1), chờ sẵn sàng; mọi script đo dưới đây chạy trên server này.
  - `tu-tien-look.mjs <ảnh.jpg> <khung 1..12>`: cắt ô reel từ `sheet.jpg` (lưới 4×3, ô = W/4 × H/3, khung n → cột (n−1) mod 4, hàng ⌊(n−1)/4⌋), `ffmpeg -v error -i <x> -vf signalstats,metadata=print:file=- -f null -` cho cả hai, in YAVG/SATAVG/HUEMED/YHIGH + ĐẠT/KHÔNG theo quy trình V.
  - `tu-tien-fps.mjs <route…> [--seconds 10]`: 1920×1080 DPR 2, mỗi route: mở, làm nóng 5 s, rồi đo 10 s `?fps=1&quality=cinematic` (gom `dataset.ui3d` mỗi 2 s) + `PerformanceObserver({type:"longtask"})`; in fps trung bình, long task > 50 ms (số lượng, dài nhất, thời điểm), `draw`, GPU; exit ≠ 0 khi fps < 58 hoặc có long task > 50 ms.
  - `tu-tien-transition.mjs <route1,route2,…> [--out <mp4>]`: làm nóng mọi route, rồi `recordVideo` khi bấm tab lần lượt; cài bộ ghi `requestAnimationFrame` + longtask quanh mỗi lần bấm; in khoảng khung lớn nhất trong 1,5 s sau mỗi lần bấm, YAVG nhỏ nhất của khung video (`signalstats`); exit ≠ 0 khi khoảng khung > 50 ms hoặc có khung YAVG < 8.
  - `tu-tien-cycle.mjs <route…> --rounds 2`: đi vòng các route (chờ chuyến xong + 3 s), đọc `draw.geometries/textures/programs` ở route đầu mỗi vòng; exit ≠ 0 khi vòng cuối > vòng 1 × 1,05 + 2.

- [ ] **Step 1: Test đỏ**: `parseXianxiaPosterArg("xianxiaposter")` → `["tien-canh"]`; `("xianxiaposter:tien-canh")` → `["tien-canh"]`; `("xianxiaposter:la")` ném lỗi chứa `xianxiaposter[:<cõi>]`; `xianxiaCommand("xianxiaposter:tien-canh")` gọi `runXianxiaPoster` (mock) với `realms: ["tien-canh"]`. `readDrawStats({ render: { calls: 120, triangles: 250000 }, memory: { geometries: 210, textures: 34 }, programs: new Array(58) })` → đúng 5 số; `programs: null` → 0. `formatHud` có `draw` → chứa `"120 lệnh vẽ"` và `"g/t/p 210/34/58"`; `draw: null` → chuỗi pha 1 y nguyên. `poster-files.test.ts`: mỗi id `IMPLEMENTED_REALMS` có `public/realms/<id>.webp` ≤ `POSTER_MAX_BYTES`; mọi `POSTER_SHOT_SEC` ∈ [0; 600].
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label verify-tools -- pnpm -C <wt> exec vitest run pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts src/components/three/debug-flags.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts`.
- [ ] **Step 3:** Viết code + 5 script.
- [ ] **Step 4:** PASS. Chạy trên bản build: `tu-tien-fps.mjs /`, `tu-tien-transition.mjs /,/videos,/` (pha này `/videos` vẫn là Tiên cảnh trạm khác), `tu-tien-cycle.mjs /,/videos,/series --rounds 2` → ghi mốc vào ledger (so với mốc Task 0). Commit `feat(ui3d): poster theo từng cõi, HUD đếm lệnh vẽ và bộ nhớ`.

### Task 4: Đáy biển phần 1 — đáy, vách vực, san hô/rong, mặt nước nhìn từ dưới, tia sáng, trạm + đường bay

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/day-bien.ts`, `realms/day-bien-layout.ts`, `realms/reef.ts`, `shaders/underwater.glsl.ts`
- Modify: `realms/registry.ts`, `realm.ts` (`FILM_READY_REALMS` + `day-bien`), `registry.test.ts` (ví dụ chưa dựng → `thu-cac`)
- Test: `realms/day-bien.test.ts` (gọi `describeRealmConformance` + ca riêng), `realms/reef.test.ts`

**Interfaces:**
- `day-bien-layout.ts`: `SURFACE_Y = 40`, `SEABED_Y = 0`; `DAY_BIEN_STATION: CameraStation` (dưới nước, ngước nhẹ lên mặt nước, vách vực một bên như khung 10); `DAY_BIEN_DRAGON_PATH`, `DAY_BIEN_PHOENIX_PATH: FlightPath`; `DAY_BIEN_WEB_ACTOR_PATHS`, `DAY_BIEN_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair`; `DAY_BIEN_FOG = { color: "#0b4a5e", density: 0.012 }`; `DAY_BIEN_LOOK: RealmLook` khởi điểm: veil `[0.10,0.36,0.46]`, veilRim `[0.55,0.85,0.9]`, keyLight = hướng lên mặt nước, exposure 1, grade `{ shadowTint: [0,0.03,0.05], highlightTint: [0.95,1.05,1.08], contrast: 1.06, saturation: 1.15, vignette: 0.3 }`, bloomStrength 0.45, haze 0, cast `{ dragon: true, phoenix: false }` (Quyết định chủ kênh #1).
- `reef.ts`: `SEAWEED_COUNT = 500`; `type CoralSpec = { at: Vec3; kind: "branch" | "fan" | "brain" | "anemone"; scale: number; hue: Rgb }`; `REEF_CORALS: readonly CoralSpec[]`; `type CoralSegment = { from: Vec3; to: Vec3; radius: number }`; `coralBranches(seed: number, spec: CoralSpec): readonly CoralSegment[]` (thuần, chỉ gọi lúc dựng); `createReef(opts: { seed: number; time: IUniform<number> }): Group` — san hô gộp geometry theo loại (≤ 6 lệnh vẽ); rong `InstancedMesh` dải, lắc hoàn toàn trong vertex shader (pha theo thuộc tính instance), `markParticles(…, SEAWEED_COUNT)`.
- `underwater.glsl.ts`: `CAUSTICS_CHUNK` (hàm GLSL `causticAt(vec2 xz, float t)`), `SEABED_VERTEX/FRAGMENT`, `SURFACE_BELOW_VERTEX/FRAGMENT` (cửa sổ Snell sáng quanh hướng lên, gợn theo `uTime`, ngoài cửa sổ phản xạ tối), `LIGHT_SHAFT_VERTEX/FRAGMENT`, `SEAWEED_VERTEX/FRAGMENT`.
- `day-bien.ts`: `createDayBienRealm(opts: { seed: number }): Realm` — nền gradient đục (xanh ngọc trên → chàm đáy), `FogExp2` theo `DAY_BIEN_FOG`, đáy + vách vực hai bên (mesh thủ tục, `rockTone`), san hô/rong, mặt nước nhìn từ dưới, 6–10 tia sáng (`markLayer`, số tia theo `particleDensity`), hemisphere lam + directional từ mặt nước.

- [ ] **Step 1: Test đỏ**: `describeRealmConformance({ id: "day-bien", create, budget: { calls: 90, triangles: 220_000 }, webObstacles: ["reef-cliff"] })` (gồm thời gian dựng ≤ 40 ms, update ≤ 1 ms). Ca riêng: camera trạm có y < `SURFACE_Y − 4`, ngước lên 5°–25°; tâm nhóm `reef` qua camera trạm → NDC y ∈ [−0,85; −0,2]; mesh `surface-below` ở y = `SURFACE_Y`, pháp tuyến hướng xuống; đường bay rồng `film` (480 mẫu) luôn trong [`SEABED_Y + 3`; `SURFACE_Y − 2`]; `coralBranches` tất định, mọi đoạn trong hộp cạnh `spec.scale × 1,5` quanh `at`; nhóm `reef` ≤ 8 lệnh vẽ; `update(t)` đặt `uTime` của rong/tia sáng/đáy = t; tia sáng ở mật độ 0,5 = một nửa (làm tròn), tối thiểu 2.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label day-bien-1 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/day-bien.test.ts src/lib/scene3d/xianxia/realms/reef.test.ts src/lib/scene3d/xianxia/realms/registry.test.ts`.
- [ ] **Step 3:** Viết code; đăng ký `day-bien`.
- [ ] **Step 4:** PASS. **V** (≤ 3 vòng, so khung 8 và 10). Checklist: tia sáng xiên từ trên; san hô ấm (hồng/cam/tím) ở 1/3 dưới; vách vực tối một bên; không đen bệt; mặt nước sáng gợn ở trên; rồng rõ ở t=6. Commit `feat(ui3d): cõi Đáy biển — đáy, vách vực, san hô, mặt nước nhìn từ dưới, tia sáng`.

### Task 5: Đáy biển phần 2 — sứa, đàn cá, bong bóng, caustics, phù du; bật cõi — CHECKPOINT chủ kênh

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/sea-life.ts`, `shaders/sea-life.glsl.ts`
- Modify: `realms/day-bien.ts`, `realms/reef.ts` (`withCaustics`), `realm.ts` (bật), `public/realms/day-bien.webp`, test bước E
- Test: `realms/sea-life.test.ts`, `realms/day-bien.test.ts`

**Interfaces:**
- `sea-life.ts`: `FISH_SCHOOLS = 3`, `FISH_PER_SCHOOL = 300`, `JELLYFISH_COUNT = 36`, `BUBBLE_COUNT = 400`, `PLANKTON_COUNT = 1500`, `SCHOOL_LAG_SEC = 0.9`.
  - Cá (CPU, cần hướng): `type FishSchool = { path: FlightPath; count: number; spread: Vec3; seed: number }`; `DAY_BIEN_SCHOOLS: readonly FishSchool[]`; `type SchoolTable = { readonly school: FishSchool; readonly offsets: Float32Array; readonly lags: Float32Array; readonly phases: Float32Array; readonly rates: Float32Array }`; `createSchoolTable(school: FishSchool): SchoolTable` (lệch lấy mẫu có seed trong elipxoit `spread`, loại mẫu gần hơn 0,3 — chạy MỘT lần lúc dựng); `type FishPose = { position: Vec3; heading: Vec3 }`; `createFishPose(): FishPose`; `fishPose(table: SchoolTable, index: number, tSec: number, out: FishPose): FishPose` — vị trí = `flightPoint(path, t − lags[i])` + lệch xoay theo khung tiếp tuyến + lắc `0,3·sin(rates[i]·t + phases[i])`; hướng = vi phân số dùng biến tạm cấp sẵn của module; KHÔNG cấp phát.
  - Sứa (CPU cho vị trí, nhịp co bóp trong shader): `type JellyTable = { readonly anchors: Float32Array; readonly phases: Float32Array; readonly periods: Float32Array }`; `createJellyTable(seed: number): JellyTable`; `type JellyPose = { position: Vec3; pulse: number }`; `jellyPose(table: JellyTable, index: number, tSec: number, out: JellyPose): JellyPose`; `JELLY_BOX: Box`.
  - Bong bóng + phù du (GPU): `type DriftTable = { readonly starts: Float32Array; readonly speeds: Float32Array; readonly phases: Float32Array }`; `createDriftTable(seed: number, count: number, box: Box): DriftTable` (thành thuộc tính instance); `BUBBLE_BOX`, `PLANKTON_BOX: Box`; `bubblePosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3` — hàm CPU song sinh của `BUBBLE_VERTEX`, chỉ dùng trong test, cùng hằng số (nổi 1,5–3 đơn vị/s, chạm mặt về đáy hộp theo `mod`).
  - `createSeaLife(opts: { seed: number; time: IUniform<number> }): Atmosphere` — cá `InstancedMesh` ~48 tam giác/con, vẫy đuôi trong vertex shader; sứa chuông lathe + xúc tu dải, tự phát sáng vàng–cyan; bong bóng/phù du chỉ đặt `uTime`; mỗi lớp `markParticles`.
- `reef.ts`: `withCaustics(params: MeshStandardMaterialParameters, time: IUniform<number>): MeshStandardMaterial` (chèn `CAUSTICS_CHUNK` qua `onBeforeCompile`, mẫu `withMoonRim` ở `island-dressing.ts`).
- `sea-life.glsl.ts`: `FISH_VERTEX/FRAGMENT`, `JELLY_VERTEX/FRAGMENT`, `BUBBLE_VERTEX/FRAGMENT`.

- [ ] **Step 1: Test đỏ**: `fishPose` trả đúng object `out`; tất định; mỗi con nằm trong `flightPoint(path, t − lag_i)` ± (`spread` + 0,4); `heading` đơn vị, lệch < 0,3 rad so vi phân số; khoảng cách nhỏ nhất giữa hai con cùng đàn tại t ∈ {0; 3; 7,5} ≥ 0,25. `createSchoolTable` tất định, mọi cặp lệch ≥ 0,3. `jellyPose`: trả `out`, trong `JELLY_BOX`, `pulse` ∈ [0,1], chu kỳ 2,5–4 s, nhấp nhô ≤ 1,5. `bubblePosition`: trả `out`, trong `BUBBLE_BOX`, trong một chu kỳ y tăng đơn điệu rồi về đáy; thuộc tính instance của mesh bong bóng bằng đúng mảng của `DriftTable`; `BUBBLE_VERTEX` dùng `mod(` và các tên thuộc tính đó. Hiệu năng: `createSeaLife().update(t)` 600 khung trung bình ≤ 0,5 ms trong node. `setQuality(0,5)` → mọi lớp `count = visibleCount(base, 0,5)`. `withCaustics`: `onBeforeCompile` với shader giả → fragment chứa `causticAt(`, uniform thời gian là đúng object `time`. Conformance `day-bien` vẫn xanh.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label day-bien-2 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/sea-life.test.ts src/lib/scene3d/xianxia/realms/day-bien.test.ts`.
- [ ] **Step 3:** Viết code, gắn vào realm.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 7–10, chỉ số so khung 8 và 10). Checklist: ≥ 5 sứa phát sáng; ≥ 1 đàn cá thành hình; caustics trên đáy; bong bóng; rồng lượn qua (2/3 khung t=3/6/9 thấy rõ đầu rồng); xanh ngọc–chàm có điểm ấm. Chỉnh `POSTER_SHOT_SEC["day-bien"]`.
- [ ] **Step 5: Bật cõi (E)** cho `day-bien`; đo `tu-tien-fps.mjs /videos /videos/<id>` (tĩnh mờ: hạt ×0,4, lớp tối 0,35); `tu-tien-transition.mjs /,/videos,/`.
- [ ] **Step 6: CHECKPOINT chủ kênh:** gửi `day-bien-t3/t6/t9.jpg`, ảnh web `/videos` 1920×1080, clip `xianxiaclip:day-bien:5`, clip chuyển cảnh phim `xianxiaclip:tien-canh~day-bien:4` và video web từ `tu-tien-transition.mjs` (mây 3D mới). Ghi phản hồi thành Ruling. CHỈ sang Task 5b/6 khi chủ kênh duyệt; góp ý chung (cá, mây, look) áp cho các cõi sau.

### Task 5b: Cổng merge sớm (Tiên cảnh + Đáy biển)

Merge sớm để web có Đáy biển ngay; các cõi chưa bật tự về Tiên cảnh (`resolveImplementedRealm`, `posterUrl`). Phạm vi `/`, `/videos`, `/videos/<id>`.

- [ ] **Step 1:** `tu-tien-serve.mjs` (bản build). Ảnh 1920×1080 DPR 2 + 1280×800 + 390×844 cho 3 route (`tu-tien-shots.mjs`, `PREFIX=p2-early`), kèm `.json` HUD; mở xem từng ảnh.
- [ ] **Step 2:** `tu-tien-fps.mjs / /videos /videos/<id>` đạt cổng; `tu-tien-transition.mjs /,/videos,/videos/<id>,/` đạt; `tu-tien-cycle.mjs /,/videos --rounds 2` đạt; mô phỏng di động (CPU 4×, 390): không treo, governor hạ bậc.
- [ ] **Step 3:** `tu-tien-contrast.mjs` cho 3 route ≥ 4,5:1; reduced-motion → poster đúng cõi, HTTP 200.
- [ ] **Step 4:** `vitest run`, `tsc --noEmit`, eslint file đổi, `clean-scan.sh --branch`, `verification.sh --root <wt> ui-shots … --paths "/,/videos"` (BLOCKED thì ghi lý do), `verify.sh large` (`MATON_AGY_BIN=`).
- [ ] **Step 5:** Orchestrator chạy review dk-reviewer cho đoạn Task 0–5; sạch thì merge vào main (`--no-ff`), ghi Ruling; nhánh tiếp tục từ main mới.

### Task 6: Thư các phần 1 — đảo bay, thư các, thác đổ vào biển mây

**Files:**
- Create: `realms/thu-cac.ts`, `realms/thu-cac-layout.ts`, `realms/library-pavilion.ts`, `realms/cloud-sea.ts`, `shaders/cloud-sea.glsl.ts`
- Modify: `realms/tien-canh-vista.ts` (`createFloatingIslands(seed, time, specs = SKY_ISLANDS)`), `registry.ts`, `realm.ts` (`FILM_READY_REALMS`)
- Test: `realms/thu-cac.test.ts`, `realms/cloud-sea.test.ts`, `realms/library-pavilion.test.ts`, `realms/tien-canh-vista.test.ts`

**Interfaces:**
- `cloud-sea.ts` (dùng chung Thư các + Biển mây; KHÁC khối mây chuyển cảnh — đây là biển mây phong cảnh): `type CloudSeaOptions = { seed: number; y: number; size: number; layers: number; layerGap: number; top: Rgb; bottom: Rgb; sunDirection: Vec3; time: IUniform<number> }`; `type CloudSea = { readonly group: Group; setDensity(particleDensity: number): void }`; `createCloudSea(opts: CloudSeaOptions): CloudSea` (mặt phẳng fbm trôi theo `uTime`, mép sáng phía mặt trời, tan theo khoảng cách; mỗi lớp `markLayer`); `cloudLayersVisible(layers: number, particleDensity: number): number` (= `max(1, round(layers × density))`); `CLOUD_SEA_VERTEX/FRAGMENT`.
- `library-pavilion.ts`: `createLibraryPavilion(opts: { seed: number; time: IUniform<number> }): Group` — điện hai tầng mái rộng, dùng lại `roofGeometry`, `buildPillars`/`buildRailings`/`buildGoldTrim`/`createTileTexture`, cửa sổ `WINDOW_*`; tên nhóm `library-pavilion`.
- `thu-cac-layout.ts`: `THU_CAC_ISLANDS: readonly IslandSpec[]`; `CLOUD_SEA_Y = -40`; `type Bridge = { from: Vec3; to: Vec3; sag: number }`; `THU_CAC_BRIDGES: readonly Bridge[]`; `THU_CAC_STATION`; `THU_CAC_DRAGON_PATH`, `THU_CAC_PHOENIX_PATH`, `THU_CAC_WEB_ACTOR_PATHS`, `THU_CAC_WEB_PORTRAIT_ACTOR_PATHS`; `THU_CAC_LOOK` (khởi điểm veil `[0.70,0.74,0.86]`, veilRim `[0.95,0.92,0.8]`, keyLight = hướng trăng của cõi, grade = `GRADE`, bloomStrength 0.36, cast cả hai).
- `thu-cac.ts`: `createThuCacRealm(opts: { seed: number }): Realm` — trời đêm chàm–tím có trăng (`SKY_*`/`MOON_*`), đảo bay (`createFloatingIslands(seed, time, THU_CAC_ISLANDS)` + `createIslandDressing`), thư các, thác (`WATERFALL_*`) đổ xuống biển mây, cầu treo, biển mây 3 lớp.

- [ ] **Step 1: Test đỏ**: conformance (110 / 240 000, obstacle `library-pavilion`). Riêng: tâm `library-pavilion` qua camera trạm → |NDC x| ∈ [0,2; 0,45], y ∈ [−0,5; 0,4]; mỗi thác có đáy ≤ `CLOUD_SEA_Y + 2` và đỉnh ở mép một đảo; mỗi cầu nối đúng hai đảo (đầu mút cách mặt đảo ≤ 1); `cloudLayersVisible(3, 0.5) === 2`, `(3, 0.1) === 1`; các lớp biển mây cách nhau `layerGap`, `renderOrder` tăng dần. Tiên cảnh không đổi: snapshot (số mesh + tổng số đỉnh + tên nhóm) của `createFloatingIslands(seed, time)` CHỐT từ code cũ ở Step 1, sau sửa vẫn bằng.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label thu-cac-1 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/thu-cac.test.ts src/lib/scene3d/xianxia/realms/cloud-sea.test.ts src/lib/scene3d/xianxia/realms/library-pavilion.test.ts src/lib/scene3d/xianxia/realms/tien-canh-vista.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS; PSNR Tiên cảnh ≥ 40 dB. **V** (≤ 3 vòng, khung 3–4). Checklist: thư các rõ mái cong + đèn ấm; ≥ 3 thác đổ vào mây; biển mây có khối, mép sáng; đảo có chiều sâu. Commit `feat(ui3d): cõi Thư các — đảo bay, thư các, thác đổ vào biển mây`.

### Task 7: Thư các phần 2 — cuộn giấy trôi, ánh chữ phù văn; bật cõi

**Files:**
- Create: `realms/rune-atlas.ts` (dùng chung Thư các + Trận pháp), `realms/thu-cac-atmosphere.ts`, `shaders/glyph.glsl.ts`
- Modify: `realms/thu-cac.ts`, `realm.ts` (bật), `public/realms/thu-cac.webp`, test bước E
- Test: `realms/rune-atlas.test.ts`, `realms/thu-cac-atmosphere.test.ts`

**Interfaces:**
- `rune-atlas.ts`: `RUNE_ATLAS = { cells: 8, cellPx: 64, seed: 7 }` (512×512, 64 chữ); `type RuneStroke = { from: readonly [number, number]; to: readonly [number, number]; bend: number; width: number }`; `runeStrokes(seed: number, glyph: number): readonly RuneStroke[]`; `createRuneAtlas(seed: number): DataTexture` (rasterize theo khoảng cách tới nét CHỈ trong hộp bao của từng nét, khử răng cưa, RGBA8, mipmap); `getRuneAtlas(): DataTexture` = `sharedAsset("rune-atlas", () => createRuneAtlas(RUNE_ATLAS.seed))` — chủ sở hữu là `shared-assets.ts`, realm không dispose; `runeCellUv(glyph: number, out: [number, number, number, number]): [number, number, number, number]`.
- `thu-cac-atmosphere.ts`: `SCROLL_COUNT = 60`, `GLYPH_COUNT = 900`, `SCROLL_BOX`, `GLYPH_BOX: Box`; cuộn giấy (CPU, cần hướng): `type ScrollTable`, `createScrollTable(seed: number): ScrollTable`, `type ScrollPose = { position: Vec3; spin: number; unroll: number }`, `createScrollPose(): ScrollPose`, `scrollPose(table: ScrollTable, index: number, tSec: number, out: ScrollPose): ScrollPose`; ánh chữ (GPU): `createDriftTable` (Task 5) làm thuộc tính instance + chỉ số ô atlas, `glyphPosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3` là hàm CPU song sinh của `GLYPH_VERTEX` (xoắn ốc chậm đi lên quanh thư các, quay vòng trong hộp); `createThuCacAtmosphere(opts: { seed: number; time: IUniform<number> }): Atmosphere` (cuộn giấy `InstancedMesh`, ánh chữ vàng cộng màu, bụi nước chân thác); `GLYPH_VERTEX/FRAGMENT`.

- [ ] **Step 1: Test đỏ**: `runeStrokes` tất định, 3–7 nét/chữ, đầu mút ∈ [0,1; 0,9]². `createRuneAtlas(7)` 512×512; độ phủ mỗi ô 4–40%; ô 0 và ô 1 khác nhau > 10% điểm ảnh; hai lần dựng giống từng byte; thời gian dựng ≤ 40 ms trong node. `getRuneAtlas()` hai lần → cùng object, `isShared`; dispose realm Thư các KHÔNG dispose atlas; `releaseSharedAssets()` dispose nó 1 lần. `runeCellUv(9, out)` = ô cột 1 hàng 1, trả `out`. `scrollPose`/`glyphPosition` trả `out`, trong hộp, tất định; `unroll` ∈ [0,1]; `glyphPosition` một chu kỳ y tăng. Conformance `thu-cac` vẫn xanh (ngân sách, dựng ≤ 40 ms với atlas đã cache).
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label thu-cac-2 -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/rune-atlas.test.ts src/lib/scene3d/xianxia/realms/thu-cac-atmosphere.test.ts src/lib/scene3d/xianxia/realms/thu-cac.test.ts`.
- [ ] **Step 3:** Viết code.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 3). Checklist: chữ vàng trôi đọc được là "chữ", không phải hạt lấp lánh ngẫu nhiên; cuộn giấy mở/cuộn; thấy cả rồng lẫn phượng. Chỉnh `POSTER_SHOT_SEC["thu-cac"]`.
- [ ] **Step 5: Bật cõi (E)** cho `thu-cac`; `tu-tien-fps.mjs /series /chapters /lich-su`; `tu-tien-transition.mjs /,/videos,/series,/`. Commit.

### Task 8: Biển mây — đỉnh núi, bình minh tím, biển mây, phượng bay vòng; bật cõi

**Files:**
- Create: `realms/bien-may.ts`, `realms/bien-may-layout.ts`, `realms/peak.ts`, `shaders/dawn-sky.glsl.ts`
- Modify: `realms/tien-canh-effects.ts` (`type RayStyle = { color: Rgb; spread: number }`; `createMoonRays(direction, time, style?: RayStyle)`), `registry.ts`, `realm.ts`, `public/realms/bien-may.webp`, test bước E
- Test: `realms/bien-may.test.ts`, `realms/peak.test.ts`, `realms/tien-canh-effects.test.ts`

**Interfaces:**
- `peak.ts`: `type PeakSpec = { seed: number; height: number; radius: number; ridges: number }`; `peakHeight(spec: PeakSpec, x: number, z: number): number`; `createPeak(spec: PeakSpec): Group` — núi chính + 2–3 đỉnh phụ, `rockTone` + viền nắng, sương đọng sườn đón nắng, đình nhỏ trên đỉnh (`createPagoda({ detail: "far" })` thu nhỏ); nhóm `peak`.
- `bien-may-layout.ts`: `BIEN_MAY_SUN_DIRECTION: Vec3`; `BIEN_MAY_STATION`; `BIEN_MAY_DRAGON_PATH`, `BIEN_MAY_PHOENIX_PATH` (vòng quanh đỉnh), `BIEN_MAY_WEB_ACTOR_PATHS`, `BIEN_MAY_WEB_PORTRAIT_ACTOR_PATHS`; `BIEN_MAY_LOOK` (khởi điểm veil `[0.86,0.74,0.86]`, veilRim `[1,0.85,0.6]`, keyLight = `BIEN_MAY_SUN_DIRECTION`, exposure 0.9, highlightTint `[1.1,1.0,0.92]`, bloomStrength 0.3, cast cả hai).
- `dawn-sky.glsl.ts`: `DAWN_SKY_VERTEX/FRAGMENT`.
- `bien-may.ts`: `createBienMayRealm(opts: { seed: number }): Realm` — trời bình minh, đỉnh núi, biển mây (`createCloudSea`), tia nắng (`createMoonRays` style vàng hồng), dãy núi xa (`createMountainRing`).

- [ ] **Step 1: Test đỏ**: conformance (60 / 160 000, obstacle `peak`). Riêng: tâm `peak` → |NDC x| ∈ [0,2; 0,5]; điểm mặt trời (camera + hướng × 400) trong khung; biển mây thấp hơn camera và thấp hơn 60% chiều cao đỉnh; đường bay phượng `film` (480 mẫu) có khoảng cách ngang tới trục đỉnh ∈ [0,8R; 1,2R] và `peakHeight(x, z) < y − 2`; `peakHeight` tất định, cao nhất ở tâm ±2. `createMoonRays` không style: snapshot (vertexShader, fragmentShader, blending, transparent, khoá uniform, giá trị uniform số) CHỐT từ code cũ ở Step 1, sau sửa vẫn bằng.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label bien-may -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/bien-may.test.ts src/lib/scene3d/xianxia/realms/peak.test.ts src/lib/scene3d/xianxia/realms/tien-canh-effects.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS; PSNR Tiên cảnh ≥ 40 dB. **V** (≤ 5 vòng; số đo so khung 5 chỉ làm sàn). Checklist: tím bình minh rõ; đỉnh núi nổi khối, viền nắng; biển mây cuộn có chiều sâu; phượng vòng quanh đỉnh để lại vệt lửa. Chỉnh `POSTER_SHOT_SEC["bien-may"]`.
- [ ] **Step 5: Bật cõi (E)** cho `bien-may`; `tu-tien-fps.mjs /studio/analytics`; `tu-tien-contrast.mjs` cho `/studio/analytics` ngay (cõi sáng nhất): < 4,5 → giảm `look.exposure` trước. Commit.

### Task 9: Trận pháp — nền sao, vòng phù văn xoay, cột sáng; bật cõi

**Files:**
- Create: `realms/tran-phap.ts`, `realms/tran-phap-layout.ts`, `realms/formation.ts`, `realms/starfield.ts`, `shaders/formation.glsl.ts`
- Modify: `realms/tien-canh-atmosphere.ts` (chuyển `createStars` sang `starfield.ts`, hành vi y hệt), `registry.ts`, `realm.ts`, `public/realms/tran-phap.webp`, test bước E
- Test: `realms/tran-phap.test.ts`, `realms/formation.test.ts`, `realms/starfield.test.ts`

**Interfaces:**
- `starfield.ts`: `createStarfield(opts: { seed: number; count: number; radius: number; minElevation: number; time: IUniform<number> }): Points` (Tiên cảnh gọi với `STAR_COUNT`, 400, 0.05).
- `formation.ts`: `type FormationRing = { radius: number; width: number; speed: number; glyphs: number; color: Rgb }`; `FORMATION_RINGS: readonly FormationRing[]` (4 vòng); `formationAngle(ring: FormationRing, tSec: number): number` (= speed·t); `SIGIL_COUNT = 24`; ấn phù văn (GPU, thuộc tính instance từ `createDriftTable`) với hàm song sinh `sigilPosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3`; `createFormation(opts: { seed: number; time: IUniform<number> }): Atmosphere` — vòng phẳng nghiêng, UV cực lấy ô của `getRuneAtlas()` (dùng chung, không dispose), nhịp sáng; cột sáng dọc ở các nút. `formation.glsl.ts`: `FORMATION_VERTEX/FRAGMENT`, `SIGIL_VERTEX/FRAGMENT`, `NEBULA_SKY_VERTEX/FRAGMENT`.
- `tran-phap-layout.ts`: `TRAN_PHAP_STATION`; `TRAN_PHAP_DRAGON_PATH`, `TRAN_PHAP_PHOENIX_PATH`, `TRAN_PHAP_WEB_ACTOR_PATHS`, `TRAN_PHAP_WEB_PORTRAIT_ACTOR_PATHS`; `TRAN_PHAP_LOOK` (khởi điểm veil `[0.30,0.26,0.55]`, veilRim `[0.75,0.7,1]`, keyLight = hướng lên tâm trận, shadowTint `[0.01,0.01,0.03]`, bloomStrength 0.5, cast cả hai).
- `tran-phap.ts`: `createTranPhapRealm(opts: { seed: number }): Realm` — nền sao + tinh vân, bệ đá tròn, trận pháp, cột sáng.

- [ ] **Step 1: Test đỏ**: conformance (50 / 80 000, obstacle `formation`). Riêng: bán kính vòng tăng dần; vòng kề nhau ngược chiều; |speed| ≤ 0,12 rad/s; sau `update(t)` góc mesh vòng k = `formationAngle(ring_k, t)` (±1e-9); tâm trận → |NDC x| ≤ 0,3, y ∈ [−0,7; −0,1]; `sigilPosition` trả `out`, tất định, trong hộp; dispose cõi không dispose atlas. `starfield.test.ts`: snapshot vị trí 5 sao đầu CHỐT từ `createStars` cũ ở Step 1; `createStarfield` cùng tham số ra đúng mảng đó; conformance Tiên cảnh vẫn xanh.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label tran-phap -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/tran-phap.test.ts src/lib/scene3d/xianxia/realms/formation.test.ts src/lib/scene3d/xianxia/realms/starfield.test.ts src/lib/scene3d/xianxia/realms/tien-canh-conformance.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng; số đo so khung 2 chỉ làm sàn). Checklist: vòng phù văn đọc được là chữ, xoay chậm ngược chiều; sáng vàng–lam có bloom; nền sao sâu, không đen bệt; bố cục điện ảnh. Chỉnh `POSTER_SHOT_SEC["tran-phap"]`.
- [ ] **Step 5: Bật cõi (E)** cho `tran-phap`; `tu-tien-fps.mjs /studio /settings /usage /trends`. Commit.

### Task 10: Dung nham — biển dung nham nứt, than hồng, khói, sóng nhiệt

**Files:**
- Create: `realms/dung-nham.ts`, `realms/dung-nham-layout.ts`, `realms/lava.ts`, `shaders/lava.glsl.ts`
- Modify: `registry.ts`, `realm.ts` (`FILM_READY_REALMS`; bật web ở Task 11)
- Test: `realms/dung-nham.test.ts`, `realms/lava.test.ts`

**Interfaces:**
- `lava.ts`: `LAVA_SETTINGS = { cellScale: number; flowSpeed: number; crackWidth: number; glow: number }`; `EMBER_COUNT = 1200`, `SMOKE_PUFFS = 40`, `EMBER_BOX`, `SMOKE_BOX: Box`; than hồng (GPU, thuộc tính từ `createDriftTable`) với hàm song sinh `type EmberPose = { position: Vec3; life: number }`, `createEmberPose(): EmberPose`, `emberPose(table: DriftTable, index: number, tSec: number, out: EmberPose): EmberPose`; `createLavaSea(opts: { size: number; time: IUniform<number> }): Mesh` (voronoi trôi: vỏ nguội đen–nâu, khe nứt cam–vàng tự phát sáng > 1); `createEmbers(opts: { seed: number; time: IUniform<number> }): Atmosphere` (than hồng + khói, `markParticles`/`markLayer`).
- `lava.glsl.ts`: `LAVA_VERTEX/FRAGMENT`, `EMBER_VERTEX/FRAGMENT`, `SMOKE_VERTEX/FRAGMENT`.
- `dung-nham-layout.ts`: `DUNG_NHAM_STATION` (chúc xuống ≥ 35°); `DUNG_NHAM_DRAGON_PATH`, `DUNG_NHAM_PHOENIX_PATH`, `DUNG_NHAM_WEB_ACTOR_PATHS`, `DUNG_NHAM_WEB_PORTRAIT_ACTOR_PATHS` (rồng lao về camera như khung 11–12, phượng vòng trên); `DUNG_NHAM_LOOK` (khởi điểm veil `[0.45,0.16,0.08]`, veilRim `[1,0.55,0.2]`, keyLight = hướng xuống mặt dung nham (đèn từ dưới), exposure 0.95, shadowTint `[0.03,0.005,0]`, highlightTint `[1.1,0.95,0.85]`, saturation 1.2, bloomStrength 0.5, haze 0.0025, cast cả hai).
- `dung-nham.ts`: `createDungNhamRealm(opts: { seed: number }): Realm` — biển dung nham, cột bazan (`InstancedMesh` lăng trụ lục giác, tên `basalt`), núi lửa xa, đèn điểm cam từ dưới, than hồng + khói.

- [ ] **Step 1: Test đỏ**: conformance (50 / 120 000, obstacle `basalt`). Riêng: góc chúc ≥ 35°; lưới 9×9 tia NDC từ camera trạm cắt mặt dung nham (y = 0) trong phạm vi mesh ≥ 70% số tia; `emberPose` trả `out`, tất định, trong `EMBER_BOX`, `life` ∈ [0,1], trong một đời y tăng; `update(t)` đặt `uTime` mặt dung nham = t; `look.haze > 0`.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label dung-nham -- pnpm -C <wt> exec vitest run src/lib/scene3d/xianxia/realms/dung-nham.test.ts src/lib/scene3d/xianxia/realms/lava.test.ts src/lib/scene3d/xianxia/realms/registry.test.ts`.
- [ ] **Step 3:** Viết code, đăng ký.
- [ ] **Step 4:** PASS. **V** (≤ 5 vòng, khung 11–12). Checklist: mạng nứt cam–vàng phủ phần lớn khung trên nền vỏ tối; than hồng bay lên; sóng nhiệt ở nửa dưới (C0/C1); rồng nổi bật trên nền đỏ; không cháy trắng diện rộng. `xianxiaclip:dung-nham:5`. Commit `feat(ui3d): cõi Dung nham — biển dung nham nứt, than hồng, sóng nhiệt`.

### Task 11: Trang lỗi dùng cõi Dung nham; bật cõi

**Files:**
- Create: `src/components/three/realm-override.ts`, `src/components/three/use-realm-override.ts`
- Modify: `src/components/three/backdrop-state.ts`, `src/components/three/ambient-root.tsx`, `src/app/error.tsx`, `realm.ts` (bật `dung-nham`), `public/realms/dung-nham.webp`, test bước E
- Test: `src/components/three/realm-override.test.ts`, `backdrop-state.test.ts`, `static-graph.test.ts`

**Interfaces:**
- `realm-override.ts` (không import three/React): `pushRealmOverride(realm: RealmId): () => void` (trả hàm gỡ; gỡ lần 2 vô hại); `currentRealmOverride(): RealmId | null` (lần đẩy còn sống mới nhất thắng); `subscribeRealmOverride(listener: () => void): () => void`.
- `use-realm-override.ts` (`"use client"`): `useRealmOverride(realm: RealmId): void` (đẩy trong `useEffect`, gỡ khi unmount).
- `backdrop-state.ts`: `effectiveRealmChoice(pathname: string, override: RealmId | null): RealmChoice`; `BackdropInput` thêm `override: RealmId | null`; poster theo `effectiveRealmChoice`.
- `ambient-root.tsx`: `useSyncExternalStore(subscribeRealmOverride, currentRealmOverride, () => null)` dùng cho `Backdrop` VÀ `FallbackPoster` (cả hai poster theo `effectiveRealmChoice`); `setRealm(effectiveRealmChoice(pathname, override))` khi pathname hoặc override đổi; `currentRealm` của `launchEngine` dùng cùng hàm. `error.tsx`: gọi `useRealmOverride("dung-nham")`, giao diện thẻ giữ nguyên.

- [ ] **Step 1: Test đỏ**: store — chưa đẩy → null; đẩy `dung-nham` → `"dung-nham"`, listener 1 lần; đẩy lồng A rồi B → B; gỡ B → A; gỡ A → null; gỡ lặp không đổi gì, không gọi listener thừa; huỷ đăng ký thì không còn được gọi. `effectiveRealmChoice("/videos/42", null)` → `{ realm: "day-bien", still: true }`; `("/videos/42", "dung-nham")` → `{ realm: "dung-nham", still: false }`. `backdropView({ …, reducedMotion: true, override: "dung-nham" })` → poster `/realms/dung-nham.webp`. `static-graph.test.ts`: `staticBundleInputs` của `realm-override.ts`, `use-realm-override.ts`, `src/app/error.tsx` không chứa `node_modules/three/` hay `src/lib/scene3d/xianxia/world`. Kèm bước E cho `dung-nham`.
- [ ] **Step 2:** FAIL; commit, `test-first.sh record --task TU-TIEN-P2 --label error-realm -- pnpm -C <wt> exec vitest run src/components/three src/lib/scene3d/xianxia/realm.test.ts src/lib/scene3d/xianxia/poster.test.ts src/lib/scene3d/xianxia/poster-files.test.ts`.
- [ ] **Step 3:** Đọc `node_modules/next/dist/docs/` phần `error.js` và client component trước khi sửa `.tsx`. Viết code; `xianxiaposter:dung-nham`; thêm vào `IMPLEMENTED_REALMS`.
- [ ] **Step 4:** PASS; `tsc`, eslint file đổi. Tìm route thật ném lỗi để mở `error.tsx` trên bản build (vd `/videos/<id không tồn tại>`); app trả notFound thay vì ném thì ghi BLOCKED cho ảnh web trang lỗi, dựa vào test + ảnh phim. Có trang lỗi thì chụp 1920×1080, đo fps, reduced-motion → `dung-nham.webp`. Commit `feat(ui3d): trang lỗi dùng cõi Dung nham`.

### Task 12: Kiểm chứng web toàn bộ + devkit verify

**Files:** chỉ sửa code khi phát hiện lỗi (mỗi lỗi: test đỏ → sửa, nhãn `p2-fix-<n>`). Dùng script Task 3; mở rộng danh sách route trong `tu-tien-shots.mjs`.

- [ ] **Step 1: Ảnh theo route** (bản build qua `tu-tien-serve.mjs`, `?fps=1&quality=cinematic`): `/`, `/videos`, `/videos/<id thật>`, `/series`, `/chapters`, `/lich-su`, `/studio/analytics`, `/studio`, `/settings`, `/usage`, `/trends`, trang lỗi (nếu mở được) ở 1920×1080 DPR 2 và 1280×800; 390×844 không cờ. Mỗi ảnh kèm `.json` HUD (tier, GPU, fps, `draw`). SwiftShader → DỪNG. Xem từng ảnh: đúng cõi; rồng/phượng theo `cast`; không bay sau thẻ ở 1920 và 390.
- [ ] **Step 2: Chuyển cảnh khác cõi**: `tu-tien-transition.mjs /,/videos,/series,/studio/analytics,/studio,/` → không khung YAVG < 8, khoảng khung lớn nhất ≤ 50 ms sau mỗi lần bấm, không long task > 50 ms sau làm nóng. Xem video: khối mây 3D có viền sáng theo cõi, màu đổi êm trong lõi mây, rồng bay liên tục trong mỗi chặng.
- [ ] **Step 3: Fps từng cõi**: `tu-tien-fps.mjs / /videos /series /studio/analytics /studio` (+ trang lỗi): trung bình ≥ 58, không long task > 50 ms. `/?fps=1` (governor bật) 20 s, ghi tier cuối. Mô phỏng di động (CPU 4×, 390) qua 3 cõi: không treo, governor hạ bậc. Bảng số vào ledger; cõi không đạt → Ruling (Global Constraints).
- [ ] **Step 4: Bộ nhớ**: `tu-tien-cycle.mjs /,/videos,/series,/studio/analytics,/studio --rounds 3` đạt (vòng 3 ≤ vòng 1 × 1,05 + 2). Vượt → test đỏ ở lib rồi sửa.
- [ ] **Step 5: Tương phản**: `tu-tien-contrast.mjs` cho `/`, `/videos`, `/series`, `/studio/analytics`, `/studio` (+ trang lỗi) ≥ 4,5:1. Không đạt → giảm `look.exposure` của cõi (test đỏ trên giá trị look trước), rồi mới tới `.content-scrim`.
- [ ] **Step 6: Reduced-motion**: `emulateMedia({ reducedMotion: "reduce" })` từng route (gồm cả khi chunk nền chưa tải — `FallbackPoster`) → poster đúng cõi, HTTP 200; trang lỗi → `dung-nham.webp`.
- [ ] **Step 7: Gói**: so `bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts")` với mốc Task 0: tăng ≤ 250 KB (minified). Vượt → Ruling, xét tách chunk theo cõi.
- [ ] **Step 8: Gates**: `vitest run` toàn bộ, `tsc --noEmit`, eslint file đổi, `clean-scan.sh --branch`, `verification.sh --root <wt> ui-shots --start "<lệnh start bản build>" --url http://localhost:3100 --paths "/,/videos,/series,/studio/analytics,/studio"` (BLOCKED thì ghi lý do, không coi là PASS), `verify.sh large` (`MATON_AGY_BIN=`). Cập nhật `docs/credits-3d.md` (ghi "pha 2 dựng thủ tục toàn bộ"). Orchestrator ghi module doc brain mới `features/nen-3d-tu-tien.md` (bảng cõi, `RealmLook`, mây chuyển cảnh, quy trình bật cõi, ngân sách).

### Task 12b: CHECKPOINT chủ kênh trước merge cuối

- [ ] Gửi chủ kênh một bảng ảnh 5 cõi mới + Tiên cảnh (`xianxiashot` t=6 phim + ảnh web 1920×1080 mỗi route chính), video vòng chuyển cảnh web từ Task 12 Step 2, và clip phim chuyển cảnh `xianxiaclip:day-bien~thu-cac:4`, `xianxiaclip:bien-may~dung-nham:4`. Ghi phản hồi thành Ruling. Cõi bị chê: rút khỏi `IMPLEMENTED_REALMS` (web về Tiên cảnh, poster Tiên cảnh) hoặc thêm task chỉnh hình; CHỈ merge khi chủ kênh duyệt.
- [ ] Orchestrator chạy review cuối dk-reviewer (đoạn sau merge sớm Task 5b), sạch thì merge `--no-ff`.

---

## Giả định

- Cõi mới một trạm; `stationFor(requested)` trả trạm chính với mọi `requested`. `TIEN_CANH_STATIONS` giữ cho `XIANXIA_STATION` khi chụp phim Tiên cảnh.
- Cá không né rồng (rồng theo `PathMix` của world, cõi không biết vị trí); để sau nếu chủ kênh muốn.
- Sóng nhiệt nằm trong pass grade nên chỉ có ở C0/C1.
- Chuyển cảnh cùng cõi (đổi trạm Tiên cảnh) cũng dùng khối mây 3D (một khối ở đỉnh đường bay), không cần che kín vì không đổi cảnh.
- `day-bien` mặc định không hiện phượng (Quyết định #1).
- Ngưỡng màu `tu-tien-look.mjs` là sàn tự động; nghiệm thu cuối là mắt chủ kênh (Ruling 17) ở Task 5 và 12b.
- Thứ tự với `feat-TIEN-CANH-V2`: đã chốt — merge main (có V2) ở bước đầu Task 0; mây màn hình của V2 bị thay bằng khối mây 3D ở Task 2a/2, bất biến "che ≥ 0,99 ở khung commit" của V2 chuyển sang test mới.

## Quyết định cần chủ kênh (mặc định để làm tiếp nếu chưa trả lời)

1. **Phượng ở Đáy biển:** mặc định ẩn (chỉ rồng, như reel khung 7–10). Phương án khác: phượng bay trên mặt nước, nhìn mờ qua cửa sổ Snell (thêm một vòng chỉnh hình).
2. **Trang 404:** mặc định KHÔNG dùng Dung nham (route lạ về Trận pháp như pha 1); chỉ `error.tsx`. Muốn 404 cũng đỏ thì thêm `src/app/not-found.tsx` gọi `useRealmOverride("dung-nham")`.

## Thay đổi vòng 2 (review `.devkit/reviews/TU-TIEN-P2-plan.md`: 11 major + 6 minor, cộng quyết định của controller)

| Finding | Vấn đề | Sửa ở |
|---|---|---|
| major #1 plan:109,115 | đổi chặng u=0,5 lệch mốc commit của chuyến nối tiếp; hàm ngược mây sai | Task 2: chặng, commit, đổi đường nhân vật cùng khoá u ≥ `COMMIT_PROGRESS`; bỏ `cloudStart`/hàm ngược; gọi dồn trước commit giữ u, sau commit chuyến mới u=0; test (m), (s) (+ camera ≤ 30 trạm C mọi khung sau commit), (s2) |
| major #2 plan:111,124 | trộn tuyến tính đường A→B khác hệ toạ độ | Task 2: khác cõi giữ đường A tới commit rồi `flyTo(pathsB, 0)`; cùng cõi trộn 1,2 s như pha 1; test (p) liên tục trong từng chặng + ẩn/hiện |
| major #3 plan:114,122 | `compileAsync` không bind RT hậu kỳ → sai biến thể program | Task 1b `PostChain.sceneTarget()`; Task 2 `PostController.compileAsync` bind/khôi phục target; test (n) kiểm target lúc gọi |
| major #4 plan:115,123 | look/veil nhảy tức thì ở commit | Task 1b `mixLook`; Task 2 nội suy trong `LOOK_BLEND` khi camera trong lõi mây; test (o) giới hạn độ lệch mỗi khung, (o2) cặp look thật ở bước E |
| major #5 plan:27,309 | cổng "thấp nhất ≥ 55" chắc trượt ở Tiên cảnh | Global Constraints: cổng = trung bình ≥ 58 + không long task > 50 ms sau làm nóng; mốc Tiên cảnh đo lại ở Task 0 sau V2; cõi không đạt → Ruling |
| major #6 plan:61,100 | mốc PSNR/gói chụp trước khi merge V2 | Task 0 bước đầu = merge main (có V2), DỪNG nếu chưa có |
| major #7 plan:178-181… | hàm pose cấp phát mỗi khung; offset O(N²) | Global Constraints (out + bảng tính sẵn + hạt trong vertex shader); Task 5/7/9/10 đổi chữ ký sang `(table, index, t, out)`, `createSchoolTable`/`createDriftTable`/…; conformance (m) + test update ≤ 0,5 ms của sinh vật biển |
| major #8 plan:163,218,308 | dựng cõi đồng bộ không ngân sách; atlas dựng lại mỗi lần | Global Constraints ngân sách dựng ≤ 40 ms; conformance (l); Task 1c `shared-assets.ts` (chủ sở hữu module, realm không dispose, `releaseSharedAssets` khi world dispose); Task 7 `getRuneAtlas` + atlas ≤ 40 ms |
| major #9 plan:308-309 | đo trên `next dev` | Task 3 `tu-tien-serve.mjs` (build + start), làm nóng route, `PerformanceObserver` longtask; mọi bước đo dùng bản build |
| major #10 plan:190,337 | merge sớm không có cổng | Task 5b cổng merge sớm cho `/`, `/videos`, `/videos/<id>` + review dk-reviewer |
| major #11 plan:190,224-281 | 4 cõi merge mà chủ kênh chưa thấy | Task 12b checkpoint chủ kênh (bảng 6 cõi + video chuyển cảnh + clip phim) trước merge cuối; quy trình V ghi rõ số đo chỉ là sàn |
| controller (a) | mây chuyển cảnh 2D như "rằn ri" | Task 2a khối mây 3D (`cloud-bank.ts`: puff instanced mềm + lõi cầu, viền sáng theo `keyLight`, màu theo look) + test che phủ (c1)–(c4); Task 2 gắn vào world, bỏ chế độ mây của `world-overlay.ts`; xem mây bằng clip `<A>~<B>` |
| minor plan:190 | script quay chuyển cảnh chỉ có ở Task 12 | Task 3 tạo `tu-tien-transition.mjs`, `tu-tien-cycle.mjs`, `tu-tien-serve.mjs`; Task 2 thêm clip phim chuyển cảnh |
| minor plan:91 | dispose không gom texture trong uniforms | conformance (f)/(i) gom cả `ShaderMaterial.uniforms` |
| minor plan:25,69 | luật `actorDetail`/lớp trong suốt không có test; nước Tiên cảnh còn đọc `actorDetail` | conformance (j), (k); Task 1c sửa nước Tiên cảnh + `markLayer` |
| minor plan:296 | FallbackPoster bỏ qua ghi đè | Task 11: `FallbackPoster` dùng cùng store + `effectiveRealmChoice`; Task 12 Step 6 kiểm |
| minor plan:63-100 | Task 1 quá lớn | tách Task 1a (sổ cõi), 1b (look/hậu kỳ), 1c (conformance/tài sản dùng chung) |
| minor plan:96,240 | grade test chỉ kiểm chuỗi; `createMoonRays` không có snapshot trước | Task 1b `applyPostLook` kiểm giá trị + PSNR; Task 8 snapshot `createMoonRays` chốt từ code cũ; tương tự `createFloatingIslands` (Task 6), `createStars` (Task 9) |
