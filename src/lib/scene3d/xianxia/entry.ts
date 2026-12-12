// Điểm vào gói trình duyệt cho phim tu tiên (esbuild đóng thành 1 file): dựng sân khấu một lần, `window.renderFrame(i)` vẽ khung ở t tuyệt đối
// rồi đẩy JPEG (base64) ra `window.__pushFrame` — cùng hợp đồng với terrain/entry.ts.
import { ACESFilmicToneMapping, WebGLRenderer, type Object3D } from "three";
import type { FrameTiming } from "@/lib/scene3d/frame-contract";
import { frameTimeSec, type XianxiaSceneKey } from "@/lib/scene3d/xianxia/clip-config";
import { DRAGON_MODEL_URL, loadDragonModel, type DragonSource } from "@/lib/scene3d/xianxia/dragon-model";
import { resolveImplementedRealm, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { createPostChain, postChainPlan, type PostChain } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createRealmShot } from "@/lib/scene3d/xianxia/realms/realm-shot";
import { createActorStage, type ActorStage } from "@/lib/scene3d/xianxia/stage";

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
};

declare global {
  interface Window {
    initXianxia(options: XianxiaInitOptions): Promise<{ totalFrames: number; renderer: string; dragon: DragonSource }>;
  }
}

type Session = { stage: ActorStage; chain: PostChain; renderer: WebGLRenderer; frameCanvas: HTMLCanvasElement; copy: CanvasRenderingContext2D; options: XianxiaInitOptions };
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

/** Sân khấu rồng trần cho `stage`; còn lại dựng cõi Tiên cảnh (cõi chưa làm dùng tạm Tiên cảnh, có cảnh báo trong log trang). */
function buildStage(options: XianxiaInitOptions, aspect: number, dragonModel?: Object3D): ActorStage {
  if (options.scene === "stage") {
    if (options.station) throw new Error(`Cảnh stage không có trạm camera (nhận "${options.station}")`);
    return createActorStage({ seed: STAGE_SEED, aspect, dragonModel });
  }
  if (resolveImplementedRealm(options.scene) !== options.scene) console.warn(`Cõi ${options.scene} chưa dựng, dùng cõi Tiên cảnh`);
  return createRealmShot({ realmId: options.station ?? options.scene, seed: STAGE_SEED, aspect, dragonModel });
}

async function initXianxia(options: XianxiaInitOptions) {
  const { width, height, supersample } = options;
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width * supersample, height * supersample, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  const dragon = await tryLoadDragonModel();
  const stage = buildStage(options, width / height, dragon.model);
  const chain = createPostChain(renderer, postChainPlan(FILM_QUALITY, supersample), { width: width * supersample, height: height * supersample });
  const frameCanvas = Object.assign(document.createElement("canvas"), { width, height });
  const copy = frameCanvas.getContext("2d")!;
  copy.imageSmoothingQuality = "high";
  session = { stage, chain, renderer, frameCanvas, copy, options };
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
  const { stage, chain, renderer, frameCanvas, copy, options } = session;
  const t0 = performance.now();
  stage.update(frameTimeSec(index, options.fps, options.startSec));
  chain.render(stage.scene, stage.camera);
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
