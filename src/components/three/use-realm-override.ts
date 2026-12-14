"use client";

import { useEffect } from "react";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { pushRealmOverride } from "./realm-override";

/** Ép nền 3D dùng cõi `realm` trong suốt vòng đời component (đẩy khi mount, gỡ khi unmount). */
export function useRealmOverride(realm: RealmId): void {
  useEffect(() => pushRealmOverride(realm), [realm]);
}
