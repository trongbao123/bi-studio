import { connection } from "next/server";
import { TopStatusLive } from "@/components/top-status-live";
import { isStudioAuthorized } from "@/lib/studio-auth";
import type { LiveStatus } from "@/lib/live/types";
import { liveStatus } from "@/lib/usage-data";

/**
 * Đọc trạng thái máy; lỗi chỉ ghi log và ẩn thanh trạng thái, không làm vỡ cả khung trang.
 * @returns trạng thái, hoặc null khi không đọc được
 */
async function liveStatusOrNull(): Promise<LiveStatus | null> {
  try {
    return await liveStatus();
  } catch (error) {
    console.error("topbar: không đọc được trạng thái máy", error);

    return null;
  }
}

/**
 * Thanh trên cùng: render lần đầu ở server, sau đó TopStatusLive nhận cập nhật realtime qua SSE (/api/live).
 * Chỉ hiện khi đã đăng nhập — layout cũng bọc trang /login nên không được lộ dữ liệu ở đó.
 */
export async function TopStatus() {
  await connection();
  const isAuthed = await isStudioAuthorized();
  if (!isAuthed) {
    return null;
  }

  const status = await liveStatusOrNull();
  if (!status) {
    return null;
  }

  return <TopStatusLive initial={status} />;
}
