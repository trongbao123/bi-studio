import { channelName } from "@/lib/channel-filter";
import { buildHomeAlerts, summarizeAlerts, type AlertSummary, type HomeAlert, type LimitFlag } from "@/lib/home/home-alerts";
import { LimitFlagLevel } from "@/lib/home/enums/LimitFlagLevel.enum";
import { cachedLimits } from "@/lib/cached";
import { aiStatusSummary, buildLamps, EXHAUSTED_LAMP, isImageQuotaExhausted } from "@/lib/live/lamps";
import { levelOf, type LimitLevel, type LimitRow } from "@/lib/limits";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { liveStatus } from "@/lib/usage-data";
import { needsReconnect } from "@/lib/youtube";
import { readMonetization } from "./home-reads";

/** Cảnh báo kèm chip tóm tắt. */
export interface HomeAlerts {
  /** Các cảnh báo, tối đa 5. */
  alerts: HomeAlert[];
  /** Chip tóm tắt. */
  summary: AlertSummary;
}

/** Tín hiệu nhanh của cảnh báo, chưa có hạn mức ngoài. */
export type FastAlertSignals = Omit<Parameters<typeof buildHomeAlerts>[0], "limits">;

/** Mã các nguồn ngoài được cảnh báo. */
const WATCHED_LIMIT_IDS: readonly string[] = ["kaggle", "vidiq"];

/** Mức của hạn mức theo mức cảnh báo. */
const LEVEL_BY_LIMIT: Record<LimitLevel, LimitFlagLevel> = {
  ok: LimitFlagLevel.Ok,
  warn: LimitFlagLevel.Warn,
  danger: LimitFlagLevel.Danger,
};

/** Khoá đèn gộp nguồn vẽ ảnh, đã có cảnh báo riêng. */
const IMAGES_LAMP_KEY = "images";

/**
 * Cờ cần kết nối lại của từng kênh; đọc cờ lỗi thì coi như không bị đánh dấu.
 * @param keys - khoá các kênh
 * @returns cờ theo đúng thứ tự khoá
 */
export async function reconnectFlagsOf(keys: string[]): Promise<boolean[]> {
  const checks = keys.map((key) => needsReconnect(key).catch(() => false));

  return Promise.all(checks);
}

/**
 * Tín hiệu nhanh: snapshot YouTube, kênh cần kết nối lại, hết lượt vẽ ảnh, nguồn AI hết lượt.
 * @param now - bây giờ
 * @returns tín hiệu
 */
export async function loadFastAlertSignals(now: Date): Promise<FastAlertSignals> {
  const keys = [...ACTIVE_CHANNELS];
  const [monetization, live, reconnectFlags] = await Promise.all([readMonetization(), liveStatus(), reconnectFlagsOf(keys)]);
  const lamps = buildLamps(live);
  const exhaustedLamps = lamps.filter((lamp) => lamp.lamp === EXHAUSTED_LAMP && lamp.key !== IMAGES_LAMP_KEY);
  const exhaustedLabels = exhaustedLamps.map((lamp) => lamp.label);
  const reconnectKeys = keys.filter((_, index) => reconnectFlags[index]);
  const reconnectChannels = reconnectKeys.map((key) => channelName(key));
  const hasConnectedAi = aiStatusSummary(lamps).connected;
  const exhaustedAiSources = hasConnectedAi ? exhaustedLabels : [];
  const signals: FastAlertSignals = {
    nowMs: now.getTime(), snapshotAtMs: monetization.at, reconnectChannels, isImageQuotaExhausted: isImageQuotaExhausted(lamps), exhaustedAiSources,
  };

  return signals;
}

/**
 * Mức dùng cao nhất của một nguồn ngoài.
 * @param row - hàng hạn mức
 * @returns mức dùng và câu mô tả
 */
function flagOf(row: LimitRow): LimitFlag {
  const percents = row.windows.map((window) => window.percent ?? 0);
  const highest = Math.max(0, ...percents);
  const level = LEVEL_BY_LIMIT[levelOf(highest)];

  return { id: row.id, label: row.name, level, detail: `Đã dùng ${highest}% hạn mức.` };
}

/**
 * Mức dùng Kaggle và vidIQ; đọc chậm nên thẻ cảnh báo tải nó trong Suspense riêng.
 * @returns mức dùng của các nguồn đang theo dõi
 */
export async function loadLimitFlags(): Promise<LimitFlag[]> {
  const rows = await cachedLimits();

  const watched = rows.filter((row) => WATCHED_LIMIT_IDS.includes(row.id));
  const flags = watched.map(flagOf);

  return flags;
}

/**
 * Cảnh báo cuối cùng từ tín hiệu nhanh và mức dùng hạn mức.
 * @param signals - tín hiệu nhanh
 * @param limits - mức dùng hạn mức
 * @returns cảnh báo và chip tóm tắt
 */
export function composeAlerts(signals: FastAlertSignals, limits: LimitFlag[]): HomeAlerts {
  const alerts = buildHomeAlerts({ ...signals, limits });

  return { alerts, summary: summarizeAlerts(alerts) };
}
