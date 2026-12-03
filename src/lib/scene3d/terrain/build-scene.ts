// Dựng cảnh địa hình three.js: mặt đất theo độ cao thật + texture bản đồ, hillshade từ pháp tuyến, sương mờ xa, mũi tên hành quân
// mọc dần (Catmull-Rom), nhãn địa danh, hiệu ứng nổ ở trận. Không bóng đổ (không shadow map), không phụ thuộc DOM ngoài canvas nhãn.
import * as THREE from "three";
import { arrowProgress, cameraPose, frameWhenArrowReaches, sceneScale, type CameraRig, type Vec3 } from "./camera";
import { frameCount, type TerrainConfig } from "./config";
import { expandBox, fromScene, sceneFrameFor, toScene, UNITS_PER_METER, type HeightField } from "./heights";

export const DEFAULT_GRID = 256;
const ASPECT_W = 16;
const ASPECT_H = 9;
const ASPECT = ASPECT_W / ASPECT_H;
/** Tiêu cự 32mm trên phim 36mm, khung 16:9 → góc nhìn dọc ≈ 35.2°. */
const FOV_DEG = 35.2;
const NEAR = 0.5;
const FAR = 4000;

const SEA_COLOR = "#1c3a4d";
const FOG_COLOR = "#5d7a90";
/** Sương bắt đầu từ 55% khoảng nhìn xa (Kaggle: FOG_START_FACTOR). */
const FOG_START_FACTOR = 0.55;
const FOG_FAR_PER_SCALE = 300;
const SUN_DIRECTION = new THREE.Vector3(-0.6, 0.55, -0.4).normalize(); // clean-scan-allow: hướng vector, không phải hằng đơn vị
const ROUTE_COLOR = "#d6281b";
const PIN_COLOR = "#f5bf1a";
const FIRE_COLOR = "#ff8a14";
const RING_COLOR = "#ffd27a";

/** Số điểm lấy mẫu mỗi đoạn giữa hai địa danh khi ép tuyến bám mặt đất. */
const ROUTE_STEPS_PER_LEG = 24;
const ROUTE_LIFT = 0.6;
const TUBE_SEGMENTS = 400;
const TUBE_SIDES = 8;
const TUBE_RADIUS = 0.45;
const HEAD_RADIUS = 1.25;
const HEAD_LENGTH = 3.2;
const PIN_RADIUS = 0.35;
const PIN_HEIGHT = 2.2;
const LABEL_LIFT = 3.2;
const LABEL_HEIGHT = 3.2;
/** Địa danh/nổ hiện quanh lúc mũi tên chạm (giây). */
const POP_BEFORE = 0.24;
const POP_AFTER = 0.16;
const BURST_SPHERE_RADIUS = 2.6;
const BURST_PEAK = 0.16;
const BURST_END = 0.64;
const BURST_RING_RADIUS = 9;
const BURST_RING_END = 0.9;
const SPARK_COUNT = 14;
const SPARK_SPEED = 9;
const SPARK_GRAVITY = 14;
const SPARK_LIFE = 0.9;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type TerrainSceneInput = {
  config: TerrainConfig;
  /** Texture bản đồ phẳng (sRGB) phủ đúng khung `config.bbox`. */
  texture: THREE.Texture;
  field: HeightField;
  /** Họ chữ đã nạp sẵn cho nhãn (BeVietnamPro-Bold). */
  labelFont: string;
  /** Số đỉnh mỗi cạnh lưới địa hình. */
  grid?: number;
};

export type TerrainScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  totalFrames: number;
  /** Đặt cảnh về đúng khung `frame` (tất định: cùng khung → cùng hình). */
  setFrame(frame: number): void;
  dispose(): void;
};

type Marker = { appearFrame: number; pin: THREE.Mesh; label: THREE.Sprite; labelSize: THREE.Vector2; burst?: Burst };
type Burst = { origin: THREE.Vector3; sphere: THREE.Mesh; ring: THREE.Mesh; sparks: THREE.Points; sparkDirs: THREE.Vector3[] };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Dựng cảnh + máy quay cho `config`; `setFrame(i)` tất định theo khung. Gọi `dispose()` khi xong. */
export function buildTerrainScene({ config, texture, field, labelFont, grid = DEFAULT_GRID }: TerrainSceneInput): TerrainScene {
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const frame = sceneFrameFor(config.bbox);
  const totalFrames = frameCount(config);
  const groundY = (x: number, z: number) => {
    const { lon, lat } = fromScene(frame, x, z);
    return field.heightAt(lon, lat) * UNITS_PER_METER;
  };

  // ── Tuyến: Catmull-Rom qua địa danh, lấy mẫu dày rồi ép nổi trên mặt đất
  const stops = config.route.map((p) => {
    const { x, z } = toScene(frame, p.lon, p.lat);
    return new THREE.Vector3(x, groundY(x, z) + ROUTE_LIFT, z);
  });
  if (config.overview) {
    return buildTerrainOverview({ config, texture, field, grid, own, frame, labelFont, stops, totalFrames, groundY, disposables });
  }
  const { path, stopAt } = buildRoutePath(stops, groundY);
  const routeCurve = new THREE.CatmullRomCurve3(path, false, "centripetal");
  const arc = cumulativeLength(path);
  const span = routeSpan(stops);
  const spanLength = Math.max(span.maxX - span.minX, span.maxZ - span.minZ);
  const scale = sceneScale(spanLength);
  const center = new THREE.Vector3((span.minX + span.maxX) / 2, 0, (span.minZ + span.maxZ) / 2);
  center.y = groundY(center.x, center.z);

  const scene = createAtmosphere(scale);

  scene.add(buildTerrainMesh({ config, texture, field, grid, own, frame }));

  // ── Mũi tên: ống mọc dần bằng drawRange + mũi nón ở đầu
  const tubeGeometry = own(new THREE.TubeGeometry(routeCurve, TUBE_SEGMENTS, TUBE_RADIUS * scale, TUBE_SIDES, false));
  const routeMaterial = own(new THREE.MeshBasicMaterial({ color: ROUTE_COLOR }));
  const tube = new THREE.Mesh(tubeGeometry, routeMaterial);
  tube.frustumCulled = false;
  scene.add(tube);
  const head = new THREE.Mesh(own(new THREE.ConeGeometry(HEAD_RADIUS * scale, HEAD_LENGTH * scale, 16)), routeMaterial);
  head.frustumCulled = false;
  scene.add(head);
  const indicesPerSegment = TUBE_SIDES * 6;

  // ── Địa danh + vụ nổ
  const markers = config.route.map((point, i): Marker => {
    const origin = stops[i];
    const ground = new THREE.Vector3(origin.x, origin.y - ROUTE_LIFT, origin.z);
    const pin = new THREE.Mesh(own(new THREE.CylinderGeometry(PIN_RADIUS * scale, PIN_RADIUS * scale, PIN_HEIGHT * scale, 12)), own(new THREE.MeshBasicMaterial({ color: PIN_COLOR })));
    pin.position.set(ground.x, ground.y + (PIN_HEIGHT * scale) / 2, ground.z);
    const { sprite, size } = makeLabel(point.name, labelFont, own);
    sprite.position.set(ground.x, ground.y + LABEL_LIFT * scale, ground.z);
    scene.add(pin, sprite);
    const marker: Marker = { appearFrame: frameWhenArrowReaches(arc.fractionAt(stopAt[i]), totalFrames), pin, label: sprite, labelSize: size };
    if (point.battle) marker.burst = buildBurst({ origin: ground, scale, scene, own });
    return marker;
  });

  const camera = new THREE.PerspectiveCamera(FOV_DEG, ASPECT, NEAR, FAR);
  const rig: CameraRig = {
    mode: config.camera,
    totalFrames,
    headAt: (t) => toVec(routeCurve.getPointAt(clamp01(t))),
    center: toVec(center),
    span: spanLength,
  };
  const fps = config.fps;
  const tmpTangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function setFrame(index: number) {
    const t = arrowProgress(index, totalFrames);
    tubeGeometry.setDrawRange(0, Math.floor(t * TUBE_SEGMENTS) * indicesPerSegment);
    head.visible = t > 0;
    if (head.visible) {
      head.position.copy(routeCurve.getPointAt(t));
      routeCurve.getTangentAt(t, tmpTangent);
      head.quaternion.setFromUnitVectors(up, tmpTangent);
      head.position.addScaledVector(tmpTangent, (HEAD_LENGTH * scale) / 2);
    }
    for (const marker of markers) updateMarker(marker, index, fps, scale);
    const pose = cameraPose(rig, index);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrixWorld();
  }

  setFrame(0);
  return { scene, camera, totalFrames, setFrame, dispose: () => disposables.forEach((d) => d.dispose()) };
}

type TerrainOverviewInput = TerrainMeshInput & {
  labelFont: string;
  stops: THREE.Vector3[];
  totalFrames: number;
  groundY(x: number, z: number): number;
  disposables: { dispose(): void }[];
};

function buildTerrainOverview({ config, texture, field, grid, own, frame, labelFont, stops, totalFrames, groundY, disposables }: TerrainOverviewInput): TerrainScene {
  const scene = createAtmosphere(1);
  scene.add(buildTerrainMesh({ config, texture, field, grid, own, frame }));
  const bounds = routeSpan(stops);
  const x = (bounds.minX + bounds.maxX) / 2;
  const z = (bounds.minZ + bounds.maxZ) / 2;
  const center = { x, y: groundY(x, z), z };
  const span = Math.max(85, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  for (const [i, point] of config.route.entries()) {
    const { sprite, size } = makeLabel(point.name, labelFont, own);
    sprite.position.copy(stops[i]);
    sprite.position.y += LABEL_LIFT;
    const labelScale = Math.min(1, 21 / size.x);
    sprite.scale.set(size.x * labelScale, size.y * labelScale, 1);
    const pin = new THREE.Mesh(own(new THREE.CylinderGeometry(PIN_RADIUS, PIN_RADIUS, PIN_HEIGHT, 12)), own(new THREE.MeshBasicMaterial({ color: PIN_COLOR })));
    pin.position.copy(stops[i]);
    pin.position.y += PIN_HEIGHT / 2;
    scene.add(pin);
    scene.add(sprite);
  }
  const camera = new THREE.PerspectiveCamera(FOV_DEG, ASPECT, NEAR, FAR);
  const rig: CameraRig = { mode: "push", center, span, totalFrames, headAt: () => center };
  const setFrame = (index: number) => {
    const pose = cameraPose(rig, index);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(center.x, center.y, center.z);
    camera.updateMatrixWorld();
  };
  setFrame(0);
  return { scene, camera, totalFrames, setFrame, dispose: () => disposables.forEach(item => item.dispose()) };
}

/** Nền + sương mờ xa + ánh sáng bán cầu và mặt trời xiên (không shadow map). */
function createAtmosphere(scale: number): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_COLOR);
  const fogFar = FOG_FAR_PER_SCALE * scale;
  scene.fog = new THREE.Fog(FOG_COLOR, fogFar * FOG_START_FACTOR, fogFar);
  scene.add(new THREE.HemisphereLight("#cfe3f2", "#5a4c3a", 1.4));
  const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(100);
  scene.add(sun);
  return scene;
}

const toVec = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

/** Lấy mẫu Catmull-Rom qua các địa danh, nâng điểm nào chìm dưới đất lên trên mặt đất. `stopAt[i]` = chỉ số điểm của địa danh i. */
function buildRoutePath(stops: THREE.Vector3[], groundY: (x: number, z: number) => number) {
  const base = new THREE.CatmullRomCurve3(stops, false, "centripetal");
  const legs = stops.length - 1;
  const path: THREE.Vector3[] = [];
  const stopAt: number[] = [];
  for (let leg = 0; leg < legs; leg++) {
    stopAt.push(path.length);
    for (let s = 0; s < ROUTE_STEPS_PER_LEG; s++) path.push(liftAboveGround(base.getPoint((leg + s / ROUTE_STEPS_PER_LEG) / legs), groundY));
  }
  stopAt.push(path.length);
  path.push(stops[legs].clone());
  return { path, stopAt };
}

function liftAboveGround(p: THREE.Vector3, groundY: (x: number, z: number) => number): THREE.Vector3 {
  p.y = Math.max(p.y, groundY(p.x, p.z) + ROUTE_LIFT);
  return p;
}

/** Độ dài cộng dồn dọc đường gấp khúc → tỉ lệ 0..1 tại từng điểm. */
function cumulativeLength(path: THREE.Vector3[]) {
  const acc = [0];
  for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + path[i].distanceTo(path[i - 1]));
  const total = acc[acc.length - 1] || 1;
  return { fractionAt: (index: number) => acc[index] / total };
}

function routeSpan(stops: THREE.Vector3[]) {
  const xs = stops.map((p) => p.x);
  const zs = stops.map((p) => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

type TerrainMeshInput = Pick<TerrainSceneInput, "config" | "texture" | "field"> & {
  grid: number;
  frame: ReturnType<typeof sceneFrameFor>;
  own: <T extends { dispose(): void }>(x: T) => T;
};

/** Lưới địa hình: toạ độ theo Mercator-tile, UV trải texture đúng khung gốc; hillshade + viền hoà vào biển trong shader. */
function buildTerrainMesh({ config, texture, field, grid, frame, own }: TerrainMeshInput): THREE.Mesh {
  const box = expandBox(config.bbox);
  const positions = new Float32Array(grid * grid * 3);
  const uvs = new Float32Array(grid * grid * 2);
  for (let j = 0; j < grid; j++) {
    const lat = box.s + ((box.n - box.s) * j) / (grid - 1);
    for (let i = 0; i < grid; i++) {
      const lon = box.w + ((box.e - box.w) * i) / (grid - 1);
      const { x, z } = toScene(frame, lon, lat);
      const v = j * grid + i;
      positions.set([x, field.heightAt(lon, lat) * UNITS_PER_METER, z], v * 3);
      uvs.set([(lon - config.bbox.w) / (config.bbox.e - config.bbox.w), (lat - config.bbox.s) / (config.bbox.n - config.bbox.s)], v * 2);
    }
  }
  const indices = new Uint32Array((grid - 1) * (grid - 1) * 6);
  let k = 0;
  for (let j = 0; j < grid - 1; j++) {
    for (let i = 0; i < grid - 1; i++) {
      const a = j * grid + i;
      indices.set([a, a + 1, a + grid, a + 1, a + grid + 1, a + grid], k);
      k += 6;
    }
  }
  const geometry = own(new THREE.BufferGeometry());
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  const material = own(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0 }));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMetersPerUnit = { value: 1 / UNITS_PER_METER };
    shader.uniforms.uSunDir = { value: SUN_DIRECTION };
    shader.uniforms.uSea = { value: new THREE.Color(SEA_COLOR) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerrainNormal;\nvarying float vTerrainElevation;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTerrainNormal = normal; vTerrainElevation = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerrainNormal;\nvarying float vTerrainElevation;\nuniform float uMetersPerUnit;\nuniform vec3 uSunDir;\nuniform vec3 uSea;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float elevationM = max(0.0, vTerrainElevation * uMetersPerUnit);
        float land = smoothstep(0.0, 0.08, diffuseColor.r - diffuseColor.b);
        vec3 relief = mix(vec3(0.34, 0.48, 0.29), vec3(0.58, 0.38, 0.20), smoothstep(20.0, 500.0, elevationM));
        relief = mix(relief, vec3(0.72, 0.64, 0.48), smoothstep(500.0, 1800.0, elevationM));
        float contourLevel = elevationM / 50.0;
        float distanceToContour = abs(fract(contourLevel + 0.5) - 0.5);
        float lineWidth = max(fwidth(contourLevel), 0.006);
        float contour = (1.0 - smoothstep(0.0, lineWidth, distanceToContour)) * smoothstep(15.0, 50.0, elevationM);
        diffuseColor.rgb = mix(diffuseColor.rgb, relief * (1.0 - 0.24 * contour), land * 0.82);
        float terrainLight = dot(normalize(vTerrainNormal), uSunDir);
        diffuseColor.rgb *= mix(0.6, 1.2, smoothstep(-0.25, 0.85, terrainLight));
        vec2 beyond = max(max(-vMapUv, vMapUv - 1.0), 0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSea, smoothstep(0.0, 0.2, max(beyond.x, beyond.y)));`,
      );
  };
  return new THREE.Mesh(geometry, material);
}

/** Nhãn địa danh: chữ trắng viền đen vẽ lên canvas → sprite luôn quay về máy quay. */
function makeLabel(name: string, fontFamily: string, own: <T extends { dispose(): void }>(x: T) => T) {
  const text = name.toUpperCase();
  const px = 120;
  const pad = 36;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = `${px}px "${fontFamily}"`;
  canvas.width = Math.ceil(ctx.measureText(text).width) + pad * 2;
  canvas.height = px + pad * 2;
  ctx.font = `${px}px "${fontFamily}"`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 22;
  ctx.strokeStyle = "#050505";
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const map = own(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })));
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 10;
  return { sprite, size: new THREE.Vector2((canvas.width / canvas.height) * LABEL_HEIGHT, LABEL_HEIGHT) };
}

type BurstInput = { origin: THREE.Vector3; scale: number; scene: THREE.Scene; own: <T extends { dispose(): void }>(x: T) => T };

function buildBurst({ origin, scale, scene, own }: BurstInput): Burst {
  const sphere = new THREE.Mesh(own(new THREE.SphereGeometry(1, 20, 14)), own(new THREE.MeshBasicMaterial({ color: FIRE_COLOR, fog: false })));
  sphere.position.set(origin.x, origin.y + 0.8 * scale, origin.z);
  const ring = new THREE.Mesh(
    own(new THREE.RingGeometry(0.82, 1, 48)),
    own(new THREE.MeshBasicMaterial({ color: RING_COLOR, transparent: true, side: THREE.DoubleSide, depthWrite: false })),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(origin.x, origin.y + 0.3 * scale, origin.z);
  const sparkDirs = Array.from({ length: SPARK_COUNT }, (_, i) => {
    const angle = i * GOLDEN_ANGLE;
    return new THREE.Vector3(Math.cos(angle), 0.8 + 0.5 * ((i * 7) % 5) / 4, Math.sin(angle)).normalize();
  });
  const sparkGeometry = own(new THREE.BufferGeometry());
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARK_COUNT * 3), 3));
  const sparks = new THREE.Points(sparkGeometry, own(new THREE.PointsMaterial({ color: RING_COLOR, size: 1.1 * scale, transparent: true, depthWrite: false, fog: false })));
  sparks.frustumCulled = false;
  for (const o of [sphere, ring, sparks]) {
    o.visible = false;
    scene.add(o);
  }
  return { origin: new THREE.Vector3(origin.x, origin.y, origin.z), sphere, ring, sparks, sparkDirs };
}

/** Nảy ra (easeOutBack) trong [-POP_BEFORE, +POP_AFTER] giây quanh lúc mũi tên chạm. */
function popScale(seconds: number): number {
  const k = clamp01((seconds + POP_BEFORE) / (POP_BEFORE + POP_AFTER));
  const c = 1.70158;
  return k === 0 ? 0 : 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
}

function updateMarker(marker: Marker, frame: number, fps: number, scale: number) {
  const seconds = (frame - marker.appearFrame) / fps;
  const pop = popScale(seconds);
  marker.pin.visible = marker.label.visible = pop > 0;
  marker.pin.scale.setScalar(Math.max(pop, 1e-3));
  marker.label.scale.set(marker.labelSize.x * scale * pop, marker.labelSize.y * scale * pop, 1);
  if (marker.burst) updateBurst(marker.burst, seconds, scale);
}

function updateBurst({ origin, sphere, ring, sparks, sparkDirs }: Burst, seconds: number, scale: number) {
  const alive = seconds >= -0.04 && seconds <= BURST_RING_END;
  sphere.visible = ring.visible = sparks.visible = alive;
  if (!alive) return;
  const grow = seconds < BURST_PEAK ? clamp01((seconds + 0.04) / (BURST_PEAK + 0.04)) : 1 - clamp01((seconds - BURST_PEAK) / (BURST_END - BURST_PEAK));
  sphere.scale.setScalar(Math.max(BURST_SPHERE_RADIUS * scale * grow, 1e-3));
  const ringK = clamp01(seconds / BURST_RING_END);
  ring.scale.setScalar(Math.max(BURST_RING_RADIUS * scale * (1 - (1 - ringK) ** 2), 1e-3));
  (ring.material as THREE.MeshBasicMaterial).opacity = 1 - ringK;
  const sparkAge = Math.max(0, seconds);
  const positions = sparks.geometry.getAttribute("position") as THREE.BufferAttribute;
  sparkDirs.forEach((dir, i) => {
    positions.setXYZ(
      i,
      origin.x + dir.x * SPARK_SPEED * scale * sparkAge,
      origin.y + 0.8 * scale + (dir.y * SPARK_SPEED * sparkAge - SPARK_GRAVITY * sparkAge * sparkAge * 0.5) * scale,
      origin.z + dir.z * SPARK_SPEED * scale * sparkAge,
    );
  });
  positions.needsUpdate = true;
  (sparks.material as THREE.PointsMaterial).opacity = 1 - clamp01(sparkAge / SPARK_LIFE);
}
