import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { renderLifeScore, lifeMusicPlan, scoreLifeHook } from "./life-score";
import { duration, ffmpegLog } from "./ffmpeg";

const music = [
  { from: 0.5, to: 1.5, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
  { from: 2, to: 3.5, mood: "tension", gain: 0.4, swellAt: [2.5], dropAt: [] },
];

it("keeps the director's music gaps and picks a different recording at the turning point", async () => {
  const plan = lifeMusicPlan(music, 4);
  expect(plan.map(({ start, end }) => [start, end])).toEqual([[0.5, 1.5], [2, 3.5]]);
  expect(plan[0].file).not.toBe(plan[1].file);
  const dir = await mkdtemp(path.join(tmpdir(), "life-score-"));
  try {
    const file = await renderLifeScore({ dir, music, seconds: 4 });
    expect(file).toBeTruthy();
    expect(await duration(file!)).toBeCloseTo(4, 1);
    const silence = await ffmpegLog(["-i", file!, "-af", "silencedetect=n=-70dB:d=0.3", "-f", "null", "-"]);
    expect(silence).toContain("silence_start: 0");
    expect(await renderLifeScore({ dir, music: [], seconds: 4 })).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});


it("accents dialogue from frame zero then leaves the rest of the edit intact", () => {
  const original = [{ ...music[1], from: 0, to: 40, swellAt: [1, 22] }];
  const score = scoreLifeHook(original, 1.25, 40);
  expect(score.map(({ from, to, mood }) => [from, to, mood])).toEqual([
    [0, 1.25, "tension"], [1.25, 4.25, "elegy"], [4.25, 40, "tension"],
  ]);
  expect(score[1].gain).toBeLessThan(score[0].gain);
  expect(score[2].swellAt).toEqual([22]);
  expect(scoreLifeHook(original, 0, 40)).toBe(original);
  expect(scoreLifeHook(original, 8, 40)[1].from).toBe(8);
});
