import { describe, expect, it } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "./edl";
import { applyEdit, changedEdlShots, type EdlEditOp } from "./edl-edit";

const shots: DirectorShot[] = [
  { id: shotIdOf(0), start: 0, end: 6, kind: "art" },
  { id: shotIdOf(1), start: 6, end: 12, kind: "art" },
  { id: shotIdOf(2), start: 12, end: 18, kind: "map" },
];
const channel = "lich-su";
const seconds = 18;
const original = defaultEdl(shots, channel);
const baseline = { edl: { ...original, sfx: [] }, imageReplacements: {} };
const edit = (op: EdlEditOp) => applyEdit({ draft: baseline, op, channel, seconds, shots });

describe("manual EDL edit", () => {
  it("applies a grade only to its target shot and leaves the input intact", () => {
    const draft = edit({ type: "setGrade", shotId: shots[1].id, grade: "night" });
    expect(draft.edl.shots[1].grade).toBe("night");
    expect(original.shots[1].grade).not.toBe("night");
    expect(changedEdlShots({ before: baseline, after: draft, shots })).toEqual([shots[1].id]);
  });

  it("clamps incompatible transitions to channel limits", () => {
    const draft = edit({ type: "setTransition", shotId: shots[1].id, transition: { type: "flash", seconds: 2 } });
    expect(draft.edl.shots[1].transitionIn.type).toBe("cut");
  });

  it("adds, moves and removes SFX without replacing visual shots", () => {
    const added = edit({ type: "addSfx", event: { type: "rain", at: 10, duration: 1, gain: 0.5 } });
    expect(added.edl.sfx[0]).toMatchObject({ type: "rain", at: 10 });
    const moved = applyEdit({ draft: added, op: { type: "moveSfx", index: 0, at: 12 }, channel, seconds, shots });
    expect(moved.edl.sfx[0].at).toBe(12);
    const removed = applyEdit({ draft: moved, op: { type: "removeSfx", index: 0 }, channel, seconds, shots });
    expect(removed.edl.sfx).toEqual([]);
    expect(changedEdlShots({ before: baseline, after: moved, shots })).toEqual([]);
  });

  it("rejects a shot ID outside the source timeline", () => {
    expect(() => edit({ type: "replaceImage", shotId: "stale", source: { kind: "ai", note: "Góc máy thấp." } })).toThrow("stale");
  });

  it("records image replacement separately from the stable EDL wire format", () => {
    const draft = edit({ type: "replaceImage", shotId: shots[0].id, source: { kind: "ai", note: "Góc máy thấp." } });
    expect(draft.edl).toEqual(baseline.edl);
    expect(changedEdlShots({ before: baseline, after: draft, shots })).toEqual([shots[0].id]);
  });
});
