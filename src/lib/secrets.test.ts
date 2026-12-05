import { afterEach, expect, it, vi } from "vitest";
import { loadSecrets } from "./secrets";

const read = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/db", () => ({
  db: () => ({ select: () => ({ from: () => ({ where: read }) }) }),
}));

afterEach(() => vi.unstubAllEnvs());

it("reads Studio settings on workers configured with DB_URL alone", async () => {
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("DB_URL", "postgres://fixture");
  await loadSecrets(true);
  expect(read).toHaveBeenCalledOnce();
});
