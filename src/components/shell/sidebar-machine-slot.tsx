import { connection } from "next/server";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { readLive } from "@/lib/home/read/home-reads";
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

  const initial = await loadInitialStatus();
  if (!initial) {
    return null;
  }

  return <SidebarMachine initial={initial} />;
}

/**
 * Trạng thái máy lần đầu; lỗi đọc chỉ ghi log để khung không vỡ.
 * @returns trạng thái; null khi không đọc được
 */
async function loadInitialStatus() {
  try {
    return await readLive();
  } catch (error) {
    console.error("menu: không đọc được trạng thái máy", error);

    return null;
  }
}
