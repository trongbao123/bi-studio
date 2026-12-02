import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const checks = vi.hoisted(() => ({ allowed: vi.fn(), fingerprint: vi.fn() }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: checks.allowed }));
vi.mock("@/lib/studio/telemetry", () => ({ studioFingerprint: checks.fingerprint }));

beforeEach(() => vi.resetAllMocks());

it("denies unauthorized viewers before reading any Studio data", async () => {
  checks.allowed.mockResolvedValue(false);
  const reply = await GET(new Request("http://localhost/api/studio/updates?view=monitor"));
  expect(reply.status).toBe(401);
  expect(checks.fingerprint).not.toHaveBeenCalled();
});

it("streams change fingerprints and stops after the client aborts", async () => {
  checks.allowed.mockResolvedValue(true);
  checks.fingerprint.mockResolvedValue("latest");
  const client = new AbortController();
  const reply = await GET(new Request("http://localhost/api/studio/updates?view=tasks&task=41", { signal: client.signal }));
  const reader = reply.body!.getReader();
  try {
    expect(reply.headers.get("Content-Type")).toContain("text/event-stream");
    const decoder = new TextDecoder();
    const first = await reader.read();
    const change = await reader.read();
    expect(decoder.decode(first.value)).toContain("retry:");
    expect(decoder.decode(change.value)).toContain("event: snapshot\ndata: \"latest\"");
    expect(checks.fingerprint).toHaveBeenCalledWith({ view: "tasks", taskId: 41 });
  } finally {
    client.abort();
    await reader.cancel();
  }
});

it("rejects invalid task detail identifiers", async () => {
  checks.allowed.mockResolvedValue(true);
  const reply = await GET(new Request("http://localhost/api/studio/updates?view=tasks&task=0"));
  expect(reply.status).toBe(400);
  expect(checks.fingerprint).not.toHaveBeenCalled();
});

it("does not emit duplicate snapshots and marks a recovered read live again", async () => {
  vi.useFakeTimers();
  checks.allowed.mockResolvedValue(true);
  checks.fingerprint.mockResolvedValueOnce("unchanged").mockResolvedValueOnce("unchanged")
    .mockRejectedValueOnce(new Error("database temporarily unavailable"))
    .mockResolvedValueOnce("unchanged");
  const reply = await GET(new Request("http://localhost/api/studio/updates?view=monitor"));
  const reader = reply.body!.getReader();
  const decoder = new TextDecoder();
  const nextChunk = async () => decoder.decode((await reader.read()).value);
  try {
    await nextChunk();
    expect(await nextChunk()).toContain("event: snapshot");
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await nextChunk()).toBe(": ping\n\n");
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await nextChunk()).toContain("event: unavailable");
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await nextChunk()).toContain("event: snapshot");
  } finally {
    await reader.cancel();
    vi.useRealTimers();
  }
});

it("subscribes to the requested page of crew jobs", async () => {
  checks.allowed.mockResolvedValue(true);
  checks.fingerprint.mockResolvedValue("job page");
  const reply = await GET(new Request("http://localhost/api/studio/updates?view=tasks&before=40"));
  const reader = reply.body!.getReader();
  try {
    await reader.read();
    await reader.read();
    expect(checks.fingerprint).toHaveBeenCalledWith({ view: "tasks", taskId: undefined, beforeJobId: 40 });
  } finally {
    await reader.cancel();
  }
});
