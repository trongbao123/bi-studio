import { describe, expect, it } from "vitest";
import { match, scriptInput, season, timingsOf } from "../../../tests/fixtures/football-scene";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { FootballScriptInput } from "./scene-input";
import { footballSceneIssues } from "./scene-checks";
import { leagueTable } from "./scene-table";
import { planFootballScenes, spokenSegments, type FootballScene } from "./scenes";

const RESULTS_SEGMENT = { kind: "ket-qua", storyIds: [], text: "Điểm qua kết quả." };
const FIXTURES_SEGMENT = { kind: "lich-dau", storyIds: [], text: "Lịch đấu sắp tới." };

const plan = ({ input, seconds, text }: { input: FootballScriptInput; seconds: number[]; text?: string }) =>
  planFootballScenes({ input, timings: timingsOf({ seconds, text }) });

function longestRun(scenes: FootballScene[]): number {
  let run = 0;
  let longest = 0;
  scenes.forEach((scene, at) => {
    run = scenes[at - 1]?.kind === scene.kind ? run + 1 : 1;
    longest = Math.max(longest, run);
  });

  return longest;
}

function firstOf({ scenes, kind }: { scenes: FootballScene[]; kind: FootballSceneKind }): FootballScene {
  const found = scenes.find((scene) => scene.kind === kind);
  if (!found) {
    throw new Error(`không có cảnh ${kind}`);
  }

  return found;
}

function expectContinuous({ scenes, total }: { scenes: FootballScene[]; total: number }) {
  expect(scenes[0].start).toBe(0);
  expect(scenes.at(-1)?.end).toBeCloseTo(total, 1);
  scenes.slice(1).forEach((scene, at) => expect(scene.start).toBe(scenes[at].end));
  scenes.forEach((scene) => expect(scene.end - scene.start).toBeLessThanOrEqual(8.05));
}

describe("AC-8 planFootballScenes", () => {
  it("một tin duy nhất: mở đầu có tên bản tin và ngày, tít tin, ý chính, kết", () => {
    const scenes = plan({ input: scriptInput(), seconds: [5, 20, 5] });
    const kinds = scenes.map((scene) => scene.kind);

    expectContinuous({ scenes, total: 30 });
    expect(scenes[0]).toMatchObject({ kind: FootballSceneKind.INTRO, title: "BẢN TIN SÁNG" });
    expect(scenes[0].note).toContain("23/12/2026");
    expect(kinds).toContain(FootballSceneKind.HEADLINE);
    expect(kinds).toContain(FootballSceneKind.POINT);
    expect(kinds.at(-1)).toBe(FootballSceneKind.OUTRO);
  });

  it("đoạn 2 giây và đoạn 60 giây: không cảnh quá 8 giây, không quá 3 cảnh giống liên tiếp", () => {
    const scenes = plan({ input: scriptInput(), seconds: [2, 60, 2] });

    expectContinuous({ scenes, total: 64 });
    expect(longestRun(scenes)).toBeLessThanOrEqual(3);
    scenes.forEach((scene) => expect(scene.end - scene.start).toBeGreaterThanOrEqual(1.9));
  });

  it("tiêu đề đoạn (tieu-de) không phải lời đọc", () => {
    const input = scriptInput();
    const segments = [{ kind: "tieu-de", storyIds: [], text: "Tiêu đề" }, ...input.segments];

    expect(spokenSegments(segments)).toEqual(input.segments);
  });

  it("số mốc giọng lệch số đoạn thì từ chối", () => {
    expect(() => plan({ input: scriptInput(), seconds: [5] })).toThrow();
  });

  it("tin đồn: mọi cảnh của tin ghi Tin đồn và tên báo", () => {
    const stories = [{ storyIds: ["t1"], headline: "Sao trẻ sắp rời đội", outlets: ["BBC", "VnExpress"], transfer: "tin-don" }];
    const scenes = plan({ input: scriptInput({ stories }), seconds: [4, 30, 4] });
    const own = scenes.filter((scene) => scene.start >= 4 && scene.end <= 34);

    expect(own[0].kind).toBe(FootballSceneKind.RUMOUR);
    own.forEach((scene) => {
      expect(scene.badge).toBe("TIN ĐỒN");
      expect(scene.note).toContain("BBC");
    });
  });

  it.each([[0, 0], [10, 0]])("tỉ số %i-%i trên thẻ đúng bằng FPL", (homeScore, awayScore) => {
    const results = [match({ home: "Nott'm Forest", away: "Crystal Palace", homeScore, awayScore })];
    const input = scriptInput({ results, segments: [...scriptInput().segments, RESULTS_SEGMENT] });
    const scenes = plan({ input, seconds: [5, 10, 5, 30] });
    const card = firstOf({ scenes, kind: FootballSceneKind.SCORE });

    expect(card.matches).toEqual([expect.objectContaining({ home: "Nott'm Forest", away: "Crystal Palace", homeScore, awayScore })]);
    expect(longestRun(scenes)).toBeLessThanOrEqual(3);
    expect(footballSceneIssues({ scenes, input })).toEqual([]);
  });

  it("thẻ tỉ số bị sửa hoặc chữ chèn tỉ số thì QC bắt", () => {
    const results = [match({ home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 })];
    const input = scriptInput({ results, segments: [...scriptInput().segments, RESULTS_SEGMENT] });
    const scenes = plan({ input, seconds: [5, 10, 5, 10] });
    const wrong = scenes.map((scene) => ({ ...scene, matches: scene.matches.map((row) => ({ ...row, homeScore: 3 })) }));
    const typed = [{ ...scenes[0], title: "Arsenal thắng 4-0" }];

    expect(footballSceneIssues({ scenes: wrong, input })).not.toEqual([]);
    expect(footballSceneIssues({ scenes: typed, input })).not.toEqual([]);
  });

  it("tít hay lời đọc có chữ số tỉ số thì không vẽ lên hình", () => {
    const stories = [{ storyIds: ["t1"], headline: "Arsenal hạ Chelsea 3-2 phút cuối", outlets: ["BBC"], transfer: "khong-phai" }];
    const input = scriptInput({ stories, title: "Cú ngược dòng 3 - 2" });
    const scenes = plan({ input, seconds: [5, 20, 5], text: "Trận đấu khép lại 3-2 rất căng." });

    expect(JSON.stringify(scenes)).not.toMatch(/3\s*[-–]\s*2/);
    expect(footballSceneIssues({ scenes, input })).toEqual([]);
  });

  it("không có trận nào: không thẻ tỉ số, lịch, bảng xếp hạng", () => {
    const input = scriptInput({ segments: [...scriptInput().segments, RESULTS_SEGMENT, FIXTURES_SEGMENT], fixtures: season(100) });
    const scenes = plan({ input, seconds: [5, 10, 5, 40, 40] });
    const kinds = new Set(scenes.map((scene) => scene.kind));
    const boards = [FootballSceneKind.SCORE, FootballSceneKind.FIXTURES, FootballSceneKind.TABLE];

    expect(boards.filter((kind) => kinds.has(kind))).toEqual([]);
    expect(longestRun(scenes)).toBeLessThanOrEqual(3);
  });

  it("ý chính là câu trọn của lời đọc, không phải mảnh phụ đề", () => {
    const sentence = "Tiền đạo trẻ sẽ còn được theo dõi trong kỳ chuyển nhượng mùa đông.";
    const segments = [...scriptInput().segments];
    segments[1] = { kind: "tin", storyIds: ["t1"], text: sentence };
    const timings = timingsOf({ seconds: [5, 20, 5] });
    timings[1].cues = [
      { start: 5, end: 15, text: "Tiền đạo trẻ sẽ còn được theo dõi trong" },
      { start: 15, end: 25, text: "kỳ chuyển nhượng mùa đông." },
    ];
    const scenes = planFootballScenes({ input: scriptInput({ segments }), timings });
    const points = scenes.filter((scene) => scene.kind === FootballSceneKind.POINT);

    expect(points.length).toBeGreaterThan(0);
    points.forEach((scene) => expect(scene.body).toBe(sentence));
  });

  it.each([12, 20, 40])("đoạn kết quả dài %i giây đưa đủ 8 trận lên hình", (length) => {
    const results = Array.from({ length: 8 }, (_item, at) => match({ home: `Chủ ${at}`, away: `Khách ${at}`, homeScore: 1, awayScore: 0, id: at }));
    const input = scriptInput({ results, segments: [...scriptInput().segments, RESULTS_SEGMENT] });
    const scenes = plan({ input, seconds: [5, 10, 5, length] });
    const shown = new Set(scenes.flatMap((scene) => scene.matches.map((row) => row.home)));

    expect(shown.size).toBe(8);
  });

  it("đoạn kết quả 30 giây: đủ 8 trận rồi tới bảng xếp hạng", () => {
    const results = Array.from({ length: 8 }, (_item, at) => match({ home: `Chủ ${at}`, away: `Khách ${at}`, homeScore: 1, awayScore: 0, id: at }));
    const input = scriptInput({ results, fixtures: season(100), segments: [...scriptInput().segments, RESULTS_SEGMENT] });
    const scenes = plan({ input, seconds: [5, 10, 5, 30] });
    const shown = new Set(scenes.flatMap((scene) => scene.matches.map((row) => row.home)));
    const ranks = scenes.flatMap((scene) => scene.rows.map((row) => row.rank));

    expect(shown.size).toBe(8);
    expect(new Set(ranks).size).toBe(20);
  });

  it("lịch đấu ghi giờ Việt Nam", () => {
    const upcoming = [{ id: 9, kickoff: new Date("2026-12-23T19:30:00Z"), finished: false, started: false, home: "Spurs", away: "Man Utd", homeScore: null, awayScore: null }];
    const input = scriptInput({ upcoming, segments: [...scriptInput().segments, FIXTURES_SEGMENT] });
    const scenes = plan({ input, seconds: [5, 10, 5, 10] });
    const card = firstOf({ scenes, kind: FootballSceneKind.FIXTURES });

    expect(card.matches[0]).toMatchObject({ home: "Spurs", away: "Man Utd", when: "02:30 · 24/12" });
  });

  it("bảng xếp hạng chỉ khi tính đủ từ FPL", () => {
    const segments = [...scriptInput().segments, RESULTS_SEGMENT];
    const results = [match({ home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 })];
    const hasTable = (fixtures: ReturnType<typeof season>) => {
      const input = scriptInput({ segments, results, fixtures });
      const scenes = plan({ input, seconds: [5, 10, 5, 40] });

      return scenes.some((scene) => scene.kind === FootballSceneKind.TABLE);
    };

    expect(hasTable(season(100))).toBe(true);
    expect(hasTable(season(100).slice(0, 200))).toBe(false);
    expect(hasTable(season(0))).toBe(false);
  });
});

describe("leagueTable", () => {
  it("20 hàng, xếp theo điểm rồi hiệu số", () => {
    const rows = leagueTable(season(19));

    expect(rows).toHaveLength(20);
    expect(rows?.[0]).toMatchObject({ rank: 1, team: "Đội 01", played: 19, points: 57, goalDiff: 19 });
  });

  it("có trận đã đá mà FPL chưa chốt thì không dựng bảng", () => {
    const fixtures = season(19);
    fixtures[30] = { ...fixtures[30], started: true };

    expect(leagueTable(fixtures)).toBeNull();
  });
});
