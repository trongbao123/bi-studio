import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createBienMayRealm } from "@/lib/scene3d/xianxia/realms/bien-may";
import { createDayBienRealm } from "@/lib/scene3d/xianxia/realms/day-bien";
import { createDungNhamRealm } from "@/lib/scene3d/xianxia/realms/dung-nham";
import { createThuCacRealm } from "@/lib/scene3d/xianxia/realms/thu-cac";
import { createTranPhapRealm } from "@/lib/scene3d/xianxia/realms/tran-phap";
import { createTienCanhRealm } from "@/lib/scene3d/xianxia/realms/tien-canh";

type RealmBuilder = (opts: { seed: number }) => Realm;

const REALM_BUILDERS: Partial<Record<RealmId, RealmBuilder>> = {
  "tien-canh": createTienCanhRealm,
  "day-bien": createDayBienRealm,
  "thu-cac": createThuCacRealm,
  "bien-may": createBienMayRealm,
  "tran-phap": createTranPhapRealm,
  "dung-nham": createDungNhamRealm,
};

/** Cõi đã có factory trong sổ cõi. */
export function hasRealm(id: RealmId): boolean {
  return REALM_BUILDERS[id] !== undefined;
}

/** Dựng cõi `id` từ sổ cõi; cõi chưa đăng ký thì ném lỗi nêu mã cõi. */
export const createRealm: RealmFactory = (id, seed) => {
  const build = REALM_BUILDERS[id];
  if (!build) throw new Error(`Cõi chưa dựng: ${id}`);
  return build({ seed });
};
