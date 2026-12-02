import { describe, expect, it, vi } from "vitest";
import { capOutput, CrewRecorder, type CrewDbClient } from "./crew";

/** DB giả — chỉ đủ hình `insert().values().returning()` / `update().set().where()` mà CrewRecorder gọi tới. */
function fakeDb(jobId = 1): CrewDbClient {
  const insert = vi.fn().mockReturnValue({
    values: vi.fn().mockReturnValue({ returning: vi.fn().mockResolvedValue([{ id: jobId }]) }),
  });
  const update = vi.fn().mockReturnValue({
    set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  });
  return { insert, update } as unknown as CrewDbClient;
}

/** DB giả ném lỗi ở mọi bước — mô phỏng DB chết giữa job đêm. */
function throwingDb(): CrewDbClient {
  const boom = vi.fn().mockImplementation(() => {
    throw new Error("DB sập");
  });
  return { insert: boom, update: boom } as unknown as CrewDbClient;
}

describe("CrewRecorder.start", () => {
  it("ghi running + started_at khi bắt đầu một lượt việc", async () => {
    const db = fakeDb(7);
    const recorder = new CrewRecorder(() => db);
    await recorder.start("writer", { videoId: 42 });

    expect(db.insert).toHaveBeenCalledTimes(1);
    const values = (db.insert as ReturnType<typeof vi.fn>).mock.results[0].value.values as ReturnType<typeof vi.fn>;
    const payload = values.mock.calls[0][0];
    expect(payload.status).toBe("running");
    expect(payload.startedAt).toBeInstanceOf(Date);
    expect(payload.role).toBe("writer");
    expect(payload.videoId).toBe(42);
  });

  it("DB ném lỗi thì không ném ra ngoài, chỉ console.warn, trả handle no-op", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const recorder = new CrewRecorder(() => throwingDb());

    await expect(recorder.start("qc", {})).resolves.toBeDefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("CrewJobHandle.done", () => {
  it("ghi finished_at, summary cắt ≤ 300 ký tự, model", async () => {
    const db = fakeDb(9);
    const recorder = new CrewRecorder(() => db);
    const handle = await recorder.start("qc", { videoId: 1 });

    const longSummary = "x".repeat(400);
    await handle.done({ summary: longSummary, model: "gemini-2.5-pro" });

    expect(db.update).toHaveBeenCalledTimes(1);
    const set = (db.update as ReturnType<typeof vi.fn>).mock.results[0].value.set as ReturnType<typeof vi.fn>;
    const patch = set.mock.calls[0][0];
    expect(patch.status).toBe("done");
    expect(patch.finishedAt).toBeInstanceOf(Date);
    expect(patch.summary.length).toBe(300);
    expect(patch.model).toBe("gemini-2.5-pro");
  });

  it("DB ném lỗi lúc done thì không ném, chỉ console.warn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb(3);
    const recorder = new CrewRecorder(() => db);
    const handle = await recorder.start("qc", {});
    (db.update as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error("DB sập giữa chừng");
    });

    await expect(handle.done({ summary: "xong" })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("output không serialize được (circular) thì không ném, ghi dấu unserializable", async () => {
    const db = fakeDb(11);
    const recorder = new CrewRecorder(() => db);
    const handle = await recorder.start("qc", {});
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    await expect(handle.done({ summary: "xong", output: circular })).resolves.toBeUndefined();
    const set = (db.update as ReturnType<typeof vi.fn>).mock.results[0].value.set as ReturnType<typeof vi.fn>;
    const patch = set.mock.calls[0][0];
    expect(patch.output).toEqual({ truncated: true, unserializable: true });
  });

  it("handle no-op (DB chết lúc start) không ném khi gọi done/returned/fail/skip", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const recorder = new CrewRecorder(() => throwingDb());
    const handle = await recorder.start("qc", {});

    await expect(handle.done({ summary: "a" })).resolves.toBeUndefined();
    await expect(handle.returned("b")).resolves.toBeUndefined();
    await expect(handle.fail(new Error("c"))).resolves.toBeUndefined();
    await expect(handle.skip("d")).resolves.toBeUndefined();
    warn.mockRestore();
  });
});

it("writes shot evidence on the original failed attempt", async () => {
  const db = fakeDb(81);
  const recorder = new CrewRecorder(() => db);
  const handle = await recorder.start("image-artist", { videoId: 7 });
  const output = { sceneImageFailure: { v: 1, shotId: "s0002" } };
  expect(handle.recordedId).toBe(81);
  await handle.fail(new Error("Image generation failed"), output);
  const set = vi.mocked(db.update).mock.results[0].value.set;
  expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", output }));
});

describe("capOutput", () => {
  it("object nhỏ giữ nguyên", () => {
    const small = { shots: [1, 2, 3] };
    expect(capOutput(small)).toEqual(small);
  });

  it("object vượt 200 KB thì trả { truncated: true, bytes }", () => {
    const big = { data: "a".repeat(300_000) };
    const result = capOutput(big) as { truncated: boolean; bytes: number };
    expect(result.truncated).toBe(true);
    expect(result.bytes).toBeGreaterThan(200_000);
  });
});
