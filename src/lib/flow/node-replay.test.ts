import { describe, expect, it } from "vitest";
import { CARD_ORDER } from "./model";
import { nodeOperation } from "./node-replay";

describe("inspector operation availability", () => {
  it("offers an explicitly shared trends scan", () => {
    expect(nodeOperation("trends")).toEqual({ kind: "scan-trends" });
  });

  it("keeps existing actions in the relevant panels", () => {
    expect(nodeOperation("seo")).toMatchObject({ kind: "existing" });
    expect(nodeOperation("youtube")).toMatchObject({ kind: "existing" });
  });

  it("does not route rendering steps to whole-video execution", () => {
    for (const id of CARD_ORDER.filter((card) => !["seo", "youtube", "trends"].includes(card))) {
      expect(nodeOperation(id)).toMatchObject({ kind: "unavailable", reason: expect.any(String) });
    }
  });
});
