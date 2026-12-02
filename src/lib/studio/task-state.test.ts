import { describe, expect, it } from "vitest";
import { taskStateOf, type TaskStateInput } from "./task-state";

const queued: TaskStateInput = {
  status: "queued", uploadStatus: "none", error: null, returning: false, currentAttempt: null,
};

describe("persisted task state", () => {
  it("distinguishes queued tasks, owner-requested retries, and quota blocks", () => {
    expect(taskStateOf(queued)).toBe("QUEUED");
    expect(taskStateOf({ ...queued, returning: true })).toBe("RETRYING");
    expect(taskStateOf({ ...queued, error: "Hết lượt ảnh hôm nay" })).toBe("BLOCKED");
  });

  it("only implies an active retry when the attempt is running", () => {
    expect(taskStateOf({ ...queued, currentAttempt: { attempt: 3, status: "failed" } })).toBe("QUEUED");
    expect(taskStateOf({ ...queued, status: "rendering", currentAttempt: { attempt: 3, status: "running" } })).toBe("RETRYING");
    expect(taskStateOf({ ...queued, status: "rendering", currentAttempt: { attempt: 1, status: "running" } })).toBe("RUNNING");
  });

  it("surfaces review, upload activity, and upload failure separately", () => {
    expect(taskStateOf({ ...queued, status: "awaiting_approval" })).toBe("REVIEW");
    expect(taskStateOf({ ...queued, status: "failed", error: "QC: approval — điểm 85" })).toBe("REVIEW");
    expect(taskStateOf({ ...queued, status: "held" })).toBe("BLOCKED");
    expect(taskStateOf({ ...queued, status: "ready", uploadStatus: "uploading" })).toBe("RUNNING");
    expect(taskStateOf({ ...queued, status: "ready", uploadStatus: "failed" })).toBe("FAILED");
    expect(taskStateOf({ ...queued, status: "published" })).toBe("COMPLETED");
  });
});
