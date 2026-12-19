import Link from "next/link";
import { StepStatus } from "./enums/StepStatus.enum";
import type { StageStep } from "./video-detail";

/** Chữ và đích hai tab. */
const TABS = [
  { id: "overview", label: "Tổng quan", query: "" },
  { id: "advanced", label: "Nâng cao", query: "?tab=advanced" },
] as const;

/** Kiểu ô trên dải 6 bước theo trạng thái. */
const STEP_CLASS: Record<StepStatus, string> = {
  [StepStatus.Done]: "text-jade",
  [StepStatus.Current]: "bg-btn font-semibold text-white",
  [StepStatus.Upcoming]: "text-muted",
};

/** Kiểu ô bước đang dừng khi bị lỗi. */
const BLOCKED_STEP_CLASS = "bg-danger font-semibold text-white";

/**
 * Dải 6 bước: bước xong có dấu tích, bước dừng tô đặc, bước sau để nhạt.
 * @param props - các ô và việc bước đang dừng có bị lỗi không
 * @returns dải bước
 */
export function StageStrip({ steps, isBlocked }: { steps: StageStep[]; isBlocked: boolean }) {
  return (
    <ol aria-label="Sáu bước của chương" className="grid grid-cols-2 overflow-hidden rounded-xl border border-border-strong bg-panel text-sm sm:grid-cols-3 lg:grid-cols-6">
      {steps.map((step) => {
        const style = step.status === StepStatus.Current && isBlocked ? BLOCKED_STEP_CLASS : STEP_CLASS[step.status];
        const mark = step.status === StepStatus.Done ? "✓ " : "";

        return (
          <li key={step.stage} aria-current={step.status === StepStatus.Current ? "step" : undefined} className={`flex min-h-14 items-center border-r border-border-strong px-4 py-2 last:border-r-0 ${style}`}>
            {mark}{step.label}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Hai tab của trang video.
 * @param props - video và tab đang mở
 * @returns thanh tab
 */
export function VideoTabs({ videoId, active }: { videoId: number; active: (typeof TABS)[number]["id"] }) {
  return (
    <nav aria-label="Tab của video" className="flex gap-2 border-b border-border-strong">
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        const style = isActive ? "border-accent font-semibold" : "border-transparent text-muted hover:text-foreground";

        return (
          <Link key={tab.id} href={`/videos/${videoId}${tab.query}`} aria-current={isActive ? "page" : undefined} className={`-mb-px border-b-2 px-5 py-3 text-base ${style}`}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
