import { createRandom } from "@/lib/scene3d/random";

export type Vec3 = [number, number, number];

/** Quỹ đạo khép kín quanh `center`; `speed` là đơn vị/giây dọc quỹ đạo. */
export type FlightPath = { center: Vec3; radius: Vec3; speed: number; seed: number };

/** Một phần tử hỗn hợp: đường đơn hoặc hỗn hợp lồng đã gộp. */
export type PathMixEntry = { weight: number } & ({ path: FlightPath } | { mix: PathMix });
export type PathMix = ReadonlyArray<PathMixEntry>;

export type PathTrack = {
  set(path: FlightPath, blendSec: number): void;
  sample(tSec: number): PathMix;
};

export const MAX_PATH_MIX = 3;

const ARC_TABLE_SAMPLES = 720;
const MIN_ENTRY_WEIGHT = 1e-3;
const VERTICAL_HARMONICS = [
  { frequency: 2, amplitude: 0.65 },
  { frequency: 3, amplitude: 0.35 },
] as const;

type ArcTable = { thetas: Float64Array; lengths: Float64Array; total: number; phases: readonly number[] };

const arcTableByPath = new WeakMap<FlightPath, ArcTable>();

function curvePoint(path: FlightPath, theta: number, phases: readonly number[]): Vec3 {
  const [centerX, centerY, centerZ] = path.center;
  const [radiusX, radiusY, radiusZ] = path.radius;
  const rise = VERTICAL_HARMONICS.reduce(
    (sum, harmonic, index) => sum + harmonic.amplitude * Math.sin(harmonic.frequency * theta + phases[index]),
    0,
  );
  return [centerX + radiusX * Math.cos(theta), centerY + radiusY * rise, centerZ + radiusZ * Math.sin(theta)];
}

function phasesOf(path: FlightPath): number[] {
  const rand = createRandom(path.seed);
  return VERTICAL_HARMONICS.map(() => rand() * 2 * Math.PI);
}

function buildArcTable(path: FlightPath): ArcTable {
  const phases = phasesOf(path);
  const thetas = new Float64Array(ARC_TABLE_SAMPLES + 1);
  const lengths = new Float64Array(ARC_TABLE_SAMPLES + 1);
  let previous = curvePoint(path, 0, phases);
  for (let index = 1; index <= ARC_TABLE_SAMPLES; index++) {
    const theta = (2 * Math.PI * index) / ARC_TABLE_SAMPLES;
    const point = curvePoint(path, theta, phases);
    thetas[index] = theta;
    lengths[index] = lengths[index - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1], point[2] - previous[2]);
    previous = point;
  }
  return { thetas, lengths, total: lengths[ARC_TABLE_SAMPLES], phases };
}

function arcTableOf(path: FlightPath): ArcTable {
  const cached = arcTableByPath.get(path);
  if (cached) return cached;
  const built = buildArcTable(path);
  arcTableByPath.set(path, built);
  return built;
}

function segmentIndexAt(lengths: Float64Array, arc: number): number {
  let low = 0;
  let high = lengths.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (lengths[middle] <= arc) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Điểm trên quỹ đạo tại độ dài cung `arc` (quấn vòng, âm được). */
function pointAtArc(path: FlightPath, arc: number): Vec3 {
  const { thetas, lengths, total, phases } = arcTableOf(path);
  if (total < 1e-9) return [...path.center];
  const wrapped = ((arc % total) + total) % total;
  const index = segmentIndexAt(lengths, wrapped);
  const span = lengths[index + 1] - lengths[index];
  const fraction = span > 0 ? (wrapped - lengths[index]) / span : 0;
  const theta = thetas[index] + fraction * (thetas[index + 1] - thetas[index]);
  return curvePoint(path, theta, phases);
}

/** Vị trí trên quỹ đạo tại thời điểm tuyệt đối `tSec`; tất định, vận tốc dọc cung ≈ `speed`. */
export function flightPoint(path: FlightPath, tSec: number): Vec3 {
  return pointAtArc(path, path.speed * tSec);
}

/**
 * Xương sống rồng: đốt 0 là đầu, các đốt kế tiếp lùi dọc quỹ đạo, cách đều `spacing` theo độ dài cung.
 *
 * @param segments Số đốt, hoặc bộ đệm dựng sẵn (số đốt = `length / 3`) để khỏi cấp phát mỗi khung.
 * @returns `3 * segments` số, xếp `x y z` theo từng đốt.
 */
export function dragonSpine(path: FlightPath, tSec: number, segments: number | Float32Array, spacing: number): Float32Array {
  const spine = typeof segments === "number" ? new Float32Array(3 * segments) : segments;
  const headArc = path.speed * tSec;
  for (let node = 0; node < spine.length / 3; node++) {
    const point = pointAtArc(path, headArc - node * spacing);
    spine.set(point, 3 * node);
  }
  return spine;
}

function smoothstep(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return clamped * clamped * (3 - 2 * clamped);
}

function mergeSmallestPair(entries: PathMixEntry[]): PathMixEntry[] {
  const byWeight = [...entries].sort((left, right) => left.weight - right.weight);
  const [first, second, ...rest] = byWeight;
  const pairWeight = first.weight + second.weight;
  const merged: PathMixEntry = {
    weight: pairWeight,
    mix: [
      { ...first, weight: first.weight / pairWeight },
      { ...second, weight: second.weight / pairWeight },
    ],
  };
  return [...rest, merged];
}

function normalizeMix(entries: PathMixEntry[]): PathMix {
  const kept = entries.filter((entry) => entry.weight >= MIN_ENTRY_WEIGHT);
  const total = kept.reduce((sum, entry) => sum + entry.weight, 0);
  let normalized = kept.map((entry) => ({ ...entry, weight: entry.weight / total }));
  while (normalized.length > MAX_PATH_MIX) normalized = mergeSmallestPair(normalized);
  return normalized;
}

type PendingBlend = { to: FlightPath; blendSec: number; startSec: number | null };

/**
 * Bộ trộn đường bay: `set` đặt đường mới, `sample` trả hỗn hợp trọng số tại `tSec`.
 *
 * @remarks Đổi đường giữa blend giữ nguyên hỗn hợp đã lấy mẫu gần nhất làm điểm xuất phát nên vị trí không nhảy.
 */
export function createPathTrack(initial: FlightPath): PathTrack {
  let fromMix: PathMix = [{ path: initial, weight: 1 }];
  let latestMix: PathMix = fromMix;
  let pending: PendingBlend | null = null;

  return {
    set(path, blendSec) {
      fromMix = latestMix;
      pending = { to: path, blendSec, startSec: null };
    },
    sample(tSec) {
      if (!pending) return latestMix;
      pending.startSec ??= tSec;
      const progress = pending.blendSec > 0 ? (tSec - pending.startSec) / pending.blendSec : 1;
      if (progress >= 1) {
        latestMix = [{ path: pending.to, weight: 1 }];
        pending = null;
        return latestMix;
      }
      const incomingWeight = smoothstep(progress);
      const faded = fromMix.map((entry) => ({ ...entry, weight: entry.weight * (1 - incomingWeight) }));
      latestMix = normalizeMix([...faded, { path: pending.to, weight: incomingWeight }]);
      return latestMix;
    },
  };
}
