import { videoEditorHref } from "@/lib/studio/editor-href";
import type { CrewJobStatus } from "@/db/schema";
import type { CrewRoleId } from "@/lib/crew/roster";
import { parseStudioTaskId } from "@/lib/studio/task-state";

export const INSPECTOR_TABS = {
  overview: "Hồ sơ",
  execution: "Lượt thực thi",
  io: "Đầu vào / đầu ra",
  queue: "Hàng đợi",
  artifacts: "Sản phẩm",
  logs: "Nhật ký",
  performance: "Hiệu suất",
  configuration: "Cấu hình",
} as const;

export type InspectorTab = keyof typeof INSPECTOR_TABS;

export const INSPECTOR_WIDTH = { minimum: 320, default: 416, maximum: 480, step: 16 } as const;

/** Retain only the documented inspector query values. */
export function parseInspectorSelection(rawTab: unknown, rawRunId: unknown) {
  const tab = typeof rawTab === "string" && Object.hasOwn(INSPECTOR_TABS, rawTab) ? rawTab as InspectorTab : "overview";
  return { tab, runId: parseStudioTaskId(rawRunId) };
}

type InspectorLocation = { close: true } | { role?: CrewRoleId; tab: InspectorTab; runId?: number };
type InspectorQuery = Pick<URLSearchParams, "toString">;

/** Change inspector-owned parameters while preserving the matrix URL state. */
export function inspectorHref(current: InspectorQuery, selection: InspectorLocation): string {
  const query = new URLSearchParams(current.toString());
  if ("close" in selection) {
    ["role", "tab", "run"].forEach((key) => query.delete(key));
    query.set("panel", "closed");
  } else {
    if (selection.role !== undefined) {
      query.set("role", selection.role);
      query.delete("panel");
      query.delete("run");
    }
    query.set("tab", selection.tab);
    if (selection.runId !== undefined) query.set("run", String(selection.runId));
  }
  return query.size ? `/studio/crew?${query}` : "/studio/crew";
}

/** An audit log link must resolve to a concrete GitHub Actions run. */
export function workflowRunLink(value: string | null): string | null {
  if (!value || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/[1-9]\d*$/.test(value)) return null;
  return value;
}

/** An elapsed duration requires both ordered timestamps from the same execution. */
export function executionElapsedMs(start: Date | null, finished: Date | null): number | null {
  if (!start || !finished) return null;
  const elapsed = finished.getTime() - start.getTime();
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
}

/** Restore and clamp a panel width from the local browser preference. */
export function inspectorWidth(value: string | null): number {
  if (!value || !/^\d+$/.test(value)) return INSPECTOR_WIDTH.default;
  return Math.min(INSPECTOR_WIDTH.maximum, Math.max(INSPECTOR_WIDTH.minimum, Number(value)));
}

type WorkforceEntry = { id: CrewRoleId; currentJob?: { id: number }; issueRunId?: number; latestRecordedRunId?: number };

/** Select the observed active attempt first, or the latest recorded terminal attempt when the role is idle. */
export function workforceEntryHref(query: InspectorQuery, row: WorkforceEntry): string {
  const runId = row.currentJob?.id ?? row.latestRecordedRunId ?? row.issueRunId;
  return inspectorHref(query, { role: row.id, tab: runId === undefined ? "overview" : "execution", runId });
}

const TIMELINE_ROLES: ReadonlySet<CrewRoleId> = new Set(["film-editor", "motion", "sound", "colorist", "subtitles"]);

/** Optional pin of the exported asset and the video's genre for {@link timelineHref}. */
export interface TimelineTarget {
  /** Exported long video the link should open. */
  assetId?: number;
  /** Video belongs to the Chuyện đời series, whose editor is Xưởng phim. */
  life?: boolean;
}

/** Link production roles to the editor only when their recorded video is still available. */
export function timelineHref(role: CrewRoleId, videoId: number | null, { assetId, life = false }: TimelineTarget = {}): string | null {
  const hasVideo = videoId !== null && Number.isSafeInteger(videoId) && videoId > 0;
  if (!TIMELINE_ROLES.has(role) || !hasVideo) return null;

  const isPinnable = Boolean(assetId) && Number.isSafeInteger(assetId) && Number(assetId) > 0;
  const pinned = isPinnable ? assetId : undefined;

  return videoEditorHref({ videoId, life, query: { v: pinned } });
}

type LinkedVideo = { id: number; assets: Readonly<Record<string, number>> };

/** Pin preview and poster to actual exported assets on the linked video. */
export function linkedVideoPreview(video: LinkedVideo | null) {
  if (!video) return null;
  const assetId = video.assets["long.mp4"];
  if (!Number.isSafeInteger(assetId) || assetId < 1) return null;
  const thumbnail = video.assets["thumbnail.jpg"];
  return {
    src: `/api/videos/${video.id}/long.mp4?v=${assetId}`, assetId,
    poster: Number.isSafeInteger(thumbnail) && thumbnail > 0 ? `/api/videos/${video.id}/thumbnail.jpg?v=${thumbnail}` : undefined,
  };
}

type RunEvent = { at: Date; state: "started" | CrewJobStatus };
type RunEventInput = { startedAt: Date | null; finishedAt: Date | null; status: CrewJobStatus };

/** Only surface timestamps that the execution ledger recorded. */
export function recordedRunEvents({ startedAt, finishedAt, status }: RunEventInput): RunEvent[] {
  const events: RunEvent[] = [];
  if (startedAt) events.push({ at: startedAt, state: "started" });
  if (finishedAt) events.push({ at: finishedAt, state: status });
  return events;
}
