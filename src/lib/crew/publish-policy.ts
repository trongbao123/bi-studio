/**
 * Chính sách đăng theo kênh (`app_settings["publish_policy"]`, §8.4) — `decide` (`qc-score.ts`) chỉ khai kiểu
 * `PublishPolicy`, Task 12 đọc thật từ DB theo đúng khuôn `loadQcThresholds`/`loadCrewOverrides`: cache 60 giây,
 * thiếu DB/chưa cài đặt → mặc định `hybrid` cho MỌI kênh (global-constraints.md: "Chính sách đăng mặc định
 * hybrid cả 2 kênh"). Lưu theo từng kênh (không phải một giá trị chung) để Studio có thể bật `auto`/`approve`
 * riêng cho một kênh mà không ảnh hưởng kênh còn lại.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { DETECTIVE_CHANNEL_KEY } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import type { ChannelId } from "./channel-style";
import { PUBLISH_POLICIES, type PublishPolicy } from "./qc-score";

export const PUBLISH_POLICY_KEY = "publish_policy";

export const DEFAULT_PUBLISH_POLICY: PublishPolicy = "hybrid";

const OWNER_ONLY_POLICY: PublishPolicy = "approve"; // clean-scan-allow: PublishPolicy là union của PUBLISH_POLICIES, chưa có enum

/** Kênh có chính sách đăng riêng: hai kênh dựng bằng đoàn phim, kênh bóng đá và kênh trinh thám (không vào EDL). */
export type PublishPolicyChannel = ChannelId | typeof FOOTBALL_CHANNEL_KEY | typeof DETECTIVE_CHANNEL_KEY;

/** Giá trị lưu ở `app_settings["publish_policy"]`: chính sách riêng từng kênh, thiếu kênh = dùng mặc định. */
export type PublishPolicyByChannel = Partial<Record<PublishPolicyChannel, PublishPolicy>>;

const POLICY_SET = new Set<string>(PUBLISH_POLICIES);

const POLICY_CHANNELS: ReadonlySet<string> = new Set<PublishPolicyChannel>(["lich-su", "chuyen-doi", FOOTBALL_CHANNEL_KEY, DETECTIVE_CHANNEL_KEY]);

const CACHE_MS = 60_000;
let cache: { at: number; value: PublishPolicyByChannel } | null = null;

/**
 * Chính sách đăng đang áp dụng cho một kênh — không có DB/chưa từng lưu/kênh chưa có mục riêng đều rơi về
 * `DEFAULT_PUBLISH_POLICY`. Đọc lỗi (mất kết nối…) trả cache cũ nếu có (giống `loadQcThresholds`), để lần sau
 * thử đọc lại thật khi DB hồi phục, không "dính" mặc định mãi. Bóng đá và trinh thám luôn chờ chủ kênh duyệt, cài đặt đã lưu không đổi được.
 */
export async function publishPolicy(channel: PublishPolicyChannel, fresh = false): Promise<PublishPolicy> {
  if (channel === FOOTBALL_CHANNEL_KEY || channel === DETECTIVE_CHANNEL_KEY) {
    return OWNER_ONLY_POLICY;
  }

  const byChannel = await loadPublishPolicies(fresh);
  return byChannel[channel] ?? DEFAULT_PUBLISH_POLICY;
}

async function loadPublishPolicies(fresh: boolean): Promise<PublishPolicyByChannel> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  if (!(process.env.DB_URL ?? process.env.DATABASE_URL)) return {};
  let rows: { value: unknown }[];
  try {
    rows = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, PUBLISH_POLICY_KEY));
  } catch {
    return cache?.value ?? {};
  }
  const policies = normalizePublishPolicies(rows[0]?.value);
  cache = { at: Date.now(), value: policies };
  return policies;
}

/** Dữ liệu đã lưu sai hình dạng/kênh lạ/giá trị lạ → bỏ mục đó, giữ lại phần hợp lệ còn lại. */
export function normalizePublishPolicies(raw: unknown): PublishPolicyByChannel {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const policies: PublishPolicyByChannel = {};
  for (const [channel, policy] of Object.entries(src)) {
    const isKnownPolicy = typeof policy === "string" && POLICY_SET.has(policy);
    if (isKnownPolicy && POLICY_CHANNELS.has(channel)) {
      policies[channel as PublishPolicyChannel] = policy as PublishPolicy;
    }
  }
  return policies;
}
