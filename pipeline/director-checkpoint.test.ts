import { expect, it, vi } from "vitest";
import { checkpointDirector } from "./director-checkpoint";

const records = vi.hoisted(() => new Map<string, unknown>());
vi.mock("drizzle-orm", async original => ({
  ...(await original<typeof import("drizzle-orm")>()),
  eq: (_: unknown, key: string) => key,
}));
vi.mock("@/db", () => ({ db: () => ({
  select: () => ({ from: () => ({ where: (key: string) => records.has(key) ? [{ value: records.get(key) }] : [] }) }),
  insert: () => ({ values: ({ key, value }: { key: string; value: unknown }) => ({
    onConflictDoNothing: () => ({ returning: () => {
      if (records.has(key)) return [];
      records.set(key, value);
      return [{ key }];
    } }),
  }) }),
}) }));

it("reuses the winning plan and its model until the director request changes", async () => {
  const scenes = [{ kind: "art", camera: "hold", from: 0, to: 0, sfx: [] }] as const;
  const generate = vi.fn(async () => ({ scenes: [{ ...scenes[0], sfx: [] }], model: "opus" }));
  const request = { videoId: 10000, inputs: ["director", "original"], generate, log: vi.fn() };
  const first = await checkpointDirector(request);
  expect(await checkpointDirector(request)).toEqual(first);
  expect(generate).toHaveBeenCalledTimes(1);
  await checkpointDirector({ ...request, inputs: ["director", "QC revision"] });
  expect(generate).toHaveBeenCalledTimes(2);
  await expect(checkpointDirector({ ...request, inputs: ["empty"], generate: async () => ({ scenes: [] }) })).rejects.toThrow();
  expect(records.size).toBe(2);
});
