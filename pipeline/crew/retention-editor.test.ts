import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf } from "@/lib/crew/edl";
import { runRetentionEditor } from "./retention-editor";

const mocks = vi.hoisted(() => ({ generateJson: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: mocks.generateJson }) }));

const EDL = defaultEdl([{ id: shotIdOf(0), start: 0, end: 10 }], "chuyen-doi");

beforeEach(() => {
  mocks.generateJson.mockReset();
  mocks.generateJson.mockResolvedValue({ risks: [] });
});

describe("runRetentionEditor", () => {
  it("system/prompt lấy từ khoá kho prompt, biến chèn đúng chỗ", async () => {
    await runRetentionEditor({ edl: EDL, script: "Kịch bản giả.", lessons: "bài học X" });

    const request = mocks.generateJson.mock.calls[0][0] as { system: string; prompt: string };
    expect(request.system).toBe("[crew.retention_system] 8");
    expect(request.prompt.startsWith("[crew.retention_prompt] bài học X Kịch bản giả. ")).toBe(true);
    expect(request.prompt).toContain(JSON.stringify(EDL));
  });

  it("EDL rỗng hoặc kịch bản rỗng thì không gọi AI", async () => {
    const result = await runRetentionEditor({ edl: { ...EDL, shots: [] }, script: "x", lessons: "" });

    expect(result).toEqual({ risks: [] });
    expect(mocks.generateJson).not.toHaveBeenCalled();
  });
});
