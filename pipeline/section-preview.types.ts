import type { RenderSection, RenderSections } from "@/lib/flow/progress";
import type { RadioSection } from "./radio-compositor";

/** Phần của Tracker mà recorder dùng. */
export interface SectionTracker {
  set: (patch: { sections?: RenderSections }) => void;
  log: (id: "video", text: string) => void;
}

/** Ngưỡng của một lượt tạo clip. */
export interface PreviewLimits {
  minClipMs: number;
  maxClipMs: number;
  settleMs: number;
  maxConsecutiveFailures: number;
}

/** Nguồn của recorder một lượt ghép. */
export interface SectionPreviewsSource {
  /** Video đang dựng. */
  videoId: number;
  /** Release nhận clip; null thì chỉ ghi đoạn. */
  releaseId: number | null;
  /** Tiếng đã trộn của cả video. */
  soundtrack: string;
  /** Thư mục đặt clip tạm. */
  dir: string;
  /** Nơi ghi tiến độ. */
  track: SectionTracker;
  /** Ngưỡng, mặc định `SECTION_PREVIEW_LIMITS`. */
  limits?: PreviewLimits;
}

/** Một đoạn đã ghép, chờ tạo clip. */
export interface PreviewJob {
  section: RadioSection & { file: string };
  record: RenderSection;
}
