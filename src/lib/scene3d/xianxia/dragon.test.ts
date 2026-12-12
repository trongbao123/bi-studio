import { Box3, InstancedMesh, Mesh, Vector3, type BufferGeometry, type Material, type Object3D, type Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import { createRandom } from "@/lib/scene3d/random";
import { createDragon, DRAGON_SEGMENTS, DRAGON_SPACING } from "@/lib/scene3d/xianxia/dragon";
import { BODY_RADIUS, FRONT_LEG_FRACTION, HIND_LEG_FRACTION, PECTORAL_FIN_FRACTION } from "@/lib/scene3d/xianxia/dragon-shape";
import { flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";

vi.mock("@/lib/scene3d/random", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scene3d/random")>();
  return { createRandom: vi.fn(actual.createRandom) };
});

const PATH_A: FlightPath = { center: [0, 0, 0], radius: [10, 3, 8], speed: 6, seed: 1 };
const PATH_B: FlightPath = { center: [4, 1, -3], radius: [8, 2, 12], speed: 5, seed: 2 };
const PATH_C: FlightPath = { center: [-5, 2, 2], radius: [12, 3, 9], speed: 7, seed: 3 };
const PATH_D: FlightPath = { center: [2, -1, 6], radius: [9, 2, 10], speed: 4, seed: 4 };
const PATH_E: FlightPath = { center: [0, 3, -6], radius: [11, 4, 7], speed: 6, seed: 5 };
const MAX_SPEED = 7;
const FRAME_SEC = 1 / 60;

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function bodyOf(object: Object3D): InstancedMesh {
  return object.getObjectByName("dragon-body") as InstancedMesh;
}

function bodyLength(body: InstancedMesh): number {
  const matrix = body.instanceMatrix.array;
  let total = 0;
  for (let node = 0; node + 1 < body.count; node++) {
    const from = node * 16;
    const to = (node + 1) * 16;
    total += Math.hypot(matrix[from + 12] - matrix[to + 12], matrix[from + 13] - matrix[to + 13], matrix[from + 14] - matrix[to + 14]);
  }
  return total;
}

describe("createDragon", () => {
  it("số đốt hiển thị theo actorDetail, chiều dài thân giữ nguyên", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.update(10);
    const body = bodyOf(dragon.object);
    expect(body.count).toBe(DRAGON_SEGMENTS);
    const fullLength = bodyLength(body);
    dragon.setQuality({ ...FILM_QUALITY, actorDetail: 0.5 });
    dragon.update(10);
    expect(body.count).toBe(48);
    expect(Math.abs(bodyLength(body) / fullLength - 1)).toBeLessThan(0.05);
    dragon.dispose();
  });

  it("đổi đường: head liên tục và hội tụ về đường mới", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.update(10);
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

  it("setPath liên tiếp quá MAX: head không nhảy", () => {
    const dragon = createDragon({ path: PATH_A });
    let tSec = 10;
    dragon.update(tSec);
    for (const next of [PATH_B, PATH_C, PATH_D, PATH_E]) {
      const before = dragon.headPosition();
      dragon.setPath(next, 1.2);
      dragon.update(tSec);
      expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
      dragon.update(tSec + FRAME_SEC);
      expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
      tSec += 0.2;
      dragon.update(tSec);
    }
    dragon.dispose();
  });

  it("đổi đường giữa blend: head không nhảy", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.setPath(PATH_B, 1.2);
    dragon.update(10);
    dragon.update(10.6);
    const before = dragon.headPosition();
    dragon.setPath(PATH_C, 1.2);
    dragon.update(10.6);
    expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
    dragon.update(10.6 + FRAME_SEC);
    expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    dragon.dispose();
  });

  it("dispose giải phóng mỗi geometry/material/texture đúng 1 lần", () => {
    const dragon = createDragon({ path: PATH_A });
    const disposables = new Set<{ dispose(): void }>();
    dragon.object.traverse((node) => {
      const mesh = node as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (mesh.geometry) disposables.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of materials) {
        disposables.add(material);
        const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {};
        for (const uniform of Object.values(uniforms)) {
          if ((uniform.value as Texture | null)?.isTexture) disposables.add(uniform.value as Texture);
        }
      }
    });
    const spies = [...disposables].map((item) => vi.spyOn(item, "dispose"));
    expect(spies.length).toBeGreaterThan(0);
    dragon.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("mọi InstancedMesh trong cây (thân, răng, bờm, râu) được dispose đúng 1 lần", () => {
    const dragon = createDragon({ path: PATH_A });
    const instanced = new Set<InstancedMesh>();
    dragon.object.traverse((node) => {
      if ((node as InstancedMesh).isInstancedMesh) instanced.add(node as InstancedMesh);
    });
    const disposed: unknown[] = [];
    const spy = vi.spyOn(InstancedMesh.prototype, "dispose").mockImplementation(function (this: InstancedMesh) {
      disposed.push(this);
    });
    dragon.dispose();
    spy.mockRestore();
    expect(instanced.size).toBeGreaterThanOrEqual(5);
    for (const mesh of instanced) expect(disposed.filter((item) => item === mesh)).toHaveLength(1);
  });

  it("vị trí chân/vây không lệch giữa actorDetail 1 và 0,25", () => {
    const legPositions = (detail: number): Vector3[] => {
      const dragon = createDragon({ path: PATH_A });
      dragon.setQuality({ ...FILM_QUALITY, actorDetail: detail });
      dragon.update(10);
      const positions = ["dragon-leg-front-left", "dragon-leg-hind-right", "dragon-pectoral-left"].map((name) => dragon.object.getObjectByName(name)!.getWorldPosition(new Vector3()));
      dragon.dispose();
      return positions;
    };
    const full = legPositions(1);
    const coarse = legPositions(0.25);
    full.forEach((position, index) => expect(position.distanceTo(coarse[index])).toBeLessThan(0.25));
  });

  it("hình dạng thân theo đơn vị thế giới: preview và film trùng nhau ở cùng t", () => {
    const sampleAt = (detail: number, distance: number): Vec3 => {
      const dragon = createDragon({ path: PATH_A });
      dragon.setQuality({ ...FILM_QUALITY, actorDetail: detail });
      dragon.update(10);
      const body = bodyOf(dragon.object);
      const matrix = body.instanceMatrix.array;
      const spacing = (DRAGON_SPACING * (DRAGON_SEGMENTS - 1)) / (body.count - 1);
      const node = Math.min(body.count - 2, Math.floor(distance / spacing));
      const fraction = distance / spacing - node;
      const point: Vec3 = [0, 0, 0];
      for (let axis = 0; axis < 3; axis++) {
        const near = matrix[node * 16 + 12 + axis];
        const far = matrix[(node + 1) * 16 + 12 + axis];
        point[axis] = near + (far - near) * fraction;
      }
      dragon.dispose();
      return point;
    };
    const halfLength = (DRAGON_SPACING * (DRAGON_SEGMENTS - 1)) / 2;
    expect(distance(sampleAt(1, 0), sampleAt(0.5, 0))).toBeLessThan(1e-3);
    expect(distance(sampleAt(1, halfLength), sampleAt(0.5, halfLength))).toBeLessThan(0.05);
  });

  it("update không dựng lại pha quỹ đạo sau khung đầu (không cấp phát mỗi khung)", () => {
    const freshA: FlightPath = { ...PATH_A };
    const freshB: FlightPath = { ...PATH_B };
    const dragon = createDragon({ path: freshA });
    dragon.setPath(freshB, 1.2);
    dragon.update(1);
    dragon.update(1.1);
    vi.mocked(createRandom).mockClear();
    for (let frame = 0; frame < 100; frame++) dragon.update(1.2 + frame / 60);
    expect(createRandom).not.toHaveBeenCalled();
    dragon.dispose();
  });

  it.each([
    ["hai nút trùng nhau", { center: [1, 2, 3], radius: [0, 0, 0], speed: 5, seed: 1 }],
    ["tiến song song trục lên", { center: [0, 0, 0], radius: [0, 5, 0], speed: 5, seed: 1 }],
  ] satisfies [string, FlightPath][])("hướng suy biến (%s) không sinh NaN", (_label, path) => {
    const dragon = createDragon({ path });
    for (const tSec of [0, 0.7, 3.1]) dragon.update(tSec);
    const body = bodyOf(dragon.object);
    for (let index = 0; index < body.count * 16; index++) expect(Number.isFinite(body.instanceMatrix.array[index])).toBe(true);
    const dorsal = dragon.object.getObjectByName("dragon-dorsal-fin") as Mesh;
    const dorsalPositions = dorsal.geometry.getAttribute("position").array;
    for (let index = 0; index < dorsalPositions.length; index++) expect(Number.isFinite(dorsalPositions[index])).toBe(true);
    dragon.object.traverse((node) => {
      for (const value of node.position.toArray().concat(node.quaternion.toArray())) expect(Number.isFinite(value)).toBe(true);
    });
    const bodyMatrix = bodyOf(dragon.object).instanceMatrix.array;
    for (let node = 0; node < 40; node++) {
      for (const column of [0, 4, 8]) {
        const base = node * 16 + column;
        expect(Math.hypot(bodyMatrix[base], bodyMatrix[base + 1], bodyMatrix[base + 2])).toBeGreaterThan(1e-3);
      }
    }
    const headQuaternion = dragon.object.getObjectByName("dragon-head")!.quaternion;
    expect([headQuaternion.x, headQuaternion.y, headQuaternion.z, headQuaternion.w].every(Number.isFinite)).toBe(true);
    dragon.dispose();
  });
});

function nodeFractionNear(body: InstancedMesh, point: Vector3): number {
  const matrix = body.instanceMatrix.array;
  let nearest = 0;
  let nearestDistance = Infinity;
  for (let node = 0; node < body.count; node++) {
    const gap = Math.hypot(matrix[node * 16 + 12] - point.x, matrix[node * 16 + 13] - point.y, matrix[node * 16 + 14] - point.z);
    if (gap < nearestDistance) {
      nearestDistance = gap;
      nearest = node;
    }
  }
  return nearest / (body.count - 1);
}

function namedAll(object: Object3D, prefix: string): Object3D[] {
  const found: Object3D[] = [];
  object.traverse((node) => {
    if (node.name.startsWith(prefix)) found.push(node);
  });
  return found;
}

function worldPositionOf(node: Object3D): Vector3 {
  return node.getWorldPosition(new Vector3());
}

describe("giải phẫu rồng", () => {
  const PATH_CALM: FlightPath = { center: [0, 0, 0], radius: [14, 2, 6], speed: 4, seed: 9 };

  it("đầu dài ≥ 4 lần bán kính thân, có hàm dưới hé, ≥ 8 răng, 2 mắt phát sáng, 2 sừng nhánh vàng", () => {
    const dragon = createDragon({ path: PATH_CALM });
    dragon.update(3);
    const head = dragon.object.getObjectByName("dragon-head")!;
    const skull = head.getObjectByName("dragon-skull")!;
    head.quaternion.identity();
    head.position.set(0, 0, 0);
    head.updateMatrixWorld(true);
    const size = new Box3().setFromObject(skull).getSize(new Vector3());
    expect(size.z).toBeGreaterThanOrEqual(4 * BODY_RADIUS);
    expect(size.x).toBeGreaterThanOrEqual(1.5 * BODY_RADIUS);
    const jaw = head.getObjectByName("dragon-jaw")!;
    expect(jaw.rotation.x).toBeGreaterThan(0.12);
    const teeth = namedAll(head, "dragon-teeth") as InstancedMesh[];
    expect(teeth.reduce((sum, mesh) => sum + mesh.count, 0)).toBeGreaterThanOrEqual(8);
    expect(namedAll(head, "dragon-eye")).toHaveLength(2);
    const horns = namedAll(head, "dragon-horn");
    expect(horns).toHaveLength(2);
    for (const horn of horns) expect(((horn as Mesh).geometry.getAttribute("position").count)).toBeGreaterThan(60);
    dragon.dispose();
  });

  it("hai râu dài: dày hơn 0,04 và với tới ≥ 3 đơn vị khỏi mõm", () => {
    const dragon = createDragon({ path: PATH_CALM });
    dragon.update(3);
    const whiskers = dragon.object.getObjectByName("dragon-whiskers") as InstancedMesh;
    expect(whiskers.count).toBeGreaterThanOrEqual(4 * 8);
    const matrix = whiskers.instanceMatrix.array;
    const muzzle = new Vector3(0, 0, 3);
    let thickest = 0;
    let farthest = 0;
    for (let index = 0; index < whiskers.count; index++) {
      thickest = Math.max(thickest, Math.hypot(matrix[index * 16], matrix[index * 16 + 1], matrix[index * 16 + 2]));
      farthest = Math.max(farthest, muzzle.distanceTo(new Vector3(matrix[index * 16 + 12], matrix[index * 16 + 13], matrix[index * 16 + 14])));
    }
    expect(thickest).toBeGreaterThan(0.04);
    expect(farthest).toBeGreaterThanOrEqual(3);
    dragon.dispose();
  });

  it("vây ngực hai bên gắn ở ~25% thân, bán trong suốt, sải ≥ 4 lần bán kính thân", () => {
    const dragon = createDragon({ path: PATH_CALM });
    dragon.update(3);
    const body = bodyOf(dragon.object);
    const fins = namedAll(dragon.object, "dragon-pectoral-");
    expect(fins).toHaveLength(2);
    for (const fin of fins) {
      expect(Math.abs(nodeFractionNear(body, worldPositionOf(fin)) - PECTORAL_FIN_FRACTION)).toBeLessThan(0.04);
      const membrane = fin.getObjectByName("dragon-fin-membrane") as Mesh;
      expect((membrane.material as Material).transparent).toBe(true);
      const span = new Box3().setFromObject(membrane).getSize(new Vector3());
      expect(Math.max(span.x, span.y, span.z)).toBeGreaterThanOrEqual(4 * BODY_RADIUS);
    }
    dragon.dispose();
  });

  it("4 chân có ≥ 3 móng: đôi trước sau vây ngực, đôi sau ở ~2/3 thân", () => {
    const dragon = createDragon({ path: PATH_CALM });
    dragon.update(3);
    const body = bodyOf(dragon.object);
    const legs = namedAll(dragon.object, "dragon-leg-");
    expect(legs).toHaveLength(4);
    const fractions = legs.map((leg) => nodeFractionNear(body, worldPositionOf(leg))).sort((a, b) => a - b);
    expect(Math.abs(fractions[0] - FRONT_LEG_FRACTION)).toBeLessThan(0.04);
    expect(Math.abs(fractions[1] - FRONT_LEG_FRACTION)).toBeLessThan(0.04);
    expect(Math.abs(fractions[2] - HIND_LEG_FRACTION)).toBeLessThan(0.04);
    expect(Math.abs(fractions[3] - HIND_LEG_FRACTION)).toBeLessThan(0.04);
    for (const leg of legs) expect(namedAll(leg, "dragon-claw").length).toBeGreaterThanOrEqual(3);
    dragon.dispose();
  });

  it("vây lưng là dải liền có gân, cao ≥ 2 lần bán kính thân, đuôi kết thúc bằng chùm vây", () => {
    const dragon = createDragon({ path: PATH_CALM });
    dragon.update(3);
    const dorsal = dragon.object.getObjectByName("dragon-dorsal-fin") as Mesh;
    const body = bodyOf(dragon.object);
    const matrix = body.instanceMatrix.array;
    const position = dorsal.geometry.getAttribute("position");
    let tallest = 0;
    for (let vertex = 0; vertex < Math.min(position.count, 3 * 40); vertex++) {
      const nodeIndex = Math.min(body.count - 1, Math.floor(vertex / 3));
      tallest = Math.max(tallest, Math.hypot(position.getX(vertex) - matrix[nodeIndex * 16 + 12], position.getY(vertex) - matrix[nodeIndex * 16 + 13], position.getZ(vertex) - matrix[nodeIndex * 16 + 14]));
    }
    expect(tallest).toBeGreaterThanOrEqual(2 * BODY_RADIUS);
    const tail = dragon.object.getObjectByName("dragon-tail-fan")!;
    const tailGap = worldPositionOf(tail).distanceTo(new Vector3(matrix[(body.count - 1) * 16 + 12], matrix[(body.count - 1) * 16 + 13], matrix[(body.count - 1) * 16 + 14]));
    expect(tailGap).toBeLessThan(1.5);
    dragon.dispose();
  });
});
