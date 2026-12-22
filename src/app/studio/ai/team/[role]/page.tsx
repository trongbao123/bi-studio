import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TeamProfile } from "@/components/crew/team-profile";
import { TeamTabs } from "@/components/crew/team-tabs";
import { StateBlock } from "@/components/crew/team-parts";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { loadRoleProfile } from "@/lib/crew/team-profile-query";

/**
 * Tiêu đề tab theo vai.
 * @param props - tham số trang Next
 * @param props.params - id vai trong đường dẫn
 * @returns metadata với tên vai
 */
export async function generateMetadata({ params }: PageProps<"/studio/ai/team/[role]">): Promise<Metadata> {
  const { role } = await params;

  const title = isCrewRoleId(role) ? roleById(role).title : "Hồ sơ vai";

  return { title };
}

/**
 * Hồ sơ một vai: chuỗi AI, việc đang làm, lỗi gần đây, điểm và 20 việc gần nhất.
 * @param props - tham số trang Next
 * @param props.params - id vai trong đường dẫn
 * @returns trang hồ sơ
 */
export default function RoleProfilePage({ params }: PageProps<"/studio/ai/team/[role]">) {
  return (
    <section className="ag-page">
      <TeamTabs />
      <Suspense fallback={<StateBlock title="Đang tải hồ sơ…">Đang đọc việc và nhật ký của vai.</StateBlock>}>
        <RoleBody params={params} />
      </Suspense>
    </section>
  );
}

/**
 * Phần có dữ liệu của hồ sơ; id vai lạ trả 404.
 * @param props - tham số trang Next
 * @param props.params - id vai trong đường dẫn
 * @returns hồ sơ hoặc trạng thái lỗi
 */
async function RoleBody({ params }: Pick<PageProps<"/studio/ai/team/[role]">, "params">) {
  await connection();

  const { role } = await params;
  if (!isCrewRoleId(role)) notFound();

  const data = await loadRoleProfile(role).catch((error: unknown) => {
    console.warn("Không đọc được hồ sơ vai:", error);

    return null;
  });
  if (data === null) return <StateBlock title="Không đọc được hồ sơ vai" alert>Kiểm tra kết nối cơ sở dữ liệu rồi tải lại trang.</StateBlock>;

  return <TeamProfile data={data} now={new Date()} />;
}
