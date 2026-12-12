import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, ShaderLib, Texture, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { createRandom } from "@/lib/scene3d/random";
import { bendPoint, type SpineTable } from "@/lib/scene3d/xianxia/dragon-model-bend";
import { createModelDragon, DRAGON_MODEL_URL } from "@/lib/scene3d/xianxia/dragon-model";
import { flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";

vi.mock("@/lib/scene3d/random", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scene3d/random")>();
  return { createRandom: vi.fn(actual.createRandom) };
});

const PATH_A: FlightPath = { center: [0, 0, 0], radius: [10, 3, 8], speed: 6, seed: 1 };
const PATH_B: FlightPath = { center: [4, 1, -3], radius: [8, 2, 12], speed: 5, seed: 2 };
const BODY_LENGTH = 20;
const MAX_SPEED = 6;
const FRAME_SEC = 1 / 60;
const MESH_NAME = "dragon-model-body";

/** Mô hình giả: thân dài 12 dọc +x, đầu (nhiều đỉnh) ở +x, có texture và vật liệu unlit như bản GLB thật. */
function fakeModel(): { model: Object3D; map: Texture; material: MeshBasicMaterial } {
  const points: number[] = [];
  for (let step = 0; step <= 24; step++) points.push(-6 + step * 0.5, 0.2 * Math.sin(step), 0.3 * Math.cos(step));
  for (let index = 0; index < 40; index++) points.push(6 - 0.01 * index, 0.6, 0.1);
  const count = points.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(count * 3).map((_, slot) => (slot % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
  const map = new Texture();
  const material = new MeshBasicMaterial({ map });
  const model = new Group();
  model.add(new Mesh(geometry, material));
  return { model, map, material };
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function bodyMesh(object: Object3D): Mesh {
  return object.getObjectByName(MESH_NAME) as Mesh;
}

function tableOf(object: Object3D): SpineTable {
  return bodyMesh(object).userData.spineTable as SpineTable;
}

function create(path: FlightPath = PATH_A) {
  const fake = fakeModel();
  return { ...fake, dragon: createModelDragon({ model: fake.model, path, bodyLength: BODY_LENGTH }) };
}

describe("createModelDragon", () => {
  it("đủ hợp đồng XianxiaActor và có mesh thân tên cố định", () => {
    const { dragon } = create();
    for (const method of ["update", "setPath", "setQuality", "headPosition", "dispose"] as const) expect(typeof dragon[method]).toBe("function");
    expect(bodyMesh(dragon.object)).toBeInstanceOf(Mesh);
    expect(DRAGON_MODEL_URL).toMatch(/dragon-khyoocumber\.glb$/);
    dragon.dispose();
  });

  it("giữ nguyên texture và màu gốc của mô hình, không có núm đổi màu", () => {
    const { dragon, map, material } = create();
    const used = bodyMesh(dragon.object).material as MeshBasicMaterial;
    expect(used.map).not.toBe(map);
    expect(used.map?.source).toBe(map.source);
    expect(used.color.getHex()).toBe(material.color.getHex());
    const uniformNames = Object.keys(used.userData.bendUniforms as Record<string, unknown>);
    expect(uniformNames.filter((name) => /color|tint|palette/i.test(name))).toEqual([]);
    dragon.dispose();
  });

  it("đầu rồng nằm đúng điểm bay của đường và đổi đường thì liên tục", () => {
    const { dragon } = create();
    dragon.update(10);
    expect(distance(dragon.headPosition(), flightPoint(PATH_A, 10))).toBeLessThan(1e-6);
    const before = dragon.headPosition();
    dragon.setPath(PATH_B, 1.2);
    dragon.update(10);
    expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
    dragon.update(10 + FRAME_SEC);
    expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    dragon.update(12);
    expect(distance(dragon.headPosition(), flightPoint(PATH_B, 12))).toBeLessThan(1e-6);
    dragon.dispose();
  });

  it("đỉnh đầu mô hình (d=0) trùng vị trí đầu rồng sau khi uốn", () => {
    const { dragon } = create();
    dragon.update(7);
    const out: Vec3 = [0, 0, 0];
    bendPoint(tableOf(dragon.object), [0, 0, 0], out);
    expect(distance(out, dragon.headPosition())).toBeLessThan(1e-4);
    dragon.dispose();
  });

  it("dáng thân không đổi giữa actorDetail 1 và 0,35: đầu và điểm giữa thân", () => {
    const sample = (detail: number, along: number): Vec3 => {
      const { dragon } = create();
      dragon.setQuality({ ...FILM_QUALITY, actorDetail: detail });
      dragon.update(10);
      const out: Vec3 = [0, 0, 0];
      bendPoint(tableOf(dragon.object), [along, 0, 0], out);
      dragon.dispose();
      return out;
    };
    expect(distance(sample(1, 0), sample(0.35, 0))).toBeLessThan(1e-3);
    expect(distance(sample(1, BODY_LENGTH / 2), sample(0.35, BODY_LENGTH / 2))).toBeLessThan(0.1);
  });

  it("dispose giải phóng geometry, material, texture màu và DataTexture xương sống đúng 1 lần", () => {
    const { dragon, map } = create();
    const mesh = bodyMesh(dragon.object);
    const material = mesh.material as MeshBasicMaterial;
    const bendTexture = (material.userData.bendUniforms as { uSpine: { value: Texture } }).uSpine.value;
    const ownMap = material.map as Texture;
    const spies = [mesh.geometry, material, ownMap, bendTexture].map((item) => vi.spyOn(item, "dispose"));
    const sourceSpy = vi.spyOn(map, "dispose");
    dragon.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(sourceSpy).not.toHaveBeenCalled();
  });

  it("update không cấp phát: bảng xương sống giữ nguyên bộ đệm và không dựng lại pha quỹ đạo", () => {
    const { dragon } = create();
    dragon.update(1);
    const buffer = tableOf(dragon.object).data;
    const calls = vi.mocked(createRandom).mock.calls.length;
    for (let frame = 0; frame < 20; frame++) dragon.update(1 + frame * FRAME_SEC);
    expect(tableOf(dragon.object).data).toBe(buffer);
    expect(vi.mocked(createRandom).mock.calls.length).toBe(calls);
    dragon.dispose();
  });

  it("không đổi texture của mô hình gốc (anisotropy giữ nguyên)", () => {
    const { dragon, map } = create();
    expect(map.anisotropy).toBe(1);
    dragon.dispose();
  });

  it("mesh thiếu pháp tuyến thì ném lỗi nêu rõ normal", () => {
    const { model } = fakeModel();
    (model.children[0] as Mesh).geometry.deleteAttribute("normal");
    expect(() => createModelDragon({ model, path: PATH_A })).toThrow(/normal/i);
  });

  it("mô hình không có mesh thì ném lỗi rõ ràng", () => {
    expect(() => createModelDragon({ model: new Group(), path: PATH_A })).toThrow(/mesh/i);
  });
});

describe("vật liệu uốn thân", () => {
  it("onBeforeCompile chèn bước uốn đỉnh và viền sáng vào chunk gốc của three", () => {
    const { dragon } = create();
    const material = bodyMesh(dragon.object).material as MeshBasicMaterial;
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain("texelFetch");
    expect(shader.vertexShader).not.toContain("#include <begin_vertex>");
    expect(shader.fragmentShader).toContain("vRimNormal");
    expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(["uSpine", "uSpineCount", "uSpineSpacing"]));
    dragon.dispose();
  });
});
