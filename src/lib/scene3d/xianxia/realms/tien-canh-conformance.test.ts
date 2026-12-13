import { createTienCanhRealm } from "@/lib/scene3d/xianxia/realms/tien-canh";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

describeRealmConformance({
  id: "tien-canh",
  create: (seed) => createTienCanhRealm({ seed }),
  budget: { calls: 125, triangles: 260_000 },
  webObstacles: ["pagoda"],
});
