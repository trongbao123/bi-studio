import { createThuCacRealm } from "@/lib/scene3d/xianxia/realms/thu-cac";
import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmTiming({
  id: "thu-cac",
  create: (seed) => createThuCacRealm({ seed }),
  budget: { calls: 110, triangles: 240_000 },
  webObstacles: ["library-pavilion"],
});
