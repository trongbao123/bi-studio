// Đẩy job render.yml "historyauto:<seriesId>" ngay — tách khỏi `daily.ts`/`history-script.ts` (cả hai đã dài)
// vì cả hai nơi cần gọi: `daily.ts` dispatch theo chu kỳ hằng ngày (dispatchHistoryJobs), `historyAuto`
// (history-script.ts) dispatch NGAY khi tự dừng vì hết ngân sách dựng cảnh (I1 review round 1 HISTORY-MULTIPASS)
// — kênh so le ngày chờ chu kỳ daily có thể cách tới 36 giờ, quá lâu so với việc chỉ cần dựng tiếp từ cache.
import { studioAiPaused } from "@/lib/ai/studio-pause";

/**
 * Đẩy job render.yml "historyauto:<seriesId>" (job riêng — dựng tới 4,5 giờ, không chặn hàng đợi daily).
 * Trả `true` khi dispatch THẬT thành công — bên gọi (`historyAuto`, I1-log review round 2) phải dựa vào kết
 * quả này để báo đúng việc đã làm, không log "đẩy lượt kế tiếp ngay" TRƯỚC khi biết dispatch có thành hay không.
 * Thiếu `GH_TOKEN`/tạm ngưng AI → chỉ log, KHÔNG ném (bên gọi vẫn còn đường khác nhặt lại việc, chỉ chậm hơn).
 */
export async function dispatchHistoryAuto(seriesId: number): Promise<boolean> {
  const paused = await studioAiPaused().catch((error) => {
    console.warn("⚠ Không đọc được trạng thái tạm ngưng AI:", error instanceof Error ? error.message : error);
    return true;
  });
  if (paused) return false;
  const token = process.env.GH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO;
  if (!token || !repo) {
    console.log(`  Bộ lịch sử #${seriesId}: thiếu quyền actions:write — không đẩy được lượt kế, chờ daily`);
    return false;
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/render.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ ref: "main", inputs: { video_id: `historyauto:${seriesId}` } }),
  }).catch((e) => ({ ok: false, status: String(e) }) as const);
  if (!res.ok) {
    console.log(`  Bộ lịch sử #${seriesId}: dispatch lỗi ${res.status}`);
    return false;
  }
  return true;
}
