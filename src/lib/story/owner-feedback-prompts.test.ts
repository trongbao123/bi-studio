import { describe, expect, it, vi } from "vitest";
import { ownerRewriteInstruction } from "./owner-feedback";
import { buildLifeRevisionPrompt } from "./life-doctor-revision";
vi.mock("@/db", () => ({ db: vi.fn() }));
describe("owner feedback reaches actual Doctor revision", () => {
  it("AC-owner appends accepted note after all normal revision instructions", () => {
    const body = "Đừng làm người mẹ đổi tính cách";
    ownerRewriteInstruction.run({ chapterId: 1, body }, () => {
      const prompt = buildLifeRevisionPrompt({ text: "Bà ngồi xuống.", rules: [], notes: { score: 10, issues: [] } } as never, ["Sửa nhân vật"]);
      expect(prompt.system).toContain("Chỉ dẫn ưu tiên cao nhất của chủ kênh");
      expect(prompt.system.endsWith(body)).toBe(true);
    });
  });
  it("AC-owner leaves ordinary revision free of another job's note", () => {
    const prompt = buildLifeRevisionPrompt({ text: "Bà ngồi xuống.", rules: [], notes: { score: 10, issues: [] } } as never, []);
    expect(prompt.system).not.toContain("Chỉ dẫn ưu tiên cao nhất của chủ kênh");
  });
});
