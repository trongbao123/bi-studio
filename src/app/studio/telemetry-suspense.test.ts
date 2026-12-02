import { isValidElement, Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import MonitorPage from "./monitor/page";
import TaskManagerPage from "./tasks/page";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/lib/studio/telemetry", () => ({
  loadTaskBoard: async () => ({ tasks: [], detail: null, limit: 80 }),
  loadStudioMonitor: async () => ({}),
  snapshotFingerprint: () => "empty",
}));

describe("Studio telemetry routes with Cache Components", () => {
  it("provides a static Suspense shell before reading Task Manager search params and DB data", () => {
    const page = TaskManagerPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
    expect(isValidElement(page) && page.type).toBe(Suspense);
  });

  it("provides a static Suspense shell before reading the monitor DB snapshot", () => {
    const page = MonitorPage();
    expect(isValidElement(page) && page.type).toBe(Suspense);
  });
});
