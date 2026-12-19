import { connection } from "next/server";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { loadOwnerTaskCount } from "@/lib/story-flow/today-board";

/**
 * Số việc cần chủ kênh hiện cạnh mục Hôm nay; chưa đăng nhập hoặc hết việc thì không hiện.
 * @returns badge, hoặc null khi không có gì để hiện
 */
export async function TodayBadge() {
  await connection();
  const isAuthed = await isStudioAuthorized();
  if (!isAuthed) {
    return null;
  }

  const count = await loadOwnerTaskCount();
  if (!count) {
    return null;
  }

  return <span aria-label={`${count} việc cần bạn`} className="today-badge">{count}</span>;
}
