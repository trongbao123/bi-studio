import type { CrewRoleId } from "@/lib/crew/roster";
import { parseStudioTaskId } from "@/lib/studio/task-state";

export const INSPECTOR_TABS = {
  overview: "Overview",
  execution: "Current Execution",
  io: "Input / Output",
  queue: "Queue",
  artifacts: "Artifacts",
  logs: "Execution Logs",
  performance: "Performance",
  configuration: "Configuration",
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
  } else {
    if (selection.role !== undefined) {
      query.set("role", selection.role);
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

type WorkforceEntry = { id: CrewRoleId; currentJob?: { id: number }; issueRunId?: number };

/** Select the observed active attempt first, or the recorded issue when the role is idle. */
export function workforceEntryHref(query: InspectorQuery, row: WorkforceEntry): string {
  const runId = row.currentJob?.id ?? row.issueRunId;
  return inspectorHref(query, { role: row.id, tab: runId === undefined ? "overview" : "execution", runId });
}

const TIMELINE_ROLES: ReadonlySet<CrewRoleId> = new Set(["film-editor", "motion", "sound", "colorist", "subtitles"]);

/** Link production roles to the editor only when their recorded video is still available. */
export function timelineHref(role: CrewRoleId, videoId: number | null): string | null {
  if (!TIMELINE_ROLES.has(role) || videoId === null || !Number.isSafeInteger(videoId) || videoId <= 0) return null;
  return `/studio/edit/${videoId}`;
}
