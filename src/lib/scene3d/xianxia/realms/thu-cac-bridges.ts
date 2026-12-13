import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3, DoubleSide } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Bridge } from "@/lib/scene3d/xianxia/realms/thu-cac-layout";

const SEGMENTS = 28;
const DECK_HALF_WIDTH = 1.6;
const DECK_THICKNESS = 0.18;
const RAIL = { height: 1.1, thickness: 0.1 } as const;
const DECK_COLOR = new Color("#c08a52");
const RAIL_COLOR = new Color("#d8453a");

function curvePoint(bridge: Bridge, ratio: number, out: Vector3): Vector3 {
  out.set(bridge.from[0] + (bridge.to[0] - bridge.from[0]) * ratio, bridge.from[1] + (bridge.to[1] - bridge.from[1]) * ratio - bridge.sag * 4 * ratio * (1 - ratio), bridge.from[2] + (bridge.to[2] - bridge.from[2]) * ratio);
  return out;
}

type Ribbon = { positions: number[]; colors: number[]; indices: number[] };

function pushStrip(ribbon: Ribbon, lines: readonly [Vector3[], Vector3[]], color: Color): void {
  const base = ribbon.positions.length / 3;
  for (const line of lines) {
    for (const point of line) {
      ribbon.positions.push(point.x, point.y, point.z);
      ribbon.colors.push(color.r, color.g, color.b);
    }
  }
  const count = lines[0].length;
  for (let step = 0; step < count - 1; step += 1) {
    const a = base + step;
    const b = base + step + 1;
    const c = base + count + step;
    const d = base + count + step + 1;
    ribbon.indices.push(a, c, b, b, c, d);
  }
}

function bridgeRibbon(bridge: Bridge, ribbon: Ribbon): void {
  const along = new Vector3(bridge.to[0] - bridge.from[0], 0, bridge.to[2] - bridge.from[2]).normalize();
  const side = new Vector3(-along.z, 0, along.x).multiplyScalar(DECK_HALF_WIDTH);
  const center = new Vector3();
  const spine = Array.from({ length: SEGMENTS + 1 }, (_, step) => curvePoint(bridge, step / SEGMENTS, center).clone());
  const offset = (vector: Vector3, sign: number, lift: number): Vector3[] => spine.map((point) => point.clone().addScaledVector(vector, sign).setY(point.y + lift));
  pushStrip(ribbon, [offset(side, -1, 0), offset(side, 1, 0)], DECK_COLOR);
  pushStrip(ribbon, [offset(side, -1, -DECK_THICKNESS), offset(side, -1, 0)], DECK_COLOR);
  for (const sign of [-1, 1]) pushStrip(ribbon, [offset(side, sign, 0), offset(side, sign, RAIL.height)], RAIL_COLOR);
}

function ribbonGeometry(bridges: readonly Bridge[]): BufferGeometry {
  const parts = bridges.map((bridge) => {
    const ribbon: Ribbon = { positions: [], colors: [], indices: [] };
    bridgeRibbon(bridge, ribbon);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(ribbon.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(ribbon.colors), 3));
    geometry.setIndex(ribbon.indices);
    geometry.computeVertexNormals();
    return geometry;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được cầu treo");
  return merged;
}

/** Mọi cầu treo gộp thành một mesh: ván sàn võng xuống giữa nhịp (parabol) kèm hai lan can son đỏ; một lệnh vẽ. */
export function createBridges(bridges: readonly Bridge[]): Mesh {
  const mesh = new Mesh(ribbonGeometry(bridges), new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide, emissive: "#5a2a10", emissiveIntensity: 0.6 }));
  mesh.name = "thu-cac-bridges";
  return mesh;
}

