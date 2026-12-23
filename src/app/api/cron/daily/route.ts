// Vercel Cron gọi vào đây để kích hoạt lượt daily ĐÚNG GIỜ.
//
// `schedule` của GitHub Actions bị đẩy lùi 2–12 tiếng (đo 14 lượt gần nhất, trung vị 6,5 giờ) nên lượt
// "8h17 sáng" thực tế chạy lúc ~14h47 — trễ lịch đăng 15h, chương dồn lại, lượt sau đụng trần 240 phút rồi bị huỷ.
// `workflow_dispatch` qua API chạy ngay, không qua hàng đợi ưu tiên thấp đó.
//
// Cron trong GitHub vẫn giữ làm lưới an toàn: nếu Vercel Cron hỏng thì muộn còn hơn không. Chạy trùng cũng rẻ —
// daily tự kiểm tồn kho rồi thoát sớm nếu không có việc.
import { pruneCallLog } from "@/lib/ai/call-log-store";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { cronAuth, dispatchUrl } from "@/lib/cron-auth";
import { runQuotaAlert } from "@/lib/quota-alert-run";
import { syncMonetizationSnapshot } from "@/lib/monetization-snapshot";
import { syncEarlyViews, syncHealthHistory, syncVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { syncVidiqStats } from "@/lib/vidiq-stats";

// Lấy số vidIQ (vài lượt gọi MCP) sau khi đã kích hoạt GitHub — cần dư thời gian.
export const maxDuration = 300;
/**
 * Hạn chót (tính từ lúc route bắt đầu chạy) cho vòng đọc CTR/%xem/giữ chân từng video — việc DUY NHẤT trong
 * cron này có thể lâu không lường trước (tới 30 video × nhiều lượt gọi Analytics/Reporting). Monetization
 * (2 lượt gọi rẻ, 1 lượt/kênh) PHẢI chạy TRƯỚC để không bao giờ bị vòng insights "nuốt" hết ngân sách
 * `maxDuration`. Còn dư ~100s so với `maxDuration` cho dispatch GitHub + vidIQ + monetization + overhead.
 */
const VIDEO_INSIGHTS_DEADLINE_MS = 200_000;

/** Trần chờ dọn nhật ký (ms): DB treo không được ăn hết `maxDuration`. */
const PRUNE_TIMEOUT_MS = 10_000;

/**
 * Dọn nhật ký lượt gọi AI; lỗi chỉ cảnh báo để không làm hỏng cron.
 * @returns số dòng đã xoá (0 khi lỗi)
 */
async function pruneCallLogQuietly(): Promise<number> {
  try {
    const timeout = new Promise<number>((resolve) => setTimeout(() => resolve(0), PRUNE_TIMEOUT_MS));

    return (await Promise.race([pruneCallLog(), timeout])) ?? 0;
  } catch (error) {
    console.warn("Không dọn được nhật ký lượt gọi AI:", error);

    return 0;
  }
}

/** Hạn chót (từ lúc route bắt đầu) cho bước đọc lượt xem 2 ngày đầu, trước `maxDuration` 300s. */
const EARLY_VIEWS_DEADLINE_MS = 260_000;

const FOOTBALL_DISPATCH_TIMEOUT_MS = 10_000;

async function dispatchFootball(token: string): Promise<void> {
  const url = dispatchUrl(process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO, "football.yml");
  if (!url) {
    return;
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(FOOTBALL_DISPATCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`Không gọi được football.yml: GitHub ${response.status}`);
    }
  } catch (error) {
    console.warn("Không gọi được football.yml:", error);
  }
}

export async function GET(req: Request) {
  const startedAt = Date.now();
  const why = cronAuth(req.headers.get("authorization"), process.env.CRON_SECRET);
  if (why !== "ok") {
    // 503 khi chưa đặt secret: đó là lỗi cấu hình của mình, không phải người gọi sai.
    return Response.json({ error: why }, { status: why === "chua-dat-secret" ? 503 : 401 });
  }

  await runQuotaAlert(new Date());
  const url = dispatchUrl(process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO, "daily.yml");
  const token = process.env.GH_TOKEN;
  if (!url || !token) return Response.json({ error: "thiếu GH_TOKEN hoặc GITHUB_REPOSITORY" }, { status: 503 });

  const maintenanceOnly = await studioAiPaused().catch(() => true);
  const inputs = maintenanceOnly ? { maintenance_only: true } : undefined;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs }),
    signal: AbortSignal.timeout(20_000),
  }).finally(async () => {
    if (!maintenanceOnly) {
      await dispatchFootball(token);
    }
  });

  // GitHub trả 204 khi nhận lệnh.
  if (!res.ok) return Response.json({ error: `GitHub ${res.status}`, detail: (await res.text()).slice(0, 300) }, { status: 502 });

  // Số liệu thật từ vidIQ (CTR, lượt xem, % xem — chỉ kênh gốc) — đi chung cron này vì gói Hobby chỉ có 2 cron. Không bao giờ ném lỗi.
  const vidiq = await syncVidiqStats();
  console.log(vidiq);
  // Tiến độ giờ xem 12 tháng (mốc kiếm tiền) mỗi kênh — CHẠY TRƯỚC vòng insights (2 lượt gọi rẻ, không phụ
  // thuộc số video) để không bao giờ bị vòng insights bên dưới (lâu, không lường trước) làm "nuốt" mất lượt chạy.
  const monetization = await syncMonetizationSnapshot();
  console.log(monetization);
  // CTR/%xem TB/giữ chân 30s-1p của 2 kênh đang chạy — bảng Phân tích chỉ đọc snapshot này, không gọi YouTube
  // theo từng video lúc mở trang. Có hạn chót riêng — hết giờ thì dừng êm, lưu phần đã đọc, không chặn response.
  const videoInsights = await syncVideoInsightsSnapshot(startedAt + VIDEO_INSIGHTS_DEADLINE_MS);
  console.log(videoInsights);
  const healthHistory = await syncHealthHistory(new Date());
  console.log(healthHistory);
  const earlyViews = await syncEarlyViews(startedAt + EARLY_VIEWS_DEADLINE_MS);
  console.log(earlyViews);
  console.log(`Nhật ký lượt gọi AI: xoá ${await pruneCallLogQuietly()} dòng cũ.`);

  return Response.json({ ok: true, at: new Date().toISOString(), maintenanceOnly, vidiq, monetization, videoInsights, healthHistory, earlyViews });
}
