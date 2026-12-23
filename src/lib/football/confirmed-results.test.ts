import { describe, expect, it } from "vitest";
import { FootballEdition } from "./enums/FootballEdition.enum";
import type { ConfirmedResult } from "./interfaces/confirmed-result.interface";
import { scoreIssues } from "./score-check";
import { evidenceSources, factDossier, scoredResults } from "./script-prompts";

const CLASH: ConfirmedResult = {
  home: "Real Madrid", away: "Barcelona", homeScore: 3, awayScore: 2,
  kickoff: new Date("2026-12-22T19:00:00Z"), league: "La Liga", sources: ["VnExpress", "BBC"],
};
const CONTEXT = { date: "2026-12-23", edition: FootballEdition.MORNING, results: [], upcoming: [], confirmed: [CLASH] };

describe("AC-3 tỉ số giải khác đã được hai báo xác nhận", () => {
  const flagged = (text: string) => scoreIssues({ text, results: scoredResults(CONTEXT) }).length > 0;

  it("tỉ số có trong danh sách thì qua", () => {
    expect(flagged("Real Madrid thắng Barcelona 3-2.")).toBe(false);
  });

  it.each(["Barcelona thắng Real Madrid 3-2.", "Real Madrid thắng Barcelona 4-2.", "Arsenal thắng Chelsea 2-1."])("ngoài danh sách vẫn chặn: %s", (text) => {
    expect(flagged(text)).toBe(true);
  });

  it("không có danh sách thì luật cũ giữ nguyên", () => {
    const results = scoredResults({ ...CONTEXT, confirmed: undefined });

    expect(scoreIssues({ text: "Real Madrid thắng Barcelona 3-2.", results })).toHaveLength(1);
  });

  const lineFor = (extra: object) => factDossier({ context: { ...CONTEXT, confirmed: [{ ...CLASH, ...extra }] }, picks: [] });

  it("giờ bóng lăn là giả định nên chỉ nêu ngày", () => {
    expect(lineFor({})).toContain("(đá ngày 23/12, đã kết thúc");
  });

  it("chưa rõ sân nhà và giải thì ghi rõ, không nêu giải rỗng", () => {
    const dossier = lineFor({ venueKnown: false, league: "" });

    expect(dossier).toContain("không rõ sân nhà");
    expect(dossier).not.toContain("giải ,");
  });

  it("luân lưu ghi tách khỏi tỉ số", () => {
    expect(lineFor({ penalties: { home: 4, away: 3 } })).toContain("Real Madrid 3-2 Barcelona (đá ngày 23/12, đã kết thúc, luân lưu 4-3");
  });

  it("hồ sơ viết và soát đều nêu trận, giải và nguồn", () => {
    const line = /Real Madrid 3-2 Barcelona \(.*La Liga.*VnExpress, BBC\)/;
    const league = evidenceSources({ context: CONTEXT, picks: [] }).find((source) => source.id === "fpl");

    expect(factDossier({ context: CONTEXT, picks: [] })).toMatch(line);
    expect(league?.text).toMatch(line);
  });
});
