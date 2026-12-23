import { describe, expect, it } from "vitest";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { footballResults, footballUpcoming, parsePremierLeagueFixtures } from "./fixtures";
import { footballNewsWindow } from "./stories";

const BOOTSTRAP = { teams: [{ id: 2, name: "Aston Villa" }, { id: 6, name: "Chelsea" }] };
const window = footballNewsWindow({ date: "2026-12-22", edition: FootballEdition.MORNING });
const PLANNED = { finished: false, started: false, team_h_score: null, team_a_score: null };

const fixture = (over: Record<string, unknown>) => ({ id: 1, kickoff_time: "2026-12-21T20:00:00Z", finished: true, started: true, team_h: 6, team_a: 2, team_h_score: 0, team_a_score: 2, ...over });
const parse = (...rows: unknown[]) => parsePremierLeagueFixtures({ rows, bootstrap: BOOTSTRAP });
const results = (...rows: unknown[]) => footballResults({ fixtures: parse(...rows), window });

describe("khung 06:00 và 18:00 giờ VN: trận đêm vào bản sáng, trận FPL xác nhận muộn vào bản tối", () => {
  const morning = footballNewsWindow({ date: "2026-12-22", edition: FootballEdition.MORNING });
  const evening = footballNewsWindow({ date: "2026-12-22", edition: FootballEdition.EVENING });
  const kickedOff = (clock: string) => parse(fixture({ kickoff_time: new Date(`2026-12-22T${clock}:00+07:00`).toISOString() }));
  const count = ({ clock, window: span, reported }: { clock: string; window: typeof morning; reported?: number[] }) =>
    footballResults({ fixtures: kickedOff(clock), window: span, reported }).length;

  it.each(["02:00", "02:45", "03:15", "04:00"])("đá lúc %s xong trước 06:00: vào bản sáng", (clock) => {
    expect(count({ clock, window: morning })).toBe(1);
  });

  it.each(["04:01", "05:00"])("đá lúc %s chưa xong lúc 06:00: không vào bản sáng, vào bản tối", (clock) => {
    expect(count({ clock, window: morning })).toBe(0);
    expect(count({ clock, window: evening })).toBe(1);
  });

  it.each(["02:00", "02:45", "03:15", "04:00"])("đá lúc %s mà lúc 06:00 FPL chưa ghi finished: bản tối vẫn lấy", (clock) => {
    expect(count({ clock, window: evening, reported: [] })).toBe(1);
  });

  it("trận bản sáng đã đưa thì bản tối không lặp", () => {
    expect(count({ clock: "03:00", window: evening, reported: [1] })).toBe(0);
  });
});

describe("AC-3 tỉ số Ngoại hạng Anh", () => {
  it("trận 20:00Z ngày 21/12 là 03:00 ngày 22/12 giờ VN, thuộc bản sáng 22/12", () => {
    const eveningBefore = footballNewsWindow({ date: "2026-12-21", edition: FootballEdition.EVENING });

    expect(results(fixture({}))).toEqual([expect.objectContaining({ home: "Chelsea", away: "Aston Villa", homeScore: 0, awayScore: 2 })]);
    expect(footballResults({ fixtures: parse(fixture({})), window: eveningBefore })).toEqual([]);
  });

  it("đang đá (started, chưa finished) không phải kết quả", () => {
    expect(results(fixture({ finished: false }))).toEqual([]);
  });

  it("thiếu tỉ số thì không thành 0-0", () => {
    expect(results(fixture({ team_h_score: null }))).toEqual([]);
  });

  it("kickoff_time null không vào lịch, không vào kết quả", () => {
    expect(parse(fixture({ ...PLANNED, kickoff_time: null }), fixture({ id: 2, kickoff_time: null }))).toEqual([]);
  });

  it("lịch đấu chỉ có trận chưa đá trong 36 giờ sau mốc", () => {
    const fixtures = parse(fixture({ ...PLANNED, kickoff_time: "2026-12-22T19:45:00Z" }), fixture({ ...PLANNED, id: 2, kickoff_time: "2026-12-26T15:00:00Z" }), fixture({ id: 3 }));

    expect(footballUpcoming({ fixtures, window }).map((f) => f.id)).toEqual([1]);
  });

  it("dữ liệu sai dạng hoặc đội lạ thì bỏ, không đoán", () => {
    expect(parse(fixture({ team_h: 99 }), { id: 2 }, null)).toEqual([]);
    expect(() => parsePremierLeagueFixtures({ rows: {}, bootstrap: BOOTSTRAP })).toThrow();
  });
});
