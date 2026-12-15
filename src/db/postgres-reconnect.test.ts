import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it, vi } from "vitest";

it("AC-2 reconnects with a nonnegative timer after the backoff has elapsed", async () => {
  const client = postgres({ path: join(tmpdir(), randomUUID()), max: 1, backoff: () => 0 });
  const timers = vi.spyOn(globalThis, "setTimeout");
  try {
    await expect(client`select 1`).rejects.toMatchObject({ code: "ENOENT" });
    await wait(20);
    timers.mockClear();
    await expect(client`select 1`).rejects.toMatchObject({ code: "ENOENT" });
    expect(timers.mock.calls.map(([, delay]) => delay)).toContain(0);
    expect(timers.mock.calls.some(([, delay]) => Number(delay) < 0)).toBe(false);
  } finally {
    timers.mockRestore();
    await client.end();
  }
});
