import { createTranPhapRealm } from "@/lib/scene3d/xianxia/realms/tran-phap";
import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmTiming({
  id: "tran-phap",
  create: (seed) => createTranPhapRealm({ seed }),
  budget: { calls: 50, triangles: 80_000 },
  webObstacles: ["formation"],
});
