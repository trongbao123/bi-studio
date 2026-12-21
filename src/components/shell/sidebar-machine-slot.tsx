import { connection } from "next/server";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { liveStatus } from "@/lib/usage-data";
import { SidebarMachine } from "./sidebar-machine";

/**
 * Ô máy ở chân menu trái: đọc trạng thái lần đầu ở server, sau đó SSE cập nhật; lỗi đọc thì ẩn ô, không làm vỡ khung.
 * @returns ô máy, hoặc null khi chưa đăng nhập hoặc không đọc được
 */
export async function SidebarMachineSlot() {
  await connection();
  const isAuthed = await isStudioAuthorized();
  if (!isAuthed) {
    return null;
  }

  try {
    const initial = await liveStatus();

    return <SidebarMachine initial={initial} />;
  } catch (error) {
    console.error("menu: không đọc được trạng thái máy", error);

    return null;
  }
}
