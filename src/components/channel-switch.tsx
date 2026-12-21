import { connection } from "next/server";
import { countOwnerByChannel, loadAllRows, loadHomeScope } from "@/app/_home/home-reads";
import { SidebarChannelPicker } from "@/components/shell/sidebar-channel";
import { isStudioAuthorized } from "@/lib/studio-auth";

/**
 * Bộ chọn kênh ở đầu menu trái: "Cả hai kênh" và hai kênh đang chạy kèm số việc cần chủ kênh; chỉ hiện khi đã đăng nhập.
 * @returns bộ chọn, hoặc null khi chưa đăng nhập hoặc không đọc được việc
 */
export async function ChannelSwitch() {
  await connection();
  const isAuthed = await isStudioAuthorized();
  if (!isAuthed) {
    return null;
  }

  try {
    const [scope, rows] = await Promise.all([loadHomeScope(), loadAllRows()]);
    const counts = countOwnerByChannel(rows);

    return <SidebarChannelPicker options={scope.options} current={scope.channel} counts={counts} />;
  } catch (error) {
    console.error("menu: không đọc được bộ chọn kênh", error);

    return null;
  }
}
