import { createBienMayRealm } from "@/lib/scene3d/xianxia/realms/bien-may";
import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmTiming({
  id: "bien-may",
  create: (seed) => createBienMayRealm({ seed }),
  budget: { calls: 60, triangles: 160_000 },
  webObstacles: ["peak"],
});
