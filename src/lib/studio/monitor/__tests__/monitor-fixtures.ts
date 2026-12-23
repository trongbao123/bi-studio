import type { MonitorFacts, MonitorVideo } from "../monitor.types";

/** Mốc "bây giờ" cố định cho test trang Tình trạng. */
export const NOW = new Date("2026-12-23T16:00:00Z");

/** Số mili giây một phút. */
export const MS_PER_MINUTE = 60_000;

/**
 * Mốc cách bây giờ một số phút.
 * @param minutes - số phút lùi
 * @returns mốc thời gian
 */
export function minutesAgo(minutes: number): Date {
  const offsetMs = minutes * MS_PER_MINUTE;
  const time = NOW.getTime() - offsetMs;

  return new Date(time);
}

/**
 * Video mẫu của kênh đang chạy, đang dựng và vừa ghi nhịp tim.
 * @param patch - trường cần đổi
 * @returns video mẫu
 */
export function monitorVideo(patch: Partial<MonitorVideo> = {}): MonitorVideo {
  return {
    id: 1, chapterNumber: 41, title: "Gian bếp", channel: "chuyen-doi", isSeriesRunning: true, isLatest: true, status: "rendering",
    uploadStatus: "none", error: null, uploadError: null, hasYoutube: false, hasExport: false, publishAt: null, updatedAt: minutesAgo(0),
    progress: { steps: {} }, isHeartbeatFree: false, webArt: null, webText: null, ...patch,
  };
}

/**
 * Dữ liệu mẫu của một lượt đọc trang.
 * @param patch - trường cần đổi
 * @returns dữ liệu mẫu
 */
export function monitorFacts(patch: Partial<MonitorFacts> = {}): MonitorFacts {
  return { videos: [], browserSeenAt: minutesAgo(1), isPaused: false, writeQueue: 0, writeLog: [], cli: {}, limitedModels: [], ...patch };
}
