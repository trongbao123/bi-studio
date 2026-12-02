import { expect, it } from "vitest";
import { toLanes, type CrewTimelineJob } from "./swimlane";

const startedAt = new Date("2026-12-02T00:00:00Z");
const finishedAt = new Date("2026-12-02T00:02:00Z");

it("xếp vai theo quy trình, giữ các vòng sửa thành khối riêng", () => {
  const qc: CrewTimelineJob = { id: 1, role: "qc", attempt: 2, status: "running", startedAt, finishedAt: null, summary: null };
  const writer: CrewTimelineJob = { ...qc, id: 2, role: "writer", attempt: 1, status: "done", finishedAt };
  const firstQc: CrewTimelineJob = { ...qc, id: 3, attempt: 1, status: "returned", finishedAt };
  const lanes = toLanes([qc, writer, firstQc]);

  expect(lanes.map((lane) => lane.role)).toEqual(["writer", "qc"]);
  expect(lanes[1].jobs.map((job) => job.id)).toEqual([3, 1]);
  expect(lanes[1].jobs[1].finishedAt).toBeNull();
});
