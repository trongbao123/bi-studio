import { createDayBienRealm } from "@/lib/scene3d/xianxia/realms/day-bien";
import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmTiming({
  id: "day-bien",
  create: (seed) => createDayBienRealm({ seed }),
  budget: { calls: 90, triangles: 220_000 },
  webObstacles: ["reef-cliff"],
});
