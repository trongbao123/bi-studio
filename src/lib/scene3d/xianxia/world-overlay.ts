import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type IUniform, type Object3D } from "three";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

const OVERLAY_RENDER_ORDER = 1000;
const CLOUD_SPEED = 0.35;
/** Bước thời gian lớn hơn mức này (nhảy t) không cộng vào độ dời mây. */
const MAX_FLOW_STEP_SEC = 0.5;
const CLOUD_RIM = [0.55, 0.62, 0.8] as const;
const WORLD_UP = new Vector3(0, 1, 0);

const OVERLAY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Lớp phủ toàn màn: màu `uColor` với độ đục `uOpacity`; `uCloud` > 0 thì là mây thật: hai lớp noise fbm có thị sai trôi theo độ dời tích luỹ `uFlow` (tính trên CPU từ vận tốc `uDrift`, nên đổi hướng không làm vân nhảy),
 * độ phủ tăng theo `uOpacity` (kín hẳn khi gần 1), mép phía trăng sáng `uRimColor`, lõi mây xám xanh đậm nhạt theo mật độ.
 * Màu giữ dưới ngưỡng bloom để mây không loé sáng.
 */
const OVERLAY_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRimColor;
uniform vec2 uFlow;
uniform float uOpacity;
uniform float uCloud;
uniform float uTime;
varying vec2 vUv;

float cloudHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float cloudNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  return mix(mix(cloudHash(cell), cloudHash(cell + vec2(1.0, 0.0)), eased.x), mix(cloudHash(cell + vec2(0.0, 1.0)), cloudHash(cell + vec2(1.0, 1.0)), eased.x), eased.y);
}

float cloudFbm(vec2 point) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    sum += amplitude * cloudNoise(point);
    point = point * 2.03 + vec2(17.3, 9.1);
    amplitude *= 0.5;
  }
  return sum;
}

void main() {
  vec2 point = (vUv - 0.5) * vec2(1.78, 1.0) * 2.4;
  vec2 flow = uFlow;
  float farLayer = cloudFbm(point * 1.1 + flow * 0.6 + 3.0);
  float nearLayer = cloudFbm(point * 2.1 + flow * 1.5);
  float density = 0.55 * farLayer + 0.45 * nearLayer;
  float threshold = mix(0.98, 0.1, pow(uOpacity, 0.85));
  float shape = smoothstep(threshold, threshold + 0.18, density);
  float solid = smoothstep(0.9, 1.0, uOpacity);
  float cloudAlpha = clamp(mix(shape, 1.0, solid), 0.0, 1.0);
  float lit = cloudFbm(point * 2.1 + flow * 1.5 + vec2(0.06, 0.09));
  float slope = nearLayer - lit;
  float shade = clamp(0.5 + slope * 6.0, 0.0, 1.0);
  float rim = clamp(-slope * 9.0, 0.0, 1.0) * (1.0 - solid * 0.6);
  vec3 body = mix(uColor * 0.32, uColor * 0.82, 0.25 + 0.5 * shade + 0.25 * density);
  vec3 cloudColor = body + uRimColor * rim * 0.5;
  vec3 color = mix(uColor, cloudColor, uCloud);
  float alpha = mix(uOpacity, cloudAlpha, uCloud);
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
      geometry.dispose();
      material.dispose();
    },
  };
}
