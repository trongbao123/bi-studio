import { expect, it, vi } from "vitest";
import { repairTerrainShots, researchTerrainPlace } from "./terrain-research";
import type { Shot } from "@/lib/story/storyboard";

it("resolves the missing qualified village from its gazetteer entry", async () => {
  expect(await researchTerrainPlace("Tam Tầng, Bắc Giang")).toEqual({ lat: 21.2225, lon: 106.096388888889 });
});

it("revises only the unresolved scene and preserves its narration interval", async () => {
  const base: Shot = { from: 1, to: 2, start: 5, end: 10, kind: "terrain", narration: "Lời kể", camera: "pan", sfx: [], route: ["A", "B"] };
  const invalid: Shot = { ...base, start: 10, end: 15, route: ["A", "B", "C"] };
  const log = vi.fn();
  const shots = await repairTerrainShots({ shots: [base, invalid], places: new Map([["A", { lat: 1, lon: 1 }], ["B", { lat: 2, lon: 2 }]]), log });
  expect(shots[0]).toBe(base);
  expect(shots[1]).toMatchObject({ kind: "terrain", start: 10, end: 15, route: ["A", "B"], narration: "Lời kể" });
  expect(log).toHaveBeenCalledWith(expect.stringContaining("đoạn đã xác minh: A → B"));
  const [downgraded] = await repairTerrainShots({ shots: [{ ...base, route: ["A", "C", "B"] }], places: new Map([["A", { lat: 1, lon: 1 }], ["B", { lat: 2, lon: 2 }]]), log });
  expect(downgraded).toMatchObject({ kind: "map", route: ["A", "C", "B"], start: 5, end: 10 });
});

it("downgrades every unresolved 3D scene to a 2D map instead of failing the render", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const shot: Shot = { from: 1, to: 2, start: 5, end: 9, kind: "terrain", narration: "Lời kể", camera: "pan", sfx: [], route: ["A", "B"] };
  const shots = await repairTerrainShots({
    shots: [shot, { ...shot, start: 12, end: 14, route: ["C", "D"] }],
    places: new Map(), log: vi.fn(),
  });
  expect(shots).toEqual([{ ...shot, kind: "map" }, { ...shot, start: 12, end: 14, route: ["C", "D"], kind: "map" }]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("5.0s chưa có hai điểm liên tiếp: A → B"));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("12.0s chưa có hai điểm liên tiếp: C → D"));
  warn.mockRestore();
});

it("returns the blocked scene to direction as a geographic overview without inventing a march or battle", async () => {
  const { reviseTerrainOverview } = await import("./terrain-research");
  const shot: Shot = { kind: "terrain", from: 526, to: 528, start: 1342, end: 1346, camera: "pan", sfx: [], route: ["Nguyệt Quyết, Thanh Liêm, Hà Nam", "Nhật Tảo, Duy Tiên, Hà Nam"], battles: ["Nhật Tảo, Duy Tiên, Hà Nam"] };
  const points = new Map();
  const revision = reviseTerrainOverview(shot, points);
  expect(revision).toMatchObject({ terrainOverview: true, start: 1342, end: 1346, battles: [], camera: "push" });
  expect(revision?.route).toHaveLength(1);
  expect(points.size).toBe(1);
  expect(reviseTerrainOverview({ ...shot, route: ["Unknown"] }, points)).toBeUndefined();
});
