import { describe, expect, it } from "vitest";
import { footballSlot } from "./edition";
import { parseFootballBulletin, type FootballBulletinSnapshot } from "./edition-bulletin";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballRegion } from "./enums/FootballRegion.enum";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { TransferState } from "./enums/TransferState.enum";

const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
const kickoff = new Date("2026-12-22T20:00:00.000Z");
const result = { id: 1, kickoff, finished: true, started: true, home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 };
const next = { ...result, id: 2, finished: false, started: false, homeScore: null, awayScore: null };
const pick = {
  id: "a1", storyIds: ["a1"], headline: "Tít", outlets: ["BBC"], transfer: TransferState.NONE, sensitivity: SensitivityLevel.NORMAL,
  region: FootballRegion.ENGLAND, court: false, unconfirmed: false,
};
const bulletin: FootballBulletinSnapshot = {
  version: 1, date: "2026-12-23", edition: FootballEdition.MORNING, title: "Bản tin",
  segments: [{ kind: ScriptSegmentKind.STORY, storyIds: ["a1"], text: "Lời đọc" }],
  picks: [pick], results: [result], upcoming: [next], fixtures: [result, next],
};
const stored = () => JSON.parse(JSON.stringify(bulletin));
const parse = (value: unknown) => parseFootballBulletin({ value, slot });

describe("bản tin lưu cùng chương", () => {
  it("khứ hồi qua JSON: ngày trở lại kiểu Date, giữ loại đoạn, mã tin và phân loại", () => {
    expect(parse(stored())).toEqual(bulletin);
    expect(parse(stored()).results[0].kickoff).toBeInstanceOf(Date);
  });

  it("bảng cả mùa được phép vắng", () => {
    const { fixtures: _fixtures, ...bare } = stored();
    expect(parse(bare).fixtures).toBeUndefined();
  });

  it("tỉ số giải ngoài FPL khứ hồi được; bản cũ không có trường vẫn đọc được", () => {
    const confirmed = [{ home: "Inter", away: "Milan", homeScore: 1, awayScore: 0, kickoff, league: "Serie A", sources: ["BBC", "ESPN"] }];
    const value = JSON.parse(JSON.stringify({ ...bulletin, confirmed }));

    expect(parse(value).confirmed).toEqual(confirmed);
    expect(parse(stored()).confirmed).toBeUndefined();
  });

  it("giữ sân nhà chưa rõ, luân lưu và cảnh báo biên tập", () => {
    const confirmed = [{ home: "Inter", away: "Milan", homeScore: 1, awayScore: 1, kickoff, league: "Cúp", sources: ["BBC"], venueKnown: false, penalties: { home: 4, away: 2 } }];
    const value = JSON.parse(JSON.stringify({ ...bulletin, confirmed, warnings: ["một"] }));

    expect(parse(value)).toMatchObject({ confirmed, warnings: ["một"] });
  });

  it("bỏ trường thừa của tin biên tập để không lưu cả bài báo", () => {
    const fat = { ...stored(), picks: [{ ...pick, stories: [{ body: "x" }], evidence: [], notes: [] }] };
    expect(parse(fat).picks).toEqual([pick]);
  });

  it.each([
    ["thiếu hẳn", undefined],
    ["phiên bản lạ", { ...stored(), version: 2 }],
    ["không có đoạn", { ...stored(), segments: [] }],
    ["loại đoạn lạ", { ...stored(), segments: [{ kind: "khac", storyIds: [], text: "a" }] }],
    ["không có tin", { ...stored(), picks: [] }],
    ["giờ đá hỏng", { ...stored(), results: [{ ...stored().results[0], kickoff: "hôm qua" }] }],
    ["kết quả thiếu tỉ số", { ...stored(), results: [stored().upcoming[0]] }],
    ["của ngày khác", { ...stored(), date: "2026-12-22" }],
    ["của khung khác", { ...stored(), edition: FootballEdition.EVENING }],
  ])("%s thì báo lỗi rõ", (_name, value) => {
    expect(() => parse(value)).toThrow("Bản tin đã lưu của khung 2026-12-23/sang");
  });
});
