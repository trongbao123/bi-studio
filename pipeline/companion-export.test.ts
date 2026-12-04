import { expect, it } from "vitest";
import { companionMetadata, resolveHighlightSelections } from "./companion-export";

const cues = Array.from({ length: 21 }, (_, i) => ({ start: i * 5, end: (i + 1) * 5, text: `Lời thoại ${i}.` }));
const pick = (first: number, last: number) => ({ first, last, title: `Đoạn ${first}` });

it("anchors three disjoint teasers to the parent's actual cue boundaries", () => {
  const clips = resolveHighlightSelections(cues, [pick(0, 2), pick(5, 8), pick(13, 16)]);
  expect(clips.map(({ start, end }) => [start, end])).toEqual([[0,15],[25,45],[65,85]]);
  expect(clips[1].cues).toEqual(cues.slice(5, 9));
});
it("rejects duplicate material and clips that reach a minute", () => {
  expect(() => resolveHighlightSelections(cues, [pick(1, 4), pick(4, 7)])).toThrow(/trùng/);
  expect(() => resolveHighlightSelections(cues, [pick(0, 11)])).toThrow(/59/);
});
it("points each distinct Short title to the exact full episode", () => {
  const meta = companionMetadata("Bí mật gia đình", "parent-id", "", "Tờ giấy trong hộp");
  expect(meta.title).toContain("Tờ giấy trong hộp");
  expect(meta.description).toContain("https://youtu.be/parent-id");
});
