import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type IUniform, type Object3D } from "three";
import { createCloudNoiseTexture } from "@/lib/scene3d/xianxia/cloud-noise";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

const OVERLAY_RENDER_ORDER = 1000;
const CLOUD_SPEED = 0.35;
/** Bước thời gian lớn hơn mức này (nhảy t) không cộng vào độ dời mây. */
const MAX_FLOW_STEP_SEC = 0.5;
const CLOUD_RIM = [0.62, 0.84, 1.0] as const;
const WORLD_UP = new Vector3(0, 1, 0);

const OVERLAY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Độ phủ mây: ngưỡng mật độ lúc thưa/lúc kín, độ mềm mép, độ đục tối thiểu của lớp mây ở đỉnh phủ. */
const COVERAGE = { thresholdSparse: 0.98, thresholdFull: 0.1, softness: 0.18, curve: 0.85, fillFrom: 0.7, peakFloor: 0.9 } as const;
const NOISE_SIZE = 128;
const NOISE_SCALE = 0.25;

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const ratio = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return ratio * ratio * (3 - 2 * ratio);
};

/**
 * Độ đục của mây tại điểm có mật độ `density` (0..1) khi lớp phủ ở mức `opacity`: mây thưa thì chỗ mỏng trong suốt, chỗ dày đục;
 * khi phủ kín (đỉnh chuyến bay) vẫn chừa chỗ mỏng nhạt hơn một chút (không dưới `peakFloor`) để mây có khối mà vẫn che kín chỗ đổi cõi.
 * Công thức khớp `cloudAlpha` trong shader.
 */
export function cloudAlpha(opacity: number, density: number): number {
  const threshold = COVERAGE.thresholdSparse + (COVERAGE.thresholdFull - COVERAGE.thresholdSparse) * opacity ** COVERAGE.curve;
  const shape = smoothstep(threshold, threshold + COVERAGE.softness, density);
  const fill = smoothstep(COVERAGE.fillFrom, 1, opacity);
  const packed = COVERAGE.peakFloor + (1 - COVERAGE.peakFloor) * shape;
  return shape + (packed - shape) * fill;
}

/**
 * Lớp phủ toàn màn: màu `uColor` với độ đục `uOpacity`; `uCloud` > 0 thì là mây thật: ba lớp noise fbm (xa, giữa, gần) trôi với tốc độ khác nhau
 * theo độ dời tích luỹ `uFlow` (tính trên CPU từ vận tốc `uDrift`, nên đổi hướng không làm vân nhảy) tạo thị sai, độ phủ tăng theo `uOpacity`
 * và không bao giờ phẳng hoàn toàn (`cloudAlpha`). Mỗi lớp có mép sáng phía trăng `uRimColor`, thân tối xanh chàm ở chỗ lõm; lớp xa nhạt và lam hơn lớp gần.
 * Màu giữ dưới ngưỡng bloom để mây không loé sáng.
 */
const OVERLAY_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRimColor;
uniform vec2 uFlow;
uniform float uOpacity;
uniform float uCloud;
uniform float uTime;
uniform sampler2D uNoise;
varying vec2 vUv;

const float NOISE_SCALE = ${NOISE_SCALE.toFixed(3)};
const vec2 LIGHT_STEP = vec2(0.05, 0.075);

float cloudFbm(vec2 point) {
  return texture2D(uNoise, point * NOISE_SCALE).r;
}

float cloudAlpha(float opacity, float density) {
  float threshold = mix(${COVERAGE.thresholdSparse.toFixed(2)}, ${COVERAGE.thresholdFull.toFixed(2)}, pow(opacity, ${COVERAGE.curve.toFixed(2)}));
  float shape = smoothstep(threshold, threshold + ${COVERAGE.softness.toFixed(2)}, density);
  float fill = smoothstep(${COVERAGE.fillFrom.toFixed(2)}, 1.0, opacity);
  float packed = ${COVERAGE.peakFloor.toFixed(2)} + ${(1 - COVERAGE.peakFloor).toFixed(2)} * shape;
  return mix(shape, packed, fill);
}

void main() {
  vec2 point = (vUv - 0.5) * vec2(1.78, 1.0) * 2.4;
  float farLayer = cloudFbm(point * 1.1 + uFlow * 0.5 + 3.0);
  float midLayer = cloudFbm(point * 1.9 + uFlow * 1.0 + 7.0);
  float nearLayer = cloudFbm(point * 2.7 + uFlow * 1.8);
  float density = 0.4 * farLayer + 0.33 * midLayer + 0.27 * nearLayer;
  float cloudShape = cloudAlpha(uOpacity, density);
  float litNear = cloudFbm((point * 2.7 + uFlow * 1.8) + LIGHT_STEP * 2.7);
  float litMid = cloudFbm((point * 1.9 + uFlow * 1.0 + 7.0) + LIGHT_STEP * 1.9);
  float slope = 0.35 * (nearLayer - litNear) + 0.65 * (midLayer - litMid);
  float shade = clamp(0.5 + slope * 4.5, 0.0, 1.0);
  float rim = smoothstep(0.0, 0.5, -slope * 6.0);
  float depth = smoothstep(0.25, 0.8, 0.4 * nearLayer + 0.4 * midLayer + 0.2 * farLayer);
  vec3 hollow = uColor * vec3(0.05, 0.12, 0.24);
  vec3 body = mix(hollow, uColor * 0.62, 0.1 + 0.45 * shade + 0.45 * depth);
  body = mix(body, uColor * vec3(0.55, 0.78, 1.0), (1.0 - depth) * 0.35 * farLayer);
  vec3 cloudColor = body + uRimColor * rim * (0.45 + 0.6 * depth);
  vec3 color = mix(uColor, cloudColor, uCloud);
  float alpha = mix(uOpacity, cloudShape, uCloud);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type ScreenOverlay = {
  readonly mesh: Object3D;
  /** Độ đục 0..1; 0 thì ẩn hẳn để khỏi tốn một lượt vẽ. */
  setOpacity(opacity: number): void;
  setTime(tSec: number): void;
  /** Vận tốc trôi của mây trên màn hình (đơn vị noise mỗi giây); đặt khi bắt đầu chuyến bay. */
  setDrift(x: number, y: number): void;
  dispose(): void;
};

/**
 * Hướng mây trôi trên màn hình khi camera bay từ `from` tới `to`: ngược chiều chuyển động của camera, tính trong hệ (phải, lên) của `from`.
 * Hai trạm trùng nhau thì không trôi.
 */
export function cloudDrift(from: CameraStation, to: CameraStation): [number, number] {
  const forward = new Vector3(...from.target).sub(new Vector3(...from.position)).normalize();
  const right = forward.clone().cross(WORLD_UP).normalize();
  const up = right.clone().cross(forward);
  const delta = new Vector3(...to.position).sub(new Vector3(...from.position));
  const across = -delta.dot(right);
  const rise = -delta.dot(up);
  const length = Math.hypot(across, rise);
  if (!Number.isFinite(length) || length < 1e-6) return [0, 0];
  return [(across / length) * CLOUD_SPEED, (rise / length) * CLOUD_SPEED];
}

export type ScreenOverlayOptions = { name: string; color: readonly [number, number, number]; cloud: boolean };

/** Dựng một lớp phủ toàn màn (không phụ thuộc camera) để gắn vào cảnh đang hiển thị. */
export function createScreenOverlay(opts: ScreenOverlayOptions): ScreenOverlay {
  const uniforms: Record<string, IUniform> = {
    uColor: { value: [...opts.color] },
    uOpacity: { value: 0 },
    uCloud: { value: opts.cloud ? 1 : 0 },
    uTime: { value: 0 },
    uDrift: { value: new Vector2(0, -CLOUD_SPEED) },
    uFlow: { value: new Vector2(0, 0) },
    uRimColor: { value: [...CLOUD_RIM] },
    uNoise: { value: opts.cloud ? createCloudNoiseTexture(NOISE_SIZE) : null },
  };
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({ vertexShader: OVERLAY_VERTEX, fragmentShader: OVERLAY_FRAGMENT, uniforms, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = opts.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = OVERLAY_RENDER_ORDER;
  mesh.visible = false;
  const flow = uniforms.uFlow.value as Vector2;
  const drift = uniforms.uDrift.value as Vector2;
  let lastSec: number | null = null;
  return {
    mesh,
    setOpacity(opacity) {
      uniforms.uOpacity.value = opacity;
      mesh.visible = opacity > 0;
      if (opacity > 0) return;
      flow.set(0, 0);
      uniforms.uTime.value = 0;
    },
    setTime(tSec) {
      const step = lastSec === null ? 0 : tSec - lastSec;
      lastSec = tSec;
      if (!mesh.visible || step < 0 || step > MAX_FLOW_STEP_SEC) return;
      uniforms.uTime.value += step;
      flow.addScaledVector(drift, step);
    },
    setDrift(x, y) {
      drift.set(x, y);
    },
    dispose() {
      (uniforms.uNoise.value as { dispose(): void } | null)?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
