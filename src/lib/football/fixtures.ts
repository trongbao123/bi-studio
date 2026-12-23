import { z } from "zod";
import { MS_PER_HOUR } from "../video-highlights";
import { MATCH_DURATION_MS, RESULT_LOOKBACK_HOURS, UPCOMING_HOURS } from "./constants/news.constant";
import type { NewsWindow } from "./stories";

const bootstrapSchema = z.object({ teams: z.array(z.object({ id: z.number(), name: z.string() })) });
const fixtureSchema = z.object({
  id: z.number(),
  kickoff_time: z.iso.datetime(),
  finished: z.boolean(),
  started: z.boolean().nullable(),
  team_h: z.number(),
  team_a: z.number(),
  team_h_score: z.number().int().nullable(),
  team_a_score: z.number().int().nullable(),
});

/** Một trận Ngoại hạng Anh đã có giờ đá. */
export interface PremierLeagueFixture {
  id: number;
  kickoff: Date;
  finished: boolean;
  started: boolean;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
}

/** Trận đã kết thúc, có đủ tỉ số. */
export interface PremierLeagueResult extends PremierLeagueFixture {
  homeScore: number;
  awayScore: number;
}

interface FixtureQuery {
  fixtures: PremierLeagueFixture[];
  window: NewsWindow;
}

function toFixture({ row, teams }: { row: unknown; teams: Map<number, string> }): PremierLeagueFixture | null {
  const parsed = fixtureSchema.safeParse(row);
  if (!parsed.success) {
    return null;
  }

  const { id, kickoff_time, finished, team_h, team_a, team_h_score: homeScore, team_a_score: awayScore } = parsed.data;
  const home = teams.get(team_h);
  const away = teams.get(team_a);
  if (!home || !away) {
    return null;
  }

  const kickoff = new Date(kickoff_time);
  const started = parsed.data.started ?? false;

  return { id, kickoff, finished, started, home, away, homeScore, awayScore };
}

/** Đọc dữ liệu FPL; trận chưa có giờ, sai dạng hoặc đội lạ thì bỏ. */
export function parsePremierLeagueFixtures({ rows, bootstrap }: { rows: unknown; bootstrap: unknown }): PremierLeagueFixture[] {
  const teamList = bootstrapSchema.parse(bootstrap).teams;
  const teamEntries = teamList.map((team) => [team.id, team.name] as const);
  const teams = new Map(teamEntries);
  const fixtureRows = z.array(z.unknown()).parse(rows);
  const fixtures = fixtureRows.map((row) => toFixture({ row, teams }));

  return fixtures.filter((fixture) => fixture !== null);
}

function isResult(fixture: PremierLeagueFixture): fixture is PremierLeagueResult {
  const scored = fixture.homeScore !== null && fixture.awayScore !== null;

  return fixture.finished && scored;
}

function endedWithin({ fixture, window }: { fixture: PremierLeagueFixture; window: NewsWindow }): boolean {
  const endedAt = fixture.kickoff.getTime() + MATCH_DURATION_MS;

  return endedAt > window.start.getTime() && endedAt <= window.end.getTime();
}

function lookbackWindow(window: NewsWindow): NewsWindow {
  const earliest = window.end.getTime() - RESULT_LOOKBACK_HOURS * MS_PER_HOUR;
  const startTime = Math.min(window.start.getTime(), earliest);
  const start = new Date(startTime);

  return { start, end: window.end };
}

/**
 * Trận kết thúc trong cửa sổ; đang đá hoặc thiếu tỉ số thì không phải kết quả.
 *
 * @remarks Có `reported` (id trận đã đưa) thì nhìn lại thêm để không mất trận FPL xác nhận muộn.
 */
export function footballResults({ fixtures, window, reported }: FixtureQuery & { reported?: number[] }): PremierLeagueResult[] {
  const span = reported ? lookbackWindow(window) : window;
  const untold = fixtures.filter((fixture) => !reported?.includes(fixture.id));
  const results = untold.filter(isResult).filter((fixture) => endedWithin({ fixture, window: span }));

  return results.toSorted((left, right) => left.kickoff.getTime() - right.kickoff.getTime());
}

/** Trận chưa đá trong 36 giờ sau mốc khung. */
export function footballUpcoming({ fixtures, window }: FixtureQuery): PremierLeagueFixture[] {
  const until = window.end.getTime() + UPCOMING_HOURS * MS_PER_HOUR;
  const planned = fixtures.filter((fixture) => !fixture.started && !fixture.finished);
  const soon = planned.filter((fixture) => fixture.kickoff > window.end && fixture.kickoff.getTime() <= until);

  return soon.toSorted((left, right) => left.kickoff.getTime() - right.kickoff.getTime());
}
