import { describe, expect, it } from "vitest";
import { AI_JOBS } from "./jobs";

/** Model Gemini Antigravity đã bỏ (agy models 19/12/2026 chỉ còn gemini-helium-* và gemini-4-hydrogen-*). */
const RETIRED_GEMINI_MODELS = ["gemini-4-carbon-medium", "gemini-4-neon-high"];

describe("tuyến AI mặc định", () => {
  it("không việc nào còn trỏ model Gemini đã bị bỏ", () => {
    const models = Object.values(AI_JOBS).flatMap((job) => job.chain.map((route) => route.model));

    expect(models.filter((model) => RETIRED_GEMINI_MODELS.includes(model))).toEqual([]);
  });
});
