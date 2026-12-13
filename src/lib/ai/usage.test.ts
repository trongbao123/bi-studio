import { describe, expect, it } from "vitest";
import { classifyModel } from "./sources";
import { ROLE_USAGE_PREFIX, roleUsageKey, withJob } from "./usage";

describe("nhãn usage theo việc", () => {
  it("khoá vai bắt đầu bằng _ nên UI/nguồn bỏ qua, không cộng đôi", () => {
    const key = roleUsageKey("film-editor", "claude-opus-5-5 (gói)");
    expect(key).toBe("_role:film-editor:claude-opus-5-5 (gói)");
    expect(key.startsWith(ROLE_USAGE_PREFIX)).toBe(true);
    expect(classifyModel(key)).toBeNull();
  });

  it("withJob chạy hàm và trả kết quả, kể cả khi không có job", async () => {
    expect(await withJob("video-qc", async () => 1)).toBe(1);
    expect(await withJob(undefined, async () => 2)).toBe(2);
  });
});
