import { describe, expect, it } from "vitest";
import { coloristRequest } from "./colorist";

describe("coloristRequest", () => {
  it("system và prompt lấy từ khoá kho prompt, biến chèn đúng chỗ", () => {
    const { system, prompt } = coloristRequest({ channel: "lich-su", shotIndex: ["media-0.jpg: s0000 (night)", "media-1.jpg: s0001 (fire)"] });

    expect(system.startsWith("[crew.colorist_system] lich-su ")).toBe(true);
    expect(system).toContain("sepia_warm");
    expect(prompt).toBe("[crew.colorist_prompt] media-0.jpg: s0000 (night)\nmedia-1.jpg: s0001 (fire)");
  });
});
