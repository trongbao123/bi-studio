import { AdditiveBlending, DoubleSide, ShaderMaterial, type IUniform } from "three";
import {
  PHOENIX_EMBER_FRAGMENT,
  PHOENIX_EMBER_VERTEX,
  PHOENIX_FIRE_FRAGMENT,
  PHOENIX_FIRE_VERTEX,
  PHOENIX_RIBBON_FRAGMENT,
  PHOENIX_RIBBON_VERTEX,
} from "@/lib/scene3d/xianxia/shaders/phoenix-fire.glsl";

const RIBBON_WIDTH = 1.7;
const EMBER_SIZE = 0.16;

/** Uniform chia sẻ giữa thân, cánh và lông đuôi: một nơi ghi, mọi vật liệu lửa cùng đọc. */
export type FireUniforms = { uTime: IUniform<number>; uFlap: IUniform<number>; uFlapLag: IUniform<number> };

export function makeFireUniforms(): FireUniforms {
  return { uTime: { value: 0 }, uFlap: { value: 0 }, uFlapLag: { value: 0 } };
}

function additive(material: ShaderMaterial): ShaderMaterial {
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.side = DoubleSide;
  return material;
}

/** Thân phượng đặc, sáng vàng trắng ở đầu và đỏ ở đuôi. */
export function makeBodyFireMaterial(uniforms: FireUniforms): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: PHOENIX_FIRE_VERTEX, fragmentShader: PHOENIX_FIRE_FRAGMENT, defines: { MODE_BODY: "", HAS_NORMAL: "" }, uniforms: { ...uniforms } });
}

function translucent(material: ShaderMaterial): ShaderMaterial {
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  return material;
}

/** Cánh lông vũ bán trong suốt (pha trộn thường để lông chồng lên nhau không cháy trắng), vỗ trong vertex shader theo `uFlap`/`uFlapLag`. */
export function makeWingFireMaterial(uniforms: FireUniforms): ShaderMaterial {
  return translucent(new ShaderMaterial({ vertexShader: PHOENIX_FIRE_VERTEX, fragmentShader: PHOENIX_FIRE_FRAGMENT, defines: { MODE_WING: "", FLAP: "" }, uniforms: { ...uniforms } }));
}

/** Lông đuôi bán trong suốt, lắc theo sóng chạy dọc lông. */
export function makeBladeFireMaterial(uniforms: FireUniforms): ShaderMaterial {
  return translucent(new ShaderMaterial({ vertexShader: PHOENIX_FIRE_VERTEX, fragmentShader: PHOENIX_FIRE_FRAGMENT, defines: { MODE_BLADE: "", SWAY: "" }, uniforms: { ...uniforms } }));
}

/** Dải vệt đuôi pha trộn thường để giữ màu lửa trên nền trời; `uCount` là số điểm đang vẽ. */
export function makeRibbonMaterial(uniforms: FireUniforms): ShaderMaterial {
  return translucent(
    new ShaderMaterial({
      vertexShader: PHOENIX_RIBBON_VERTEX,
      fragmentShader: PHOENIX_RIBBON_FRAGMENT,
      uniforms: { uTime: uniforms.uTime, uCount: { value: 2 }, uWidth: { value: RIBBON_WIDTH } },
    }),
  );
}

/** Hạt lửa rơi. */
export function makeEmberMaterial(uniforms: FireUniforms): ShaderMaterial {
  return additive(new ShaderMaterial({ vertexShader: PHOENIX_EMBER_VERTEX, fragmentShader: PHOENIX_EMBER_FRAGMENT, uniforms: { uTime: uniforms.uTime, uSize: { value: EMBER_SIZE } } }));
}
