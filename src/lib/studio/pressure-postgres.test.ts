import { expect, it, vi } from "vitest";
import { readRolePressure } from "./metric-series";

const databaseUrl = process.env.STUDIO_METRICS_TEST_DATABASE_URL;

it.skipIf(!databaseUrl)("executes the role-pressure UTC window in PostgreSQL", async () => {
  vi.stubEnv("DB_URL", databaseUrl);
  try {
    const pressure = await readRolePressure();
    expect(pressure.length).toBeLessThanOrEqual(6);
  } finally {
    vi.unstubAllEnvs();
  }
});
