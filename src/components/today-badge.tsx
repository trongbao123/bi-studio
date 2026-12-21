import { connection } from "next/server";
import { badgeText } from "@/lib/home/badge";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { loadOwnerTaskCount } from "@/lib/story-flow/today-board";

/**
 * Chấm số việc cần chủ kênh: hiện "99+" khi quá 99, aria-label luôn nói số thật.
 * @param props - số việc
 * @returns chấm số; null khi không có việc
 */
export function TodayBadgeView({ count }: { count: number }) {
  const text = badgeText(count);
  if (text === null) {
    return null;
  }

  return <span aria-label={`${count} việc cần bạn`} className="today-badge">{text}</span>;
}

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

  return <TodayBadgeView count={count ?? 0} />;
}
