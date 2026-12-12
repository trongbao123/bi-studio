import { BufferAttribute, Color, DataTexture, DoubleSide, FloatType, Group, Mesh, MeshBasicMaterial, NearestFilter, RGBAFormat, type BufferGeometry, type Material, type Object3D, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { analyzeBodyAxis, toBodyCoordinates, toBodyNormals, type HeadEnd } from "@/lib/scene3d/xianxia/dragon-model-axis";
import { createSpineTable, writeSpineTable, type SpineTable } from "@/lib/scene3d/xianxia/dragon-model-bend";
import type { Frames } from "@/lib/scene3d/xianxia/dragon-shape";
import { createPathTrack, type FlightPath, type PathMix, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { DRAGON_MODEL_BEND_VERTEX, DRAGON_MODEL_BEND_VERTEX_PARS, DRAGON_MODEL_RIM_FRAGMENT, DRAGON_MODEL_RIM_FRAGMENT_PARS } from "@/lib/scene3d/xianxia/shaders/dragon-model.glsl";
import { computeFrames, applyBodyWave, type WaveShape } from "@/lib/scene3d/xianxia/spine-frames";
import { accumulateSpine, mixHead, type SpineBuffers } from "@/lib/scene3d/xianxia/spine-mix";

/** Đường dẫn GLB cùng origin: Next phục vụ tĩnh từ `public/`, bộ chụp phim trả cùng đường dẫn từ đĩa. */
export const DRAGON_MODEL_URL = "/models/dragon-khyoocumber.glb";
export const DRAGON_MODEL_BODY_LENGTH = 26;
export const DRAGON_MODEL_SAMPLES = 64;

/** Rồng chính đang dùng: mô hình GLB hay rồng thủ tục dự phòng (kèm lý do nạp lỗi). */
export type DragonSource = { kind: "model" } | { kind: "procedural"; reason: string };

const MIN_VISIBLE_SAMPLES = 16;
const VEC3_STRIDE = 3;
const SPINE_ROWS = 3;
const MODEL_HEAD_END: HeadEnd = "max";
const MAP_ANISOTROPY = 8;
const RIM_EMISSION = [0.16, 0.26, 0.5] as const;
const RIM_POWER = 3;
const BODY_WAVE: WaveShape = { amplitude: 0.55, rampLength: 6, radPerUnit: 0.5, radPerSec: 2 };
const MESH_NAME = "dragon-model-body";

type BendUniforms = {
  uSpine: { value: DataTexture };
  uSpineCount: { value: number };
  uSpineSpacing: { value: number };
  uRim: { value: Vec3 };
  uRimPower: { value: number };
};

/** Nạp GLB thành cây Object3D; chỉ nạp, không dựng actor. */
export async function loadDragonModel(url: string): Promise<Object3D> {
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

function firstMesh(model: Object3D): Mesh {
  let found: Mesh | undefined;
  model.traverse((node) => {
    if (!found && (node as Mesh).isMesh) found = node as Mesh;
  });
  if (!found) throw new Error("createModelDragon: mô hình không có mesh nào");
  return found;
}

/** Geometry đã nướng phép biến đổi node, đổi sang toạ độ thân (`aBody`) và pháp tuyến theo hệ thân. */
function bakeBodyGeometry(mesh: Mesh, bodyLength: number): BufferGeometry {
  if (!mesh.geometry.getAttribute("normal")) throw new Error("createModelDragon: mesh thiếu thuộc tính normal");
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  const positions = geometry.getAttribute("position").array;
  const axis = analyzeBodyAxis(positions, MODEL_HEAD_END);
  geometry.setAttribute("aBody", new BufferAttribute(toBodyCoordinates(positions, axis, bodyLength / axis.length), VEC3_STRIDE));
  geometry.setAttribute("normal", new BufferAttribute(toBodyNormals(geometry.getAttribute("normal").array, axis), VEC3_STRIDE));
  return geometry;
}

function patchBodyShader(shader: Pick<WebGLProgramParametersWithUniforms, "uniforms" | "vertexShader" | "fragmentShader">, uniforms: BendUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${DRAGON_MODEL_BEND_VERTEX_PARS}`)
    .replace("void main() {", DRAGON_MODEL_BEND_VERTEX.mainStart)
    .replace("#include <beginnormal_vertex>", DRAGON_MODEL_BEND_VERTEX.normal)
    .replace("#include <begin_vertex>", DRAGON_MODEL_BEND_VERTEX.position)
    .replace("#include <project_vertex>", DRAGON_MODEL_BEND_VERTEX.projected);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${DRAGON_MODEL_RIM_FRAGMENT_PARS}`).replace("#include <opaque_fragment>", DRAGON_MODEL_RIM_FRAGMENT);
}

/** Vật liệu không đổ bóng như bản GLB (màu gốc nguyên vẹn), dùng đúng texture gốc; uốn thân và viền sáng chèn qua `onBeforeCompile`. */
function makeBodyMaterial(source: Material, uniforms: BendUniforms): MeshBasicMaterial {
  const { map: sourceMap = null, color } = source as { map?: Texture | null; color?: Color };
  const map = sourceMap ? sourceMap.clone() : null;
  if (map) map.anisotropy = MAP_ANISOTROPY;
  const material = new MeshBasicMaterial({ map, side: DoubleSide });
  if (color) material.color.copy(color);
  material.userData.bendUniforms = uniforms;
  material.onBeforeCompile = (shader) => patchBodyShader(shader, uniforms);
  return material;
}

type ModelRig = {
  capacity: number;
  visible: number;
  bodyLength: number;
  table: SpineTable;
  texture: DataTexture;
  uniforms: BendUniforms;
  spine: SpineBuffers;
  frames: Frames;
  headPoint: Vec3;
};

function visibleSpacing(rig: ModelRig): number {
  return rig.bodyLength / (rig.visible - 1);
}

function poseModel(rig: ModelRig, mix: PathMix, tSec: number): void {
  const spacing = visibleSpacing(rig);
  const { total } = rig.spine;
  total.fill(0);
  accumulateSpine(mix, { tSec, segments: rig.visible, spacing }, rig.spine, 1);
  total.set(mixHead(mix, tSec, 1, rig.headPoint.fill(0) as Vec3), 0);
  computeFrames(total, rig.visible, rig.frames);
  applyBodyWave(total, { count: rig.visible, spacing, tSec, shape: BODY_WAVE }, rig.frames);
  computeFrames(total, rig.visible, rig.frames);
  writeSpineTable(rig.table, total, rig.frames, { count: rig.visible, spacing });
  rig.uniforms.uSpineCount.value = rig.visible;
  rig.uniforms.uSpineSpacing.value = spacing;
  rig.texture.needsUpdate = true;
}

function buildRig(bodyLength: number): ModelRig {
  const capacity = DRAGON_MODEL_SAMPLES;
  const table = createSpineTable(capacity);
  const texture = new DataTexture(table.data, capacity, SPINE_ROWS, RGBAFormat, FloatType);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  const frames: Frames = { forward: new Float64Array(VEC3_STRIDE * capacity), up: new Float64Array(VEC3_STRIDE * capacity), side: new Float64Array(VEC3_STRIDE * capacity) };
  const spine: SpineBuffers = { total: new Float64Array(VEC3_STRIDE * capacity), part: new Float32Array(VEC3_STRIDE * capacity) };
  const uniforms: BendUniforms = {
    uSpine: { value: texture },
    uSpineCount: { value: capacity },
    uSpineSpacing: { value: bodyLength / (capacity - 1) },
    uRim: { value: [...RIM_EMISSION] },
    uRimPower: { value: RIM_POWER },
  };
  return { capacity, visible: capacity, bodyLength, table, texture, uniforms, spine, frames, headPoint: [0, 0, 0] };
}

type ModelDragonOptions = { model: Object3D; path: FlightPath; bodyLength?: number };

/**
 * Rồng từ mô hình GLB: thân uốn theo xương sống của `PathTrack` bằng vertex shader (đỉnh = nút xương sống + ngang·side + lên·up),
 * giữ texture và màu gốc, thêm viền sáng fresnel nhẹ.
 *
 * @remarks `setQuality` chỉ đổi số nút xương sống lấy mẫu; chiều dài thân và vị trí đầu giữ nguyên.
 * Actor chỉ dispose geometry đã nướng, vật liệu, bản sao texture màu và bảng xương sống của chính nó; `model` gốc không bị đổi hay giải phóng.
 */
export function createModelDragon(opts: ModelDragonOptions): XianxiaActor {
  const bodyLength = opts.bodyLength ?? DRAGON_MODEL_BODY_LENGTH;
  const source = firstMesh(opts.model);
  const geometry = bakeBodyGeometry(source, bodyLength);
  const rig = buildRig(bodyLength);
  const material = makeBodyMaterial(source.material as Material, rig.uniforms);
  const mesh = new Mesh(geometry, material);
  mesh.name = MESH_NAME;
  mesh.frustumCulled = false;
  mesh.userData.spineTable = rig.table;
  const object = new Group();
  object.name = "dragon-model";
  object.add(mesh);
  const track = createPathTrack(opts.path);
  poseModel(rig, track.sample(0), 0);

  return {
    object,
    update: (tSec) => poseModel(rig, track.sample(tSec), tSec),
    setPath: (path, blendSec) => track.set(path, blendSec),
    setQuality(quality: RenderQuality) {
      rig.visible = Math.min(rig.capacity, Math.max(MIN_VISIBLE_SAMPLES, Math.round(rig.capacity * quality.actorDetail)));
      rig.spine.part = new Float32Array(rig.spine.part.buffer, 0, VEC3_STRIDE * rig.visible);
    },
    headPosition: () => [...rig.headPoint],
    dispose() {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
      rig.texture.dispose();
    },
  };
}
