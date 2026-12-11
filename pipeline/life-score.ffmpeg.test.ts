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

/** MUSIC-AI AC-5, case 8, case 10: bảng bài AI đã duyệt theo mood đưa vào `lifeMusicPlan` (hàm vẫn thuần). */
const aiTension = [path.resolve(".cache/music/ai-tension-1.mp3"), path.resolve(".cache/music/ai-tension-2.mp3")];
const aiCalm = path.resolve(".cache/music/ai-calm-1.mp3");
const tensionRun = [
  { from: 0, to: 2, mood: "tension", gain: 0.4, swellAt: [], dropAt: [] },
  { from: 2, to: 4, mood: "tension", gain: 0.4, swellAt: [], dropAt: [] },
  { from: 4, to: 6, mood: "tension", gain: 0.4, swellAt: [], dropAt: [] },
];

it("MUSIC-AI case 8: mood tension có 2 bài AI duyệt → mọi đoạn tension chỉ dùng 2 bài AI, xoay vòng", () => {
  const plan = lifeMusicPlan(tensionRun, 6, { tension: aiTension });
  expect(plan.map(({ file }) => file)).toEqual([aiTension[0], aiTension[1], aiTension[0]]);
});

it("MUSIC-AI AC-5: mood chưa có bài AI giữ nguyên kho cũ, kể cả khi mood khác đã có", () => {
  const mixed = [music[0], { ...music[1], mood: "tension" }];
  const legacy = lifeMusicPlan(mixed, 4);
  const withAi = lifeMusicPlan(mixed, 4, { tension: aiTension });
  expect(withAi[0].file).toBe(legacy[0].file);
  expect(withAi[1].file).toBe(aiTension[0]);
});

it("MUSIC-AI AC-5: bảng rỗng hoặc mood có mảng rỗng → y như không truyền", () => {
  const legacy = lifeMusicPlan(music, 4);
  expect(lifeMusicPlan(music, 4, {})).toEqual(legacy);
  expect(lifeMusicPlan(music, 4, { calm: [], tension: [] })).toEqual(legacy);
  expect(lifeMusicPlan(music, 4, undefined)).toEqual(legacy);
});

it("MUSIC-AI case 10: mood lạ 'xyz' lùi calm như cũ khi không có bài AI calm", () => {
  const strange = [{ ...music[0], mood: "xyz" }];
  const legacy = lifeMusicPlan(strange, 4);
  expect(lifeMusicPlan(strange, 4, { tension: aiTension })).toEqual(legacy);
});

it("MUSIC-AI case 10: mood lạ 'xyz' dùng bài AI của calm nếu có, không lấy mood khác", () => {
  const strange = [{ ...music[0], mood: "xyz" }];
  const plan = lifeMusicPlan(strange, 4, { calm: [aiCalm], tension: aiTension });
  expect(plan[0].file).toBe(aiCalm);
});

it("MUSIC-AI: bảng bài AI không làm đổi khoảng thời gian đoạn nhạc", () => {
  const plan = lifeMusicPlan(music, 4, { calm: [aiCalm], tension: aiTension });
  expect(plan.map(({ start, end }) => [start, end])).toEqual([[0.5, 1.5], [2, 3.5]]);
});

it("ignores floating-point slivers between music segments instead of passing them to ffmpeg", async () => {
  const sliver = 2.7284841053187847e-12;
  const drift = [
    { from: 0, to: 1.5, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] },
    { from: 1.5 + sliver, to: 3, mood: "tension", gain: 0.4, swellAt: [], dropAt: [] },
  ];
  const dir = await mkdtemp(path.join(tmpdir(), "life-score-"));
  try {
    const file = await renderLifeScore({ dir, music: drift, seconds: 3 + sliver });
    expect(await duration(file!)).toBeCloseTo(3, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
