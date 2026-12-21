import {
  AI_ROUTING_HREF, MAX_ALERTS, MONITOR_HREF, MS_PER_HOUR, STALE_SNAPSHOT_HOURS, USAGE_HREF, ANALYTICS_HREF,
} from "./constants/home.constant";
import { AlertId } from "./enums/AlertId.enum";
import { AlertLevel } from "./enums/AlertLevel.enum";
import { LimitFlagLevel } from "./enums/LimitFlagLevel.enum";

/** Mức dùng của một nguồn ngoài (Kaggle, vidIQ). */
export interface LimitFlag {
  /** Mã nguồn: kaggle hoặc vidiq. */
  id: string;
  /** Tên hiển thị. */
  label: string;
  /** Mức dùng. */
  level: LimitFlagLevel;
  /** Một câu mô tả mức dùng. */
  detail: string;
}

/** Dữ liệu để dựng danh sách cảnh báo. */
export interface HomeAlertInput {
  /** Bây giờ, mili giây. */
  nowMs: number;
  /** Lần cuối đồng bộ số liệu YouTube; null khi chưa từng. */
  snapshotAtMs: number | null;
  /** Tên các kênh cần kết nối lại. */
  reconnectChannels: string[];
  /** Mọi nguồn vẽ ảnh đã hết lượt. */
  isImageQuotaExhausted: boolean;
  /** Tên các nguồn AI đã hết lượt. */
  exhaustedAiSources: string[];
  /** Mức dùng Kaggle và vidIQ; nguồn không có thì bỏ. */
  limits: LimitFlag[];
}

/** Một cảnh báo hệ thống. */
export interface HomeAlert {
  /** Loại cảnh báo. */
  id: AlertId;
  /** Lỗi hay cần xem. */
  level: AlertLevel;
  /** Tiêu đề ngắn. */
  title: string;
  /** Giải thích một dòng. */
  body: string;
  /** Trang xử lý. */
  href: string;
  /** Chữ liên kết xử lý. */
  fixLabel: string;
}

/** Chip tóm tắt của thẻ cảnh báo. */
export interface AlertSummary {
  /** Mức nặng nhất. */
  level: AlertLevel;
  /** Chữ chip. */
  text: string;
}

/** Mã nguồn Kaggle trong bảng hạn mức. */
const KAGGLE_LIMIT_ID = "kaggle";

/**
 * Cảnh báo số liệu YouTube chưa cập nhật: chưa từng hoặc cũ hơn 26 giờ.
 * @param signals - dữ liệu cảnh báo
 * @returns cảnh báo, hoặc null khi còn mới
 */
function staleSnapshotAlert(signals: HomeAlertInput): HomeAlert | null {
  const { nowMs, snapshotAtMs } = signals;
  const base = { id: AlertId.StaleSnapshot, level: AlertLevel.Bad, href: MONITOR_HREF, fixLabel: "Xem log" };
  if (snapshotAtMs === null) {
    return { ...base, title: "Chưa có số liệu YouTube", body: "Việc hằng ngày chưa đồng bộ lần nào." };
  }

  const ageMs = nowMs - snapshotAtMs;
  if (ageMs <= STALE_SNAPSHOT_HOURS * MS_PER_HOUR) {
    return null;
  }

  const hours = Math.floor(ageMs / MS_PER_HOUR);

  return { ...base, title: "Số liệu YouTube chưa cập nhật", body: `Lần đồng bộ cuối cách đây ${hours} giờ, số có thể cũ.` };
}

/**
 * Cảnh báo kênh cần cấp lại quyền.
 * @param channels - tên các kênh cần kết nối lại
 * @returns cảnh báo, hoặc null khi không kênh nào
 */
function reconnectAlert(channels: string[]): HomeAlert | null {
  if (channels.length === 0) {
    return null;
  }

  const names = channels.join(", ");

  return {
    id: AlertId.Reconnect, level: AlertLevel.Bad, title: "Cần kết nối lại kênh", body: `${names} cần cấp lại quyền YouTube.`,
    href: ANALYTICS_HREF, fixLabel: "Kết nối lại",
  };
}

/**
 * Cảnh báo hết lượt vẽ ảnh.
 * @param isExhausted - mọi nguồn vẽ ảnh đã hết lượt
 * @returns cảnh báo, hoặc null
 */
function imageQuotaAlert(isExhausted: boolean): HomeAlert | null {
  if (!isExhausted) {
    return null;
  }

  return {
    id: AlertId.ImageQuota, level: AlertLevel.Bad, title: "Hết lượt vẽ ảnh", body: "Video đang chờ ảnh sẽ dừng cho tới khi có lượt.",
    href: USAGE_HREF, fixLabel: "Xem hạn mức",
  };
}

/**
 * Cảnh báo nguồn AI hết lượt.
 * @param sources - tên các nguồn đã hết lượt
 * @returns cảnh báo, hoặc null
 */
function aiSourceAlert(sources: string[]): HomeAlert | null {
  if (sources.length === 0) {
    return null;
  }

  const names = sources.join(", ");

  return {
    id: AlertId.AiSource, level: AlertLevel.Warn, title: "Nguồn AI hết lượt", body: `${names} hết lượt hôm nay.`,
    href: AI_ROUTING_HREF, fixLabel: "Đổi nguồn AI",
  };
}

/**
 * Cảnh báo Kaggle hoặc vidIQ khi mức dùng cao.
 * @param flag - mức dùng của nguồn
 * @returns cảnh báo, hoặc null khi còn thoải mái
 */
function limitAlert(flag: LimitFlag): HomeAlert | null {
  if (flag.level === LimitFlagLevel.Ok) {
    return null;
  }

  const id = flag.id === KAGGLE_LIMIT_ID ? AlertId.Kaggle : AlertId.Vidiq;
  const level = flag.level === LimitFlagLevel.Danger ? AlertLevel.Bad : AlertLevel.Warn;

  return { id, level, title: `${flag.label} sắp hết`, body: flag.detail, href: USAGE_HREF, fixLabel: "Xem hạn mức" };
}

/**
 * Cảnh báo hệ thống theo thứ tự ưu tiên, tối đa 5.
 * @param signals - dữ liệu cảnh báo
 * @returns danh sách cảnh báo; rỗng khi mọi thứ ổn
 */
export function buildHomeAlerts(signals: HomeAlertInput): HomeAlert[] {
  const limitAlerts = signals.limits.map(limitAlert);
  const candidates = [
    staleSnapshotAlert(signals), reconnectAlert(signals.reconnectChannels), imageQuotaAlert(signals.isImageQuotaExhausted),
    aiSourceAlert(signals.exhaustedAiSources), ...limitAlerts,
  ];
  const alerts = candidates.filter((alert) => alert !== null);

  return alerts.slice(0, MAX_ALERTS);
}

/**
 * Chip tóm tắt: "N lỗi" khi có lỗi, "N cần xem" khi chỉ có cần xem, "Ổn" khi không có gì.
 * @param alerts - danh sách cảnh báo
 * @returns mức nặng nhất và chữ chip
 */
export function summarizeAlerts(alerts: HomeAlert[]): AlertSummary {
  const bad = alerts.filter((alert) => alert.level === AlertLevel.Bad).length;
  if (bad > 0) {
    return { level: AlertLevel.Bad, text: `${bad} lỗi` };
  }

  const warn = alerts.length;
  if (warn > 0) {
    return { level: AlertLevel.Warn, text: `${warn} cần xem` };
  }

  return { level: AlertLevel.Ok, text: "Ổn" };
}
