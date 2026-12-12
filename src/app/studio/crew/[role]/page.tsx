import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RoleProfile } from "@/components/crew/role-profile";
import { isCrewRoleId } from "@/lib/crew/roster";

export default function CrewRolePage({ params }: PageProps<"/studio/crew/[role]">) {
  return (
    <Suspense fallback={<p className="text-base text-muted">Đang tải hồ sơ…</p>}>
      <RolePermalink params={params} />
    </Suspense>
  );
}

async function RolePermalink({ params }: { params: Promise<{ role: string }> }) {
  await connection();
  const { role } = await params;
  if (!isCrewRoleId(role)) notFound();
  return <RoleProfile roleId={role} />;
}
