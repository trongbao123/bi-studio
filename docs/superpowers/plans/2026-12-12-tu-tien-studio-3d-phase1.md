# Studio tu tiên 3D — Pha 1 Implementation Plan (bản 2, sau plan review)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thư viện cảnh tu tiên dùng chung (web + xuất phim), có rồng, phượng hoàng, cõi Tiên cảnh nhiều trạm camera, chuyển cảnh qua mây, mức chất lượng `cinematic` cho desktop, poster chụp từ chính cảnh, một lệnh chụp khung và một lệnh xuất thử clip 5 s 1080p 25 fps.

**Architecture:** Phần dựng cảnh THUẦN ở `src/lib/scene3d/xianxia/`. Mọi chuyển động là hàm của thời gian TUYỆT ĐỐI `tSec` truyền vào, ngẫu nhiên có seed, không đọc đồng hồ. Lib không import `src/components/**` (Ruling 7), có kiểu chất lượng riêng `RenderQuality`, và `tier.ts` ánh xạ sang. Nền web (`src/components/three/`) là lớp mỏng: chọn cõi theo route, giữ đồng hồ + kẹp bước, cổng 60 fps, governor, poster. Logic web nằm trong module `.ts` thuần để test trong node. Entry trình duyệt `xianxia/entry.ts` dùng chung hợp đồng khung (`frame-contract.ts`) với terrain. Pipeline dùng chung `pipeline/three-browser.ts` (gói esbuild, tìm/chạy Chrome, ffmpeg có tham số fps).

**Tech Stack:** Next.js (bản trong repo — đọc `node_modules/next/dist/docs/` trước khi đụng component), React client component, three 0.187.0 + `three/examples/jsm` (EffectComposer, RenderPass, UnrealBloomPass, SMAAPass, OutputPass; `WebGLRenderer.compileAsync` có sẵn), vitest (môi trường node, KHÔNG thêm jsdom), esbuild 0.25 + playwright-core + Chrome hệ thống, ffmpeg (có libwebp).

**Spec:** `docs/superpowers/specs/2026-12-12-tu-tien-studio-3d-design.md` · **Ledger/Ruling:** `.superpowers/sdd/2026-12-12-tu-tien-studio-3d-phase1/progress.md` · **Review:** `.devkit/reviews/TU-TIEN-UI-plan.md`

## Global Constraints

- Desktop là chính: DPR trần 2, chặn 60 fps (cả màn 144 Hz), hậu kỳ bloom + ACES + khử răng cưa. Điện thoại (ambient) chạy CÙNG thế giới tu tiên: không hậu kỳ, DPR 1, 30 fps (Ruling 5). Poster khi reduced-motion / Save-Data / không WebGL2 / mất context.
- Núm chất lượng tách (Ruling 4): `particleDensity`, `bloomScale`, `actorDetail`, `dprCap`. Governor hạ lần lượt hạt → độ phân giải bloom → chi tiết nhân vật → DPR. Bloom chỉ tắt ở ambient. Thứ tự sai thì chỉ sửa bảng bậc trong `tier.ts`.
- Lib định nghĩa `RenderQuality`, không import `src/components/**`; `tier.ts` ánh xạ `QualityProfile → RenderQuality` (Ruling 7).
- Thời gian: `world.renderAt(tSec)`, `actor.update(tSec)`, `realm.update(tSec)` nhận thời gian tuyệt đối, KHÔNG kẹp. `renderAt(6)` trên world mới phải ra đúng khung t=6. Chỉ lớp web (`frame-clock.ts`) giữ đồng hồ và kẹp bước ≤ 0,1 s.
- Không hạ bậc khi world bận (đang dựng/compile cõi hoặc đang bay 1,2 s); governor reset khi bận.
- Hiệu năng: renderer `alpha:false` + nền đục. `powerPreference` là `high-performance` cho cinematic/hero, `low-power` cho ambient. Bloom chạy ở `bloomScale` (mặc định 0,5) độ phân giải buffer. Chỉ bật SMAA khi pixelRatio < `SMAA_MAX_PIXEL_RATIO` = 1,5 (tức màn DPR 1). DPR 1,5 và 2 không SMAA, để mỗi bậc hạ thật sự rẻ hơn bậc trước (bảng ước pixel ở Task 2b). `renderer.compileAsync` trước khi bay. Nút thắt là fill-rate (8,3 M px ở 1080p×DPR 2), không phải draw call.
- Chuyển cảnh: camera lao qua tầng mây ~1,2 s. Đổi route mà vẫn cùng cõi Tiên cảnh thì vẫn bay giữa các trạm (Ruling 6). Rồng/phượng là cùng instance, đổi parent + `setPath(path, blendSec)`, vị trí liên tục.
- Test chạy trong node: không dùng `Image`/`document`/`CanvasTexture` trong lib (texture sinh bằng `DataTexture`). Không dựng `SMAAPass`/`EffectComposer` trong test, mà tiêm `postChainFactory`. File `.tsx` không có test; logic tách ra `.ts` thuần. Quyết định: KHÔNG thêm jsdom/@testing-library.
- Mỗi file shader `shaders/<tên>.glsl.ts` xuất cặp hằng `<TÊN>_VERTEX` / `<TÊN>_FRAGMENT`: `DRAGON_SCALE_*`, `PHOENIX_FIRE_*`, `WATER_*`, `SKY_*`, `AURORA_*`. Mọi export mới phải có tên trong design brief mục 4, vì hook `design-brief.py` chặn export lạ. Muốn thêm export ngoài danh sách thì cập nhật brief trước.
- Module poster/route (`realm.ts`, `poster.ts`, `backdrop-state.ts`, `debug-flags.ts`) không import `three`. `ambient-root.tsx` chỉ nạp `./engine` bằng `import()` động.
- Pipeline: esbuild resolve `three` bằng plugin khớp đúng `^three$` và `^three/examples/jsm/`. Clip phim 25 fps (khớp `ART_FPS`/terrain). Tìm Chrome theo thứ tự: `CHROME_PATH` → PATH (gồm `chrome.exe`) → `C:/Program Files/Google/Chrome/Application/chrome.exe` → `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe` → `%LOCALAPPDATA%/Google/Chrome/Application/chrome.exe` → app macOS → Chromium của playwright. Chụp kiểm hình dùng `XIANXIA_GPU=1`: Chrome VẪN headless + `--use-angle=d3d11` (đã kiểm trên máy này: ra NVIDIA RTX 3060, rAF ~135/s), không mở cửa sổ chiếm màn hình chủ kênh. Đã đòi GPU thì renderer string không được là SwiftShader.
- Task hình ảnh nào cũng có bước chụp khung bằng `xianxiashot` (ảnh vào `.devkit/shots/`, đã gitignore), mở cạnh `C:/Users/admin/ref-reel/sheet.jpg` và ghi 3 nhận xét (màu · bố cục · độ sáng/bloom) vào ledger. Chủ kênh duyệt hình ở checkpoint cuối Task 8.
- Không dùng hình/mô hình/nhạc của reel, không ảnh AI. Mô hình CC0 nếu dùng thì ghi nguồn trong `docs/credits-3d.md`.
- App chỉ có giao diện tối. Scrim là dải tối mờ dưới vùng nội dung. Chữ thẻ `glass` đạt tương phản AA ≥ 4,5:1, đo bằng script.
- Quy tắc devkit: commit test đỏ riêng trước code; ghi bằng `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/test-first.sh record --task TU-TIEN-UI --label <nhãn> -- <lệnh test>`. Message commit: tiếng Việt, Conventional Commits, có `Co-Authored-By: Claude <noreply@anthropic.com>`. Đọc `naming-cleancode.md`, `naming-variables.md`, `tsdoc.md` trong `C:/Users/admin/devkit-global/plugins/devkit-core/docs/quality/`. Import alias `@/`, không ternary lồng. Test phải chứng minh hành vi (giá trị/bất biến), không viết test "không ném".
- Lệnh CLI mới không thêm thân vào `pipeline/render.ts` (2.363 dòng, có `clean-scan-allow`; dòng 1 ghi lệnh mới đặt ở module riêng). Lệnh xianxia nằm ở `pipeline/xianxia-command.ts` (`xianxiaCommand(arg)`). `render.ts` chỉ thêm MỘT dòng dispatch động, giống mẫu `seriesCommand` ở render.ts:2340.
- Mọi lệnh chạy trong worktree `C:/Users/admin/ma-ton-studio-feat-TU-TIEN-UI`. Lệnh test: `pnpm exec vitest run <file>`.

## Review Focus

- Đổi tab dồn lúc đang dựng/bay: chỉ cõi/trạm cuối thắng, cõi trung gian bị dispose → Task 10 `setRealm gọi dồn`.
- Tab ẩn 10 phút rồi hiện: không nhảy → Task 11 `frame-clock kẹp 0,1 s` + Task 10 `renderAt là hàm thuần của t`.
- Mất WebGL context / reduced-motion giữa phiên: poster đúng cõi đã resolve, không 404 → Task 12 `backdropView` + `posterUrl`.
- Kéo cửa sổ sang màn DPR khác (ResizeObserver không bắn): đổi pixelRatio + post chain → Task 11 `watchPixelRatio` + Task 10 `resize`.
- Màn 144 Hz chỉ vẽ ~60 khung/s → Task 11 `createFrameGate`.
- Hạ bậc oan sau chuyển cảnh (khung compile dài): governor reset khi world bận → Task 13b `createEnginePolicy` (test), Task 14 chỉ nối dây.
- H→A: tắt hậu kỳ + cổng fps đổi 60→30, A→P về poster; `?quality=`/`?governor=off` khoá bậc → Task 13b.
- Bundle phim resolve được `three/examples/jsm/*` → Task 3 test đóng gói.
- Rồng không giật khi đổi cõi → Task 4 `setPath` liên tục + Task 10.

---

### Task 1: Bảng route → cõi — XONG (46fa950), giữ nguyên

Đã có: `RealmId`, `RealmChoice = { realm: RealmId; still: boolean }`, `realmForPath(pathname)`, `IMPLEMENTED_REALMS`, `resolveImplementedRealm(id)`. Minor dời lại (`FALLBACK_CHOICE` dùng chung object, test ranh giới `/videos-old`) gom ở Task 15.

### Task 2: Mức chất lượng `cinematic` — XONG (8d5133f..3ae12cd), giữ nguyên

Đã có `Tier` 4 mức, `QualityProfile{…, postFx, detail}`, `pickProfile`, `downgradeProfile`, `needsSceneRebuild` (bậc chỉ đổi detail thì không dựng lại). Task 2b thay `detail` bằng các núm tách.

### Task 2b: Núm chất lượng tách + `RenderQuality` trong lib (Ruling 4, 5, 7)

**Files:**
- Create: `src/lib/scene3d/xianxia/quality.ts`
- Modify: `src/components/three/tier.ts`, `src/components/three/engine.ts` (chỉ chỗ đọc `detail` nếu có, cho tsc sạch)
- Test: `src/components/three/tier.test.ts` (sửa), `src/lib/scene3d/xianxia/quality.test.ts`

**Interfaces:**
- Produces (lib): `type RenderQuality = { postFx: boolean; particleDensity: number; bloomScale: number; actorDetail: number }`; `const FILM_QUALITY: RenderQuality = { postFx: true, particleDensity: 1, bloomScale: 0.5, actorDetail: 1 }`; `const STILL_PARTICLE_FACTOR = 0.4`; `stillQuality(q: RenderQuality): RenderQuality` (nhân `particleDensity` với 0,4, giữ các núm khác).
- Produces (tier.ts): `QualityProfile = { tier: Tier; dprCap: number; fps: number; postFx: boolean; particleDensity: number; bloomScale: number; actorDetail: number }` (bỏ `detail`); `toRenderQuality(p: QualityProfile): RenderQuality`. `pickProfile`: máy khoẻ → C0; máy yếu/điện thoại → A (30 fps, bỏ mức 24 fps). `downgradeProfile` (bỏ alias `nextLowerProfile` — M-3) theo bảng 7 bậc:

| bậc | tier | dprCap | fps | postFx | particleDensity | bloomScale | actorDetail | SMAA ở màn DPR 2 | ước px/khung 1080p |
|---|---|---|---|---|---|---|---|---|---|
| C0 | cinematic | 2 | 60 | true | 1 | 0.5 | 1 | không | 26,7 M + overdraw hạt đủ |
| C1 | cinematic | 2 | 60 | true | 0.5 | 0.5 | 1 | không | 26,7 M, overdraw hạt ½ |
| C2 | cinematic | 2 | 60 | true | 0.5 | 0.25 | 1 | không | 25,3 M |
| C3 | cinematic | 2 | 60 | true | 0.5 | 0.25 | 0.5 | không | 25,3 M, đỉnh nhân vật ½ |
| H | hero | 1.5 | 60 | true | 0.5 | 0.25 | 0.5 | không (pr 1,5 ≥ ngưỡng) | 14,3 M |
| A | ambient | 1 | 30 | false | 0.5 | 0 | 0.5 | không (postFx tắt) | 2,1 M, 30 fps |
| P | poster | 1 | 0 | false | 0 | 0 | 0 | — | 0 |

- Cách ước px/khung (1920×1080 CSS): buffer B = 8,29 M px ở DPR 2, 4,67 M ở 1,5, 2,07 M ở 1. Chi phí ≈ scene B + bloom B·(1 + 0,9·bloomScale²) (blend full-res + mip ở ½·scale) + OutputPass B (+3B nếu có SMAA). Nếu H bật SMAA thì thành 28,3 M, đắt hơn C3; vì vậy ngưỡng SMAA là pr < 1,5. C1 và C3 không giảm px nhưng giảm overdraw hạt/đỉnh, là phần governor đo được qua thời gian khung. Hai cột cuối là chú thích, không phải trường dữ liệu.
- `needsSceneRebuild` và `resolveScene` giữ nguyên tới Task 14 (engine cũ còn dùng) rồi xoá.

- [ ] **Step 1: Test đỏ**: (a) desktop → đúng C0; điện thoại (coarse, 390) → A; 4 nhân → A; reduced-motion → P. (b) Chuỗi `downgradeProfile` từ C0 ra đúng 7 dòng bảng; P là đáy. (c) Bất biến thứ tự: giữa hai bậc liền kề chỉ MỘT nhóm núm giảm, theo thứ tự hạt → bloomScale → actorDetail → dprCap; miễn trừ H→A (được tắt postFx cùng fps/dpr) và A→P (bậc poster, mọi núm về 0). (d) `postFx` true ở mọi bậc trước A. (e) `toRenderQuality(C2)` → `{postFx:true, particleDensity:0.5, bloomScale:0.25, actorDetail:1}`. (f) `stillQuality(FILM_QUALITY).particleDensity === 0.4`. (g) `needsSceneRebuild`: C0→C1 false, C3→H true.
- [ ] **Step 2:** `pnpm exec vitest run src/components/three/tier.test.ts src/lib/scene3d/xianxia/quality.test.ts` → FAIL (thiếu `particleDensity`/module). Commit test, `test-first.sh record --task TU-TIEN-UI --label quality-knobs -- <lệnh trên>`.
- [ ] **Step 3:** Viết `quality.ts`, sửa `tier.ts` (doc comment cho bảng bậc).
- [ ] **Step 4:** Lệnh Step 2 → PASS; `pnpm exec tsc --noEmit` sạch. Commit `feat(ui3d): tách núm chất lượng theo thứ tự hạ bậc của spec`.

### Task 3: Tách phần dùng chung của three-render (esbuild alias, Chrome Windows, fps ffmpeg)

Refactor bắt buộc. Không đổi hành vi terrain.

**Files:**
- Create: `pipeline/three-browser.ts`, `pipeline/fixtures/three-jsm-entry.ts` (fixture import `three` + `three/examples/jsm/postprocessing/EffectComposer.js` + `UnrealBloomPass.js`)
- Modify: `pipeline/three-render.ts` (dùng hàm mới; re-export `findChrome`, `ChromeNotFoundError`, `FRAME_TIMEOUT_MS` để test cũ và `scene-terrain.ts` không đổi import)
- Test: `pipeline/three-browser.test.ts`; `pipeline/three-render.test.ts` giữ nguyên, phải xanh

**Interfaces:**
- Produces: `findChrome(env = process.env, exists = existsSync, bundled = () => chromium.executablePath()): string` (ứng viên Windows như Global Constraints, đọc `env.LOCALAPPDATA`; `CHROME_NAMES` thêm `chrome.exe`; mọi ứng viên ghép bằng `path.join`, PATH tách bằng `path.delimiter`); `class ChromeNotFoundError`; `const threeResolvePlugin: Plugin` (esbuild: `^three$` → `node_modules/three/build/three.module.js`; `^three/examples/jsm/(.*)$` → `node_modules/three/examples/jsm/$1`); `bundleBrowserEntry(entry: string): Promise<string>` (iife, minify, cache theo đường dẫn entry, lỗi thì xoá cache); `type ChromeMode = { gpu: boolean }`; `chromeLaunchOptions(executablePath: string, mode: ChromeMode): LaunchOptions` (luôn `headless:true`; `gpu:false` → SwiftShader args hiện có; `gpu:true` → args `["--use-angle=d3d11","--ignore-gpu-blocklist","--enable-gpu-rasterization"]`, không mở cửa sổ); `assertRendererMatches(renderer: string, mode: ChromeMode): void` (đòi GPU mà chuỗi khớp `/SwiftShader|llvmpipe|Microsoft Basic Render/i` thì ném "Chrome không dùng GPU: <chuỗi>"); `encoderArgs(out: string, fps: number): string[]`; `type Encoder = { write(jpeg: Buffer): Promise<void>; finish(): Promise<void>; abort(): void }`; `startEncoder(out: string, fps: number): Encoder`; `type FrameSink = { drained(): Promise<void>; takeWaitMs(): number }`; `attachEncoder(page: Page, encoder: Encoder): Promise<FrameSink>` (gói `exposeFunction("__pushFrame")`); `captureFrames(page: Page, sink: FrameSink, opts: { frames: number; timeoutMs: number }): Promise<PhaseSamples>`; `withTimeout`, `exclusive`, `FRAME_TIMEOUT_MS = 10_000`.
- terrain gọi `startEncoder(out, TERRAIN_ENCODE_FPS)` với `TERRAIN_ENCODE_FPS = 25`, giữ hành vi cũ.

- [ ] **Step 1: Test đỏ** (`three-browser.test.ts`): Test dựng đường dẫn kỳ vọng bằng `path.join(...)`, PATH bằng `[dir].join(path.delimiter)`, và stub `exists` so `path.normalize(f) === path.normalize(expected)`, để chạy đúng cả Windows lẫn ubuntu CI. (a) `findChrome({PATH:""}, f => path.normalize(f) === path.normalize(path.join("C:/Program Files/Google/Chrome/Application", "chrome.exe")), () => "/none")` trả đường dẫn đó (so bằng `path.normalize`); (b) chỉ có `${LOCALAPPDATA}/Google/Chrome/Application/chrome.exe` thì trả nó; (c) PATH = `[dirX].join(path.delimiter)` có `path.join(dirX, "chrome.exe")` thắng Program Files; (d) `CHROME_PATH` hợp lệ vẫn thắng hết; (e) `encoderArgs("o.mp4", 25)` bằng ĐÚNG mảng literal hiện ở three-render.ts:130 (chốt hành vi terrain), `encoderArgs("o.mp4", 30)` chứa `"-framerate","30"`; (f) `await bundleBrowserEntry("pipeline/fixtures/three-jsm-entry.ts")` trả chuỗi > 100 KB; (g) `bundleBrowserEntry("src/lib/scene3d/terrain/entry.ts")` vẫn đóng gói được; (h) `chromeLaunchOptions(p,{gpu:false})` có headless true + `--use-angle=swiftshader`; `{gpu:true}` vẫn headless true, có `--use-angle=d3d11`, không có swiftshader và không có `--window-position`; (i) `assertRendererMatches("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))", {gpu:true})` ném, `"ANGLE (NVIDIA, NVIDIA GeForce …)"` không ném, SwiftShader với `{gpu:false}` không ném.
- [ ] **Step 2:** `pnpm exec vitest run pipeline/three-browser.test.ts` → FAIL (module chưa có). Commit test + fixture, `test-first.sh record --task TU-TIEN-UI --label three-browser -- <lệnh>`.
- [ ] **Step 3:** Viết `three-browser.ts`; `renderNow` chuyển sang dùng các hàm mới.
- [ ] **Step 4:** `pnpm exec vitest run pipeline/three-browser.test.ts pipeline/three-render.test.ts` → PASS; `pnpm exec tsc --noEmit` sạch. Commit `refactor(pipeline): tách gói esbuild/Chrome/ffmpeg dùng chung cho cảnh three`.

### Task 4: Rồng (xương sống, thân, đổi đường bay mượt)

**Files:**
- Create: `src/lib/scene3d/random.ts` (chuyển `createRandom` từ `src/components/three/scenes/shared.ts`), `src/lib/scene3d/xianxia/flight-path.ts`, `src/lib/scene3d/xianxia/actor.ts`, `src/lib/scene3d/xianxia/dragon.ts`, `src/lib/scene3d/xianxia/shaders/dragon-scales.glsl.ts`
- Modify: `src/components/three/scenes/shared.ts` (re-export `createRandom`)
- Test: `src/lib/scene3d/xianxia/flight-path.test.ts`, `src/lib/scene3d/xianxia/dragon.test.ts`

**Interfaces:**
- Consumes: `RenderQuality` (2b), `createRandom` (`@/lib/scene3d/random`).
- Produces: `type Vec3 = [number, number, number]`; `type FlightPath = { center: Vec3; radius: Vec3; speed: number; seed: number }` (`speed` = đơn vị/giây dọc quỹ đạo); `flightPoint(path: FlightPath, tSec: number): Vec3`; `type PathTrack = { set(path: FlightPath, blendSec: number): void; sample(tSec: number): PathMix }`; `createPathTrack(initial: FlightPath): PathTrack`. Ngữ nghĩa: mốc bắt đầu blend = `tSec` của lần `sample` đầu tiên sau `set`; trọng số đường mới w = smoothstep 0→1 trong `blendSec`; tổng trọng số luôn = 1. **`set` khi đang blend**: hỗn hợp hiện tại (đã nội suy tại thời điểm đó) được giữ làm "from", trọng số của nó nhân (1 − w_mới), nên vị trí không nhảy. Phần tử có weight < 1e-3 bị bỏ, tối đa `MAX_PATH_MIX = 3` phần tử. Vượt thì gộp HAI phần tử trọng số nhỏ nhất thành MỘT phần tử lồng `{ mix: [{a, wa/(wa+wb)}, {b, wb/(wa+wb)}], weight: wa+wb }`. Phép gộp chính xác (vị trí không đổi, không bỏ đường nào). Kiểu: `type PathMixEntry = { weight: number } & ({ path: FlightPath } | { mix: PathMix })`, `type PathMix = ReadonlyArray<PathMixEntry>`; nhân vật lấy mẫu đệ quy. Hết blend thì chỉ còn 1 phần tử; `type XianxiaActor = { readonly object: Object3D; update(tSec: number): void; setPath(path: FlightPath, blendSec: number): void; setQuality(q: RenderQuality): void; headPosition(): Vec3; dispose(): void }`; `dragonSpine(path: FlightPath, tSec: number, segments: number, spacing: number): Float32Array` (3·segments số, đốt 0 là đầu, các đốt cách đều theo độ dài cung); `DRAGON_SEGMENTS = 96`, `DRAGON_SPACING = 0.35`; `createDragon(opts: { path: FlightPath; segments?: number; spacing?: number }): XianxiaActor`.
- Hình: thân là `InstancedMesh` các đốt dọc spline CatmullRom qua `dragonSpine`. Đang blend thì spine = tổng có trọng số các spine của từng phần tử `PathMix`. Thân thon dần về đuôi. Vảy dùng shader fresnel xanh lam–vàng kim ánh pha lê (bảng màu theo sheet.jpg). Đầu có sừng, râu uốn theo t, mắt cyan phát sáng, vây lưng bán trong suốt. `setQuality` dùng `actorDetail`: đốt hiển thị = `max(24, round(segments × actorDetail))`, chiều dài thân giữ nguyên (spacing × `1/actorDetail`). Chỉ dùng `DataTexture`.

- [ ] **Step 1: Test đỏ**: `flightPoint` tất định; dịch chuyển trong 1/60 s ≈ `speed/60` (±10%). `createPathTrack`: chưa `set` → `[{A,1}]`; sau `set(B, 1.2)`: `sample(10)` → A 1 / B 0, `sample(10.6)` → 0 < w_B < 1, `sample(11.2)` → `[{B,1}]`; w_B tăng đơn điệu; tổng trọng số = 1 (±1e-9). **set giữa blend**: `set(B,1.2)`, `sample(10)`, `sample(10.6)`, `set(C,1.2)`, `sample(10.6)` → các phần tử A, B giữ đúng trọng số trước đó, C = 0; tới `sample(11.8)` → `[{C,1}]`; số phần tử không vượt 3. **Set liên tiếp vượt MAX**: `set` B, C, D, E cách nhau 0,2 s (mỗi lần `sample` ở giữa) → mỗi lần set, vị trí hỗn hợp trước/sau lệch < 1e-6; top-level ≤ 3; tổng trọng số lồng = 1. `dragonSpine`: đốt 0 = `flightPoint(path,t)` (±1e-6); hai đốt kề cách nhau `spacing` ±5%; góc giữa hai vector đốt liên tiếp < 35° (thân không gãy khúc); cùng `(path,t)` thì mảng y hệt. Actor: instance hiển thị 96 ở `actorDetail` 1, 48 ở 0,5; tổng chiều dài thân giữa hai mức lệch ≤ 5%. **Liên tục khi đổi đường**: `update(10)` lấy head A, `setPath(B,1.2)`, `update(10)` thì head lệch < 1e-6; `update(10+1/60)` lệch < 2·speed/60; `update(12)` thì head = `flightPoint(B,12)`. **Set > MAX lần**: `setPath` B, C, D, E cách 0,2 s → head rồng trước/sau mỗi `setPath` lệch < 1e-6, giữa hai khung 1/60 s lệch < 2·speed/60. **Đổi đường giữa blend**: `setPath(B,1.2)`, `update(10)`, `update(10.6)` lấy head, `setPath(C,1.2)`, `update(10.6)` → head lệch < 1e-6; `update(10.6+1/60)` lệch < 2·speed/60. `dispose`: trước dispose duyệt `object`, spy mọi geometry/material/texture tìm thấy; sau dispose mỗi spy được gọi đúng 1 lần.
- [ ] **Step 2:** `pnpm exec vitest run src/lib/scene3d/xianxia/flight-path.test.ts src/lib/scene3d/xianxia/dragon.test.ts` → FAIL. Commit test, `test-first.sh record --task TU-TIEN-UI --label dragon -- <lệnh>`.
- [ ] **Step 3:** Viết `random.ts` (chuyển + re-export), `flight-path.ts`, `actor.ts`, `dragon.ts`, shader.
- [ ] **Step 4:** PASS; `pnpm exec vitest run src/components/three` vẫn xanh. Commit `feat(ui3d): rồng thủ tục bay theo đường cong, đổi đường bay mượt`.

### Task 5: Entry phim tối thiểu + hậu kỳ + lệnh chụp 1 khung (Ruling 8)

**Files:**
- Create: `pipeline/xianxia-command.ts`, `src/lib/scene3d/frame-contract.ts`, `src/lib/scene3d/xianxia/post-fx.ts`, `src/lib/scene3d/xianxia/stage.ts`, `src/lib/scene3d/xianxia/clip-config.ts`, `src/lib/scene3d/xianxia/entry.ts`, `pipeline/xianxia-clip.ts`
- Modify: `src/lib/scene3d/terrain/entry.ts` (dời khai báo `renderFrame`/`__pushFrame` + `FrameTiming` sang `frame-contract.ts`, re-export `FrameTiming`, giữ `initTerrain`), `pipeline/render.ts` (MỘT dòng cạnh render.ts:2340: `if (arg.startsWith("xianxia")) return import("./xianxia-command").then((x) => x.xianxiaRun(arg));`. MỌI arg bắt đầu bằng `xianxia` đều vào module này, nên không rơi xuống `renderVideo(NaN)`.)
- Test: `src/lib/scene3d/xianxia/post-fx.test.ts`, `src/lib/scene3d/xianxia/clip-config.test.ts`, `pipeline/xianxia-clip.test.ts`, `pipeline/xianxia-command.test.ts`

**Interfaces:**
- Consumes: `bundleBrowserEntry`, `findChrome`, `chromeLaunchOptions`, `assertRendererMatches`, `withTimeout` (Task 3); `createDragon` (Task 4); `RenderQuality`, `FILM_QUALITY`.
- Produces:
  - `frame-contract.ts`: `type FrameTiming = { render: number; encode: number }` + `declare global { interface Window { renderFrame(index: number): Promise<FrameTiming>; __pushFrame(base64Jpeg: string): Promise<void> } }`. Đây là khai báo DUY NHẤT, tránh TS2717.
  - `post-fx.ts`: `type PostChainPlan = { bloomScale: number | null; smaa: boolean }`; `postChainPlan(q: RenderQuality, pixelRatio: number): PostChainPlan` (postFx false → `{bloomScale:null, smaa:false}`; `smaa = pixelRatio < SMAA_MAX_PIXEL_RATIO`, với `SMAA_MAX_PIXEL_RATIO = 1.5`); `type PostChain = { render(scene: Scene, camera: Camera): void; setSize(width: number, height: number, pixelRatio: number): void; dispose(): void }`; `type PostChainFactory = (renderer: WebGLRenderer, plan: PostChainPlan, size: { width: number; height: number }) => PostChain`; `createPostChain: PostChainFactory`. Chuỗi: RenderPass → UnrealBloomPass → [SMAAPass] → OutputPass. `setSize` gọi `composer.setPixelRatio` + `composer.setSize`, rồi `bloomPass.setSize(w·pr·bloomScale, h·pr·bloomScale)` vì composer đặt bloom về full-res. `bloomScale:null` thì render thẳng.
  - `stage.ts`: `type ActorStage = { scene: Scene; camera: PerspectiveCamera; update(tSec: number): void; addActor(actor: XianxiaActor): void; dispose(): void }`; `createActorStage(opts: { seed: number; aspect: number }): ActorStage`. Nền trời đục gradient xanh đêm, key light ấm + rim light lạnh, rồng bay trước camera.
  - `clip-config.ts`: `XIANXIA_FPS = 25`; `type XianxiaSceneKey = "stage" | RealmId`; `frameTimeSec(index: number, fps: number, startSec = 0): number`.
  - `entry.ts`: `type XianxiaInitOptions = { scene: XianxiaSceneKey; width: number; height: number; supersample: number; fps: number; seconds: number; startSec: number }`; `declare global { interface Window { initXianxia(options: XianxiaInitOptions): Promise<{ totalFrames: number; renderer: string }> } }`. Pha này chỉ nhận `scene:"stage"`; cõi khác ném lỗi "cõi chưa có trong entry" (mở ở Task 7/10). `renderFrame(i)` vẽ ở `t = frameTimeSec(i, fps, startSec)`, KHÔNG kẹp, siêu lấy mẫu rồi thu về width×height như terrain.
  - `pipeline/xianxia-clip.ts`: `type ShotConfig = { scene: XianxiaSceneKey; atSec: number; width: number; height: number; supersample: number }`; `parseXianxiaShotArg(arg: string): ShotConfig` (cú pháp `xianxiashot:<scene>:<giây>[:<W>x<H>]`; mặc định 1920×1080, supersample 1; giây là số thực 0–600; W/H chẵn 320–7680); `runXianxiaShot(cfg: ShotConfig, opts: { outDir: string; gpu: boolean; log: (s: string) => void }): Promise<{ file: string; renderer: string }>` (ghi `<outDir>/<scene>-t<giây>.jpg`, log renderer string, gọi `assertRendererMatches`). `pipeline/xianxia-command.ts`: `xianxiaCommand(arg: string): Promise<unknown> | null` (theo mẫu `seriesCommand` của new-series.ts; arg không phải lệnh xianxia → `null`; pha này chỉ có `xianxiashot:`; đọc `XIANXIA_GPU`, `XIANXIA_SHOT_DIR`); `xianxiaRun(arg: string): Promise<unknown>` = `xianxiaCommand(arg)`, nếu kết quả là `null` thì `Promise.reject(new Error("Lệnh xianxia chưa hỗ trợ: <arg>. Có: xianxiashot:<scene>:<giây>[:WxH]"))`, nên render.ts exit 1, không im lặng exit 0. Ở Task 5, `xianxiaclip:`/`xianxiaposter` đi theo nhánh này (lỗi "chưa làm").. Lệnh: `XIANXIA_GPU=1 pnpm exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiashot:stage:6` (outDir = `XIANXIA_SHOT_DIR`, mặc định `.devkit/shots`).

- [ ] **Step 1: Test đỏ**: `postChainPlan({postFx:true,…,bloomScale:0.5}, 2)` → `{bloomScale:0.5, smaa:false}`; pr 1,5 → `smaa:false`; pr 1 → `smaa:true`; postFx false → `{bloomScale:null, smaa:false}`. `frameTimeSec(25,25) === 1`, `frameTimeSec(0,25,6) === 6`. `parseXianxiaShotArg("xianxiashot:stage:6")` → `{scene:"stage", atSec:6, width:1920, height:1080, supersample:1}`; `"xianxiashot:tien-canh:3:3840x2160"` nhận 4K; cõi lạ, giây âm, `1921x1080` ném lỗi, message có cú pháp đúng. `bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts")` đóng gói được (chặn hồi quy alias jsm). `xianxiaCommand("seo:1") === null`; `xianxiaCommand("xianxiashot:la:6")` trả promise reject với lỗi cú pháp (không chạy Chrome). `xianxiaRun("xianxiaclip:tien-canh:5")` ở Task 5 reject với message chứa "chưa hỗ trợ" (Task 13 đổi test này thành chạy được); `xianxiaRun("xianxiafoo")` reject.
- [ ] **Step 2:** `pnpm exec vitest run src/lib/scene3d/xianxia/post-fx.test.ts src/lib/scene3d/xianxia/clip-config.test.ts pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts` → FAIL. Commit test, `test-first.sh record --task TU-TIEN-UI --label xianxia-shot -- <lệnh>`.
- [ ] **Step 3:** Viết các file. Terrain entry chỉ dời khai báo, không đổi logic.
- [ ] **Step 4:** PASS; `pnpm exec tsc --noEmit` sạch; `pnpm exec vitest run pipeline/three-render.test.ts` xanh. **Chụp:** `XIANXIA_GPU=1 … xianxiashot:stage:6` (log phải in renderer GPU), thêm một lần không GPU để ghi thời gian/khung SwiftShader. Mở ảnh cạnh sheet.jpg, ghi 3 nhận xét vào ledger. Commit `feat(ui3d): entry phim tu tiên + hậu kỳ bloom + lệnh chụp khung`.

### Task 6: Phượng hoàng

**Files:**
- Create: `src/lib/scene3d/xianxia/phoenix.ts`, `src/lib/scene3d/xianxia/shaders/phoenix-fire.glsl.ts`
- Modify: `src/lib/scene3d/xianxia/stage.ts` (thêm phượng)
- Test: `src/lib/scene3d/xianxia/phoenix.test.ts`

**Interfaces:**
- Consumes: `FlightPath`, `flightPoint`, `createPathTrack`, `XianxiaActor`, `RenderQuality`.
- Produces: `type PhoenixPose = { position: Vec3; heading: number; wingAngle: number }`; `phoenixPose(path: FlightPath, tSec: number): PhoenixPose`; `PHOENIX_TRAIL = 64`, `TRAIL_STEP_SEC = 1 / 30`; `createPhoenix(opts: { path: FlightPath; trailLength?: number }): XianxiaActor`. Khi `PathMix` có nhiều phần tử: `position` và `wingAngle` = tổng có trọng số; `heading = atan2(Σ wᵢ·sin hᵢ, Σ wᵢ·cos hᵢ)` (trộn vector hướng, không trộn góc), export `blendHeading(entries: ReadonlyArray<{ heading: number; weight: number }>): number`. Vệt đuôi tính thuần từ `phoenixPose(t − k·TRAIL_STEP_SEC)` với k < `round(trailLength × actorDetail)`, không lưu lịch sử nên xuất phim vẫn tất định. Cánh là dải mesh vỗ bằng vertex shader, màu vàng–cam–đỏ lửa, mép phát sáng; ribbon mờ dần; hạt lửa rơi.

- [ ] **Step 1: Test đỏ**: `phoenixPose` tất định; `wingAngle` ∈ [-1.1, 1.1] và đổi dấu ≥ 2 lần trong 1 s; `heading` lệch < 0,2 rad so với hướng vi phân số của `position`; `blendHeading([{heading: π−0.1, weight:0.5}, {heading: −π+0.1, weight:0.5}])` có |giá trị| > π−0.01 (quanh ±π, không ra 0); `blendHeading([{0,0.25},{π/2,0.75}])` = atan2(0.75, 0.25); điểm vệt k=0 trùng `position`, điểm cuối trùng `phoenixPose(t − (n−1)·step)`; số điểm vệt 64 ở `actorDetail` 1, 32 ở 0,5; liên tục khi `setPath` như Task 4; dispose duyệt cây như Task 4.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label phoenix -- pnpm exec vitest run src/lib/scene3d/xianxia/phoenix.test.ts`.
- [ ] **Step 3:** Viết `phoenix.ts` + shader, thêm vào stage.
- [ ] **Step 4:** PASS. **Chụp** `xianxiashot:stage:6` và `xianxiashot:stage:7.5` (GPU), so sheet.jpg, ghi ledger. Commit `feat(ui3d): phượng hoàng lửa vỗ cánh kèm vệt đuôi`.

### Task 7: Hợp đồng cõi + Tiên cảnh phần 1 (tháp, hồ, trăng, các trạm camera)

**Files:**
- Create: `src/lib/scene3d/xianxia/realms/realm-contract.ts`, `src/lib/scene3d/xianxia/realms/tien-canh.ts`, `src/lib/scene3d/xianxia/shaders/water.glsl.ts`, `src/lib/scene3d/xianxia/shaders/sky.glsl.ts`
- Modify: `src/lib/scene3d/xianxia/entry.ts` (nhận `scene:"tien-canh"` để chụp: dựng realm + rồng/phượng theo `actorPaths`, camera = `stationFor("tien-canh")`, chưa qua world)
- Test: `src/lib/scene3d/xianxia/realms/tien-canh.test.ts`

**Interfaces:**
- Consumes: `RealmId`, `FlightPath`, `RenderQuality`, `Vec3`, `createRandom`.
- Produces: `type CameraStation = { position: Vec3; target: Vec3; fov: number }`; `type Realm = { readonly id: RealmId; readonly scene: Scene; stationFor(requested: RealmId): CameraStation; readonly actorPaths: { dragon: FlightPath; phoenix: FlightPath }; update(tSec: number): void; setQuality(q: RenderQuality): void; dispose(): void }`; `type RealmFactory = (id: RealmId, seed: number) => Realm`; `createTienCanhRealm(opts: { seed: number }): Realm`; `TIEN_CANH_STATIONS: Readonly<Record<RealmId, CameraStation>>` theo Ruling 6: tien-canh = toàn cảnh tháp; day-bien = sát mặt hồ; thu-cac = đỉnh tháp; bien-may = nhìn trăng qua mây; tran-phap = ngước lên trời sao/cực quang; dung-nham = toàn cảnh. `scene.background` đục.
- Nội dung phần 1: tháp chùa 9 tầng mái cong đèn vàng (dựng thủ tục, hoặc CC0 có ghi nguồn), hồ phản chiếu (shader nước có sóng + phản chiếu giả), trăng tròn lớn sau tháp, bầu trời gradient.

- [ ] **Step 1: Test đỏ** (kiểm bố cục): chiếu tâm nhóm `pagoda` qua camera trạm `tien-canh` → NDC x ∈ [0,2; 0,45] hoặc [-0,45; -0,2] (lệch ~1/3 khung), y ∈ [-0,6; 0,4]. Trăng nằm trong khung và xa camera hơn tháp. Trạm `day-bien` có y camera ≤ mặt nước + 3; trạm `thu-cac` có y > đỉnh tháp. 5 trạm khác `tien-canh` đôi một cách nhau ≥ 5 đơn vị. `stationFor` trả bản sao (sửa kết quả không làm đổi bảng). `update` tất định: hai realm cùng seed, cùng t thì uniform `uTime` và ma trận nước như nhau. `scene.background` khác null. Dispose duyệt cây (như Task 4).
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label tien-canh-1 -- pnpm exec vitest run src/lib/scene3d/xianxia/realms/tien-canh.test.ts`.
- [ ] **Step 3:** Viết contract, realm, shader nước/trời; entry nhận `tien-canh`.
- [ ] **Step 4:** PASS. **Chụp** `xianxiashot:tien-canh:6` (GPU) ở trạm toàn cảnh, so khung tháp–trăng của sheet.jpg, ghi ledger. Commit `feat(ui3d): cõi Tiên cảnh — tháp chùa, hồ trăng, các trạm camera`.

### Task 8: Tiên cảnh phần 2 (cực quang, núi sương, đèn lồng trời, hoa đào, sao) — CHECKPOINT duyệt hình

**Files:**
- Create: `src/lib/scene3d/xianxia/shaders/aurora.glsl.ts`, `src/lib/scene3d/xianxia/realms/tien-canh-atmosphere.ts`
- Modify: `src/lib/scene3d/xianxia/realms/tien-canh.ts`
- Test: `src/lib/scene3d/xianxia/realms/tien-canh-atmosphere.test.ts`

**Interfaces:**
- Consumes: `RenderQuality`, `createRandom`, `Vec3`.
- Produces: `LANTERN_COUNT = 240`, `PETAL_COUNT = 600`, `STAR_COUNT = 2000`; `type Atmosphere = { readonly group: Group; update(tSec: number): void; setQuality(q: RenderQuality): void; dispose(): void }`; `createTienCanhAtmosphere(opts: { seed: number }): Atmosphere`; `lanternPosition(seed: number, index: number, tSec: number): Vec3` (trôi lên, quay vòng trong hộp cố định); `visibleCount(base: number, particleDensity: number): number` (= `round(base × density)`). Cực quang xanh–tím bằng shader (uniform `uTime`); núi xa 3 lớp, sương theo độ sâu.

- [ ] **Step 1: Test đỏ**: `visibleCount(240, 0.5) === 120`. `setQuality` đặt `InstancedMesh.count` của đèn lồng/hoa = `visibleCount`. `lanternPosition` tất định; trong một chu kỳ y tăng theo t rồi quay về đáy hộp; luôn nằm trong hộp. Hoa đào luôn trong hộp. `update(t)` đặt `uTime` của cực quang = t. Hai atmosphere cùng seed, cùng t thì ma trận instance 0 bằng nhau. Dispose duyệt cây.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label tien-canh-2 -- pnpm exec vitest run src/lib/scene3d/xianxia/realms/tien-canh-atmosphere.test.ts`.
- [ ] **Step 3:** Viết atmosphere + shader, gắn vào realm.
- [ ] **Step 4:** PASS. **Chụp** `xianxiashot:tien-canh:6` và `xianxiashot:tien-canh:12` (GPU) cạnh sheet.jpg, ghi ledger. **CHECKPOINT:** gửi ảnh (rồng, phượng, cõi) cho chủ kênh duyệt rồi mới sang Task 9. Commit `feat(ui3d): Tiên cảnh — cực quang, núi sương, đèn lồng trời, hoa đào`.

### Task 9: Đường bay camera giữa trạm

**Files:**
- Create: `src/lib/scene3d/xianxia/camera-flight.ts`
- Test: `src/lib/scene3d/xianxia/camera-flight.test.ts`

**Interfaces:**
- Consumes: `CameraStation`.
- Produces: `TRANSITION_SEC = 1.2`; `CLOUD_LIFT = 6`; `cameraFlight(from: CameraStation, to: CameraStation, u: number): CameraStation` (u kẹp [0,1], easing in-out, giữa đường nâng lên qua tầng mây); `cloudOpacity(u: number): number` (= sin(πu)); `cameraDrift(station: CameraStation, tSec: number, still: boolean): CameraStation` (still → đúng station; động → lệch ≤ 0,5 đơn vị, chu kỳ chậm).

- [ ] **Step 1: Test đỏ**: u=0 → from; u=1 → to; u<0 và u>1 bị kẹp. Điểm giữa (u=0,5) cao hơn cả hai trạm ≥ `CLOUD_LIFT`/2. Khoảng cách tới `to` tại u=1 bằng 0 (±1e-9) và tại u=0,9 nhỏ hơn tại u=0,1. KHÔNG đòi giảm đơn điệu: hai trạm gần nhau (< 8 đơn vị) thì nhịp nâng lên mây làm khoảng cách tăng lúc đầu, đó là hành vi đúng (có test riêng cho hai trạm cách 5: vẫn ra đúng `to` ở u=1). Vị trí liên tục: hai mẫu u cách 0,01 lệch < (khoảng cách + 2·`CLOUD_LIFT`)·0,05. fov nội suy. `cloudOpacity(0)=0`, `(0.5)=1`, `(1)≈0`. `cameraDrift(s,t,true)` = s; `cameraDrift(s,t,false)` lệch ≤ 0,5 và đổi theo t.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label camera-flight -- pnpm exec vitest run src/lib/scene3d/xianxia/camera-flight.test.ts`.
- [ ] **Step 3:** Viết `camera-flight.ts`.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): đường bay camera qua tầng mây giữa các trạm`.

### Task 10: Thế giới tu tiên (cõi + trạm + nhân vật + hậu kỳ + chuyển cảnh)

**Files:**
- Create: `src/lib/scene3d/xianxia/world.ts`
- Modify: `src/lib/scene3d/xianxia/entry.ts` (scene là RealmId thì chạy qua world)
- Test: `src/lib/scene3d/xianxia/world.test.ts`

**Interfaces:**
- Consumes: `Realm`, `RealmFactory`, `CameraStation`, `cameraFlight`, `cloudOpacity`, `cameraDrift`, `TRANSITION_SEC`, `createDragon`, `createPhoenix`, `RenderQuality`, `stillQuality`, `postChainPlan`, `createPostChain`, `PostChainFactory`, `RealmChoice`, `resolveImplementedRealm`.
- Produces: `type WorldSize = { width: number; height: number }`; `STILL_DIM = 0.35`; `type RealmSwitch = "applied" | "superseded" | "failed"`; `type XianxiaWorld = { setRealm(choice: RealmChoice): Promise<RealmSwitch>; renderAt(tSec: number): void; setQuality(q: RenderQuality): void; resize(size: WorldSize): void; isBusy(): boolean; dispose(): void }`; `createXianxiaWorld(opts: { renderer: WebGLRenderer; size: WorldSize; quality: RenderQuality; seed?: number; realmFactory?: RealmFactory; resolveRealm?: (id: RealmId) => RealmId; postChainFactory?: PostChainFactory; onError?: (error: unknown) => void }): XianxiaWorld`.
- Hành vi:
  - `setRealm` so `resolveRealm(choice.realm)` với cõi hiện tại. Cùng cõi, khác trạm hoặc khác `still`: không dựng mới, bay giữa trạm. Khác cõi: dựng realm mới, chờ `renderer.compileAsync(scene, camera)` rồi mới bay; trong lúc chờ vẫn vẽ cõi cũ.
  - Promise của `setRealm` KHÔNG BAO GIỜ reject. Kết quả: `"applied"` khi cõi/trạm đã sẵn sàng bay (hoặc no-op vì trùng choice); `"superseded"` ngay khi bị lời gọi sau đè; `"failed"` khi dựng realm hoặc `compileAsync` ném (gọi `onError`, dispose realm mới, giữ cõi cũ). Engine gọi kiểu fire-and-forget mà không sinh unhandled rejection.
  - Gọi dồn thì lần cuối thắng; realm trung gian dispose. Mốc bắt đầu bay = `tSec` của `renderAt` đầu tiên sau khi sẵn sàng.
  - Khi bay: camera = `cameraFlight`, plane mây phủ màn với độ đục `cloudOpacity`. Đổi cõi: actor được `scene.add` sang cảnh mới và gọi `setPath(realm.actorPaths.x, TRANSITION_SEC)`.
  - `still`: camera = station cố định, realm nhận `stillQuality(q)`, lớp phủ tối độ đục `STILL_DIM`.
  - `setQuality` khi `isBusy()` thì hoãn, hết bận mới áp. Khi áp: `realm.setQuality`, actor `setQuality`; nếu `postChainPlan` mới khác plan cũ (postFx bật/tắt, bloomScale, smaa) thì dispose chain cũ và gọi factory với plan mới (`bloomScale:null` → không chain, render thẳng).
  - Renderer: `setClearColor(0x05060a, 1)`, `toneMapping = ACESFilmicToneMapping`.
  - `resize` đọc `renderer.getPixelRatio()`, lập lại plan (bật/tắt SMAA khi qua ngưỡng 1,5) và gọi `chain.setSize`.
  - Renderer giả trong test (ép kiểu `WebGLRenderer`) có: `render`, `getPixelRatio`, `compileAsync`, `setClearColor`, `toneMapping`, `toneMappingExposure`.

- [ ] **Step 1: Test đỏ** (renderer giả + `realmFactory` giả đếm dispose + `postChainFactory` giả ghi lời gọi; `resolveRealm` = identity để có nhiều cõi):
  - (a) **Hàm thuần của t**: world A `renderAt(6)` ngay; world B `renderAt(0)` rồi `renderAt(6)`. Camera position và `headPosition` rồng của hai world bằng nhau (±1e-6).
  - (b) Trước khi `compileAsync` resolve: `renderAt` vẽ scene cũ, `isBusy()` true. Sau resolve: `renderAt(t0)` bắt đầu bay, `isBusy()` true tới `t0+1.2`, sau đó false.
  - (c) Gọi dồn A→B→C trước khi compile xong: chỉ C sống; A, B mỗi cái dispose đúng 1 lần. Promise A và B resolve `"superseded"`, C resolve `"applied"`. `compileAsync` giả reject → promise resolve `"failed"`, `onError` được gọi 1 lần, realm mới bị dispose, `renderAt` vẫn vẽ scene cũ. Không có unhandled rejection: test bắt `process.on("unhandledRejection")` và kỳ vọng 0 lần.
  - (d) **Cùng cõi** (resolveRealm mặc định): `setRealm({realm:"tien-canh", still:false})` rồi `setRealm({realm:"day-bien", still:false})`. Factory gọi 1 lần, có bay 1,2 s, cuối cùng camera = `stationFor("day-bien")`. Gọi lại đúng choice hiện tại thì không bay.
  - (e) **Nhân vật liên tục**: đổi cõi có `actorPaths` khác, head rồng giữa hai khung liên tiếp quanh mốc đổi lệch < 2·speed/60.
  - (f) `setQuality(particleDensity 0.5)` lúc đang bay thì realm chưa nhận; hết bay thì nhận.
  - (g) `still:true`: `renderAt(1)` và `renderAt(5)` cùng camera; realm nhận `particleDensity` ×0,4; overlay opacity 0,35.
  - (h) postFx false: `postChainFactory` không được gọi, `renderer.render` được gọi. postFx true + pixelRatio 2: factory nhận plan `smaa:false`. `resize` sang pixelRatio 1: plan mới `smaa:true`, `camera.aspect = w/h`.
  - (i) `setClearColor` có alpha 1.
  - (j) `dispose` giải phóng realm, actor, chain, mỗi thứ đúng 1 lần.
  - (k) **setQuality đổi hậu kỳ** (khi không bận): C1→C2 (bloomScale 0,5→0,25) thì chain cũ dispose 1 lần, factory nhận plan `bloomScale:0.25`. H→A (postFx false) thì chain dispose, factory không được gọi thêm, khung sau gọi `renderer.render` trực tiếp. A→H thì factory được gọi lại với `bloomScale:0.25`. Chỉ đổi `particleDensity` thì không dựng lại chain.
  - (l) **Đổi DPR khi hạ C3→H**: renderer giả `getPixelRatio` đổi 2 → 1,5, rồi `setQuality(H)` + `resize(size)` → `chain.setSize(w, h, 1.5)` được gọi và plan vẫn `smaa:false`. `resize` áp ngay cả khi đang bận (chỉ `setQuality` bị hoãn).
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label world -- pnpm exec vitest run src/lib/scene3d/xianxia/world.test.ts`.
- [ ] **Step 3:** Viết `world.ts`. Entry dùng world cho RealmId: `await world.setRealm({realm, still:false})` (kết quả khác `"applied"` thì ném lỗi để pipeline báo rõ), rồi khung i vẽ ở `startSec + i/fps`. Lần dựng đầu không có cõi cũ nên không bay; ghi điều này trong doc của entry/world.
- [ ] **Step 4:** PASS. **Chụp** `xianxiashot:tien-canh:6` (qua world, có bloom), so với ảnh Task 8 và sheet.jpg, ghi ledger. Commit `feat(ui3d): thế giới tu tiên — trạm camera, chuyển cảnh qua mây, nhân vật dùng chung`.

### Task 11: Nhịp vẽ web — đồng hồ, cổng 60 fps, governor, theo dõi DPR

**Files:**
- Create: `src/components/three/frame-clock.ts`, `src/components/three/governor.ts`, `src/components/three/dpr-watch.ts`
- Test: `src/components/three/frame-clock.test.ts`, `src/components/three/governor.test.ts`, `src/components/three/dpr-watch.test.ts`

**Interfaces:**
- Produces: `MAX_STEP_SEC = 0.1`; `type FrameClock = { advance(nowMs: number): number; reset(): void }`; `createFrameClock(maxStepSec = MAX_STEP_SEC): FrameClock` (lần đầu trả 0; mỗi lần cộng `min(Δ, maxStepSec)`; trả thời gian thế giới, đơn vị giây); `type FrameGate = { shouldRender(nowMs: number): boolean; reset(): void }`; `createFrameGate(fps: number): FrameGate` (bộ tích luỹ hạn kế tiếp `due += 1000/fps`; trễ quá 1 chu kỳ thì `due = now`; dung sai 2 ms); `type Governor = { sample(nowMs: number): boolean; reset(): void }`; `createGovernor(opts?: { windowMs?: number; maxAvgMs?: number; stallMs?: number }): Governor` (mặc định 2000/20/250; true = cần hạ bậc); `type MediaQueryLike = { addEventListener(type: "change", cb: () => void): void; removeEventListener(type: "change", cb: () => void): void }`; `watchPixelRatio(onChange: (dpr: number) => void, env: { matchMedia(query: string): MediaQueryLike; devicePixelRatio(): number }): () => void` (đăng ký `(resolution: <dpr>dppx)`; khi đổi thì gọi `onChange` và đăng ký lại với DPR mới).

- [ ] **Step 1: Test đỏ**: clock: `advance(0)=0`, `advance(16)=0.016`, `advance(600_016)=0.116` (kẹp). gate: nhịp 144 Hz trong 1 s → 58–62 lần true; 60 Hz → 59–61; fps 30 trên 60 Hz → 29–31; khung trễ 500 ms không gây vẽ dồn (lần kế chỉ 1 true). governor: 2 s nhịp 30 ms → true đúng 1 lần rồi tự reset; 2 s nhịp 16 ms → false; delta > 250 ms bị bỏ qua; `reset()` giữa cửa sổ xoá tích luỹ (1 s chậm + reset + 1,5 s nhanh → false). dpr-watch: matchMedia giả nhận query `(resolution: 2dppx)`; bắn change với DPR mới 1 → `onChange(1)`, gỡ listener cũ, đăng ký `(resolution: 1dppx)`; hàm huỷ gỡ listener cuối.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label web-rhythm -- pnpm exec vitest run src/components/three/frame-clock.test.ts src/components/three/governor.test.ts src/components/three/dpr-watch.test.ts`.
- [ ] **Step 3:** Viết 3 module.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): đồng hồ kẹp bước, cổng 60 fps, governor, theo dõi DPR`.

### Task 12: Trạng thái nền + poster theo cõi + cờ gỡ lỗi (module thuần, không three)

**Files:**
- Create: `src/lib/scene3d/xianxia/poster.ts`, `src/components/three/backdrop-state.ts`, `src/components/three/debug-flags.ts`, `src/components/three/renderer-options.ts`, `src/components/three/static-graph.test-util.ts`
- Test: `src/lib/scene3d/xianxia/poster.test.ts`, `src/components/three/backdrop-state.test.ts`, `src/components/three/debug-flags.test.ts`, `src/components/three/static-graph.test.ts`

**Interfaces:**
- Consumes: `RealmId`, `realmForPath`, `resolveImplementedRealm`, `Tier`.
- Produces:
  - `poster.ts`: `posterUrl(realm: RealmId): string` (= `/realms/${resolveImplementedRealm(realm)}.webp`); `POSTER_SIZE = { width: 1600, height: 900 }`; `POSTER_MAX_BYTES = 150_000`; `POSTER_QUALITY_STEPS = [78, 70, 62, 55]`.
  - `backdrop-state.ts`: `type BackdropView = { canvas: boolean; posterUrl: string }`; `backdropView(input: { pathname: string; reducedMotion: boolean; fellBack: boolean; tier: Tier }): BackdropView`.
  - `debug-flags.ts`: `type BackdropDebug = { hud: boolean; governor: boolean; forceTier: Tier | null }`; `parseBackdropDebug(search: string): BackdropDebug` (`?fps=1` → hud; `?quality=cinematic|hero|ambient` → forceTier + governor false; `?governor=off` → governor false; giá trị lạ bỏ qua); `type HudStats = { fps: number; avgMs: number; tier: Tier; gpu: string; dpr: number }`; `formatHud(s: HudStats): string` (vd `"cinematic · 59.8 fps · 16.7 ms · DPR 2 · NVIDIA GeForce …"`).
  - `static-graph.test-util.ts` (chỉ dùng trong test): `staticBundleInputs(entry: string): Promise<string[]>`. Hàm chạy esbuild thật (`bundle`, `splitting`, `format:"esm"`, `platform:"browser"`, `write:false`, `outdir` ảo, `metafile:true`, `jsx:"automatic"`, `plugins:[threeResolvePlugin]`, external `react`, `react/*`, `next`, `next/*`; alias `@/` lấy từ tsconfig). Kết quả là mọi input của output entry cộng các chunk nó import TĨNH (đi theo `outputs[x].imports` có `kind === "import-statement"`, bỏ `dynamic-import`), tức đồ thị import bắc cầu thật.
  - `renderer-options.ts`: `rendererOptions(tier: Tier): { antialias: false; alpha: false; powerPreference: "high-performance" | "low-power"; preserveDrawingBuffer: false }`.

- [ ] **Step 1: Test đỏ**: `posterUrl("day-bien") === "/realms/tien-canh.webp"`. `backdropView` với `/`, `/videos`, `/videos/42`, `/series`, `/studio` + reducedMotion → canvas false, poster `/realms/tien-canh.webp` (pha 1 không 404). fellBack → canvas false; tier poster → canvas false; bình thường → canvas true. **Đồ thị import bắc cầu** (`static-graph.test.ts`): `staticBundleInputs` của `poster.ts`, `backdrop-state.ts`, `debug-flags.ts` không chứa path nào có `node_modules/three/` hoặc `src/lib/scene3d/xianxia/world`. Đối chứng: `staticBundleInputs("pipeline/fixtures/three-jsm-entry.ts")` CÓ `node_modules/three/`, chứng minh công cụ bắt được. `parseBackdropDebug("?fps=1&quality=cinematic")` → `{hud:true, governor:false, forceTier:"cinematic"}`; `"?quality=foo"` → mặc định. `formatHud` ra đúng chuỗi mẫu. `rendererOptions("cinematic")` và `("hero")` có `powerPreference` `"high-performance"`, `("ambient")` có `"low-power"`; `alpha` luôn false.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label web-state -- pnpm exec vitest run src/lib/scene3d/xianxia/poster.test.ts src/components/three/backdrop-state.test.ts src/components/three/debug-flags.test.ts src/components/three/static-graph.test.ts`.
- [ ] **Step 3:** Viết 4 module.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): poster theo cõi đã dựng, trạng thái nền, cờ gỡ lỗi`.

### Task 13: Xuất phim — clip 25 fps + poster cõi

**Files:**
- Modify: `pipeline/xianxia-clip.ts`, `pipeline/xianxia-command.ts` (thêm `xianxiaclip:`, `xianxiaposter`; `render.ts` không đổi thêm)
- Create: `public/realms/tien-canh.webp` (sinh bằng lệnh)
- Test: `pipeline/xianxia-clip.test.ts`, `pipeline/xianxia-command.test.ts` (thêm)

**Interfaces:**
- Consumes: `bundleBrowserEntry`, `findChrome`, `chromeLaunchOptions`, `assertRendererMatches`, `startEncoder(out, fps)`, `attachEncoder`, `captureFrames`, `XIANXIA_FPS`, `IMPLEMENTED_REALMS`, `POSTER_SIZE`, `POSTER_MAX_BYTES`, `POSTER_QUALITY_STEPS`, `runXianxiaShot`.
- Produces: `type ClipConfig = { realm: RealmId; seconds: number; fps: number; width: number; height: number; supersample: number }`; `parseXianxiaClipArg(arg: string): ClipConfig` (cú pháp `xianxiaclip:<realm>:<giây>[:<W>x<H>]`; mặc định fps 25, 1920×1080, supersample 1,5; giây nguyên 1–60; chỉ nhận cõi trong `IMPLEMENTED_REALMS`); `clipFrameCount(c: ClipConfig): number` (= `round(seconds × fps)`); `XIANXIA_FRAME_TIMEOUT_MS = 30_000`; `runXianxiaClip(c: ClipConfig, opts: { out: string; gpu: boolean; log: (s: string) => void }): Promise<{ frames: number; renderer: string; totalMs: number }>`; `posterWebpArgs(input: string, output: string, quality: number): string[]` (ffmpeg `-vf scale=1600:900 -c:v libwebp -quality <q>`); `runXianxiaPoster(opts: { outDir: string; gpu: boolean; log: (s: string) => void }): Promise<string[]>` (mỗi cõi đã dựng chụp t=6, thử lần lượt `POSTER_QUALITY_STEPS` tới khi ≤ 150 KB, không đạt thì ném lỗi). Lệnh: `XIANXIA_GPU=1 pnpm exec tsx --tsconfig tsconfig.json pipeline/render.ts xianxiaclip:tien-canh:5` (ra `XIANXIA_CLIP_OUT`, mặc định `.devkit/shots/xianxia-tien-canh-5s.mp4`) và `… xianxiaposter` (ra `public/realms/`).

- [ ] **Step 1: Test đỏ**: `parseXianxiaClipArg("xianxiaclip:tien-canh:5")` → `{realm:"tien-canh", seconds:5, fps:25, width:1920, height:1080, supersample:1.5}`; `":3840x2160"` nhận 4K; giây 0, 61, cõi `day-bien` (chưa dựng), cõi lạ, `1921x1080` ném lỗi, message có cú pháp đúng. `clipFrameCount` của 5 s = 125. Test "chưa hỗ trợ" của Task 5 đổi thành: `xianxiaCommand("xianxiaclip:tien-canh:5")` không còn trả `null`. `xianxiaCommand("xianxiaclip:day-bien:5")` reject với lỗi cú pháp/cõi chưa dựng. `posterWebpArgs("a.jpg","b.webp",78)` chứa `scale=1600:900`, `libwebp`, `"-quality","78"`.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label clip -- pnpm exec vitest run pipeline/xianxia-clip.test.ts pipeline/xianxia-command.test.ts`.
- [ ] **Step 3:** Viết `runXianxiaClip`, `runXianxiaPoster`, nhánh mới trong `xianxiaCommand`.
- [ ] **Step 4:** PASS. Chạy `XIANXIA_GPU=1 … xianxiaposter` → `public/realms/tien-canh.webp` ≤ 150 KB (`ls -l`), mở xem. Chạy `XIANXIA_GPU=1 … xianxiaclip:tien-canh:5`, ghi thời gian/khung từ log. `ffprobe -v error -show_entries stream=width,height,r_frame_rate,nb_frames -show_entries format=duration <file>` → 1920×1080, 25/1, 125 khung, 5,0 s. Trích 3 khung (đầu/giữa/cuối) để xem. Chạy thêm 1 s bằng SwiftShader (không GPU) để ước thời gian khi không có GPU, ghi vào ledger (kỳ vọng ≤ 30 s/khung ở 2880×1620, dưới `XIANXIA_FRAME_TIMEOUT_MS`). Commit `feat(ui3d): xuất clip tu tiên 25 fps + poster cõi`.

### Task 13b: Chính sách tick của engine (module thuần, có test)

Mọi quyết định của vòng rAF nằm ở đây; Task 14 chỉ nối dây.

**Files:**
- Create: `src/components/three/engine-policy.ts`
- Modify: `src/components/three/tier.ts` (thêm `profileForTier`)
- Test: `src/components/three/engine-policy.test.ts`, `src/components/three/tier.test.ts` (thêm)

**Interfaces:**
- Consumes: `QualityProfile`, `Tier`, `downgradeProfile`, `toRenderQuality`, `RenderQuality`, `BackdropDebug`, `rendererOptions`, `createGovernor`, `Governor`, `createFrameGate`, `FrameGate`.
- Produces: `profileForTier(tier: Tier): QualityProfile` trong tier.ts (bậc cao nhất của tier: cinematic → C0, hero → H, ambient → A, poster → P); `type PolicyEffect = { kind: "none" } | { kind: "requality"; profile: QualityProfile; quality: RenderQuality; dprCap: number } | { kind: "poster" }`; `type TickDecision = { render: boolean; effect: PolicyEffect }`; `type EnginePolicy = { tick(nowMs: number, busy: boolean): TickDecision; profile(): QualityProfile; resume(): void }`; `createEnginePolicy(opts: { initial: QualityProfile; debug: BackdropDebug; governor?: Governor; gateFactory?: (fps: number) => FrameGate }): EnginePolicy`; `type StartupPlan = { profile: QualityProfile; renderer: ReturnType<typeof rendererOptions>; quality: RenderQuality; dprCap: number }`; `startupPlan(policy: EnginePolicy): StartupPlan` (mọi thứ lúc dựng lấy từ `policy.profile()`, tức ĐÃ áp forceTier/governor, không lấy thẳng từ `pickProfile`).
- Hành vi:
  - `debug.forceTier` → profile ban đầu = `profileForTier(forceTier)` và khoá bậc. `debug.governor === false` → khoá bậc.
  - Mỗi `tick`: nếu `busy` thì `governor.reset()`, không hạ bậc. Ngược lại thì `governor.sample(nowMs)`; true và không khoá thì `next = downgradeProfile(current)`. `next.tier === "poster"` → effect `poster`. Còn lại → effect `requality` với `quality = toRenderQuality(next)`, `dprCap = next.dprCap`. Không bao giờ có effect "dựng lại cảnh".
  - `next.fps` khác fps cũ (H→A: 60→30) thì dựng lại gate bằng `gateFactory(next.fps)`.
  - `render = gate.shouldRender(nowMs)`; khung đã hạ bậc trả `render:false`.
  - `resume()` (tab hiện lại / hết cuộn) reset governor + gate.

- [ ] **Step 1: Test đỏ** (governor/gate thật, nhịp giả):
  - (a) `busy=true` 3 s với nhịp 30 ms → mọi effect `none`. Sau khi hết bận, 2 s nhịp 30 ms → đúng 1 effect `requality` với profile C1. Hết bận ngay sau một cửa sổ chậm thì không hạ oan (governor đã reset trong lúc bận).
  - (b) Nhịp 30 ms kéo dài từ C0 → chuỗi effect C1, C2, C3, H, A rồi `poster` (đúng 6 effect, cách nhau ≥ 2 s). Effect H→A có `quality.postFx === false`, `dprCap === 1`.
  - (c) Sau khi về A, 1 s nhịp 60 Hz (16,7 ms) → 29–31 lần `render:true`. Ở C0, 1 s nhịp 144 Hz → 58–62.
  - (d) `forceTier:"hero"` → `profile()` = H; nhịp chậm 10 s → không effect nào. `governor:false` từ C0 → không effect.
  - (e) `resume()` giữa cửa sổ chậm → cửa sổ tính lại từ đầu.
  - (f) `profileForTier` trả đúng C0/H/A/P của bảng Task 2b.
  - (g) `startupPlan(createEnginePolicy({initial: C0, debug: {forceTier:"hero", …}}))` → `profile` = H, `quality = toRenderQuality(H)`, `dprCap = 1.5`, `renderer.powerPreference = "high-performance"`. forceTier `"ambient"` → `low-power`, `quality.postFx = false`. Không có cờ → C0.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label engine-policy -- pnpm exec vitest run src/components/three/engine-policy.test.ts src/components/three/tier.test.ts`.
- [ ] **Step 3:** Viết `engine-policy.ts`, thêm `profileForTier`.
- [ ] **Step 4:** PASS. Commit `feat(ui3d): chính sách tick của nền 3D — hạ bậc không dựng lại, khoá bậc khi gỡ lỗi`.

### Task 14: Gắn thế giới vào nền web, xoá cảnh cũ, scrim

**Files:**
- Create: `src/components/three/scenes/xianxia.ts`
- Modify: `src/components/three/engine.ts`, `src/components/three/ambient-root.tsx`, `src/components/three/tier.ts` (xoá `resolveScene`, `needsSceneRebuild`, import `RouteScene`), `src/components/three/scenes/shared.ts` (chỉ giữ `SceneSize`, `Pointer` và re-export `createRandom` nếu còn người dùng), `src/app/globals.css` (`.content-scrim`), `src/app/layout.tsx` (gắn scrim nếu cần)
- Delete: `src/components/three/route-scene.ts`, `src/components/three/route-scene.test.ts`, `src/components/three/scenes/{hero,hero-lite,ambient,nebula}.ts`, `src/components/three/shaders/{fresnel,particles}.glsl.ts` (nếu không còn ai import)
- Test: `src/components/three/scenes/xianxia.test.ts`, `src/components/three/ambient-root-imports.test.ts` (dùng `staticBundleInputs` của Task 12), sửa `tier.test.ts` (bỏ test `resolveScene`/`needsSceneRebuild`)

**Interfaces:**
- Consumes: `createXianxiaWorld`, `XianxiaWorld`, `toRenderQuality`, `pickProfile`, `downgradeProfile`, `createFrameClock`, `createEnginePolicy`, `profileForTier`, `watchPixelRatio`, `backdropView`, `parseBackdropDebug`, `formatHud`, `rendererOptions`, `realmForPath`.
- Produces: `type XianxiaBackdrop = { init(renderer: WebGLRenderer, size: SceneSize): void; frame(nowMs: number): void; resize(size: SceneSize): void; applyRequality(quality: RenderQuality, pixelRatio: number, size: SceneSize): void; setRealm(choice: RealmChoice): void; setQuality(q: RenderQuality): void; isBusy(): boolean; dispose(): void }`; `createXianxiaBackdrop(opts: { quality: RenderQuality; onFailed: () => void; log?: (message: string) => void; worldFactory?: typeof createXianxiaWorld }): XianxiaBackdrop` (giữ `FrameClock`; `frame(nowMs)` → `world.renderAt(clock.advance(nowMs))`; truyền `onError` cho world → `log`; `setRealm` nhận `"failed"` → `log("[ui3d] dựng cõi lỗi")` + `onFailed()`); thêm vào `XianxiaBackdrop`: `applyRequality(quality: RenderQuality, pixelRatio: number, size: SceneSize): void` (thứ tự bắt buộc: `renderer.setPixelRatio(pixelRatio)` → `world.setQuality(quality)` → `world.resize(size)`, để EffectComposer + render target theo DPR mới); `Engine = { setRealm(choice: RealmChoice): void; dispose(): void }`; `EngineOptions` thêm `debug: BackdropDebug`.
- Engine:
  - Khởi tạo: `policy = createEnginePolicy({initial: options.profile, debug})`, `plan = startupPlan(policy)`. `new WebGLRenderer({canvas, ...plan.renderer})`, `createXianxiaBackdrop({quality: plan.quality, onFailed: goPoster})`, DPR cap = `plan.dprCap`. Không dùng `options.profile` trực tiếp sau dòng này. Mọi tier trừ poster chạy `XianxiaBackdrop` (Ruling 5). HUD đọc tier từ `policy.profile()`.
  - Chỉ nối dây, không quyết định: `tick` gọi `policy.tick(now, backdrop.isBusy())`. Effect `requality` → `backdrop.applyRequality(effect.quality, min(devicePixelRatio, effect.dprCap), size)` (setPixelRatio → setQuality → resize; không gọi riêng lẻ). `onFailed` (world dựng cõi lỗi) → `goPoster()`; ambient-root hiện poster của cõi hiện tại qua `backdropView`. Effect `poster` → `goPoster()`. `render` true → `backdrop.frame(now)`. Bỏ `minInterval`, `governorTrips`, `HERO_DPR_CAP`. Hiện lại tab / hết cuộn → `policy.resume()`. `watchPixelRatio` → `applySize`. `backdrop.setRealm(choice)` là fire-and-forget (promise không reject, Task 10).
  - `debug.hud` thì mỗi 2 s ghi `formatHud(...)` vào `<div data-ui3d-hud>` cố định góc phải dưới, gán `document.documentElement.dataset.ui3d = JSON.stringify(stats)` và `console.info("[ui3d]", …)`. GPU string đọc từ `WEBGL_debug_renderer_info`.
- `ambient-root.tsx`: dùng `backdropView` cho poster/canvas. Poster là `<div>` có `backgroundImage: url(posterUrl)` dạng cover + màu nền tối dự phòng. Gọi `engine.setRealm(realmForPath(pathname))`; `parseBackdropDebug(location.search)` truyền vào engine.
- CSS: `.content-scrim` là gradient từ `rgba(5,6,10,0)` tới `rgba(5,6,10,.55)` dưới vùng `main`, pointer-events none. Độ đục chỉnh theo số đo ở Task 15.

- [ ] **Step 1: Test đỏ**: (`scenes/xianxia.test.ts`, worldFactory giả) `frame(0)` rồi `frame(600_000)` → world nhận `renderAt(0)`, `renderAt(0.1)` (kẹp ở web, world nhận thời gian tuyệt đối); `setRealm({realm:"day-bien", still:true})` chuyển NGUYÊN choice sang world; world giả trả promise `"failed"` thì adapter không ném, không unhandled rejection, `log` được gọi 1 lần với chuỗi chứa "dựng cõi lỗi", `onFailed` được gọi đúng 1 lần (`"superseded"`/`"applied"` thì không gọi); `applyRequality(qH, 1.5, size)` → thứ tự lời gọi ghi được là `renderer.setPixelRatio(1.5)`, `world.setQuality(qH)`, `world.resize(size)`; `onError` của world chuyển sang `log`; `setQuality`/`resize`/`isBusy` chuyển thẳng sang world; `dispose` gọi `world.dispose` 1 lần. (`ambient-root-imports.test.ts`) `staticBundleInputs("src/components/three/ambient-root.tsx")` (đồ thị bắc cầu, không quét chữ) không chứa `node_modules/three/`, `src/components/three/engine.ts`, `src/lib/scene3d/xianxia/world.ts`. Toàn bộ metafile (gồm chunk động) PHẢI có `node_modules/three/`, chứng minh three chỉ vào qua `import()` động. `tier.test.ts` không còn import `resolveScene`.
- [ ] **Step 2:** FAIL; commit test, `test-first.sh record --task TU-TIEN-UI --label web-wire -- pnpm exec vitest run src/components/three`.
- [ ] **Step 3:** Đọc `node_modules/next/dist/docs/` phần client component/`usePathname` trước khi sửa `.tsx`. Viết adapter, sửa engine + ambient-root, xoá file cũ, thêm CSS scrim.
- [ ] **Step 4:** `pnpm exec vitest run src/components/three src/lib/scene3d` → PASS; `pnpm exec tsc --noEmit` sạch; `pnpm exec eslint src/components/three src/lib/scene3d`. **Chụp nhanh** `/` 1920×1080 bằng Chrome GPU với `?fps=1&quality=cinematic` (script Task 15 Step 1), so sheet.jpg. Commit `feat(ui3d): nền web chạy thế giới tu tiên theo route, bỏ cảnh cũ`.

### Task 15: Kiểm chứng hình ảnh, hiệu năng, tương phản

**Files:**
- Create: `docs/credits-3d.md` (nếu dùng CC0; ngược lại ghi "toàn bộ dựng thủ tục"). Script ngoài repo: `C:/Users/admin/ui-shots/tu-tien-shots.mjs`, `C:/Users/admin/ui-shots/tu-tien-contrast.mjs`.
- Chỉ sửa code khi phát hiện lỗi (mỗi lỗi: test đỏ → sửa). Gom minor dời từ Task 1: `FALLBACK_CHOICE` trả bản sao, test ranh giới `/videos-old` → tran-phap (test đỏ trước, nhãn `realm-minor`).

- [ ] **Step 0: Môi trường**: chép env từ repo chính, KHÔNG commit (`.env*` đã gitignore): `cp C:/Users/admin/ma-ton-studio/.env.local C:/Users/admin/ma-ton-studio-feat-TU-TIEN-UI/.env.local`, rồi `git -C C:/Users/admin/ma-ton-studio-feat-TU-TIEN-UI check-ignore .env.local` phải in tên file. Dev server riêng cổng 3100: `ADMIN_USER=local ADMIN_PASSWORD=localpass pnpm -C C:/Users/admin/ma-ton-studio-feat-TU-TIEN-UI exec next dev -p 3100`.
- [ ] **Step 1a: Gate UI devkit**: `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/verification.sh --root C:/Users/admin/ma-ton-studio-feat-TU-TIEN-UI ui-shots --start "ADMIN_USER=local ADMIN_PASSWORD=localpass pnpm exec next dev -p 3100" --url http://localhost:3100 --paths "/,/videos,/series"`. Lệnh chạy được thì dùng bằng chứng của nó cho review UI. Lỗi hoặc BLOCKED thì ghi lý do vào ledger (không coi là PASS) và dựa vào Step 1b.
- [ ] **Step 1b: Chụp có GPU**: script playwright-core dùng `executablePath` = Chrome hệ thống, `headless:true`, args `--use-angle=d3d11 --ignore-gpu-blocklist` (không mở cửa sổ, không chiếm màn hình chủ kênh). Lấy id video thật bằng cách mở `/videos` và đọc `href` của `a[href^="/videos/"]` đầu tiên.
  - Mở `/?fps=1&quality=cinematic`, `/videos?…`, `/series?…`, `/videos/<id>?…` ở 1920×1080 DPR 2 và 1280×800. Chờ `document.documentElement.dataset.ui3d` có `fps>0` rồi chụp. HUD hiện trong ảnh; `dataset.ui3d` (tier + GPU) ghi ra `<ảnh>.json`.
  - GPU string là SwiftShader thì DỪNG và báo.
  - Chụp thêm 390×844 (không cờ, để governor tự chạy).
  - Mở xem từng ảnh: rồng + phượng thấy rõ ở `/`; bố cục `/`, `/videos`, `/series` khác nhau (trạm khác); `/videos/<id>` mờ + hạt thưa.
- [ ] **Step 2: Chuyển cảnh**: quay 6 s (`recordVideo`, headless + d3d11) bấm Hôm nay → Video → Truyện. Xem lớp mây và rồng bay liên tục (cùng cõi, khác trạm).
- [ ] **Step 3: Fps**: `/?fps=1&quality=cinematic` chạy 10 s, đọc fps trung bình/thấp nhất từ log `[ui3d]`. `/?fps=1` (governor bật) chạy 20 s, ghi tier cuối. Mô phỏng di động (CDP `Emulation.setCPUThrottlingRate` 4, viewport 390): không treo, governor hạ bậc. Ghi số vào ledger.
- [ ] **Step 4: Tương phản**: `tu-tien-contrast.mjs` lấy từng phần tử chữ 14–16px trong `.glass` ở `/`, `/videos`, `/series`. Chụp vùng đó với chữ `color: transparent`, vẽ ảnh vào canvas trong trang, tính độ sáng tương đối p95 của nền, so với màu chữ (`getComputedStyle`) theo công thức WCAG → tỉ số phải ≥ 4,5. Không đạt thì tăng độ đục `.content-scrim` rồi đo lại. Ghi bảng tỉ số vào ledger.
- [ ] **Step 5: Reduced-motion**: `emulateMedia({reducedMotion:"reduce"})` ở `/videos` → poster `/realms/tien-canh.webp` trả 200 (không 404).
- [ ] **Step 6:** `pnpm exec vitest run` toàn bộ, `pnpm exec tsc --noEmit`, eslint file đổi, `bash C:/Users/admin/devkit-global/plugins/devkit-core/scripts/clean-scan.sh --branch`, `verify.sh large`. Commit credits + sửa lỗi (nếu có).

---

## Thay đổi so với bản trước (theo `.devkit/reviews/TU-TIEN-UI-plan.md`)

Đánh số task mới: 1, 2 (xong) · 2b · 3 refactor pipeline · 4 rồng · 5 entry + chụp khung · 6 phượng · 7–8 Tiên cảnh · 9 camera · 10 world · 11–12 module web thuần · 13 clip + poster · 13b chính sách tick engine · 14 gắn web · 15 kiểm chứng.

| Finding (review) | Vấn đề | Xử lý ở |
|---|---|---|
| major three-render:91 | alias esbuild làm hỏng subpath jsm | Task 3 (`threeResolvePlugin` `^three$` + jsm; test đóng gói fixture + terrain), Task 5 (test đóng gói entry xianxia) |
| major three-render:130 | ffmpeg cứng 25 fps; renderNow chỉ dành cho terrain | Task 3 (refactor riêng: `encoderArgs(out,fps)`, `startEncoder`, `attachEncoder`, `captureFrames`), Task 13 (clip 25 fps, 125 khung = 5 s) |
| major three-render:25-46 | findChrome hỏng trên Windows | Task 3 (Program Files / x86 / LOCALAPPDATA + `chrome.exe`, có test) |
| major plan:117,120,150 | world kẹp dt nên không thuần theo t | Global Constraints; Task 10 test (a); Task 11 `createFrameClock`; Task 14 adapter kẹp ở web |
| major plan:116-117 | lib phụ thuộc tier.ts | Task 2b (`RenderQuality` trong lib, `toRenderQuality`) — Ruling 7 |
| major plan:116-117 (setPath) | không có `setPath`, rồng nhảy vị trí | Task 4 (`createPathTrack`, `setPath(path, blendSec)`, test liên tục), Task 6, Task 10 test (e) |
| major hạ tầng test | .tsx không chạy, thiếu jsdom, SMAA `new Image()`, renderer giả thiếu method | Chọn tách logic sang `.ts` thuần, KHÔNG jsdom (Task 12, 14); tiêm `postChainFactory` (Task 5, 10); không dựng SMAA/composer trong test; renderer giả liệt kê đủ method (Task 10) |
| major posterUrl | ảnh 404 ở cõi chưa dựng | Task 12 (`posterUrl` qua `resolveImplementedRealm`, test `/videos`, `/videos/42`, `/series`, `/studio`), Task 15 Step 5 |
| major resolveScene/ambient | điện thoại vẫn chạy nebula cũ | Task 2b (ambient 30 fps), Task 14 (mọi tier chạy XianxiaWorld, xoá hero/hero-lite/ambient/nebula/route-scene) — Ruling 5 |
| major chuỗi hạ bậc | lệch spec | Task 2b (bảng 7 bậc theo Ruling 4 + test bất biến thứ tự) |
| major hiệu năng | low-power, 144 fps, compile đồng bộ, fill-rate | Task 2b (bloomScale 0,5); Task 5 (`postChainPlan` bỏ SMAA khi DPR ≥ 2, bloom setSize theo scale); Task 10 (`compileAsync` trước khi bay, `isBusy`); Task 11 (cổng 60 fps, governor reset); Task 12/14 (`high-performance`, `alpha:false`) |
| major bằng chứng Task 9 cũ | headless SwiftShader, governor đổi tier, `?fps=1` không thuộc task code | Task 3 (`chromeLaunchOptions` GPU, `assertRendererMatches`); Task 12 (cờ `?fps=1`, `?quality=`, `?governor=off`, `formatHud`); Task 14 (HUD + `dataset.ui3d` + GPU string — task có code); Task 15 (Chrome headless + ANGLE d3d11, không mở cửa sổ; SwiftShader thì dừng) |
| major cùng cõi | không định nghĩa chuyển cảnh cùng cõi | Task 7 (`stationFor`, 6 trạm), Task 9, Task 10 test (d), Task 15 Step 2 — Ruling 6 |
| major thứ tự/cỡ task | hình chỉ xem ở cuối; Task 5/8 cũ quá to | Task 5 (entry + `xianxiashot` ngay sau rồng); chụp so sheet.jpg ở Task 5–8, 10, 14; checkpoint chủ kênh cuối Task 8; tách cõi thành Task 7/8; tách xuất phim thành Task 3 (refactor) / 5 (chụp khung) / 13 (clip + poster) — Ruling 8 |
| minor test yếu | "không ném", hộp lỏng, chỉ kiểm tên nhóm; CanvasTexture | Task 4 (đốt 0 trên quỹ đạo, góc < 35°, độ dài thân); Task 7 (NDC 1/3 khung, trăng sau tháp, độ cao trạm); Task 8 (vị trí đèn lồng); dispose kiểm bằng duyệt cây; cấm `CanvasTexture` trong lib |
| minor DPR | ResizeObserver không bắn khi đổi DPR | Task 11 `watchPixelRatio`; Task 14 nối vào engine |
| minor `/videos/[id]` | thiếu hạt giảm + nền mờ | Task 2b `stillQuality`; Task 10 test (g) (`STILL_DIM` 0,35, hạt ×0,4) |
| minor scrim AA | không đo tương phản | Task 15 Step 4 (script đo tỉ số WCAG, ngưỡng 4,5) |
| minor vị trí posterUrl | có thể kéo three vào bundle đầu | Task 12 (`poster.ts` trong lib + test quét import), Task 14 (test quét import `ambient-root.tsx`) |
| minor `Window.renderFrame` | khai báo trùng gây TS2717 | Task 5 (`frame-contract.ts` khai báo duy nhất, terrain re-export) |
| minor thời gian/poster | chưa ước thời gian, chưa định độ phân giải poster | Task 13 (`XIANXIA_FRAME_TIMEOUT_MS` 30 s, chế độ GPU, đo thời gian/khung; poster 1600×900 WebP, chất lượng 78→55) |
| minor API lệch | `setDetail` vs `update(t, detail)` | Thống nhất `setQuality(q: RenderQuality)` cho actor/realm/world (Task 4, 7, 10) |
| minor `alpha:true` | quầng sáng premultiplied alpha | Task 10 (`setClearColor(…,1)`, `scene.background` đục), Task 12 `rendererOptions` `alpha:false` |
| Task 2 minor dời (M-1/M-2/M-3) | kiểu `detail`, ambient detail, alias | Task 2b (bỏ `detail`, ambient hạt 0,5, bỏ `nextLowerProfile`) |
| Task 1 minor dời | `FALLBACK_CHOICE`, `/videos-old` | Task 15 |

Giả định:
- Clip 25 fps theo `ART_FPS`/terrain. `pipeline/render-timeline.ts` dùng `FPS = 30` cho video kể chuyện; ghép vào phim sau này phải đổi fps (ngoài pha 1).
- Chế độ GPU = headless + `--use-angle=d3d11` (reviewer đã chạy thật: NVIDIA RTX 3060, rAF ~135/s). Máy không có GPU (CI) chạy SwiftShader: chậm, chỉ để chạy được.
- Lần `setRealm` đầu tiên của world (chưa có cõi cũ) không bay; camera đặt thẳng vào trạm.

## Thay đổi vòng 2 (re-review commit c8072af: 1 major + 12 minor)

| Finding | Vấn đề | Sửa ở |
|---|---|---|
| N1 major | logic tick của engine (reset governor khi bận, hạ bậc không dựng lại, H→A, A→P, forceTier/governor=off, fps gate) không có test | Task 13b mới: `createEnginePolicy` thuần + test (a)–(f); Task 14 chỉ nối dây effect → backdrop |
| N2 | thiếu hàm Tier→QualityProfile; gate không đổi fps | `profileForTier` (Task 13b Interfaces + brief §4); gate dựng lại qua `gateFactory(next.fps)`, test (c) |
| N3 | thiếu test setQuality đổi hậu kỳ; promise setRealm gọi dồn chưa định nghĩa | Task 10: `RealmSwitch` `"applied" \| "superseded" \| "failed"`, không bao giờ reject, `onError`; test (c) mở rộng + (k) đổi chain khi plan đổi |
| N4 | `setRealm` thiếu `still` | Task 10 test (d) và Task 14 test truyền đủ `{realm, still}` |
| N5 | bất biến một nhóm núm vỡ ở A→P | Task 2b (c) miễn trừ cả A→P |
| N6 | H bật SMAA nên không rẻ hơn C3 | Global + Task 2b: `SMAA_MAX_PIXEL_RATIO = 1.5` (chỉ SMAA ở pr < 1,5); bảng có cột ước px/khung (C0 26,7 M → H 14,3 M → A 2,1 M) và công thức ước; Task 5 test pr 1,5 → không SMAA |
| N7 | đòi khoảng cách giảm đơn điệu là sai khi trạm gần | Task 9: tiêu chí u=1 → 0, u=0,9 < u=0,1, đỉnh nâng, liên tục; test riêng hai trạm cách 5 |
| N8 | test findChrome phụ thuộc dấu `/` | Task 3: kỳ vọng dựng bằng `path.join`, PATH bằng `path.delimiter`, so qua `path.normalize` |
| N9 | `headless:false` chiếm màn hình | Global, Task 3 (`gpu:true` vẫn headless, test không có `--window-position`), Task 15 headless + d3d11 |
| N10 | thêm lệnh vào render.ts 2.363 dòng | `pipeline/xianxia-command.ts` `xianxiaCommand(arg)` (Task 5, 13) + một dòng dispatch động trong render.ts theo mẫu `seriesCommand`; có test |
| N11 | worktree thiếu `.env.local`; chưa dùng gate UI | Task 15 Step 0 (chép env, `check-ignore`, không commit) + Step 1a `verification.sh … ui-shots`, BLOCKED thì ghi lý do; id video thật lấy từ `/videos` |
| N12 | quét import theo chữ bỏ sót import bắc cầu | Task 12 `staticBundleInputs` (esbuild metafile, đi theo import tĩnh, có đối chứng fixture); Task 14 áp cho `ambient-root.tsx` + kiểm three chỉ nằm ở chunk động |
| N13 | `PathTrack.set` giữa blend chưa định nghĩa | Task 4: `PathMix` (hỗn hợp trọng số, giữ hỗn hợp cũ làm from, tối đa 3), test set giữa blend + head rồng liên tục |

## Thay đổi vòng 3 (re-review commit dd052fd: 1 major + 6 minor)

| Finding | Vấn đề | Sửa ở |
|---|---|---|
| major Task 14↔13b | `requality` đổi DPR nhưng composer/render target không resize | `XianxiaBackdrop.applyRequality(quality, pixelRatio, size)` theo thứ tự setPixelRatio → setQuality → resize (Task 14, test thứ tự lời gọi); Task 10 test (l) `chain.setSize(w,h,1.5)` khi C3→H, `resize` áp ngay cả khi bận |
| minor khởi tạo theo pickProfile | `?quality=hero` không đổi renderer/world lúc dựng | Task 13b `startupPlan(policy)` + test (g); Task 14 dựng renderer/backdrop/DPR/HUD từ `policy.profile()` |
| minor dispatch clip/poster | render.ts có thể im lặng hoặc rơi xuống `renderVideo(NaN)` | Task 5: mọi `xianxia*` vào `xianxiaRun`; lệnh chưa có thì reject "chưa hỗ trợ" → exit 1, có test; Task 13 đổi test sang chạy được |
| minor PathMix vượt MAX | gộp làm mất đường bay | Task 4: gộp 2 phần tử nhẹ nhất thành phần tử lồng `{mix, weight}` (chính xác); test set B–E liên tiếp, head rồng liên tục |
| minor heading phượng | trộn góc sai quanh ±π | Task 6: `blendHeading` = atan2(Σw·sin, Σw·cos), test quanh ±π |
| minor onError world | lỗi dựng cõi không về poster | Task 14: backdrop nhận `"failed"` → `log` + `onFailed` → `goPoster`; test gọi đúng 1 lần |
| minor bảng vòng 1 | còn ghi "Chrome có cửa sổ" | Bảng vòng 1 dòng bằng chứng sửa thành headless + d3d11 |
