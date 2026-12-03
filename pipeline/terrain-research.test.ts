import { expect, it, vi } from "vitest";
import { repairTerrainShots, researchTerrainPlace } from "./terrain-research";
import type { Shot } from "@/lib/story/storyboard";

it("resolves the missing qualified village from its gazetteer entry", async () => {
  expect(await researchTerrainPlace("Tam Tầng, Bắc Giang")).toEqual({ lat: 21.2225, lon: 106.096388888889 });
});

it("revises only the unresolved scene and preserves its narration interval", async () => {
  const base: Shot = { from: 1, to: 2, start: 5, end: 10, kind: "terrain", narration: "Lời kể", camera: "pan", sfx: [], route: ["A", "B"] };
  const invalid: Shot = { ...base, start: 10, end: 15, route: ["A", "C"] };
  const log = vi.fn();
  const shots = await repairTerrainShots({ shots: [base, invalid], places: new Map([["A", { lat: 1, lon: 1 }], ["B", { lat: 2, lon: 2 }]]), log });
  expect(shots[0]).toBe(base);
  expect(shots[1]).toMatchObject({ kind: "art", start: 10, end: 15, route: undefined, artPrompt: "Lời kể" });
  expect(log).toHaveBeenCalledOnce();
});
