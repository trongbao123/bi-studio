import { redirect } from "next/navigation";
import { TEAM_GRID_PATH } from "../redirect";

/**
 * Link cũ `/studio/crew/[role]`: chuyển sang hồ sơ vai ở Đội AI (id lạ thì hồ sơ tự báo không có).
 * @param props - tham số trang Next
 * @param props.params - id vai trong đường dẫn
 */
export default async function CrewRoleRedirectPage({ params }: PageProps<"/studio/crew/[role]">) {
  const { role } = await params;

  redirect(`${TEAM_GRID_PATH}/${encodeURIComponent(role)}`);
}
