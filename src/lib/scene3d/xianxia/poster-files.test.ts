import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { IMPLEMENTED_REALMS } from "./realm";
import { POSTER_MAX_BYTES, POSTER_SHOT_SEC } from "./poster";

const REALMS_DIR = path.join(process.cwd(), "public", "realms");
const MAX_SHOT_SEC = 600;

describe("poster mỗi cõi đã bật", () => {
  it.each([...IMPLEMENTED_REALMS])("%s có public/realms/<cõi>.webp ≤ POSTER_MAX_BYTES", (realm) => {
    const { size } = statSync(path.join(REALMS_DIR, `${realm}.webp`));
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(POSTER_MAX_BYTES);
  });

  it("mọi giây chụp poster nằm trong [0; 600]", () => {
    for (const sec of Object.values(POSTER_SHOT_SEC)) {
      expect(sec).toBeGreaterThanOrEqual(0);
      expect(sec).toBeLessThanOrEqual(MAX_SHOT_SEC);
    }
  });
});
