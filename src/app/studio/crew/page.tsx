import { redirect } from "next/navigation";
import { crewRedirectTarget } from "./redirect";

/**
 * Link cũ của sơ đồ tổ chức: chuyển sang lưới Đội AI hoặc hồ sơ vai; `?video=`/`?view=flow` giữ đích cũ.
 * @param props - tham số trang Next
 * @param props.searchParams - query string của link cũ
 */
export default async function CrewRedirectPage({ searchParams }: PageProps<"/studio/crew">) {
  const params = await searchParams;

  redirect(crewRedirectTarget(params));
}
