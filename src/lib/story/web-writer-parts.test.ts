import { describe, expect, it } from "vitest";
import { planNextWebPart } from "./web-writer-parts";

describe("planNextWebPart", () => {
  const target = 10000;

  it("AC-W3 short story so far asks for another part in the same chat", () => {
    const plan = planNextWebPart({ words: 2500, parts: 1, target, finalRequested: false, maxParts: 8 });

    expect(plan).toEqual({ done: false, finalPart: false });
  });

  it("AC-W3 close to the target asks for the final part", () => {
    const plan = planNextWebPart({ words: 8500, parts: 4, target, finalRequested: false, maxParts: 8 });

    expect(plan).toEqual({ done: false, finalPart: true });
  });

  it("AC-W4 the answer to the final part finishes the story", () => {
    const plan = planNextWebPart({ words: 9800, parts: 5, target, finalRequested: true, maxParts: 8 });

    expect(plan.done).toBe(true);
  });

  it("AC-W4 the part budget stops a web AI that keeps writing short parts", () => {
    const plan = planNextWebPart({ words: 4000, parts: 8, target, finalRequested: false, maxParts: 8 });

    expect(plan.done).toBe(true);
  });
});
