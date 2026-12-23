import { describe, expect, it } from "vitest";
import { match, scriptInput, timingsOf } from "../../../tests/fixtures/football-scene";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { footballSceneIssues } from "./scene-checks";
import type { FootballSceneStory, FootballScriptInput } from "./scene-input";
import { planFootballScenes, type FootballScene } from "./scenes";

const confirmed = ({ home, away, homeScore, awayScore }: { home: string; away: string; homeScore: number; awayScore: number }) => ({
  home, away, homeScore, awayScore, kickoff: new Date("2026-12-22T05:00:00Z"), league: "V-League", sources: ["VnExpress", "Tuổi Trẻ"], venueKnown: false, penalties: null,
});

const PLEIKU = confirmed({ home: "Hoàng Anh Gia Lai", away: "Hà Tĩnh", homeScore: 1, awayScore: 0 });
const NINH_BINH = confirmed({ home: "Ninh Bình", away: "Thể Công Viettel", homeScore: 1, awayScore: 0 });

const roundStory: FootballSceneStory = {
  storyIds: ["t1"], headline: "V-League vòng 13: HAGL có chiến thắng quý, Thể Công Viettel lún sâu", outlets: ["VnExpress"], transfer: "khong-phai", region: "viet-nam",
};

function planSentences({ sentences, seconds = 5, extra = {} }: { sentences: string[]; seconds?: number; extra?: Partial<FootballScriptInput> }) {
  const segments = [{ kind: "tin", storyIds: ["t1"], text: sentences.join(" ") }];
  const input = scriptInput({ segments, stories: [roundStory], ...extra });
  const timings = timingsOf({ seconds: [sentences.length * seconds] });
  timings[0].cues = sentences.map((text, at) => ({ start: at * seconds, end: (at + 1) * seconds, text }));

  return { input, scenes: planFootballScenes({ input, timings }) };
}

const sceneAt = ({ scenes, second }: { scenes: FootballScene[]; second: number }) => scenes.find((scene) => scene.start <= second && scene.end > second);
const billed = (scenes: FootballScene[]) => scenes.map((scene) => scene.art.teams).filter((teams) => teams.length > 1).map((teams) => teams.toSorted().join("+"));

describe("hai áo chỉ đứng cạnh nhau khi là cặp đấu thật", () => {
  it("tin gom nhiều trận, không câu nào nói hai đội gặp nhau: chỉ một đội", () => {
    const { scenes } = planSentences({ sentences: ["Vòng này nhiều chuyện đáng nói.", "Người phố núi vui.", "Đội bóng áo lính thì không."] });

    expect(billed(scenes)).toEqual([]);
    expect(scenes.some((scene) => scene.art.teams.length === 1)).toBe(true);
  });

  it("cặp trong confirmedResults được đứng cạnh nhau, cặp chỉ cùng tít thì không", () => {
    const { scenes } = planSentences({ sentences: ["Vòng này nhiều chuyện đáng nói.", "Người phố núi vui."], extra: { confirmedResults: [PLEIKU, NINH_BINH] } });

    expect(billed(scenes)).not.toContain("hagl+the-cong");
  });

  it("câu đang đọc nêu hai đội gặp nhau thì hiện cả hai", () => {
    const { scenes } = planSentences({ sentences: ["Vòng này nhiều chuyện đáng nói.", "Hoàng Anh Gia Lai đã thắng Hà Tĩnh tối qua."] });

    expect(sceneAt({ scenes, second: 6 })?.art.teams.toSorted()).toEqual(["ha-tinh", "hagl"]);
  });
});

describe("số lớn phải của đội mà câu nêu", () => {
  it.each([
    ["Thể Công chỉ có 8 điểm, bằng đội cuối bảng Đồng Nai.", "8", "the-cong"],
    ["Lazio cũng đang dẫn đầu Serie A, hơn Inter 5 điểm.", "5", "lazio"],
  ])("%s", (sentence, value, team) => {
    const { scenes } = planSentences({ sentences: ["Vòng này nhiều chuyện đáng nói.", sentence] });

    expect(sceneAt({ scenes, second: 6 })?.art.figure).toMatchObject({ value, team });
  });

  it.each(["Đội bóng phố núi lên hạng 10 với 13 điểm.", "Sau khi thắng Hà Tĩnh, đội phố núi có 13 điểm.", "Hai đội hơn kém nhau 4 điểm cách biệt."])("không xác định được đội thì không hiện số: %s", (sentence) => {
    const { scenes } = planSentences({ sentences: ["Vòng này nhiều chuyện đáng nói.", sentence] });

    expect(scenes.filter((scene) => scene.art.figure)).toEqual([]);
  });
});

describe("cảnh đổi đúng lúc câu được đọc", () => {
  const sentences = [
    "Vòng này nhiều chuyện đáng nói.",
    "Ninh Bình có 25 điểm sau trận này.",
    "Thể Công chỉ có 8 điểm.",
    "Nam Định đã cán mốc 30 điểm.",
  ];

  it("mỗi câu có số mở một cảnh đúng giây bắt đầu, không cảnh nào mang số của câu khác", () => {
    const { scenes } = planSentences({ sentences, seconds: 3.4 });
    const shown = [1, 2, 3].map((at) => sceneAt({ scenes, second: at * 3.4 + 0.2 }));

    expect(shown.map((scene) => scene?.art.figure?.value)).toEqual(["25", "8", "30"]);
    shown.forEach((scene, at) => expect(scene?.start).toBeCloseTo((at + 1) * 3.4, 1));
    shown.forEach((scene, at) => expect(scene?.end).toBeLessThanOrEqual((at + 2) * 3.4 + 0.1));
  });
});

describe("thẻ tỉ số giải ngoài FPL", () => {
  const sentences = [
    "Trên sân Pleiku, Hoàng Anh Gia Lai tiếp Hà Tĩnh.",
    "Cả nhà nghe tiếp nhé.",
    "Cùng tối đó, Ninh Bình đánh bại Thể Công Viettel.",
  ];
  const extra = { confirmedResults: [PLEIKU, NINH_BINH] };
  const scores = (scenes: FootballScene[]) => scenes.filter((scene) => scene.kind === FootballSceneKind.SCORE);

  it("tin trận đấu mở bằng bảng tỉ số, đổi bảng khi sang trận khác, không in giờ", () => {
    const { input, scenes } = planSentences({ sentences, extra });
    const [first] = scenes.filter((scene) => scene.kind !== FootballSceneKind.CHAPTER);
    const second = sceneAt({ scenes, second: 11 });

    expect(first.kind).toBe(FootballSceneKind.SCORE);
    expect(first.matches).toEqual([expect.objectContaining({ home: "HAGL", away: "Hà Tĩnh", homeScore: 1, awayScore: 0, when: "22/12", venueKnown: false })]);
    expect(second?.matches).toEqual([expect.objectContaining({ home: "Ninh Bình", away: "Thể Công Viettel" })]);
    expect(footballSceneIssues({ scenes, input })).toEqual([]);
  });

  it("QC bắt thẻ sai tỉ số so với confirmedResults", () => {
    const { input, scenes } = planSentences({ sentences, extra });
    const wrong = scores(scenes).map((scene) => ({ ...scene, matches: scene.matches.map((row) => ({ ...row, homeScore: 4 })) }));

    expect(wrong.length).toBeGreaterThan(0);
    expect(footballSceneIssues({ scenes: wrong, input })).not.toEqual([]);
  });

  it("thẻ FPL vẫn được QC đối chiếu khi có cả hai nguồn", () => {
    const results = [match({ home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 })];
    const story = { ...roundStory, headline: "Arsenal hạ Chelsea" };
    const { input, scenes } = planSentences({ sentences: ["Arsenal đã thắng Chelsea."], extra: { results, stories: [story], confirmedResults: [PLEIKU] } });

    expect(scores(scenes)[0]?.matches[0]).toMatchObject({ home: "Arsenal", away: "Chelsea", homeScore: 2 });
    expect(footballSceneIssues({ scenes, input })).toEqual([]);
  });
});
