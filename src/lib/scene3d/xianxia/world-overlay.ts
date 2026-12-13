import { Mesh, PlaneGeometry, ShaderMaterial, type IUniform, type Object3D } from "three";

const OVERLAY_RENDER_ORDER = 1000;

const OVERLAY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Lớp phủ toàn màn: màu `uColor` với độ đục `uOpacity`; `uCloud` > 0 thì mép mây cuộn theo `uTime` thay vì phủ đều.
 * Màu giữ dưới ngưỡng bloom để mây không loé sáng.
 */
const OVERLAY_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uCloud;
uniform float uTime;
varying vec2 vUv;
void main() {
  float billow = 0.5 + 0.25 * sin(vUv.x * 7.0 + uTime * 0.9) + 0.25 * sin(vUv.y * 9.0 - uTime * 0.6 + vUv.x * 3.0);
  float cloudAlpha = smoothstep(0.0, 1.0, uOpacity * 1.5 - (1.0 - billow) * 0.5);
  float alpha = mix(uOpacity, clamp(cloudAlpha, 0.0, 1.0), uCloud);
  gl_FragColor = vec4(uColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type ScreenOverlay = {
  readonly mesh: Object3D;
  /** Độ đục 0..1; 0 thì ẩn hẳn để khỏi tốn một lượt vẽ. */
  setOpacity(opacity: number): void;
  setTime(tSec: number): void;
  dispose(): void;
};

export type ScreenOverlayOptions = { name: string; color: readonly [number, number, number]; cloud: boolean };

/** Dựng một lớp phủ toàn màn (không phụ thuộc camera) để gắn vào cảnh đang hiển thị. */
export function createScreenOverlay(opts: ScreenOverlayOptions): ScreenOverlay {
  const uniforms: Record<string, IUniform> = {
    uColor: { value: [...opts.color] },
    uOpacity: { value: 0 },
    uCloud: { value: opts.cloud ? 1 : 0 },
    uTime: { value: 0 },
  };
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({ vertexShader: OVERLAY_VERTEX, fragmentShader: OVERLAY_FRAGMENT, uniforms, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = opts.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = OVERLAY_RENDER_ORDER;
  mesh.visible = false;
  return {
    mesh,
    setOpacity(opacity) {
      uniforms.uOpacity.value = opacity;
      mesh.visible = opacity > 0;
    },
    setTime(tSec) {
      uniforms.uTime.value = tSec;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
