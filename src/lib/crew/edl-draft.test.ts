import { describe, expect, it } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "./edl";
import { manualSourceOf, type ManualSource } from "./edl-draft";

describe("manualSourceOf", () => {
  const shots: DirectorShot[] = [{ id: shotIdOf(0), start: 0, end: 5, kind: "art" }];
  const stored: ManualSource = {
    version: 1, shots, edl: defaultEdl(shots, "lich-su"), cues: [], seconds: 5, bodyOffset: 0, channel: "lich-su", assetId: 42,
  };

  it("matches a source to the actual current release asset and channel", () => {
    expect(manualSourceOf({ stored, assetId: 42, channel: "lich-su" })).toEqual(stored);
    expect(manualSourceOf({ stored, assetId: 43, channel: "lich-su" })).toBeNull();
    expect(manualSourceOf({ stored, assetId: 42, channel: "chuyen-doi" })).toBeNull();
  });

  it("rejects a different shot timeline even when the count is the same", () => {
    const stale = { ...stored, shots: [{ ...shots[0], id: "other-id" }] };
    expect(manualSourceOf({ stored: stale, assetId: 42, channel: "lich-su" })).toBeNull();
  });
});
