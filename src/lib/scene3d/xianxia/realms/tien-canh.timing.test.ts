import { describeRealmTiming } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";
import { createTienCanhRealm } from "@/lib/scene3d/xianxia/realms/tien-canh";

describeRealmTiming({
  id: "tien-canh",
  create: (seed) => createTienCanhRealm({ seed }),
  budget: { calls: 125, triangles: 260_000 },
  webObstacles: ["pagoda"],
});
