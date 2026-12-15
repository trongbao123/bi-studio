import { expect, it } from "vitest";
import { dirtyRadioSegments } from "./export-plan";

it("AC-6 queues each changed segment once, including an undo after the last completed export", () => {
  const entries = [
    { revision: 6, segmentIndex: 3 }, { revision: 5, segmentIndex: 1 },
    { revision: 4, segmentIndex: 3 }, { revision: 2, segmentIndex: 0 },
  ];
  expect(dirtyRadioSegments({ entries, afterRevision: 2 })).toEqual([1, 3]);
  expect(dirtyRadioSegments({ entries, afterRevision: 6 })).toEqual([]);
});
