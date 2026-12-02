import { expect, it } from "vitest";
import { productionStage, studioPage } from "./studio-command";

it("classifies a legacy review flag above the failed render status", () => {
  expect(productionStage({ status: "failed", uploadStatus: "none", steps: {}, waiting: true }).label).toBe("Chờ duyệt");
});

it("rejects a library page that would request an unbounded SQL offset", () => {
  expect(studioPage("10001")).toBe(1);
});
