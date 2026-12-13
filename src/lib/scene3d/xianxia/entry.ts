// Điểm vào gói trình duyệt cho phim tu tiên (esbuild đóng thành 1 file): dựng sân khấu một lần, `window.renderFrame(i)` vẽ khung ở t tuyệt đối
// rồi đẩy JPEG (base64) ra `window.__pushFrame` — cùng hợp đồng với terrain/entry.ts.
import { ACESFilmicToneMapping, WebGLRenderer, type Object3D } from "three";
import type { FrameTiming } from "@/lib/scene3d/frame-contract";
import { frameTimeSec, transitionPrerollTimes, type XianxiaSceneKey } from "@/lib/scene3d/xianxia/clip-config";
import { DRAGON_MODEL_URL, loadDragonModel, type DragonSource } from "@/lib/scene3d/xianxia/dragon-model";
import { resolveFilmWorldRequest, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { createPostChain, postChainPlan } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createActorStage } from "@/lib/scene3d/xianxia/stage";
import { createXianxiaWorld } from "@/lib/scene3d/xianxia/world";

export const JPEG_QUALITY = 0.92;
const DATA_URL_PREFIX = "data:image/jpeg;base64,";
const STAGE_SEED = 0;

export type XianxiaInitOptions = {
  scene: XianxiaSceneKey;
  /** Trạm camera trong cõi (mặc định trạm của chính cõi `scene`). */
  station?: RealmId;
  width: number;
  height: number;
  /** Vẽ ở kích thước ×n rồi thu nhỏ về `width`×`height`. */
  supersample: number;
  fps: number;
  seconds: number;
  startSec: number;
  /** Chuyển sang cõi `to` ở khung đầu tiên có t ≥ `atSec`; chuyến bay khởi đầu ở t của khung đó nên khung nào cũng tái hiện được. */
  transition?: { to: RealmId; atSec: number };
};

declare global {
  interface Window {
    initXianxia(options: XianxiaInitOptions): Promise<{ totalFrames: number; renderer: string; dragon: DragonSource }>;
  }
}

type Drawer = { drawAt(tSec: number): void | Promise<void>; dispose(): void };
type Session = { drawer: Drawer; renderer: WebGLRenderer; frameCanvas: HTMLCanvasElement; copy: CanvasRenderingContext2D; options: XianxiaInitOptions };
let session: Session | undefined;
const probe = new Uint8Array(4);

function describeRenderer(renderer: WebGLRenderer): string {
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  return String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unknown");
}

type LoadedDragon = { model?: Object3D; source: DragonSource };

/** Nạp rồng GLB; lỗi thì ghi log và báo `procedural` kèm lý do để sân khấu dùng rồng thủ tục dự phòng. */
async function tryLoadDragonModel(): Promise<LoadedDragon> {
  try {
    return { model: await loadDragonModel(DRAGON_MODEL_URL), source: { kind: "model" } };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Không nạp được rồng mô hình ${DRAGON_MODEL_URL}, dùng rồng thủ tục: ${reason}`);
    return { source: { kind: "procedural", reason } };
  }
}

function failRealmSwitch(realm: string, outcome: string): never {
  throw new Error(`Không dựng được cõi "${realm}" qua thế giới tu tiên (${outcome})`);
}

/** Sân khấu rồng trần cho `stage`: vẽ qua chuỗi hậu kỳ của phim, thời gian tuyệt đối. */
function buildStageDrawer(options: XianxiaInitOptions, renderer: WebGLRenderer, dragonModel?: Object3D): Drawer {
  if (options.station) throw new Error(`Cảnh stage không có trạm camera (nhận "${options.station}")`);
  const stage = createActorStage({ seed: STAGE_SEED, aspect: options.width / options.height, dragonModel });
  const chain = createPostChain(renderer, postChainPlan(FILM_QUALITY, options.supersample), { width: options.width, height: options.height });
  return {
    drawAt(tSec) {
      stage.update(tSec);
      chain.render(stage.scene, stage.camera);
    },
    dispose() {
      chain.dispose();
      stage.dispose();
    },
  };
}

/**
 * Cõi tu tiên qua `XianxiaWorld` (cõi chưa đăng ký quay phim được thì ném lỗi).
 *
 * @remarks Lần dựng cõi đầu tiên không có cõi cũ nên không bay: khung `i` vẽ ở `startSec + i/fps` ngay từ trạm đích.
 * Có `transition` thì khung đầu tiên có t ≥ `atSec` gọi `setRealm` sang cõi đích trước khi vẽ nên chuyến bay bắt đầu ở đúng t của khung đó.
 */
async function buildRealmDrawer(options: XianxiaInitOptions, renderer: WebGLRenderer, dragonModel?: Object3D): Promise<Drawer> {
  const { realmId, choice } = resolveFilmWorldRequest(options.scene as RealmId, options.station);
  const { transition } = options;
  const resolveRealm = (id: RealmId): RealmId => (id === transition?.to ? id : realmId);
  const world = createXianxiaWorld({ renderer, size: { width: options.width, height: options.height }, quality: FILM_QUALITY, seed: STAGE_SEED, dragonModel, resolveRealm });
  const switched = await world.setRealm(choice);
  if (switched !== "applied") failRealmSwitch(options.station ?? options.scene, switched);
  let transitionStarted = false;
  return {
    async drawAt(tSec) {
      if (transition && !transitionStarted && tSec >= transition.atSec) {
        transitionStarted = true;
        const outcome = await world.setRealm({ realm: transition.to, still: false });
        if (outcome !== "applied") failRealmSwitch(transition.to, outcome);
      }
      world.renderAt(tSec);
    },
    dispose: () => world.dispose(),
  };
}

/** Vẽ nháp các khung từ mốc chuyển cảnh tới trước `startSec` để khung chụp đầu tiên có chuyến bay ở đúng trạng thái như trong clip. */
async function prerollTransition(options: XianxiaInitOptions, drawer: Drawer): Promise<void> {
  if (!options.transition) return;
  for (const tSec of transitionPrerollTimes({ atSec: options.transition.atSec, startSec: options.startSec, fps: options.fps })) await drawer.drawAt(tSec);
}

/** Huỷ phiên cũ (cảnh + bộ vẽ + ngữ cảnh WebGL) để gọi `initXianxia` lần nữa không rò ngữ cảnh. */
function disposeSession(): void {
  if (!session) return;
  session.drawer.dispose();
  session.renderer.dispose();
  session.renderer.forceContextLoss();
  session = undefined;
}

async function initXianxia(options: XianxiaInitOptions) {
  const { width, height, supersample } = options;
  disposeSession();
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(supersample);
  renderer.setSize(width, height, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  const dragon = await tryLoadDragonModel();
  const drawer = options.scene === "stage" ? buildStageDrawer(options, renderer, dragon.model) : await buildRealmDrawer(options, renderer, dragon.model);
  await prerollTransition(options, drawer);
  const frameCanvas = Object.assign(document.createElement("canvas"), { width, height });
  const copy = frameCanvas.getContext("2d")!;
  copy.imageSmoothingQuality = "high";
  session = { drawer, renderer, frameCanvas, copy, options };
  return { totalFrames: Math.round(options.seconds * options.fps), renderer: describeRenderer(renderer), dragon: dragon.source };
}

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).slice(DATA_URL_PREFIX.length));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function renderFrame(index: number): Promise<FrameTiming> {
  if (!session) throw new Error("Chưa gọi initXianxia");
  const { drawer, renderer, frameCanvas, copy, options } = session;
  const t0 = performance.now();
  await drawer.drawAt(frameTimeSec(index, options.fps, options.startSec));
  copy.drawImage(renderer.domElement, 0, 0, options.width, options.height);
  // Đọc 1 điểm ảnh buộc GPU vẽ xong để đo đúng pha vẽ (finish() không chặn trên SwiftShader).
  const gl = renderer.getContext();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
  const t1 = performance.now();
  const blob = await new Promise<Blob>((resolve, reject) => frameCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob trả null"))), "image/jpeg", JPEG_QUALITY));
  const base64 = await blobToBase64(blob);
  const t2 = performance.now();
  await window.__pushFrame(base64);
  return { render: t1 - t0, encode: t2 - t1 };
}

window.initXianxia = initXianxia;
window.renderFrame = renderFrame;
