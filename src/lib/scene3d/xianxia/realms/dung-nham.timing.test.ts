import { createDungNhamRealm } from "@/lib/scene3d/xianxia/realms/dung-nham";
import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmTiming({
  id: "dung-nham",
  create: (seed) => createDungNhamRealm({ seed }),
  budget: { calls: 50, triangles: 120_000 },
  webObstacles: ["basalt"],
});
