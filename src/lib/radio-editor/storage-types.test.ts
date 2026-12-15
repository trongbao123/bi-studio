import { expect, it } from "vitest";
import { resolveRadioChanges, type RadioEditEntry } from "./storage-types";

it("AC-5 hoàn tác lấy lại lời trước đó và giữ lịch sử nguyên vẹn", () => {
  const first: RadioEditEntry = {
    revision: 1, sourceAssetId: 12, segmentIndex: 2, change: { kind: "speech", cueIndex: 7, text: "Lời trước" },
    actor: "studio", createdAt: "2026-12-16T00:00:00Z", undoRevision: null,
  };
  const second: RadioEditEntry = { ...first, revision: 2, change: { kind: "speech", cueIndex: 7, text: "Lời sau" } };
  const undo: RadioEditEntry = { ...second, revision: 3, undoRevision: 2 };
  const history = [undo, second, first];
  expect(resolveRadioChanges(history)).toEqual([first]);
  expect(history).toEqual([undo, second, first]);
});
