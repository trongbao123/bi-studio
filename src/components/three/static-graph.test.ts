import { describe, expect, it } from "vitest";
import { staticBundleInputs } from "./static-graph.test-util";

const THREE_PATH = "node_modules/three/";
const WORLD_PATH = "src/lib/scene3d/xianxia/world";
const BUNDLE_TIMEOUT_MS = 30_000;

describe("đồ thị import tĩnh của module bundle đầu", () => {
  it.each(["src/lib/scene3d/xianxia/poster.ts", "src/components/three/backdrop-state.ts", "src/components/three/debug-flags.ts", "src/components/three/realm-override.ts", "src/components/three/use-realm-override.ts", "src/app/error.tsx"])(
    "%s không kéo three hay world",
    async (entry) => {
      const inputs = await staticBundleInputs(entry);
      expect(inputs.length).toBeGreaterThan(0);
      expect(inputs.filter((file) => file.includes(THREE_PATH) || file.includes(WORLD_PATH))).toEqual([]);
    },
    BUNDLE_TIMEOUT_MS,
  );

  it(
    "đối chứng: fixture import three bắc cầu bị công cụ bắt được",
    async () => {
      const inputs = await staticBundleInputs("pipeline/fixtures/three-jsm-entry.ts");
      expect(inputs.some((file) => file.includes(THREE_PATH))).toBe(true);
    },
    BUNDLE_TIMEOUT_MS,
  );
});
