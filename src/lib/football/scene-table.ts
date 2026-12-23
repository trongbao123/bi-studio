import { LEAGUE_TEAMS, MAX_UNSCHEDULED_MATCHES, SEASON_MATCHES, WIN_POINTS } from "./constants/scene.constant";
import type { PremierLeagueFixture } from "./fixtures";

/** Một hàng bảng xếp hạng. */
export interface TableRow {
  /** Thứ hạng. */
  rank: number;
  /** Tên đội theo FPL. */
  team: string;
  /** Số trận đã đá. */
  played: number;
  /** Hiệu số. */
  goalDiff: number;
  /** Bàn thắng. */
  goalsFor: number;
  /** Điểm. */
  points: number;
}

type TeamTotals = Omit<TableRow, "rank">;

interface TeamMatch {
  totals: Map<string, TeamTotals>;
  team: string;
  scored: number;
  conceded: number;
}

function addMatch({ totals, team, scored, conceded }: TeamMatch): void {
  const current = totals.get(team) ?? { team, played: 0, goalDiff: 0, goalsFor: 0, points: 0 };
  const drawPoints = scored === conceded ? 1 : 0;
  const earned = scored > conceded ? WIN_POINTS : drawPoints;
  const difference = scored - conceded;

  totals.set(team, {
    team,
    played: current.played + 1,
    goalDiff: current.goalDiff + difference,
    goalsFor: current.goalsFor + scored,
    points: current.points + earned,
  });
}

function hasWholeSeason(fixtures: PremierLeagueFixture[]): boolean {
  const appearances = new Map<string, number>();
  const sides = fixtures.flatMap((fixture) => [fixture.home, fixture.away]);
  for (const team of sides) {
    const seen = appearances.get(team) ?? 0;
    appearances.set(team, seen + 1);
  }

  const fewest = SEASON_MATCHES - MAX_UNSCHEDULED_MATCHES;
  const counts = [...appearances.values()];
  const complete = counts.every((count) => count >= fewest && count <= SEASON_MATCHES);

  return appearances.size === LEAGUE_TEAMS && complete;
}

function isUnsettled(fixture: PremierLeagueFixture): boolean {
  const unscored = fixture.homeScore === null || fixture.awayScore === null;

  return fixture.finished ? unscored : fixture.started;
}

function ranking(rows: TeamTotals[]): TeamTotals[] {
  const byName = rows.toSorted((left, right) => left.team.localeCompare(right.team, "vi"));
  const byGoals = byName.toSorted((left, right) => right.goalsFor - left.goalsFor);
  const byDifference = byGoals.toSorted((left, right) => right.goalDiff - left.goalDiff);

  return byDifference.toSorted((left, right) => right.points - left.points);
}

/**
 * Bảng xếp hạng tính từ các trận FPL.
 *
 * @remarks Trả `null` khi dữ liệu không đủ cả mùa, còn trận đã đá chưa chốt, hoặc chưa trận nào xong:
 * thà không có bảng còn hơn bảng sai. Điểm bị trừ do kỷ luật không có trong FPL.
 */
export function leagueTable(fixtures: PremierLeagueFixture[]): TableRow[] | null {
  const played = fixtures.filter((fixture) => fixture.finished);
  const incomplete = !hasWholeSeason(fixtures) || fixtures.some(isUnsettled);
  if (incomplete || played.length === 0) {
    return null;
  }

  const totals = new Map<string, TeamTotals>();
  for (const { home, away, homeScore, awayScore } of played) {
    const homeGoals = Number(homeScore);
    const awayGoals = Number(awayScore);
    addMatch({ totals, team: home, scored: homeGoals, conceded: awayGoals });
    addMatch({ totals, team: away, scored: awayGoals, conceded: homeGoals });
  }

  const rows = [...totals.values()];
  const ranked = ranking(rows);

  return ranked.map((row, at) => ({ rank: at + 1, ...row }));
}
