import type * as ThreeNamespace from "three";
import { DUST_FRAG, DUST_VERT, FRAG, VERT } from "./ambient-shaders";
import { AMBIENT_MEASURE_FRAMES, AMBIENT_RESOLUTION_START, fpsOf, nextQuality, shouldRenderFrame } from "./ambient-quality";

/** Đối tượng điều khiển cảnh nền. */
export interface AmbientScene {
  /** Bắt đầu hoặc tiếp tục vẽ (bỏ qua khi tab ẩn hoặc giảm chuyển động). */
  sync: () => void;
  /** Giải phóng toàn bộ tài nguyên WebGL. */
  dispose: () => void;
}

/** Số hạt bụi sáng trong chùm. */
const DUST_COUNT = 140;

/** Trần tỉ lệ điểm ảnh của màn hình. */
const MAX_PIXEL_RATIO = 1.5;

/** Mốc thời gian của khung tĩnh khi giảm chuyển động. */
const STATIC_TIME = 40;

/** Số thành phần của một hạt bụi (x, y, tốc độ, pha). */
const SEED_SIZE = 4;

/** Số thành phần của một toạ độ ba chiều. */
const VEC3_SIZE = 3;

/** Bán kính khối bao của hạt bụi, đủ lớn để không bị cắt. */
const DUST_BOUND_RADIUS = 10;

/** Số khung của một vòng đổi hạt phim. */
const GRAIN_CYCLE = 12;

/** Bước nhảy giữa các mẫu hạt phim. */
const GRAIN_STEP = 17.3;

/** Số mili giây một giây. */
const MS_PER_SECOND = 1000;

/** Độ trễ chờ dừng kéo cửa sổ rồi mới đổi cỡ, ms. */
const RESIZE_DEBOUNCE_MS = 150;

/** Các giá trị chung giữa shader và vòng vẽ. */
interface AmbientUniforms {
  /** Chỉ mục để khớp kiểu uniform của three. */
  [uniform: string]: ThreeNamespace.IUniform<number>;
  /** Thời gian chạy (giây). */
  uT: { value: number };
  /** Tỉ lệ khung hình. */
  uAsp: { value: number };
  /** Mẫu hạt phim. */
  uGrain: { value: number };
}

/** Trạng thái vòng vẽ. */
interface LoopState {
  /** Độ phân giải hiện tại so với cửa sổ. */
  resolution: number;
  /** Số khung đã vẽ. */
  frame: number;
  /** Id requestAnimationFrame; 0 khi dừng. */
  rafId: number;
  /** Mốc khung vẽ trước. */
  lastFrameAt: number;
  /** Mốc bắt đầu cửa sổ đo fps. */
  windowStart: number;
  /** Mốc bắt đầu đồng hồ chạy. */
  clockStart: number;
  /** Thời gian đồng hồ lúc dừng gần nhất. */
  frozenAt: number;
  /** Máy quá yếu, đã đóng băng. */
  isFrozen: boolean;
  /** Id bộ hẹn đổi cỡ. */
  resizeTimer: number;
}

/** Các đối tượng WebGL cần giải phóng. */
interface AmbientParts {
  /** Cảnh. */
  scene: ThreeNamespace.Scene;
  /** Camera trực giao. */
  camera: ThreeNamespace.OrthographicCamera;
  /** Giải phóng hình học và vật liệu. */
  disposeParts: () => void;
}

/**
 * Dựng tấm nền shader và lớp hạt bụi.
 * @param three - module three
 * @param uniforms - giá trị chung
 * @returns cảnh, camera và hàm giải phóng
 */
function buildParts(three: typeof ThreeNamespace, uniforms: AmbientUniforms): AmbientParts {
  const scene = new three.Scene();
  const camera = new three.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgMaterial = new three.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const bgGeometry = new three.PlaneGeometry(2, 2);
  const bgMesh = new three.Mesh(bgGeometry, bgMaterial);
  bgMesh.frustumCulled = false;
  scene.add(bgMesh);
  const seeds = new Float32Array(DUST_COUNT * SEED_SIZE).map(() => Math.random());
  const dustGeometry = new three.BufferGeometry();
  dustGeometry.setAttribute("position", new three.BufferAttribute(new Float32Array(DUST_COUNT * VEC3_SIZE), VEC3_SIZE));
  dustGeometry.setAttribute("aSeed", new three.BufferAttribute(seeds, SEED_SIZE));
  dustGeometry.boundingSphere = new three.Sphere(new three.Vector3(), DUST_BOUND_RADIUS);
  const dustMaterial = new three.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, blending: three.AdditiveBlending, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG,
  });
  const dust = new three.Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  scene.add(dust);
  const disposeParts = () => {
    bgGeometry.dispose();
    bgMaterial.dispose();
    dustGeometry.dispose();
    dustMaterial.dispose();
  };

  return { scene, camera, disposeParts };
}

/** Mọi thứ vòng vẽ cần. */
interface LoopContext {
  /** Bộ vẽ WebGL. */
  renderer: ThreeNamespace.WebGLRenderer;
  /** Cảnh. */
  scene: ThreeNamespace.Scene;
  /** Camera. */
  camera: ThreeNamespace.OrthographicCamera;
  /** Giá trị chung của shader. */
  uniforms: AmbientUniforms;
  /** Trạng thái vòng vẽ. */
  state: LoopState;
  /** Tỉ lệ điểm ảnh cơ sở. */
  basePixelRatio: number;
  /** Người dùng muốn giảm chuyển động. */
  reduce: MediaQueryList;
}

/**
 * Đặt lại cỡ canvas theo độ phân giải hiện tại.
 * @param loop - ngữ cảnh vòng vẽ
 */
function resizeLoop(loop: LoopContext): void {
  loop.renderer.setPixelRatio(loop.basePixelRatio * loop.state.resolution);
  loop.renderer.setSize(window.innerWidth, window.innerHeight, false);
  loop.uniforms.uAsp.value = window.innerWidth / window.innerHeight;
}

/**
 * Vẽ đúng một khung.
 * @param loop - ngữ cảnh vòng vẽ
 */
function drawOnce(loop: LoopContext): void {
  loop.uniforms.uGrain.value = (loop.state.frame % GRAIN_CYCLE) * GRAIN_STEP;
  loop.renderer.render(loop.scene, loop.camera);
}

/**
 * Dừng vòng vẽ và nhớ mốc đồng hồ.
 * @param loop - ngữ cảnh vòng vẽ
 */
function stopLoop(loop: LoopContext): void {
  const { state } = loop;
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    state.frozenAt = loop.uniforms.uT.value;
  }
}

/**
 * Đo fps và hạ chất lượng khi máy không theo kịp.
 * @param loop - ngữ cảnh vòng vẽ
 * @param now - mốc hiện tại, ms
 * @returns true khi máy quá yếu và cần đóng băng
 */
function measureLoop(loop: LoopContext, now: number): boolean {
  const { state } = loop;
  const fps = fpsOf(AMBIENT_MEASURE_FRAMES, now - state.windowStart);
  const quality = nextQuality({ resolution: state.resolution, fps });

  state.windowStart = now;
  if (quality.resolution !== state.resolution) {
    state.resolution = quality.resolution;
    resizeLoop(loop);
  }

  return quality.isFrozen;
}

/**
 * Một nhịp requestAnimationFrame: bỏ khung thừa, đo fps định kỳ, cập nhật thời gian rồi vẽ.
 * @param loop - ngữ cảnh vòng vẽ
 * @param now - mốc hiện tại, ms
 */
function tickLoop(loop: LoopContext, now: number): void {
  const { state, uniforms } = loop;
  state.rafId = requestAnimationFrame((next) => tickLoop(loop, next));
  if (!shouldRenderFrame(now, state.lastFrameAt)) {
    return;
  }

  state.lastFrameAt = now;
  state.frame += 1;
  const isDue = state.frame % AMBIENT_MEASURE_FRAMES === 0;
  if (isDue && measureLoop(loop, now)) {
    state.isFrozen = true;
    stopLoop(loop);
    drawOnce(loop);

    return;
  }

  uniforms.uT.value = state.frozenAt + (now - state.clockStart) / MS_PER_SECOND;
  drawOnce(loop);
}

/**
 * Đồng bộ vòng vẽ với trạng thái tab và cài đặt giảm chuyển động.
 * @param loop - ngữ cảnh vòng vẽ
 */
function syncLoop(loop: LoopContext): void {
  const { state, reduce, uniforms } = loop;
  if (document.hidden || reduce.matches) {
    stopLoop(loop);
    if (reduce.matches) {
      uniforms.uT.value = STATIC_TIME;
      drawOnce(loop);
    }

    return;
  }

  const canRun = !state.rafId && !state.isFrozen;
  if (canRun) {
    state.windowStart = performance.now();
    state.clockStart = state.windowStart;
    state.lastFrameAt = 0;
    state.rafId = requestAnimationFrame((now) => tickLoop(loop, now));
  }
}

/**
 * Dựng cảnh chùm sáng máy chiếu trên canvas: ≤30fps, dừng khi tab ẩn, tĩnh khi giảm chuyển động, tự hạ chất lượng.
 * @param three - module three đã nạp động
 * @param canvas - canvas cố định phía sau nội dung
 * @returns bộ điều khiển; null khi trình duyệt không có WebGL
 */
export function createAmbientScene(three: typeof ThreeNamespace, canvas: HTMLCanvasElement): AmbientScene | null {
  let renderer: ThreeNamespace.WebGLRenderer;
  try {
    renderer = new three.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power", stencil: false, depth: false });
  } catch (error) {
    console.warn("ambient: không tạo được WebGL", error);

    return null;
  }

  const uniforms: AmbientUniforms = { uT: { value: 0 }, uAsp: { value: 1 }, uGrain: { value: 0 } };
  const { scene, camera, disposeParts } = buildParts(three, uniforms);
  const state: LoopState = { resolution: AMBIENT_RESOLUTION_START, frame: 0, rafId: 0, lastFrameAt: 0, windowStart: 0, clockStart: 0, frozenAt: 0, isFrozen: false, resizeTimer: 0 };
  const basePixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const loop: LoopContext = { renderer, scene, camera, uniforms, state, basePixelRatio, reduce };
  const sync = () => syncLoop(loop);
  const onResize = () => {
    window.clearTimeout(state.resizeTimer);
    state.resizeTimer = window.setTimeout(() => {
      resizeLoop(loop);
      drawOnce(loop);
    }, RESIZE_DEBOUNCE_MS);
  };

  resizeLoop(loop);
  document.addEventListener("visibilitychange", sync);
  reduce.addEventListener("change", sync);
  window.addEventListener("resize", onResize);
  sync();
  if (!state.rafId && !reduce.matches) {
    drawOnce(loop);
  }

  const dispose = () => {
    stopLoop(loop);
    window.clearTimeout(state.resizeTimer);
    document.removeEventListener("visibilitychange", sync);
    reduce.removeEventListener("change", sync);
    window.removeEventListener("resize", onResize);
    disposeParts();
    renderer.dispose();
    renderer.forceContextLoss();
  };

  return { sync, dispose };
}
