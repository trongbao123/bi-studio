import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type IUniform, type Object3D } from "three";
import { createCloudNoiseTexture } from "@/lib/scene3d/xianxia/cloud-noise";
import { CLOUD_SHADING_GLSL, NOISE_SCALE } from "@/lib/scene3d/xianxia/cloud-shading";
import { CLOUD_PALETTE } from "@/lib/scene3d/xianxia/realms/realm-look";

export { cloudAlpha } from "@/lib/scene3d/xianxia/cloud-shading";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

const OVERLAY_RENDER_ORDER = 1000;
const CLOUD_SPEED = 0.35;
/** Bước thời gian lớn hơn mức này (nhảy t) không cộng vào độ dời mây. */
const MAX_FLOW_STEP_SEC = 0.5;
const WORLD_UP = new Vector3(0, 1, 0);

const OVERLAY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const NOISE_SIZE = 128;

/**
 * Lớp phủ toàn màn: màu `uColor` với độ đục `uOpacity`; `uCloud` > 0 thì là mây thật: ba lớp noise fbm (xa, giữa, gần) trôi với tốc độ khác nhau
 * theo độ dời tích luỹ `uFlow` (tính trên CPU từ vận tốc `uDrift`, nên đổi hướng không làm vân nhảy) tạo thị sai. Độ phủ tăng theo `uOpacity`;
 * ở đỉnh phủ vẫn có chỗ dày/mỏng. Tô màu theo độ dốc mật độ hướng về trăng: lõi dày chàm-xám tối, mép phía trăng sáng bạc-xanh ngọc `uRimColor`
 * (xem `shadeCloud`). Màu giữ dưới ngưỡng bloom để mây không loé sáng.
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

float cloudFbm(vec2 point) {
  return texture2D(uNoise, point * ${NOISE_SCALE.toFixed(3)}).r;
}
${CLOUD_SHADING_GLSL}
void main() {
  vec2 point = (vUv - 0.5) * vec2(1.78, 1.0) * 2.4;
  vec4 cloud = cloudShade(point, uOpacity);
  vec3 color = mix(uColor, cloud.rgb, uCloud);
  float alpha = mix(uOpacity, cloud.a, uCloud);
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
    uRimColor: { value: [...CLOUD_PALETTE.rim] },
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
