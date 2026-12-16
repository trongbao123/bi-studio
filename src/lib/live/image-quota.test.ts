import { describe, expect, it } from "vitest";
import { classifyModel } from "@/lib/ai/sources";
import { imageQuotaOf } from "./image-quota";
import type { LiveStatus } from "./types";

const PLUS_MODEL = "gpt-image Plus (gói)";

const todayWith = (models: { model: string; calls: number; limited: boolean }[]) =>
  ({ "chatgpt-image": { models, calls: 0, limited: false } }) as unknown as LiveStatus["today"];

describe("AC-7 nhãn ảnh vẽ bằng acc Plus", () => {
  it("vẫn thuộc nguồn chatgpt-image để trang Hạn mức gom đúng, và khác nhãn của Pro", () => {
    expect(classifyModel(PLUS_MODEL)).toBe("chatgpt-image");
    expect(PLUS_MODEL).not.toBe("gpt-image (gói)");
  });

  it("khớp nguồn vẽ codex trong cấu hình: Plus hết lượt thì tính vào codex", () => {
    const today = todayWith([{ model: PLUS_MODEL, calls: 5, limited: true }]);
    const quota = imageQuotaOf(today, ["codex"]);
    expect(quota.calls).toBe(5);
    expect(quota.exhausted).toBe(true);
  });

  it("Pro hết lượt nhưng Plus còn lượt thì codex chưa hết", () => {
    const today = todayWith([
      { model: "gpt-image (gói)", calls: 0, limited: true },
      { model: PLUS_MODEL, calls: 3, limited: false },
    ]);
    const quota = imageQuotaOf(today, ["codex"]);
    expect(quota.exhausted).toBe(false);
    expect(quota.anyLimited).toBe(false);
  });
});
