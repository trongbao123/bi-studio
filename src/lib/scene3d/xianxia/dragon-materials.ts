import { Color, DoubleSide, ShaderMaterial } from "three";
import { DRAGON_PALETTE } from "@/lib/scene3d/xianxia/dragon-shape";
import { DRAGON_FIN_FRAGMENT, DRAGON_METAL_FRAGMENT, DRAGON_PLAIN_VERTEX, DRAGON_SCALE_FRAGMENT, DRAGON_SCALE_VERTEX } from "@/lib/scene3d/xianxia/shaders/dragon-scales.glsl";

/** Vật liệu vảy dùng chung cho thân, đầu và chân. */
export function makeScaleMaterial(capacity: number, spacing: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: DRAGON_SCALE_VERTEX,
    fragmentShader: DRAGON_SCALE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uCount: { value: capacity },
      uSpacing: { value: spacing },
      uDeep: { value: new Color(DRAGON_PALETTE.deep) },
      uMid: { value: new Color(DRAGON_PALETTE.mid) },
      uCyan: { value: new Color(DRAGON_PALETTE.cyan) },
      uIce: { value: new Color(DRAGON_PALETTE.ice) },
      uGold: { value: new Color(DRAGON_PALETTE.gold) },
    },
  });
}

/** Vật liệu sừng/móng (vàng kim) hoặc răng (ngà) theo cặp màu tối–sáng. */
export function makeMetalMaterial(dark: number, light: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: DRAGON_PLAIN_VERTEX,
    fragmentShader: DRAGON_METAL_FRAGMENT,
    defines: { HAS_NORMAL: "" },
    uniforms: { uDark: { value: new Color(dark) }, uLight: { value: new Color(light) } },
  });
}

/** Màng vây bán trong suốt có gân vàng; `opacity` nhân vào độ đục của màng. */
export function makeFinMaterial(opacity: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: DRAGON_PLAIN_VERTEX,
    fragmentShader: DRAGON_FIN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uBase: { value: new Color(DRAGON_PALETTE.mid) },
      uTip: { value: new Color(DRAGON_PALETTE.cyan) },
      uGold: { value: new Color(DRAGON_PALETTE.gold) },
      uOpacity: { value: opacity },
    },
  });
}
