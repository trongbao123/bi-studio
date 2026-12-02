import { expect, it } from "vitest";
import { defaultEdl, shotIdOf } from "@/lib/crew/edl";
import { lifeManualChanges } from "./manual-life-render";

const shots = [
  { id: shotIdOf(0), start: 0, end: 10 },
  { id: shotIdOf(1), start: 10, end: 20 },
];

it("distinguishes body-only edit groups from edits to the mix", () => {
  const edl = defaultEdl(shots, "chuyen-doi");
  expect(lifeManualChanges({ edl, shots, seconds: 20, ops: [{ type: "setGrade", shotId: shots[1].id, grade: "night" }] }))
    .toMatchObject({ changedIds: [shots[1].id], musicChanged: false, effectsChanged: false });
  expect(lifeManualChanges({ edl, shots, seconds: 20, ops: [{ type: "addSfx", event: { at: 2, type: "rain", duration: 2, gain: 0.2 } }] }))
    .toMatchObject({ changedIds: [], musicChanged: false, effectsChanged: true });
});

it("keeps camera changes scoped to the addressed shot", () => {
  const edl = defaultEdl(shots, "chuyen-doi");
  const planned = lifeManualChanges({ edl, shots, seconds: 20, ops: [
    { type: "setCamera", shotId: shots[0].id, camera: { move: "hold", zoomFrom: 1, zoomTo: 1 } },
  ] });
  expect(planned.changedIds).toEqual([shots[0].id]);
  expect(planned.draft.edl.shots[1]).toEqual(edl.shots[1]);
});
