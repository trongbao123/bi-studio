import { Mesh, PlaneGeometry, ShaderMaterial, type IUniform, type Object3D } from "three";

const OVERLAY_RENDER_ORDER = 1000;

const OVERLAY_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const OVERLAY_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  gl_FragColor = vec4(uColor, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type ScreenOverlay = {
  readonly mesh: Object3D;
  /** Độ đục 0..1; 0 thì ẩn hẳn để khỏi tốn một lượt vẽ. */
  setOpacity(opacity: number): void;
  dispose(): void;
};

export type ScreenOverlayOptions = { name: string; color: readonly [number, number, number] };

/** Dựng một lớp phủ màu đặc toàn màn (không phụ thuộc camera) để gắn vào cảnh đang hiển thị, vẽ sau mọi vật thể của cảnh. */
export function createScreenOverlay(opts: ScreenOverlayOptions): ScreenOverlay {
  const uniforms: Record<string, IUniform> = { uColor: { value: [...opts.color] }, uOpacity: { value: 0 } };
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
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
