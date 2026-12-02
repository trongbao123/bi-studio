"use server";

import { HIDDEN_CHANNELS, viewChannel } from "@/lib/channel-filter";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { getYoutubeAuth, isChannelKey } from "@/lib/youtube";
import { enableThumbnailReports } from "@/lib/youtube-analytics";

export async function requestReachReports(channel: string): Promise<string> {
  if (!(await isStudioAuthorized())) return "Cần đăng nhập Studio.";
  const selected = await viewChannel();
  if (!isChannelKey(channel) || HIDDEN_CHANNELS.has(channel) || (selected && selected !== channel)) return "Kênh nằm ngoài phạm vi đang xem.";
  try {
    if (!(await getYoutubeAuth(channel))) return "Kênh cần kết nối YouTube.";
    const jobId = await enableThumbnailReports(channel);
    return jobId ? "Đã bật báo cáo Reach. YouTube sẽ cung cấp các báo cáo ngày khi có dữ liệu." : "Cần kết nối lại kênh với quyền Analytics.";
  } catch {
    return "Chưa bật được báo cáo. Hãy kiểm tra kết nối YouTube của kênh.";
  }
}
