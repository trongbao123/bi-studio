import { connection } from "next/server";
import { countOwnerByChannel, loadAllRows, loadHomeScope } from "@/lib/home/read/home-reads";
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

  const picker = await loadPickerData();
  if (!picker) {
    return null;
  }

  return <SidebarChannelPicker options={picker.options} current={picker.current} counts={picker.counts} />;
}

/**
 * Dữ liệu bộ chọn kênh; lỗi đọc chỉ ghi log để khung không vỡ.
 * @returns kênh, kênh đang lọc và số việc; null khi không đọc được
 */
async function loadPickerData() {
  try {
    const [scope, rows] = await Promise.all([loadHomeScope(), loadAllRows()]);

    return { options: scope.options, current: scope.channel, counts: countOwnerByChannel(rows) };
  } catch (error) {
    console.error("menu: không đọc được bộ chọn kênh", error);

    return null;
  }
}
